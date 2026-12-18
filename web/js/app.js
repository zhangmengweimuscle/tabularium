(function () {
  'use strict';

  /* ---------- tiny helpers ---------- */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  var PAGE_SIZE = 100;
  var MAX_SEARCH_MARKS = 1500;
  var TREE_ROW_HEIGHT = 28;
  var TREE_OVERSCAN = 12;

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function baseName(path) {
    if (!path) return '';
    var p = String(path).replace(/[\\/]+$/, '');
    if (!p) return String(path);
    var parts = p.split(/[\\/]/);
    return parts[parts.length - 1] || p;
  }

  function dirName(path) {
    if (!path) return '';
    var p = String(path).replace(/[\\/]+$/, '');
    var idx = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
    return idx <= 0 ? '' : p.slice(0, idx);
  }

  function debounce(fn, ms) {
    var timer = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  function icon(name, cls) {
    return '<svg class="icon' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  }

  function toast(message, kind) {
    var wrap = $('#toasts');
    var el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = message;
    wrap.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('show'); });
    setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
    }, kind === 'error' ? 4600 : 2800);
  }

  /* ---------- API ---------- */

  var state = {
    token: '',
    authed: false,
    bootHidden: false,
    version: '',
    release: '',
    workspace: '',
    repertorium: null,
    readerReturn: null,
    welcomeOverReader: false,
    mounts: [],
    recent: [],
    theme: 'system',
    fontSize: 15,
    minimap: true,
    syncScroll: true,
    pinTop: false,
    pinKey: '',
    pinTimer: null,
    honors: null,
    honorLoading: false,
    project: null,
    projectSeq: 0,
    projectTimer: null,
    scrollSyncFrame: 0,
    scrollSyncLock: 0,
    scrollSyncSource: '',
    findOpen: false,
    findQuery: '',
    findRegex: null,
    findMatches: [],
    findMarks: [],
    findIndex: 0,
    findTimer: null,
    findUpdating: false,
    findCapped: false,
    minimapTimer: null,
    minimapFrame: null,
    minimapDrag: false,
    minimapLines: 0,
    minimapWrap: null,
    minimapCanvas: null,
    minimapView: null,
    minimapProbe: null,
    minimapMeasureCtx: null,
    minimapLineHeight: 2.05,
    minimapContentHeight: 0,
    columnSelecting: false,
    columnStart: null,
    bookmarks: {},
    bookmarkActive: [],
    bookmarkSaveTimers: Object.create(null),
    bookmarkSaveChain: Promise.resolve(),
    localSearchKey: '',
    localSearchLines: [],
    localSearchActive: false,
    sidebar: true,
    sidebarWidth: 320,
    tabs: [],
    active: '',
    tabMru: [],
    tabCycle: null,
    cache: new Map(),
    expanded: new Set(),
    selectedDir: '',
    treeRows: [],
    treeExpanded: null,
    treeWindowEl: null,
    treeWindowStart: -1,
    treeWindowEnd: -1,
    treeScrollRaf: 0,
    quickFiles: null,
    quickFiltered: [],
    quickIndex: 0,
    quickFilter: 'all',
    stateTimer: null,
    restoring: false,
    browseSeq: 0,
    pickerReady: null,
    editorVisible: false,
    modalCancel: null,
    modalNoAnim: false,
    openOrigin: null,
    openSeq: 0,
    paperToken: 0,
    paperGhost: null,
    paperAnim: null,
    editorAnim: null,
    cm: null,
    cm1: null,
    cm2: null,
    primaryPath: '',
    secondaryPath: '',
    activePane: 'left',
    editorSplit: false,
    rightPicker: false,
    view: 'source',
    livePreview: true,
    liveMarks: [],
    liveTimer: null,
    liveScrollTimer: null,
    liveBusy: false,
    focusMode: false,
    typewriterMode: false,
    focusTimer: null,
    indentGuides: false,
    bracketColor: false,
    layoutTimer: null,
    sideMode: 'files',
    outlineHeadingsOnly: false,
    fileFilterPaths: null,
    fileFilterAutoKey: '',
    filterExpanded: new Set(),
    fileFilterSeq: 0,
    fileFilterTimer: null,
    searchResults: [],
    searchAbort: null,
    searchSeq: 0,
    searchHasMore: false,
    searchQuery: '',
    searchHistory: [],
    searchHistoryTimer: null,
    lastRecordedSearch: '',
    searchHighlightQuery: '',
    searchMarks: [],
    refsResults: [],
    refsIndex: null,
    refsTimer: null,
    refsStatusTimer: null,
    refsAutoValue: '',
    refsLastToken: '',
    refsLoading: false,
    refsSeq: 0,
    refsHasMore: false,
    refsQuery: '',
    refsInputTimer: null,
    refPeekTimer: null,
    refPeekSeq: 0,
    refPeekToken: '',
    refPeekDismissed: '',
    refPeekCache: Object.create(null),
    completionCatalog: { tables: [], fields: [] },
    completionCatalogLoading: false,
    hintPaletteOpen: false,
    hintPalette: null,
    hintCandidateCache: null,
    dblinkLinks: [],
    dblinkOpening: false,
    sqlSnippets: [],
    favoritesOpening: false,
    occurrenceMarks: null,
    occurrenceKey: '',
    occurrenceTimer: null,
    weeklyOffset: 0,
    weeklyData: null,
    weeklyLoading: false,
    weeklySeq: 0,
    taskList: [],
    taskSelected: '',
    taskRunId: '',
    taskRun: null,
    taskPollTimer: null,
    taskRollbackTimer: null,
    taskRestoreTimer: null,
    taskBackupTimer: null,
    vssInfo: null,
    vssCred: null,
    hintCache: null,
    previewPath: '',
    previewSheets: [],
    autoTimer: null,
    previewTimer: null,
    outlineTimer: null,
    metaSig: '',
    countSig: '',
    countChars: 0,
    countLines: 0,
    mermaidToken: 0,
    mermaidTheme: '',
    mermaidCache: new Map(),
    columnKeyMode: false,
    columnKeyAnchor: null,
    columnKeyHead: null
  };

  var api = {
    request: function (method, path, body, extra) {
      var opts = {
        method: method,
        headers: { 'X-Token': state.token, 'Content-Type': 'application/json' }
      };
      if (body !== undefined) opts.body = JSON.stringify(body);
      if (extra && extra.signal) opts.signal = extra.signal;
      return fetch(path, opts).then(function (resp) {
        return resp.text().then(function (text) {
          var data = null;
          try { data = text ? JSON.parse(text) : null; } catch (err) { data = null; }
          if (!resp.ok) {
            var error = new Error((data && data.error) || ('HTTP ' + resp.status));
            error.status = resp.status;
            error.code = data && data.code;
            throw error;
          }
          return data || {};
        });
      });
    },
    get: function (path, extra) { return api.request('GET', path, undefined, extra); },
    put: function (path, body) { return api.request('PUT', path, body); },
    post: function (path, body) { return api.request('POST', path, body || {}); }
  };

  function withQuery(base, key, value) {
    return base + (base.indexOf('?') >= 0 ? '&' : '?') + key + '=' + encodeURIComponent(value);
  }

  /* ---------- CodeMirror setup ---------- */

  function sqlMime(dialect) {
    if (dialect === 'oracle') return 'text/x-plsql';
    if (dialect === 'gauss') return 'text/x-pgsql';
    return 'text/x-mysql'; // gbase 9.5 / mysql
  }

  function normalizeDialect(value) {
    var v = String(value || '').toLowerCase();
    if (v.indexOf('oracle') >= 0) return 'oracle';
    if (v.indexOf('gauss') >= 0 || v.indexOf('postgres') >= 0 || v === 'pg') return 'gauss';
    if (v.indexOf('mysql') >= 0 || v.indexOf('maria') >= 0) return 'mysql';
    if (v.indexOf('gbase') >= 0 || v === '8a') return 'gbase';
    return 'gbase';
  }

  function unquoteYaml(value) {
    var v = String(value == null ? '' : value).trim();
    if (v.length >= 2) {
      var first = v.charAt(0);
      var last = v.charAt(v.length - 1);
      if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
        v = v.slice(1, -1);
        if (first === '"') v = v.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      }
    }
    return v.trim();
  }

  function splitYamlList(value) {
    var body = String(value || '').trim();
    if (body.charAt(0) !== '[' || body.charAt(body.length - 1) !== ']') return [];
    body = body.slice(1, -1);
    var out = [];
    var buf = '';
    var quote = '';
    for (var i = 0; i < body.length; i++) {
      var ch = body.charAt(i);
      if (quote) {
        if (ch === '\\' && quote === '"' && i + 1 < body.length) {
          buf += ch + body.charAt(i + 1);
          i++;
        } else if (ch === quote) {
          quote = '';
          buf += ch;
        } else {
          buf += ch;
        }
      } else if (ch === '"' || ch === "'") {
        quote = ch;
        buf += ch;
      } else if (ch === ',') {
        out.push(unquoteYaml(buf));
        buf = '';
      } else {
        buf += ch;
      }
    }
    out.push(unquoteYaml(buf));
    return out.filter(function (item) { return !!item; });
  }

  function parseFrontMatter(text) {
    var m = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text || '');
    if (!m) return null;
    var meta = {};
    m[1].split(/\r?\n/).forEach(function (line) {
      if (!line.trim() || /^\s*#/.test(line)) return;
      var colon = line.indexOf(':');
      if (colon <= 0) return;
      var key = line.slice(0, colon).trim().toLowerCase();
      var value = line.slice(colon + 1).trim();
      if (!key || !value) return;
      if (value.charAt(0) !== '"' && value.charAt(0) !== "'") {
        value = value.replace(/\s+#.*$/, '').trim();
      }
      meta[key] = value.charAt(0) === '[' ? splitYamlList(value) : unquoteYaml(value);
    });
    return { raw: m[0], meta: meta };
  }

  function detectDialect(text) {
    var fm = parseFrontMatter(text);
    if (fm && fm.meta && fm.meta.dialect) return normalizeDialect(fm.meta.dialect);
    return 'gbase';
  }

  function fileExt(tab) {
    var name = (tab && tab.name) || '';
    var idx = name.lastIndexOf('.');
    return idx < 0 ? '' : name.slice(idx + 1).toLowerCase();
  }

  function registerFenceAliases() {
    if (!window.CodeMirror || !CodeMirror.modeInfo) return;
    var aliases = [
      ['sql-oracle', 'text/x-plsql'],
      ['sql-mysql', 'text/x-mysql'],
      ['sql-gbase', 'text/x-mysql'],
      ['sql-gauss', 'text/x-pgsql'],
      ['sql oracle', 'text/x-plsql'],
      ['sql mysql', 'text/x-mysql'],
      ['sql gbase', 'text/x-mysql'],
      ['sql gauss', 'text/x-pgsql'],
      ['oracle', 'text/x-plsql'],
      ['gbase', 'text/x-mysql'],
      ['gauss', 'text/x-pgsql']
    ];
    aliases.forEach(function (alias) {
      var exists = false;
      for (var i = 0; i < CodeMirror.modeInfo.length; i++) {
        if (CodeMirror.modeInfo[i].name === alias[0]) { exists = true; break; }
      }
      if (!exists) {
        CodeMirror.modeInfo.push({ name: alias[0], mime: alias[1], mode: 'sql', ext: [] });
      }
    });
  }

  function updateSqlAlias(dialect) {
    if (!window.CodeMirror || !CodeMirror.modeInfo) return;
    for (var i = 0; i < CodeMirror.modeInfo.length; i++) {
      var info = CodeMirror.modeInfo[i];
      if (String(info.name).toLowerCase() === 'sql') {
        info.mime = sqlMime(dialect);
        break;
      }
    }
  }

  function modeFor(tab) {
    var ext = fileExt(tab);
    if (ext === 'md' || ext === 'markdown') {
      updateSqlAlias(tab.dialect || 'gbase');
      return {
        name: 'markdown',
        highlightFormatting: true,
        fencedCodeBlockHighlighting: true,
        taskLists: true,
        strikethrough: true,
        xml: true
      };
    }
    if (ext === 'sql') return sqlMime(tab.dialect || 'gbase');
    if (ext === 'json') return { name: 'javascript', json: true };
    if (ext === 'js') return 'javascript';
    if (ext === 'yaml' || ext === 'yml') return 'yaml';
    return 'text/plain';
  }

  function initEditor() {
    registerFenceAliases();
    var host = document.getElementById('editor-host');
    if (!host || !window.CodeMirror) return;
    state.cm = CodeMirror(host, {
      value: '',
      mode: 'text/plain',
      lineNumbers: true,
      lineWrapping: true,
      indentUnit: 4,
      tabSize: 4,
      indentWithTabs: false,
      styleActiveLine: true,
      matchBrackets: true,
      autoCloseBrackets: true,
      foldGutter: true,
      gutters: ['tabularium-bookmarks', 'CodeMirror-linenumbers', 'CodeMirror-foldgutter'],
      readOnly: false,
      spellcheck: false,
      viewportMargin: 10,
      extraKeys: {
        'Ctrl-/': 'toggleComment',
        'Cmd-/': 'toggleComment',
        'Ctrl-Space': 'showTabulariumHints',
        'Ctrl-Tab': function () { cycleEditorTab(1); },
        'Shift-Ctrl-Tab': function () { cycleEditorTab(-1); },
        'Ctrl-PageDown': function () { cycleEditorTab(1); },
        'Ctrl-PageUp': function () { cycleEditorTab(-1); },
        'Alt-PageDown': function () { cycleEditorTab(1); },
        'Alt-PageUp': function () { cycleEditorTab(-1); },
        'Ctrl-Enter': function (cm) { insertLineBelow(cm); },
        'Shift-Ctrl-Enter': function (cm) { insertLineAbove(cm); },
        'Ctrl-F2': function () { toggleBookmarkAtCursor(); },
        'F2': function () { jumpBookmark(1); },
        'Shift-F2': function () { jumpBookmark(-1); },
        'Ctrl-F': function () { openFindBar(false); },
        'Ctrl-H': function () { openFindBar(true); },
        'F3': function () { if (state.findOpen) findNextMatch(1); else openFindBar(false); },
        'Shift-F3': function () { if (state.findOpen) findNextMatch(-1); else openFindBar(false); },
        'Esc': function () {
          if (state.findOpen) { closeFindBar(true); return; }
          return CodeMirror.Pass;
        },
        'Shift-Alt-Left': function () { extendColumnKeyboard(0, -1); },
        'Shift-Alt-Right': function () { extendColumnKeyboard(0, 1); },
        'Shift-Alt-Up': function () { extendColumnKeyboard(-1, 0); },
        'Shift-Alt-Down': function () { extendColumnKeyboard(1, 0); },
        'Ctrl-D': function (cm) { duplicateCurrentLines(cm); },
        'Ctrl-Alt-Down': function () { addCursorBelow(); },
        'Ctrl-Alt-Up': function () { addCursorAbove(); },
        'Shift-Ctrl-L': function () { selectAllOccurrences(); },
        'Ctrl-L': function (cm) { cm.execCommand('deleteLine'); },
        'Shift-Ctrl-K': function (cm) { cm.execCommand('deleteLine'); },
        'Shift-Ctrl-Up': function (cm) { moveCurrentLines(cm, -1); },
        'Shift-Ctrl-Down': function (cm) { moveCurrentLines(cm, 1); },
        'Tab': function (cm) {
          if (cm.somethingSelected()) cm.indentSelection('add');
          else cm.replaceSelection('    ', 'end');
        },
        'Shift-Tab': function (cm) { cm.indentSelection('subtract'); }
      }
    });
    initMinimap(host);
    initColumnSelection();
    initBookmarkChip();
    initBookmarkNumberClicks();
    initScrollSync();
    initFindBar();
    state.cm1 = state.cm;
    try {
      state.livePreview = localStorage.getItem('tabularium.livePreview') !== '0';
      state.focusMode = localStorage.getItem('tabularium.focusMode') === '1';
      state.typewriterMode = localStorage.getItem('tabularium.typewriterMode') === '1';
      state.indentGuides = localStorage.getItem('tabularium.indentGuides') === '1';
      state.bracketColor = localStorage.getItem('tabularium.bracketColor') === '1';
      state.outlineHeadingsOnly = localStorage.getItem('tabularium.outlineHeadingsOnly') === '1';
    } catch (err) { /* ignore */ }
    CodeMirror.commands.showTabulariumHints = function (cm) {
      showHints(cm);
    };
    state.cm.on('gutterClick', onBookmarkGutterClick);
    state.cm.on('mousedown', function () { focusPane('left'); });
    state.cm.on('focus', function () { focusPane('left'); });
    state.cm.on('change', onBookmarkEditorChange);
    state.cm.on('change', onEditorChange);
    state.cm.on('cursorActivity', updateCursor);
    state.cm.on('cursorActivity', scheduleOccurrenceHighlight);
    state.cm.on('change', function () {
      clearOccurrenceMarks();
      scheduleOccurrenceHighlight();
    });
    state.cm.on('cursorActivity', scheduleLivePreview);
    state.cm.on('change', scheduleLivePreview);
    state.cm.on('scroll', scheduleLivePreviewOnScroll);
    state.cm.on('change', scheduleLayoutMarks);
    state.cm.on('scroll', scheduleLayoutMarks);
    state.cm.on('cursorActivity', function () {
      if (state.focusMode) applyFocusMode();
      if (state.typewriterMode) centerCursorLine();
    });
    state.cm.on('scroll', function () {
      if (state.focusMode) scheduleFocusMode();
    });
    state.cm.on('blur', function () {
      clearTimeout(state.refPeekTimer);
      setTimeout(function () {
        var panel = $('#ref-peek');
        if (!panel || panel.classList.contains('hidden')) return;
        if (!panel.matches(':hover')) hideRefPeek();
      }, 240);
    });
    state.cm.setValue('');
    state.cm.clearHistory();
  }

  function initMinimap(host) {
    var wrap = document.createElement('div');
    wrap.className = 'cm-minimap-wrap';
    var canvas = document.createElement('canvas');
    canvas.className = 'cm-minimap';
    var view = document.createElement('div');
    view.className = 'cm-minimap-view';
    wrap.appendChild(canvas);
    wrap.appendChild(view);
    host.appendChild(wrap);
    state.minimapWrap = wrap;
    state.minimapCanvas = canvas;
    state.minimapView = view;
    state.cm.on('scroll', scheduleMinimapViewport);
    state.cm.on('change', scheduleMinimapRender);
    window.addEventListener('resize', scheduleMinimapRender);
    canvas.addEventListener('mousedown', function (ev) {
      state.minimapDrag = true;
      ev.preventDefault();
      scrollFromMinimap(ev);
      document.addEventListener('mousemove', minimapDragMove);
      document.addEventListener('mouseup', minimapDragEnd);
    });
    canvas.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      var info = state.cm.getScrollInfo();
      state.cm.scrollTo(null, info.top + ev.deltaY);
    }, { passive: false });
  }

  function minimapDragMove(ev) {
    if (state.minimapDrag) scrollFromMinimap(ev);
  }

  function minimapDragEnd() {
    state.minimapDrag = false;
    document.removeEventListener('mousemove', minimapDragMove);
    document.removeEventListener('mouseup', minimapDragEnd);
  }

  function scrollFromMinimap(ev) {
    if (!state.cm || !state.minimapWrap) return;
    var rect = state.minimapWrap.getBoundingClientRect();
    if (!rect.height) return;
    var ratio = Math.max(0, Math.min(1, (ev.clientY - rect.top) / Math.max(1, state.minimapContentHeight || rect.height)));
    var info = state.cm.getScrollInfo();
    var top = ratio * info.height - info.clientHeight / 2;
    state.cm.scrollTo(null, Math.max(0, Math.min(info.height - info.clientHeight, top)));
    scheduleMinimapViewport();
  }

  function applyMinimap() {
    var btn = $('#minimap-btn');
    var host = $('#editor-host');
    if (host) host.classList.toggle('has-minimap', !!state.minimap);
    if (btn) {
      btn.classList.toggle('active', !!state.minimap);
      btn.title = state.minimap ? '关闭缩略图' : '打开缩略图';
    }
    if (state.minimap) {
      scheduleMinimapRender();
    } else {
      clearTimeout(state.minimapTimer);
      state.minimapTimer = null;
    }
    if (state.cm) setTimeout(function () { state.cm.refresh(); }, 0);
  }

  function toggleMinimap() {
    state.minimap = !state.minimap;
    applyMinimap();
    saveStateSoon();
  }

  function scheduleMinimapRender() {
    clearTimeout(state.minimapTimer);
    var active = activeTab();
    if (!state.minimap || !state.cm || !active || isOfficePath(active.path)) return;
    state.minimapTimer = setTimeout(renderMinimap, 260);
  }

  function minimapColor(name, fallback) {
    var value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return value || fallback;
  }

  var MINIMAP_DARK = {
    bg: '#242320',
    text: '#d9d4cb', comment: '#8a8479', keyword: '#e08a6a', heading: '#eee7da',
    formatting: '#6a645b', string: '#9ccf9f', number: '#e0b06a', atom: '#e0b06a',
    variable: '#8fb7d8', def: '#c9a3e0', builtin: '#c9a3e0', operator: '#d6b184',
    meta: '#a8a094', link: '#e3a06c', url: '#8a8479', quote: '#8a8479',
    hr: '#4c4741', attribute: '#e0b06a', search: '#e3a06c', local: '#e3a06c',
    localCurrent: '#e08a6a', code: '#e08a6a', list: '#e0b06a'
  };

  var MINIMAP_LIGHT = {
    bg: '#ffffff',
    text: '#2c2a27', comment: '#9a9286', keyword: '#b0533c', heading: '#3a352f',
    formatting: '#b9b1a5', string: '#4f7d57', number: '#9a6b2f', atom: '#8a6a2f',
    variable: '#4a6f8a', def: '#7a5a9e', builtin: '#7a5a9e', operator: '#8a6a2f',
    meta: '#8a7a6a', link: '#a95d2a', url: '#8c857b', quote: '#8c857b',
    hr: '#c9c0b4', attribute: '#9a6b2f', search: '#c4763c', local: '#e8b53f',
    localCurrent: '#c4763c', code: '#b0533c', list: '#9a6b2f'
  };

  function minimapEditorColor(name) {
    var probe = state.minimapProbe;
    if (!probe) {
      probe = document.createElement('div');
      probe.className = 'cm-s-default';
      probe.style.cssText = 'position:absolute;left:-10000px;top:-10000px;visibility:hidden;pointer-events:none;white-space:nowrap;';
      ['keyword', 'atom', 'number', 'string', 'string-2', 'comment', 'variable-2', 'def', 'builtin',
        'operator', 'header', 'formatting', 'link', 'url', 'quote', 'meta', 'tag', 'attribute', 'hr'].forEach(function (cls) {
        var span = document.createElement('span');
        span.className = 'cm-' + cls;
        span.textContent = 'M';
        probe.appendChild(span);
      });
      document.body.appendChild(probe);
      state.minimapProbe = probe;
    }
    var el = probe.querySelector('.cm-' + name);
    return el ? getComputedStyle(el).color : '';
  }

  function minimapTokenColor(type, colors) {
    var value = String(type || '');
    if (value.indexOf('formatting') >= 0) return colors.formatting;
    if (value.indexOf('header') >= 0) return colors.heading;
    if (value.indexOf('keyword') >= 0 || value.indexOf('tag') >= 0) return colors.keyword;
    if (value.indexOf('string') >= 0) return colors.string;
    if (value.indexOf('comment') >= 0) return colors.comment;
    if (value.indexOf('number') >= 0) return colors.number;
    if (value.indexOf('atom') >= 0) return colors.atom;
    if (value.indexOf('variable') >= 0) return colors.variable;
    if (value.indexOf('def') >= 0) return colors.def;
    if (value.indexOf('builtin') >= 0) return colors.builtin;
    if (value.indexOf('operator') >= 0) return colors.operator;
    if (value.indexOf('link') >= 0) return colors.link;
    if (value.indexOf('url') >= 0) return colors.url;
    if (value.indexOf('quote') >= 0) return colors.quote;
    if (value.indexOf('hr') >= 0) return colors.hr;
    if (value.indexOf('attribute') >= 0) return colors.attribute;
    if (value.indexOf('meta') >= 0) return colors.meta;
    return colors.text;
  }

  function minimapTextUnits(text) {
    var units = 0;
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      if (code === 9) {
        units += 4 - (units % 4);
      } else if ((code >= 0x1100 && code <= 0x115f) || (code >= 0x2e80 && code <= 0xa4cf) ||
                 (code >= 0xac00 && code <= 0xd7a3) || (code >= 0xf900 && code <= 0xfaff) ||
                 (code >= 0xfe10 && code <= 0xfe19) || (code >= 0xfe30 && code <= 0xfe6f) ||
                 (code >= 0xff00 && code <= 0xff60) || (code >= 0xffe0 && code <= 0xffe6)) {
        units += 2;
      } else {
        units += 1;
      }
    }
    return units;
  }


  function minimapLineStyle(line, colors) {
    var text = line.trim();
    if (!text) return null;
    if (/^#{1,6}\s/.test(text)) return { color: colors.heading, width: 0.96, priority: 5 };
    if (/^(```|~~~)/.test(text)) return { color: colors.code, width: 0.84, priority: 4 };
    if (/^(--|\/\/|#)/.test(text)) return { color: colors.comment, width: 0.46, priority: 1 };
    if (/^(SELECT|FROM|WHERE|JOIN|LEFT|RIGHT|GROUP|ORDER|INSERT|UPDATE|DELETE|CREATE|WITH)\b/i.test(text)) {
      return { color: colors.code, width: 0.82, priority: 4 };
    }
    if (/'[^']*'|"[^"]*"/.test(text)) return { color: colors.string, width: 0.66, priority: 3 };
    if (/\b\d+(?:\.\d+)?\b/.test(text)) return { color: colors.number, width: 0.56, priority: 2 };
    if (/^[-*+]\s/.test(text) || /^\d+\.\s/.test(text)) return { color: colors.list, width: 0.58, priority: 2 };
    return { color: colors.text, width: 0.44, priority: 1 };
  }

  function currentLocalSearch() {
    if (state.findOpen && state.findQuery && state.findRegex) {
      return {
        query: new RegExp(state.findRegex.source, state.findRegex.flags),
        text: state.findQuery
      };
    }
    var stateObj = state.cm && state.cm.state && state.cm.state.search;
    if (!stateObj || !stateObj.query) return null;
    return { query: stateObj.query, text: stateObj.queryText || '' };
  }

  function collectLocalSearchLines() {
    var local = currentLocalSearch();
    if (!local || local.text === '') {
      state.localSearchKey = '';
      state.localSearchLines = [];
      state.localSearchActive = false;
      return [];
    }
    var generation = state.cm ? state.cm.changeGeneration() : 0;
    var key = local.text + '\u0001' + generation + '\u0001' + String(local.query);
    if (key === state.localSearchKey) return state.localSearchLines;
    var lines = [];
    try {
      var cursor = state.cm.getSearchCursor(local.query, CodeMirror.Pos(0, 0));
      while (cursor.findNext()) {
        lines.push(cursor.from().line);
        if (lines.length >= 5000) break;
      }
    } catch (err) {
      lines = [];
    }
    state.localSearchKey = key;
    state.localSearchLines = lines;
    state.localSearchActive = true;
    return lines;
  }

  function syncLocalSearchState() {
    var local = currentLocalSearch();
    if (local && local.text !== '' && !state.localSearchActive) {
      clearSearchHighlights();
    }
    if (!local) {
      state.localSearchActive = false;
      state.localSearchKey = '';
      state.localSearchLines = [];
    }
  }

  // Shared by the editor CodeMirror minimap and the reader Markdown minimap.
  // Keeping geometry, palette, text drawing and viewport placement here makes
  // the two panes look and behave the same instead of drifting apart.
  function minimapPrepareSurface(wrap, canvas) {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var width = Math.round(120 / dpr);
    var height = Math.max(80, Math.floor(wrap.clientHeight));
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    wrap.style.width = width + 'px';
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    var colors = resolvedTheme() === 'dark' ? MINIMAP_DARK : MINIMAP_LIGHT;
    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, width, height);
    return { ctx: ctx, dpr: dpr, width: width, height: height, colors: colors };
  }

  function minimapDrawTokenLine(ctx, tokens, y, width, maxWidth, colorFor, measuredLineWidth) {
    if (!tokens || !tokens.length) return;
    var full = '';
    for (var i = 0; i < tokens.length; i++) full += String(tokens[i].text || '');
    if (!full.trim()) return;
    var lineWidth = measuredLineWidth == null ? ctx.measureText(full).width : measuredLineWidth;
    var target = Math.min(width, width * lineWidth / Math.max(1, maxWidth));
    if (target <= 0) return;
    var naturalTotal = 0;
    for (var n = 0; n < tokens.length; n++) naturalTotal += ctx.measureText(String(tokens[n].text || '')).width;
    if (naturalTotal <= 0) return;
    var scale = target / naturalTotal;
    var x = 0;
    for (var t = 0; t < tokens.length; t++) {
      var token = tokens[t], text = String(token.text || '');
      if (!text) continue;
      var advance = ctx.measureText(text).width * scale;
      if (text.trim()) {
        var natural = ctx.measureText(text).width;
        if (natural > 0 && advance > 0) {
          ctx.save();
          ctx.translate(x, y);
          ctx.scale(advance / natural, 1);
          ctx.fillStyle = colorFor(token) || ctx.fillStyle;
          ctx.globalAlpha = token.alpha == null ? (token.type ? 1 : 0.72) : token.alpha;
          ctx.fillText(text, 0, 0);
          ctx.restore();
        }
      }
      x += advance;
      if (x >= width) break;
    }
  }

  function minimapPlaceViewport(view, height, contentHeight, totalLines, lineHeight, first, last) {
    height = Math.max(1, height);
    contentHeight = Math.min(height, contentHeight || height);
    totalLines = Math.max(1, totalLines || 1);
    lineHeight = lineHeight || 2.05;
    first = Math.max(0, Math.min(totalLines - 1, first));
    last = Math.max(first, Math.min(totalLines - 1, last));
    var top = first * lineHeight;
    var viewHeight = Math.min(contentHeight, Math.max(8, (last - first + 1) * lineHeight));
    if (top + viewHeight > contentHeight) top = Math.max(0, contentHeight - viewHeight);
    view.style.top = top + 'px';
    view.style.height = viewHeight + 'px';
  }

  function renderMinimap() {
    state.minimapTimer = null;
    if (state.editorSplit) return;
    var active = activeTab();
    if (!state.minimap || !state.cm || !state.editorVisible || state.previewPath) return;
    if (!active || isOfficePath(active.path)) return;
    syncLocalSearchState();
    var wrap = state.minimapWrap;
    var canvas = state.minimapCanvas;
    if (!wrap || !canvas) return;
    var surface = minimapPrepareSurface(wrap, canvas);
    if (!surface) return;
    var dpr = surface.dpr, width = surface.width, height = surface.height;
    var ctx = surface.ctx, colors = surface.colors;
    var host = document.getElementById('editor-host');
    if (host) host.style.setProperty('--mini-w', width + 'px');
    var editorEl = state.cm.getWrapperElement();
    var linesEl = state.cm.getScrollerElement().querySelector('.CodeMirror-lines');
    var editorCss = getComputedStyle(editorEl);
    var editorFont = editorCss.fontWeight + ' ' + editorCss.fontSize + ' ' + editorCss.fontFamily;
    var editorTextWidth = Math.max(160, linesEl ? linesEl.clientWidth : state.cm.getScrollerElement().clientWidth);
    if (!state.minimapMeasureCtx) {
      state.minimapMeasureCtx = document.createElement('canvas').getContext('2d');
    }
    state.minimapMeasureCtx.font = editorFont;
    var total = state.cm.lineCount();
    state.minimapLines = total;
    if (!total) {
      updateMinimapViewport();
      return;
    }
    // VS Code geometry: 120 device px wide (96 CSS at DPR 1.25), 2 device px
    // per row. For mixed Chinese/SQL text, VS Code's fixed 1/2 px column grid
    // does not match the editor's glyph widths, so the horizontal length is
    // computed from the real editor line width instead.
    var lineHeight = 2 / dpr;
    var fontPx = 2 / dpr;
    var rows = Math.max(1, Math.floor(height / lineHeight));
    var sampled = total > rows;
    var contentHeight = sampled ? height : total * lineHeight;
    state.minimapLineHeight = contentHeight / total;
    state.minimapContentHeight = contentHeight;
    ctx.font = '400 ' + fontPx + 'px "Cascadia Mono", Consolas, "Microsoft YaHei", monospace';
    ctx.textBaseline = 'top';
    var drawMiniLine = function (lineNo, y) {
      var line = state.cm.getLine(lineNo);
      if (!line || !line.trim()) return;
      var tokens = state.cm.getLineTokens ? state.cm.getLineTokens(lineNo) : [];
      if (!tokens.length) tokens = [{ string: line, type: null }];
      var lineWidth = state.minimapMeasureCtx.measureText(line).width;
      var miniTokens = tokens.map(function (token) { return { text: String(token.string || ''), type: token.type }; });
      minimapDrawTokenLine(ctx, miniTokens, y, width, editorTextWidth,
        function (token) { return minimapTokenColor(token.type, colors); }, lineWidth);
    };
    if (sampled) {
      var ratio = total / rows;
      for (var row = 0; row < rows; row++) {
        var lineNo = row === 0 ? 0 :
          (row === rows - 1 ? total - 1 : Math.round(row * ratio + ratio / 2));
        drawMiniLine(lineNo, row * lineHeight);
      }
    } else {
      for (var i = 0; i < total; i++) drawMiniLine(i, i * lineHeight);
    }
    ctx.globalAlpha = 1;
    var localLines = collectLocalSearchLines();
    if (localLines.length) {
      var seenLocal = Object.create(null);
      var contentHeight = state.minimapContentHeight || height;
      ctx.fillStyle = colors.local;
      ctx.globalAlpha = .95;
      localLines.forEach(function (lineNo) {
        var key = String(lineNo);
        if (seenLocal[key]) return;
        seenLocal[key] = true;
        var y = Math.max(0, Math.min(contentHeight - 2, lineNo * state.minimapLineHeight));
        ctx.fillRect(0, y, width, 2);
      });
      var cursorLine = state.cm.getCursor().line;
      var currentY = Math.max(0, Math.min(contentHeight - 3, cursorLine * state.minimapLineHeight));
      ctx.fillStyle = colors.localCurrent;
      ctx.fillRect(0, currentY, width, 3);
      ctx.globalAlpha = 1;
    } else if (!state.localSearchActive && state.searchHighlightQuery) {
      var hits = state.searchResults || [];
      if (hits.length) {
        ctx.fillStyle = colors.search;
        ctx.globalAlpha = .95;
        var seenHits = Object.create(null);
        var hitHeight = state.minimapContentHeight || height;
        hits.forEach(function (item) {
          if (item.path !== state.active || !item.line) return;
          var key = String(item.line);
          if (seenHits[key]) return;
          seenHits[key] = true;
          var y = Math.max(0, Math.min(hitHeight - 1, (item.line - 1) * state.minimapLineHeight));
          ctx.fillRect(0, y, width, 2);
        });
        ctx.globalAlpha = 1;
      }
    }
    updateMinimapViewport();
  }

  function scheduleMinimapViewport() {
    if (!state.minimap || state.minimapFrame) return;
    state.minimapFrame = requestAnimationFrame(function () {
      state.minimapFrame = null;
      updateMinimapViewport();
    });
  }

  function updateMinimapViewport() {
    if (!state.minimap || !state.cm || !state.minimapView || !state.minimapWrap) return;
    var info = state.cm.getScrollInfo();
    var height = Math.max(1, state.minimapWrap.clientHeight);
    var contentHeight = Math.min(height, state.minimapContentHeight || height);
    var totalLines = Math.max(1, state.cm.lineCount());
    var lineHeight = state.minimapLineHeight || 2.05;
    // Map the viewport by the lines that are actually visible, not by the
    // scroller ratio. Short documents have unused minimap space below their
    // text, so a ratio-based box could leave a visible middle line outside.
    var first = state.cm.lineAtHeight(Math.max(0, info.top), 'local');
    var last = state.cm.lineAtHeight(info.top + info.clientHeight, 'local');
    first = Math.max(0, Math.min(totalLines - 1, first));
    last = Math.max(first, Math.min(totalLines - 1, last));
    minimapPlaceViewport(state.minimapView, height, contentHeight, totalLines, lineHeight, first, last);
  }

  function applyColumnSelectionRanges(start, current) {
    if (!state.cm) return;
    var first = Math.min(start.line, current.line);
    var last = Math.max(start.line, current.line);
    var fromCh = Math.min(start.ch, current.ch);
    var toCh = Math.max(start.ch, current.ch);
    var ranges = [];
    for (var line = first; line <= last; line++) {
      var length = state.cm.getLine(line).length;
      ranges.push({
        anchor: CodeMirror.Pos(line, Math.min(fromCh, length)),
        head: CodeMirror.Pos(line, Math.min(toCh, length))
      });
    }
    if (ranges.length) state.cm.setSelections(ranges, 0);
  }

  function beginColumnSelection(ev) {
    if (!state.cm || ev.button !== 0 || !ev.altKey) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    endColumnKeyboard(false);
    state.columnSelecting = true;
    state.columnStart = state.cm.coordsChar({ left: ev.clientX, top: ev.clientY }, 'window');
    state.cm.focus();
    state.cm.setSelection(state.columnStart, state.columnStart);
    document.addEventListener('mousemove', moveColumnSelection, true);
    document.addEventListener('mouseup', endColumnSelection, true);
  }

  function moveColumnSelection(ev) {
    if (!state.columnSelecting || !state.cm || !state.columnStart) return;
    ev.preventDefault();
    var current = state.cm.coordsChar({ left: ev.clientX, top: ev.clientY }, 'window');
    applyColumnSelectionRanges(state.columnStart, current);
  }

  function endColumnSelection() {
    if (!state.columnSelecting) return;
    state.columnSelecting = false;
    state.columnStart = null;
    document.removeEventListener('mousemove', moveColumnSelection, true);
    document.removeEventListener('mouseup', endColumnSelection, true);
    if (state.cm) state.cm.focus();
  }

  function extendColumnKeyboard(lineDelta, chDelta) {
    var cm = state.cm;
    if (!cm) return;
    if (!state.columnKeyMode) {
      var cursor = cm.getCursor();
      state.columnKeyAnchor = { line: cursor.line, ch: cursor.ch };
      state.columnKeyHead = { line: cursor.line, ch: cursor.ch };
      state.columnKeyMode = true;
    }
    var head = state.columnKeyHead;
    var line = Math.max(0, Math.min(cm.lineCount() - 1, head.line + lineDelta));
    var ch = lineDelta ? head.ch : head.ch + chDelta;
    ch = Math.max(0, Math.min(cm.getLine(line).length, ch));
    state.columnKeyHead = { line: line, ch: ch };
    applyColumnSelectionRanges(state.columnKeyAnchor, state.columnKeyHead);
    cm.focus();
  }

  function endColumnKeyboard(restore) {
    if (!state.columnKeyMode) return;
    state.columnKeyMode = false;
    if (restore && state.columnKeyAnchor && state.cm) {
      state.cm.setCursor(state.columnKeyAnchor);
    }
    state.columnKeyAnchor = null;
    state.columnKeyHead = null;
  }

  function initColumnSelection() {
    if (!state.cm) return;
    var wrapper = state.cm.getWrapperElement();
    wrapper.addEventListener('mousedown', beginColumnSelection, true);
    wrapper.addEventListener('mousedown', function (ev) {
      if (!ev.altKey) endColumnKeyboard(false);
    }, true);
    wrapper.addEventListener('keydown', function (ev) {
      if (!state.columnKeyMode) return;
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        endColumnKeyboard(true);
        return;
      }
      if (/^Arrow/.test(ev.key) && !(ev.altKey && ev.shiftKey)) {
        endColumnKeyboard(false);
      }
    }, true);
  }

  /* ---------- daily line editing ---------- */

  function lineRangeForSelection(cm, range) {
    var start = range.from().line;
    var end = range.to().line;
    if (range.to().ch === 0 && end > start) end--;
    return { start: start, end: end };
  }

  function duplicateCurrentLines(cm) {
    var ranges = cm.listSelections();
    if (!ranges.length) return;
    if (ranges.length > 1) {
      toast('列选择下暂不支持复制整行，先按 Esc 退出列选', 'error');
      return;
    }
    var range = ranges[0];
    var span = lineRangeForSelection(cm, range);
    var lines = [];
    for (var line = span.start; line <= span.end; line++) lines.push(cm.getLine(line));
    var insertAt = { line: span.end, ch: cm.getLine(span.end).length };
    cm.replaceRange('\n' + lines.join('\n'), insertAt, insertAt, '+duplicate');
    var offset = span.end - span.start + 1;
    if (cm.somethingSelected()) {
      cm.setSelection(
        { line: range.anchor.line + offset, ch: range.anchor.ch },
        { line: range.head.line + offset, ch: range.head.ch }
      );
    } else {
      cm.setCursor({ line: range.head.line + offset, ch: range.head.ch });
    }
    cm.scrollIntoView(cm.getCursor(), 80);
    cm.focus();
  }

  function moveCurrentLines(cm, direction) {
    var ranges = cm.listSelections();
    if (!ranges.length) return;
    if (ranges.length > 1) {
      toast('列选择下暂不支持整行移动，先按 Esc 退出列选', 'error');
      return;
    }
    var range = ranges[0];
    var span = lineRangeForSelection(cm, range);
    var lines = [];
    for (var line = span.start; line <= span.end; line++) lines.push(cm.getLine(line));
    if (direction < 0) {
      if (span.start === 0) return;
      var previous = cm.getLine(span.start - 1);
      cm.replaceRange(
        lines.join('\n') + '\n' + previous,
        { line: span.start - 1, ch: 0 },
        { line: span.end, ch: cm.getLine(span.end).length },
        '+move-line'
      );
      cm.setSelection(
        { line: range.anchor.line - 1, ch: range.anchor.ch },
        { line: range.head.line - 1, ch: range.head.ch }
      );
    } else {
      if (span.end >= cm.lastLine()) return;
      var next = cm.getLine(span.end + 1);
      cm.replaceRange(
        next + '\n' + lines.join('\n'),
        { line: span.start, ch: 0 },
        { line: span.end + 1, ch: next.length },
        '+move-line'
      );
      cm.setSelection(
        { line: range.anchor.line + 1, ch: range.anchor.ch },
        { line: range.head.line + 1, ch: range.head.ch }
      );
    }
    cm.scrollIntoView(cm.getCursor(), 80);
    cm.focus();
  }

  /* ---------- line bookmarks ---------- */

  var BOOKMARK_GUTTER = 'tabularium-bookmarks';

  function setBookmarkLines(path, lines) {
    lines = (lines || []).slice().sort(function (a, b) { return a - b; });
    var unique = [];
    lines.forEach(function (line) {
      if (line >= 0 && unique.indexOf(line) < 0) unique.push(line);
    });
    if (unique.length) state.bookmarks[path] = unique;
    else delete state.bookmarks[path];
    state.bookmarkActive = unique;
    refreshBookmarkGutter();
    updateBookmarkChip();
  }

  function loadBookmarksFor(path) {
    var lines = (state.bookmarks[path] || []).slice();
    if (state.cm) {
      var max = state.cm.lineCount() - 1;
      lines = lines.filter(function (line) { return line >= 0 && line <= max; });
    }
    setBookmarkLines(path, lines);
  }

  function refreshBookmarkGutter() {
    if (!state.cm) return;
    state.cm.clearGutter(BOOKMARK_GUTTER);
    var count = state.cm.lineCount();
    state.bookmarkActive.forEach(function (line) {
      if (line < 0 || line >= count) return;
      var dot = document.createElement('span');
      dot.className = 'cm-bookmark-dot';
      dot.style.top = Math.round(state.cm.defaultTextHeight() / 2) + 'px';
      dot.title = '第 ' + (line + 1) + ' 行书签（点击取消，F2 跳下一个）';
      state.cm.setGutterMarker(line, BOOKMARK_GUTTER, dot);
    });
  }

  function updateBookmarkChip() {
    var chip = $('#bookmark-chip');
    if (!chip) return;
    if (!activeTab() || state.previewPath) {
      chip.classList.add('hidden');
      return;
    }
    var total = state.bookmarkActive.length;
    chip.classList.remove('hidden');
    chip.classList.toggle('has-marks', total > 0);
    chip.textContent = total ? '书签 ' + total : '书签';
    chip.title = total
      ? '本文件有 ' + total + ' 个书签；点击跳到下一个（F2；Shift+F2 上一个）'
      : '本文件还没有书签；点击行号（或左侧圆点），按 Ctrl+F2 也可以给当前行打点';
  }

  function saveBookmarksNow(path) {
    if (!path || !state.workspace) return;
    clearTimeout(state.bookmarkSaveTimers[path]);
    delete state.bookmarkSaveTimers[path];
    var lines = (state.bookmarks[path] || []).slice();
    var workspace = state.workspace;
    state.bookmarkSaveChain = state.bookmarkSaveChain.then(function () {
      return api.post('/api/bookmarks', { workspace: workspace, path: path, lines: lines });
    }).catch(function () { /* local state stays usable */ });
  }

  function saveBookmarksSoon(path) {
    if (!path || !state.workspace) return;
    if (state.bookmarkSaveTimers[path]) clearTimeout(state.bookmarkSaveTimers[path]);
    var workspace = state.workspace;
    state.bookmarkSaveTimers[path] = setTimeout(function () {
      delete state.bookmarkSaveTimers[path];
      if (state.workspace !== workspace) return;
      saveBookmarksNow(path);
    }, 450);
  }

  function toggleBookmarkLine(line) {
    var tab = activeTab();
    if (!tab || !state.cm || line < 0 || line >= state.cm.lineCount()) return;
    var lines = state.bookmarkActive.slice();
    var index = lines.indexOf(line);
    if (index >= 0) lines.splice(index, 1);
    else lines.push(line);
    setBookmarkLines(tab.path, lines);
    saveBookmarksNow(tab.path);
  }

  function toggleBookmarkAtCursor() {
    if (!state.cm || !activeTab()) return;
    toggleBookmarkLine(state.cm.getCursor().line);
  }

  function jumpBookmark(direction) {
    if (!state.cm || !activeTab()) return;
    var lines = state.bookmarkActive;
    if (!lines.length) {
      toast('本文件还没有书签：点行号（或左侧圆点），或按 Ctrl+F2 给当前行打点', 'ok');
      return;
    }
    var current = state.cm.getCursor().line;
    var target = null;
    if (direction < 0) {
      for (var i = lines.length - 1; i >= 0; i--) {
        if (lines[i] < current) { target = lines[i]; break; }
      }
      if (target === null) target = lines[lines.length - 1];
    } else {
      for (var j = 0; j < lines.length; j++) {
        if (lines[j] > current) { target = lines[j]; break; }
      }
      if (target === null) target = lines[0];
    }
    state.cm.setCursor({ line: target, ch: 0 });
    state.cm.scrollIntoView({ line: target, ch: 0 }, 80);
    state.cm.focus();
    updateBookmarkChip();
  }

  function clearBookmarksForActive() {
    var tab = activeTab();
    if (!tab || !state.cm) return;
    var total = state.bookmarkActive.length;
    if (!total) return;
    setBookmarkLines(tab.path, []);
    saveBookmarksNow(tab.path);
    toast('已清除本文件的 ' + total + ' 个书签', 'ok');
  }

  function onBookmarkGutterClick(cm, line, gutter, event) {
    if (gutter !== BOOKMARK_GUTTER && gutter !== 'CodeMirror-linenumbers') return;
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    toggleBookmarkLine(line);
  }

  function onBookmarkEditorChange(cm, change) {
    var tab = activeTab();
    if (!tab || tab.loading || !state.bookmarkActive.length || !change) return;
    if (cm && cm.__tabPath && cm.__tabPath !== tab.path) return;
    if (change.origin === 'setValue') return;
    var from = change.from.line;
    var to = change.to.line;
    var removed = change.removed ? change.removed.length : (to - from + 1);
    var inserted = change.text ? change.text.length : 1;
    var delta = inserted - removed;
    var next = [];
    state.bookmarkActive.forEach(function (line) {
      var moved;
      if (line < from) moved = line;
      else if (line > to) moved = line + delta;
      else if (from === to && line === from && change.from.ch === 0 && removed === 1 && inserted > 1) moved = line + inserted - 1;
      else moved = from;
      moved = Math.max(0, Math.min(cm.lineCount() - 1, moved));
      if (next.indexOf(moved) < 0) next.push(moved);
    });
    next.sort(function (a, b) { return a - b; });
    if (next.join(',') === state.bookmarkActive.join(',')) return;
    setBookmarkLines(tab.path, next);
    saveBookmarksSoon(tab.path);
  }

  function initBookmarkChip() {
    var chip = $('#bookmark-chip');
    if (!chip) return;
    chip.addEventListener('click', function () {
      if (state.bookmarkActive.length) jumpBookmark(1);
      else if (state.cm && activeTab()) {
        toggleBookmarkAtCursor();
        state.cm.focus();
      } else toast('先打开一个文件再打点', 'ok');
    });
  }

  function initBookmarkNumberClicks() {
    if (!state.cm) return;
    state.cm.getWrapperElement().addEventListener('mousedown', function (ev) {
      if (ev.button !== 0 || ev.altKey) return;
      var target = ev.target;
      var numberEl = target && target.closest ? target.closest('.CodeMirror-linenumber') : null;
      if (!numberEl) return;
      var lineNumber = parseInt(String(numberEl.textContent || '').trim(), 10);
      if (!lineNumber) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      toggleBookmarkLine(lineNumber - 1);
    }, true);
  }

  function fileIdentifierCache(cm) {
    var generation = cm.changeGeneration();
    if (state.hintCache && state.hintCache.path === state.active &&
        state.hintCache.generation === generation) return state.hintCache.words;
    var text = cm.getValue();
    if (text.length > 800 * 1024) text = text.slice(0, 800 * 1024);
    var words = [];
    var seen = Object.create(null);
    var re = /[A-Za-z_][A-Za-z0-9_$#]*/g;
    var m;
    while ((m = re.exec(text))) {
      var word = m[0];
      if (word.length < 2) continue;
      var key = word.toLowerCase();
      if (seen[key]) continue;
      seen[key] = true;
      words.push(word);
      if (words.length >= 3000) break;
    }
    state.hintCache = { path: state.active, generation: generation, words: words };
    return words;
  }

  function loadCompletionCatalog() {
    if (!state.workspace || state.completionCatalogLoading) return;
    state.completionCatalogLoading = true;
    api.get('/api/completions').then(function (data) {
      state.completionCatalogLoading = false;
      state.completionCatalog = {
        tables: data.tables || [],
        fields: data.fields || []
      };
      state.hintCandidateCache = null;
      if (state.hintPaletteOpen && state.hintPalette) {
        state.hintPalette.candidates = buildHintCandidates(state.hintPalette.cm);
        renderHintPalette(false);
      }
      if (data.state === 'indexing' || data.state === 'refreshing') {
        setTimeout(loadCompletionCatalog, 1200);
      }
    }).catch(function () {
      state.completionCatalogLoading = false;
    });
  }

  var HINT_GROUPS = [
    { key: 'syntax', label: 'SQL 语法', cap: 28 },
    { key: 'local', label: '本地标识符', cap: 20 },
    { key: 'table', label: '表名', cap: 12 },
    { key: 'field', label: '字段', cap: 8 }
  ];

  function hintQueryTokens(value) {
    return String(value || '').toLowerCase().split(/[\s\-_./\\]+/).filter(Boolean);
  }

  function hintTokenScore(text, token) {
    if (!token) return 0;
    var source = String(text || '').toLowerCase();
    var first = source.indexOf(token);
    if (first >= 0) {
      var boundary = first === 0 || !/[a-z0-9]/.test(source.charAt(first - 1));
      return 260 + (first === 0 ? 60 : 0) + (boundary ? 20 : 0) + Math.min(40, token.length * 4);
    }
    var pos = -1;
    var start = -1;
    var gaps = 0;
    var runs = 0;
    for (var i = 0; i < token.length; i++) {
      var found = source.indexOf(token.charAt(i), pos + 1);
      if (found < 0) return -1;
      if (start < 0) start = found;
      if (pos >= 0) {
        if (found === pos + 1) runs++;
        else gaps += found - pos - 1;
      }
      pos = found;
    }
    var score = 120 - Math.min(90, gaps * 4) + runs * 8;
    if (start === 0) score += 30;
    if (start === 0 || !/[a-z0-9]/.test(source.charAt(start - 1))) score += 12;
    return Math.max(1, score);
  }

  function hintMatchScore(item, query) {
    var source = item.searchTextLower || String(item.searchText || item.text || '').toLowerCase();
    var tokens = hintQueryTokens(query);
    if (!tokens.length) return 0;
    var compactSource = item.compactText || source.replace(/[\s\-_./\\]+/g, '');
    var compactQuery = tokens.join('');
    var score = 0;
    if (compactSource === compactQuery) score += 700;
    else if (compactSource.indexOf(compactQuery) === 0) score += 380;
    else if (compactSource.indexOf(compactQuery) >= 0) score += 160;
    var total = 0;
    for (var i = 0; i < tokens.length; i++) {
      var part = hintTokenScore(source, tokens[i]);
      if (part < 0) return -1;
      total += part;
    }
    var cursor = 0;
    var ordered = true;
    for (i = 0; i < tokens.length; i++) {
      var at = compactSource.indexOf(tokens[i], cursor);
      if (at < 0) { ordered = false; break; }
      cursor = at + tokens[i].length;
    }
    if (ordered) score += 40;
    return score + total;
  }

  function buildHintCandidates(cm) {
    var tab = activeTab();
    var dialect = (tab && tab.dialect) || 'gbase';
    var generation = cm ? cm.changeGeneration() : 0;
    var tables = state.completionCatalog.tables || [];
    var fields = state.completionCatalog.fields || [];
    var snippets = window.TAB_SQL_SNIPPETS || [];
    var key = [state.active, generation, tables.length, fields.length, snippets.length, dialect].join('|');
    if (state.hintCandidateCache && state.hintCandidateCache.key === key) {
      return state.hintCandidateCache.items;
    }
    var data = window.TAB_SQLWORDS || {};
    var common = data.common || {};
    var dialectWords = data[dialect] || data.gbase || {};
    var seen = Object.create(null);
    var items = [];
    var order = 0;

    function addSyntax(text, kind) {
      if (!text) return;
      var dedupe = String(text).toLowerCase();
      if (seen[dedupe]) return;
      seen[dedupe] = true;
      items.push({
        text: text, displayText: text, insert: text, kind: kind,
        group: 'syntax', searchText: text, order: order++
      });
    }

    snippets.forEach(function (snippet) {
      var text = String(snippet.text || '');
      var dedupe = String(snippet.key || text).toLowerCase();
      if (!text || seen[dedupe]) return;
      seen[dedupe] = true;
      items.push({
        text: text,
        displayText: String(snippet.key || '') + '  ' + String(snippet.label || ''),
        insert: text,
        kind: '片段',
        group: 'syntax',
        searchText: String(snippet.key || '') + ' ' + String(snippet.label || ''),
        order: order++
      });
    });

    (common.keywords || []).forEach(function (word) { addSyntax(word, '关键字'); });
    (dialectWords.keywords || []).forEach(function (word) { addSyntax(word, '关键字'); });
    (common.functions || []).forEach(function (word) { addSyntax(word + '()', '函数'); });
    (dialectWords.functions || []).forEach(function (word) { addSyntax(word + '()', '函数'); });
    (common.types || []).forEach(function (word) { addSyntax(word, '类型'); });

    fileIdentifierCache(cm).forEach(function (word) {
      var dedupe = String(word).toLowerCase();
      if (seen[dedupe]) return;
      seen[dedupe] = true;
      items.push({
        text: word, displayText: word, insert: word, kind: '本地',
        group: 'local', searchText: word, order: order++
      });
    });

    tables.forEach(function (item) {
      var name = String(item.name || '');
      var dedupe = name.toLowerCase();
      if (!name || seen[dedupe]) return;
      seen[dedupe] = true;
      items.push({
        text: name, displayText: name, insert: name, kind: '表',
        group: 'table', searchText: name,
        detail: item.count ? item.count + ' 次' : '',
        order: order++
      });
    });

    fields.forEach(function (item) {
      var column = String(item.column || '');
      var table = String(item.table || '');
      var dedupe = column.toLowerCase();
      if (!column || seen[dedupe]) return;
      seen[dedupe] = true;
      items.push({
        text: column, displayText: column, insert: column, kind: '字段',
        group: 'field', searchText: column + ' ' + table,
        detail: table, order: order++
      });
    });

    items.forEach(function (item) {
      item.searchTextLower = String(item.searchText || item.text || '').toLowerCase();
      item.compactText = item.searchTextLower.replace(/[\s\-_./\\]+/g, '');
    });
    state.hintCandidateCache = { key: key, items: items };
    return items;
  }

  function hintPaletteElement() {
    return $('#hint-palette');
  }

  function positionHintPalette() {
    var p = state.hintPalette;
    var el = hintPaletteElement();
    if (!p || !el || el.classList.contains('hidden') || !p.cm) return;
    var coords;
    try {
      coords = p.cm.charCoords(p.to, 'window');
    } catch (err) {
      return;
    }
    if (!coords) return;
    var pad = 12;
    var gap = 8;
    var w = el.offsetWidth || 500;
    var h = el.offsetHeight || 320;
    var left = Math.max(pad, Math.min(window.innerWidth - w - pad, coords.left - 12));
    var top = coords.bottom + gap;
    if (top + h > window.innerHeight - pad) {
      top = Math.max(pad, coords.top - h - gap);
    }
    el.style.left = Math.round(left) + 'px';
    el.style.top = Math.round(top) + 'px';
  }

  function updateHintPaletteActive(ensureVisible) {
    var p = state.hintPalette;
    var list = $('#hint-palette-list');
    if (!p || !list) return;
    $$('.hint-palette-item', list).forEach(function (el) {
      el.classList.remove('active');
      el.setAttribute('aria-selected', 'false');
    });
    var active = p.active >= 0 ? list.querySelector('[data-index="' + p.active + '"]') : null;
    if (!active) return;
    active.classList.add('active');
    active.setAttribute('aria-selected', 'true');
    if (ensureVisible) active.scrollIntoView({ block: 'nearest' });
  }

  function renderHintPalette(resetActive) {
    var p = state.hintPalette;
    var list = $('#hint-palette-list');
    var count = $('#hint-palette-count');
    if (!p || !list || !count) return;
    var query = $('#hint-palette-input') ? $('#hint-palette-input').value : '';
    var tokens = hintQueryTokens(query);
    var groups = Object.create(null);
    HINT_GROUPS.forEach(function (group) { groups[group.key] = []; });

    p.candidates.forEach(function (item) {
      if (!tokens.length) {
        groups[item.group].push({ item: item, score: 0 });
        return;
      }
      var score = hintMatchScore(item, query);
      if (score >= 0) groups[item.group].push({ item: item, score: score });
    });

    p.filtered = [];
    p.groups = [];
    HINT_GROUPS.forEach(function (group) {
      var rows = groups[group.key];
      if (!rows.length) return;
      if (tokens.length) {
        rows.sort(function (a, b) {
          if (b.score !== a.score) return b.score - a.score;
          if (a.item.text.length !== b.item.text.length) return a.item.text.length - b.item.text.length;
          return a.item.order - b.item.order;
        });
      }
      var visible = rows.slice(0, group.cap);
      p.groups.push({ group: group, rows: visible, total: rows.length });
      visible.forEach(function (row) { p.filtered.push(row.item); });
    });

    list.innerHTML = '';
    if (!p.filtered.length) {
      var empty = document.createElement('div');
      empty.className = 'hint-palette-empty';
      empty.textContent = '没有匹配项，换个关键词试试';
      list.appendChild(empty);
      count.textContent = '0 条';
      p.active = -1;
      updateHintPaletteActive(false);
      return;
    }

    var flat = 0;
    p.groups.forEach(function (group) {
      var head = document.createElement('div');
      head.className = 'hint-palette-group';
      var label = document.createElement('span');
      label.textContent = group.group.label;
      var total = document.createElement('span');
      total.className = 'hint-palette-group-count';
      total.textContent = group.rows.length + (group.total > group.rows.length ? ' / ' + group.total : '');
      head.appendChild(label);
      head.appendChild(total);
      list.appendChild(head);
      group.rows.forEach(function (row) {
        var item = row.item;
        var el = document.createElement('div');
        el.className = 'hint-palette-item';
        el.setAttribute('data-index', String(flat++));
        el.setAttribute('role', 'option');
        el.setAttribute('aria-selected', 'false');
        el.title = item.text;
        var name = document.createElement('span');
        name.className = 'hint-palette-name';
        name.textContent = item.displayText || item.text;
        var detail = document.createElement('span');
        detail.className = 'hint-palette-detail';
        detail.textContent = item.detail || '';
        var kind = document.createElement('span');
        kind.className = 'hint-palette-kind hp-kind-' + group.group.key;
        kind.textContent = item.kind;
        el.appendChild(name);
        el.appendChild(detail);
        el.appendChild(kind);
        list.appendChild(el);
      });
    });

    count.textContent = p.filtered.length + ' 条';
    if (resetActive !== false) {
      p.active = 0;
      list.scrollTop = 0;
    } else if (p.active >= p.filtered.length) {
      p.active = p.filtered.length - 1;
    }
    if (p.active < 0) p.active = 0;
    updateHintPaletteActive(false);
    if (state.hintPaletteOpen) {
      requestAnimationFrame(positionHintPalette);
    }
  }

  function hintPaletteMove(delta) {
    var p = state.hintPalette;
    if (!p || !p.filtered.length) return;
    p.active = (p.active + delta + p.filtered.length) % p.filtered.length;
    updateHintPaletteActive(true);
  }

  function hintPaletteJump(index) {
    var p = state.hintPalette;
    if (!p || !p.filtered.length) return;
    p.active = Math.max(0, Math.min(p.filtered.length - 1, index));
    updateHintPaletteActive(true);
  }

  function hintPaletteSpan(p) {
    var from = { line: p.from.line, ch: p.from.ch };
    if (p.selection || !p.seed) return { from: from, to: p.to };
    var line = p.cm.getLine(from.line) || '';
    var queryTokens = hintQueryTokens(p.input ? p.input.value : '');
    if (!queryTokens.length) return { from: from, to: p.to };
    var current = line.slice(from.ch, p.to.ch).toLowerCase();
    var index = queryTokens.length - 1;
    if (current && queryTokens[index] === current) index--;
    var scan = line.slice(0, from.ch);
    while (index >= 0) {
      var match = /([A-Za-z_][A-Za-z0-9_$#]*)\s*$/.exec(scan);
      if (!match) break;
      var previous = match[1].toLowerCase();
      if (queryTokens[index] !== previous) break;
      from = { line: from.line, ch: match.index };
      index--;
      scan = scan.slice(0, match.index);
    }
    return { from: from, to: p.to };
  }

  function acceptHintPalette() {
    var p = state.hintPalette;
    if (!p || p.active < 0 || !p.filtered[p.active]) return;
    var item = p.filtered[p.active];
    var span = hintPaletteSpan(p);
    var text = String(item.insert != null ? item.insert : item.text);
    var start = p.cm.indexFromPos(span.from);
    p.cm.replaceRange(text, span.from, span.to, '+hint');
    p.cm.setCursor(p.cm.posFromIndex(start + text.length));
    closeHintPalette(false);
    p.cm.focus();
  }

  function closeHintPalette(refocus) {
    var p = state.hintPalette;
    var el = hintPaletteElement();
    if (p && p.cm && p.onScroll) p.cm.off('scroll', p.onScroll);
    document.removeEventListener('mousedown', onHintPaletteOutside, true);
    window.removeEventListener('resize', positionHintPalette);
    if (el) {
      if (el.contains(document.activeElement)) document.activeElement.blur();
      el.classList.add('hidden');
    }
    state.hintPaletteOpen = false;
    state.hintPalette = null;
    if (refocus && p && p.cm && state.editorVisible && !state.previewPath) p.cm.focus();
  }

  function onHintPaletteOutside(ev) {
    var el = hintPaletteElement();
    if (el && el.contains(ev.target)) return;
    closeHintPalette(false);
  }

  function onHintPaletteScroll() {
    closeHintPalette(true);
  }

  function onHintPaletteKeyDown(ev) {
    if (ev.isComposing) return;
    ev.stopPropagation();
    if (ev.altKey && ev.key === '/') {
      ev.preventDefault();
      closeHintPalette(true);
      return;
    }
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closeHintPalette(true);
      return;
    }
    if (ev.key === 'ArrowDown' || (ev.ctrlKey && ev.key.toLowerCase() === 'n')) {
      ev.preventDefault();
      hintPaletteMove(1);
      return;
    }
    if (ev.key === 'ArrowUp' || (ev.ctrlKey && ev.key.toLowerCase() === 'p')) {
      ev.preventDefault();
      hintPaletteMove(-1);
      return;
    }
    if (ev.key === 'PageDown') {
      ev.preventDefault();
      hintPaletteMove(6);
      return;
    }
    if (ev.key === 'PageUp') {
      ev.preventDefault();
      hintPaletteMove(-6);
      return;
    }
    if (ev.key === 'Home') {
      ev.preventDefault();
      hintPaletteJump(0);
      return;
    }
    if (ev.key === 'End') {
      var p = state.hintPalette;
      ev.preventDefault();
      if (p) hintPaletteJump(p.filtered.length - 1);
      return;
    }
    if (ev.key === 'Enter' || ev.key === 'Tab') {
      ev.preventDefault();
      acceptHintPalette();
    }
  }

  function bindHintPalette() {
    var palette = hintPaletteElement();
    if (!palette || palette.getAttribute('data-bound')) return;
    palette.setAttribute('data-bound', '1');
    var input = $('#hint-palette-input');
    var list = $('#hint-palette-list');
    if (!input || !list) return;
    input.addEventListener('input', function () {
      if (state.hintPaletteOpen) renderHintPalette(true);
    });
    input.addEventListener('keydown', onHintPaletteKeyDown);
    list.addEventListener('mousemove', function (ev) {
      var p = state.hintPalette;
      var item = ev.target.closest('.hint-palette-item');
      if (!p || !item) return;
      var index = Number(item.getAttribute('data-index'));
      if (index === p.active) return;
      p.active = index;
      updateHintPaletteActive(false);
    });
    list.addEventListener('mousedown', function (ev) {
      if (ev.target.closest('.hint-palette-item')) ev.preventDefault();
    });
    list.addEventListener('click', function (ev) {
      var p = state.hintPalette;
      var item = ev.target.closest('.hint-palette-item');
      if (!p || !item) return;
      p.active = Number(item.getAttribute('data-index'));
      acceptHintPalette();
    });
  }

  function openHintPalette(cm) {
    if (!cm || !state.editorVisible || state.previewPath || !activeTab()) return;
    if (state.hintPaletteOpen) {
      closeHintPalette(true);
      return;
    }
    var palette = hintPaletteElement();
    var input = $('#hint-palette-input');
    if (!palette || !input) return;
    closeContextMenu();
    var selection = cm.getSelection();
    var selected = !!selection;
    var to = selected ? cm.getCursor('to') : cm.getCursor();
    var from = selected ? cm.getCursor('from') : to;
    var seed = selected ? selection : '';
    if (!selected) {
      var line = cm.getLine(to.line) || '';
      var before = line.slice(0, to.ch);
      var match = /[A-Za-z0-9_$#]+$/.exec(before);
      seed = match ? match[0] : '';
      from = { line: to.line, ch: to.ch - seed.length };
    }
    var p = {
      cm: cm,
      from: from,
      to: to,
      selection: selected,
      seed: seed,
      input: input,
      active: 0,
      filtered: [],
      groups: [],
      candidates: [],
      onScroll: null
    };
    state.hintPalette = p;
    state.hintPaletteOpen = true;
    var seedValue = seed.replace(/\s+/g, ' ');
    input.value = seedValue;
    palette.classList.remove('hidden');
    bindHintPalette();
    p.candidates = buildHintCandidates(cm);
    renderHintPalette(true);
    positionHintPalette();
    input.focus();
    input.select();
    document.addEventListener('mousedown', onHintPaletteOutside, true);
    window.addEventListener('resize', positionHintPalette);
    p.onScroll = onHintPaletteScroll;
    cm.on('scroll', p.onScroll);
    loadCompletionCatalog();
    requestAnimationFrame(function () {
      if (state.hintPaletteOpen) positionHintPalette();
    });
  }

  function showHints(cm) {
    openHintPalette(cm);
  }

  function isMarkdown(tab) {
    var ext = fileExt(tab || activeTab());
    return ext === 'md' || ext === 'markdown';
  }

  function isSqlFile(tab) {
    return fileExt(tab || activeTab()) === 'sql';
  }

  /* ---------- theme / layout ---------- */

  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function motionAllowed() {
    return !(reduceMotion && reduceMotion.matches);
  }

  function resolvedTheme() {
    if (state.theme === 'system') return media && media.matches ? 'dark' : 'light';
    return state.theme;
  }

  function applyTheme() {
    var t = resolvedTheme();
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('tabularium.theme', t); } catch (err) { /* ignore */ }
    var btn = $('#theme-btn');
    if (btn) btn.innerHTML = icon(t === 'dark' ? 'sun' : 'moon');
    scheduleMinimapRender();
    if (repState().active) requestAnimationFrame(function () { repRenderReaderMinimap(); });
    if (state.cm && state.view === 'split') schedulePreview();
  }

  function applyFont() {
    document.documentElement.style.setProperty('--editor-font', state.fontSize + 'px');
    $('#st-font').textContent = state.fontSize + 'px';
    scheduleMinimapRender();
  }

  function applySearchConfig(search) {
    if (!search) return;
    var include = $('#search-include');
    var exclude = $('#search-exclude');
    var sql = $('#search-sql');
    var office = $('#search-office');
    if (include) include.value = search.include || '';
    if (exclude) exclude.value = search.exclude || '';
    if (sql) sql.checked = !!search.sql;
    if (office) office.checked = search.office !== false;
    state.searchHistory = Array.isArray(search.history) ? search.history.slice(0, 8) : [];
    renderSearchHistory();
  }

  function applyTreeFilterConfig(filter) {
    if (!filter) return;
    var include = $('#tree-include');
    var exclude = $('#tree-exclude');
    if (include) include.value = filter.include || '';
    if (exclude) exclude.value = filter.exclude || '';
  }

  function applySidebar() {
    if (!state.sidebar) closeSideMenu();
    document.documentElement.style.setProperty('--sidebar-width', state.sidebarWidth + 'px');
    $('#sidebar').classList.toggle('collapsed', !state.sidebar);
    scheduleMinimapRender();
    if (typeof scheduleTreeWindow === 'function') scheduleTreeWindow();
  }

  function initSidebarResize() {
    var handle = $('#sidebar-resizer');
    if (!handle) return;
    var dragging = false;
    handle.addEventListener('mousedown', function (ev) {
      if (!state.sidebar) return;
      ev.preventDefault();
      dragging = true;
      document.body.classList.add('resizing');
    });
    document.addEventListener('mousemove', function (ev) {
      if (!dragging) return;
      state.sidebarWidth = Math.max(240, Math.min(560, Math.round(ev.clientX)));
      applySidebar();
      if (state.cm) state.cm.refresh();
    });
    document.addEventListener('mouseup', function () {
      if (!dragging) return;
      dragging = false;
      document.body.classList.remove('resizing');
      saveStateSoon();
    });
    handle.addEventListener('dblclick', function () {
      state.sidebarWidth = 320;
      applySidebar();
      if (state.cm) state.cm.refresh();
      saveStateSoon();
    });
  }

  function cycleTheme() {
    // Toggle the effective theme, so system->dark/light is one click.
    state.theme = resolvedTheme() === 'dark' ? 'light' : 'dark';
    applyTheme();
    saveStateSoon();
  }

  function useSystemTheme() {
    state.theme = 'system';
    applyTheme();
    saveStateSoon();
    toast('主题：跟随系统', 'ok');
  }

  /* ---------- auth / boot ---------- */

  function readToken() {
    var params = new URLSearchParams(window.location.search);
    var token = params.get('t') || sessionStorage.getItem('tab.token') || '';
    if (token) {
      state.token = token;
      sessionStorage.setItem('tab.token', token);
    }
    if (params.has('t')) {
      try { window.history.replaceState(null, '', window.location.pathname); } catch (err) { /* ignore */ }
    }
  }

  function showAuthError(message) {
    hideBootScreen();
    var welcome = $('#welcome');
    welcome.innerHTML = '<div class="welcome-card">' +
      '<div class="welcome-logo">▦</div>' +
      '<h1>需要从启动器打开</h1>' +
      '<p>' + esc(message || '浏览器地址里没有有效的访问令牌。请关掉这个标签页，双击 Tabularium.exe 或运行 python tabularium.py。') + '</p>' +
      '</div>';
    $('#tabs').classList.add('hidden');
  }

  /* ---------- update news ---------- */

  var UPDATE_NEWS = {
    version: '0.8.9',
    release: '2026.12.18.62',
    date: '2026.12.18',
    title: '更新新闻：缩略图真正复用编辑器同一套引擎与内容密度',
    summary: '0.8.9 把编辑器缩略图的成熟部分抽成共享函数，编辑器和资料阅读都调用 minimapPrepareSurface / minimapDrawTokenLine / minimapPlaceViewport；资料缩略图改为按正文渲染块的真实可读文字换行绘制，不再用稀疏的原始 Markdown 行，密度与编辑器一致，并补上主题切换即时重绘。',
    sections: [
      {
        title: '共享同一套引擎',
        items: [
          '抽出共享函数：画布几何/深色浅色底色（minimapPrepareSurface）、按 2 设备像素行高缩放绘制 token 文字（minimapDrawTokenLine）、视口框位置高度（minimapPlaceViewport）。',
          '编辑器 CodeMirror 缩略图和资料阅读缩略图都调用这三个函数，不再各自维护一套画法。',
          '编辑器继续用 CodeMirror token 着色；资料阅读按标题/段落/列表/表格/引用/代码块着色，使用同一套 MINIMAP_DARK/LIGHT 和字体。',
          '主题切换时资料缩略图和编辑器缩略图一起即时重绘（applyTheme）。'
        ]
      },
      {
        title: '内容密度对齐',
        items: [
          '资料缩略图改为从渲染后的正文提取真实可读文字：标题、段落自动换行、列表项、每行表格、引用、代码行、分隔线；不再画空 Markdown 锚点/语法行。',
          '短文档按实际可视线数停在顶部空白；长文档按与编辑器相同的采样规则铺满，标题/高亮结构一眼可见。',
          '保留逐帧跟随滚轮、点击/拖动/滚轮交互、窄屏隐藏；实测编辑器缩略图重构后 canvas 120×431、视口正常，资料缩略图 120×674、视口高度 32px。'
        ]
      }
    ],
    note: '0.8.9 为本地内网测试包，未发布 GitHub release。'
  };

  var UPDATE_HISTORY = [
    {
      version: '0.8.8',
      date: '2026.12.18',
      title: '缩略图视口逐帧跟随滚轮',
      items: [
        '用 requestAnimationFrame 更新视口，消除 160ms 延迟。'
      ]
    },
    {
      version: '0.8.7',
      date: '2026.12.18',
      title: '资料缩略图对齐编辑器',
      items: [
        '改用真实 Markdown 文字行与编辑器同款配色、几何和交互。'
      ]
    },
    {
      version: '0.8.6',
      date: '2026.12.18',
      title: '正文行号、表格源行号与初版缩略图',
      items: [
        '正文左侧块级行号、表格首列源行号；右侧缩略图（0.8.7 重做为编辑器同款）。'
      ]
    },
    {
      version: '0.8.5',
      date: '2026.12.18',
      title: '欢迎页与资料阅读互斥',
      items: [
        '两视图不再上下分屏；关闭任意一个保留另一个；阅读按钮独立图标。'
      ]
    },
    {
      version: '0.8.4',
      date: '2026.12.17',
      title: 'Alt+Q 搜索纳入文件名',
      items: [
        '文件名/标题命中排在正文命中前，关键词高亮，点击直接打开版本。'
      ]
    },
    {
      version: '0.8.3',
      date: '2026.12.17',
      title: '多字段宽表阅读模式',
      items: [
        '8 列及以上表格自动展宽阅读区、首列固定、列距收紧与拖动横滑。'
      ]
    },
    {
      version: '0.8.2',
      date: '2026.12.17',
      title: '大资料性能优化',
      items: [
        '长文块级屏外跳过布局、锚点索引、可取消搜索与延迟警告加载。'
      ]
    },
    {
      version: '0.8.1',
      date: '2026.12.17',
      title: '资料库自动联动、本文档 Ctrl+F',
      items: [
        '启用后进入资料库可按手工选择的 Repertorium.exe 自动联动启动。',
        '阅读模式 Ctrl+F 查找当前资料并高亮前后跳转。'
      ]
    },
    {
      version: '0.8.0',
      date: '2026.12.17',
      title: '可选接入 Repertorium 资料阅读',
      items: [
        '后端代理、默认关闭手工配置、阅读工作区、固定资料库/目录、分组搜索、持久化与 Alt+R/Q/O。',
        '资料内链接、图片代理、partial 警告和表格行定位。'
      ]
    },
    {
      version: '0.7.22',
      date: '2026.12.11',
      title: '历史对比大窗口与滚动优化',
      items: [
        '历史对比改为近全屏，大文件默认折叠相同行，可展开完整文件。',
        '替换、收藏夹、更新新闻等弹窗恢复设计宽度。'
      ]
    },
    {
      version: '0.7.21',
      date: '2026.12.11',
      title: '每个标签独立 CodeMirror 文档',
      items: [
        '每个标签独立 CodeMirror.Doc，切换用 swapDoc，正文、光标、撤销历史彻底隔离。',
        '解决标签名换了、正文还是上一个文件的问题。'
      ]
    },
    {
      version: '0.7.20',
      date: '2026.12.11',
      title: '切换标签后撤销历史隔离',
      items: [
        '切换/重载后清空 CodeMirror 撤销历史，避免 Ctrl+Z 把上一个文件正文带回当前文件。'
      ]
    },
    {
      version: '0.7.19',
      date: '2026.12.11',
      title: 'Ctrl+P / Ctrl+Shift+P 浮层开合',
      items: [
        '快速打开、命令面板在打开状态下再次按同键可以关闭。',
        '保存冲突弹窗仍阻断编辑器快捷键。'
      ]
    },
    {
      version: '0.7.18',
      date: '2026.12.11',
      title: 'Ctrl+Tab 保存一致性、浮层快捷键隔离',
      items: [
        '编辑器绑定文件路径，保存显式使用 tab/文本快照，修复切换标签误保存。',
        '409 覆盖重试固定原标签；重载、替换、重命名、快速打开等异步路径增加校验。',
        '弹窗打开时屏蔽编辑器快捷键，confirm 默认聚焦取消。'
      ]
    },
    {
      version: '0.7.17',
      date: '2026.12.11',
      title: 'SQL 模板弹窗、DBLINK 编辑器和内网兼容',
      items: [
        'SQL 模板弹窗恢复 900px 宽，底栏固定，删除按钮不再被挤扁。',
        'DBLINK 编辑区改为近全屏、可纵向拖拽。',
        '历史 data 目录自动生成 sql-snippets.json，不改动已有文件。'
      ]
    },
    {
      version: '0.7.16',
      date: '2026.12.10',
      title: 'F1 DBLINK 渲染、可编辑 SQL 模板和命令关键字',
      items: [
        'F1 的 DBLINK 内容按 Markdown 渲染，标题、表格和代码块正常显示。',
        'SQL 片段支持新增 / 修改 / 删除，保存在本机 data/sql-snippets.json。',
        '命令面板在中文名称旁显示英文关键字；Alt+B / Alt+D 再按一次关闭浮层。'
      ]
    },
    {
      version: '0.7.15',
      date: '2026.12.07',
      title: 'DBLINK 快速插入',
      items: [
        'Alt+D / F1 打开 DBLINK 选择器，显示【名字】【@dblink】。',
        'Enter 只插入 @dblink，名字不进入正文。',
        '旧 dblink.md 自动补快速插入示例表。'
      ]
    },
    {
      version: '0.7.14',
      date: '2026.12.07',
      title: '缩进改成四个空格',
      items: [
        'indentUnit / tabSize 改 4，Tab 插入 4 空格。',
        'SQL 格式化、SQL 片段、缩进参考线同步 4 空格。'
      ]
    },
    {
      version: '0.7.13',
      date: '2026.12.07',
      title: '收藏夹和可编辑 DBLINK 速查',
      items: [
        'Alt+B 收藏夹：搜索、↑↓、新增 / 编辑 / 删除、${token} 临时输入。',
        '收藏使用系统默认 Chrome 配置打开，复用已有登录态。',
        'F1 新增 DBLINK 速查，内容来自 data/dblink.md，可手工编辑。'
      ]
    },
    {
      version: '0.7.12',
      date: '2026.12.07',
      title: '双屏、Ctrl+Tab、快捷换行、钉住和休眠恢复',
      items: [
        '右侧选文件不再被焦点切换拉回左侧；Ctrl+Tab 按最近使用切换。',
        'Ctrl+Enter / Ctrl+Shift+Enter 在下方 / 上方插入行。',
        '钉住需求换独立配色并适配全屏；休眠恢复重置心跳；保存串行并容错 mtime。'
      ]
    },
    {
      version: '0.7.11',
      date: '2026.12.07',
      title: '标签页横向滚动',
      items: [
        '标签栏溢出时出现左右箭头，方向键、滚轮、触控板都能滚动。',
        '切换标签自动滚到可见位置，保存重绘保留手动位置。',
        '滚轮不再带动页面滚动。'
      ]
    },
    {
      version: '0.7.10',
      date: '2026.12.07',
      title: '双击同词高亮和 Ctrl+Shift+L',
      items: [
        '修正 Ctrl+Shift+L 的 Shift-Ctrl-L 绑定顺序并加全局兜底。',
        '双击或选中完整词时高亮全文相同词，取消选择后清除。',
        '按完整词边界匹配，最多 500 处。'
      ]
    },
    {
      version: '0.7.9',
      date: '2026.12.07',
      title: 'Alt+/ 智能联想和暗色缩略图',
      items: [
        'Alt+/ 改成独立模糊联想面板，语法 / 本地 / 表 / 字段分组。',
        '支持 FH 19、FH19、FH-19 匹配 FHXXXXXXXX19。',
        '暗色缩略图改为跟随正文暗色。'
      ]
    },
    {
      version: '0.7.8',
      date: '2026.12.07',
      title: '更新历史滚起来更顺了',
      items: [
        '历史更新改成滚动停止后再加载，滚动期间不插 DOM。',
        '所有滚动面板加 overscroll-behavior: contain，滚到底不带动下一层。',
        '更新弹窗长帧从 33ms 降到 17ms。'
      ]
    },
    {
      version: '0.7.7',
      date: '2026.12.07',
      title: '缩略图亮暗主题',
      items: [
        '暗色用 VS Code Monokai，亮色用白底暖色 Light。',
        '切换亮 / 暗或跟随系统时，缩略图立即重绘。',
        '宽度、行高、采样和正文比例不变。'
      ]
    },
    {
      version: '0.7.6',
      date: '2026.12.07',
      title: '缩略图按 VS Code 几何 + Monokai',
      items: [
        '宽度按 120 设备像素 / DPR，行高 2 设备像素，长文按 VS Code 方式采样。',
        '横向改为逐行量正文真实宽度，避免中英文字宽比例失真。',
        '暗色使用 Monokai 配色。'
      ]
    },
    {
      version: '0.7.5',
      date: '2026.12.07',
      title: '全屏弹窗提速和焦点归位',
      items: [
        '移除全屏遮罩的整屏背景模糊，Ctrl+P / Ctrl+Shift+P 等窗口不再明显迟滞。',
        '关闭命令面板、快速打开、预览、语法速查、侧栏菜单和参考浮窗后，焦点回到编辑器。',
        '参考浮窗收紧宽度和溢出，长文件名 / 长 SQL 不再顶到边框。'
      ]
    },
    {
      version: '0.7.4',
      date: '2026.12.07',
      title: '近全屏预览和可筛选大纲',
      items: [
        'Markdown 完整预览修正宽度，放大到 1320px 宽、正文最大 1040px。',
        '大纲标题改成 H1–H6 徽标，SQL 行压成小字，新增「只看标题 / 显示全部」。',
        '大纲最多 800 行，但所有 Markdown 标题优先保留。'
      ]
    },
    {
      version: '0.7.3',
      date: '2026.12.07',
      title: '更新新闻也有了历史',
      items: [
        '更新弹窗新增历史时间线，收录 v0.7.2 到 v0.5.5，再加 v0.5.4 及更早，共 12 条。',
        '历史记录分批加载，滚到底自动补下一批；关闭重开不会重复。'
      ]
    },
    {
      version: '0.7.2',
      date: '2026.12.07',
      title: '欢迎页换新地图',
      items: [
        '欢迎页改成四步上手，第四步直接指向 Ctrl+Shift+P 命令面板。',
        '功能卡扩到 8 张，补上 SQL 结构 / 格式化 / 片段、即时渲染与双屏、历史 / 回收站、专注 / 打字机。',
        '卡片自适应 4 列 / 2 列 / 1 列，窄窗口的返回按钮不再折成两行。'
      ]
    },
    {
      version: '0.7.1',
      date: '2026.12.07',
      title: '把顶部按钮从标签堆里挪出来',
      items: [
        '双屏 / 预览 / 源码按钮移出标签滚动区，单独固定在右侧。',
        '多标签横向滚动时只滚标签，不再遮住后面的文档名；没有标签时整条工具栏自动隐藏。'
      ]
    },
    {
      version: '0.7.0',
      date: '2026.12.07',
      title: '结构、专注和后悔药',
      items: [
        'Markdown 和 SQL 共用结构大纲，SQL 文件列出语句、CTE、JOIN。',
        '状态栏显示字数和选中字数；Alt+Z 专注、Alt+T 打字机。',
        'Alt+I 缩进参考线、Alt+K 括号配色。',
        '回收站支持恢复到原路径，目标有同名文件时不覆盖。'
      ]
    },
    {
      version: '0.6.4',
      date: '2026.12.07',
      title: '即时渲染不再一跳一跳',
      items: [
        '滚动时不再反复清空并重绘可见行，500 行以内一次标记完。',
        '长文档等滚动停止后再补标记；标题不再放大字号，避免行高把滚动位置顶跳。'
      ]
    },
    {
      version: '0.6.3',
      date: '2026.12.07',
      title: '重复快捷键改成开关',
      items: [
        'Ctrl+Shift+P、Ctrl+P、Ctrl+O、Ctrl+Shift+O 再按一次会关闭对应面板，不再重复叠层。',
        'F1、Ctrl+B、Ctrl+\\、Ctrl+Shift+M 保持原有的开关行为。'
      ]
    },
    {
      version: '0.6.2',
      date: '2026.12.07',
      title: '命令面板会跟着光标走了',
      items: [
        '在命令面板里连续按方向键，当前行会自动滚进可视区。',
        '列表底部的命令不会再被裁掉、看不见。'
      ]
    },
    {
      version: '0.6.1',
      date: '2026.12.07',
      title: '欢迎页第一次有更新新闻',
      items: [
        '欢迎页新增 Steam 风格更新卡，显示版本、发布日期和更新摘要。',
        '弹窗按「新增 / 界面 / 修复与优化」分组，说明随应用内置，不联网。'
      ]
    },
    {
      version: '0.6.0',
      date: '2026.12.07',
      title: '命令面板、本地历史和双文件分屏',
      items: [
        '命令面板、Ctrl+G 跳行、标题 / SQL 块跳转、多光标和 8 个 SQL 片段。',
        'SQL 轻量格式化；保存前留本地历史快照，可看差异并恢复。',
        '全工作区替换先预览再备份；周报和项目卷宗可以导出 HTML。',
        'Markdown 默认即时渲染；双屏改成左右两个真实文件编辑器。'
      ]
    },
    {
      version: '0.5.7',
      date: '2026.12.07',
      title: 'F1 不再叠两层',
      items: [
        '速查表打开后再按 F1 直接关闭，不会重复叠一层。',
        '版本气泡、欢迎页和速查表一起做了回归。'
      ]
    },
    {
      version: '0.5.6',
      date: '2026.12.07',
      title: '纸片飞入和 2000 文件虚拟滚动',
      items: [
        '打开文件时纸片从点击位置飞入，标签切换、弹窗和侧栏加轻量动画。',
        '文件树改为虚拟滚动，2000+ 文件只渲染当前可见的三四十行。',
        '系统开启「减少动态效果」时自动关闭动画。'
      ]
    },
    {
      version: '0.5.5',
      date: '2026.12.07',
      title: '启动不再闪，盘符点了就进',
      items: [
        '启动加载页先出现，恢复标签和会话后才淡出，深色配置也不闪白。',
        '工作区盘符带真实路径，修复快速连点时的返回竞态。',
        '单文档 front-matter 写入前备份；缩略图按实际可见行定位。'
      ]
    },
    {
      version: '0.5.4 及更早',
      date: '2026.12.04',
      title: '打包、图标和归档流程打底',
      items: [
        '便携 exe、9 个尺寸的图标和 exe 旁边的本地 data 目录逐步成型。',
        '启动加载、工作区选择、文件树、归档和 front-matter 流程完成第一轮回归。'
      ]
    }
  ];

  function renderUpdateNews() {
    var el = $('#update-news');
    if (!el) return;
    if (state.version) $('#update-news-version').textContent = state.version;
    $('#update-news-date').textContent = UPDATE_NEWS.date;
    $('#update-news-title').textContent = UPDATE_NEWS.title;
    $('#update-news-summary').textContent = UPDATE_NEWS.summary;
    el.classList.remove('hidden');
  }

  function updateHistoryRowHtml(entry) {
    return '<article class="update-history-row">' +
      '<div class="update-history-meta"><b>v' + esc(entry.version) + '</b><span>' + esc(entry.date) + '</span></div>' +
      '<div class="update-history-copy"><h4>' + esc(entry.title) + '</h4><ul>' +
      entry.items.map(function (item) { return '<li>' + esc(item) + '</li>'; }).join('') +
      '</ul></div></article>';
  }

  var UPDATE_HISTORY_PAGE = 3;
  var updateHistoryCursor = 0;

  function appendUpdateHistoryChunk(list, more) {
    if (!list || !more || updateHistoryCursor >= UPDATE_HISTORY.length) return 0;
    var start = updateHistoryCursor;
    var end = Math.min(start + UPDATE_HISTORY_PAGE, UPDATE_HISTORY.length);
    var html = '';
    for (var i = start; i < end; i++) html += updateHistoryRowHtml(UPDATE_HISTORY[i]);
    list.insertAdjacentHTML('beforeend', html);
    updateHistoryCursor = end;
    var left = UPDATE_HISTORY.length - end;
    if (left === 0) {
      more.classList.add('done');
      more.textContent = '已经翻到最早一版 · 更早的 0.5.x 打包记录也收在上面了';
    } else {
      more.classList.remove('done');
      more.textContent = '继续往下滚，加载更早的更新 · 还有 ' + left + ' 个版本';
    }
    return end - start;
  }

  function initUpdateHistory(body) {
    var list = body.querySelector('#update-history-list');
    var more = body.querySelector('#update-history-more');
    if (!list || !more) return function () {};
    updateHistoryCursor = 0;
    var disposed = false;
    var loadTimer = 0;
    var load = function () { return appendUpdateHistoryChunk(list, more); };
    load();
    var requestLoad = function () {
      if (disposed) return;
      clearTimeout(loadTimer);
      loadTimer = setTimeout(function () {
        if (!disposed) load();
      }, 120);
    };
    var onScroll = function () {
      if (disposed) return;
      if (body.scrollTop + body.clientHeight >= body.scrollHeight - 110) requestLoad();
    };
    body.addEventListener('scroll', onScroll, { passive: true });
    var fillViewport = function () {
      if (disposed || updateHistoryCursor >= UPDATE_HISTORY.length) return;
      if (body.scrollHeight <= body.clientHeight + 48) {
        if (load() > 0) requestAnimationFrame(fillViewport);
      }
    };
    requestAnimationFrame(fillViewport);
    return function () {
      disposed = true;
      clearTimeout(loadTimer);
      body.removeEventListener('scroll', onScroll);
    };
  }

  function openUpdateNews() {
    if (!$('#modal-root').classList.contains('hidden')) cancelModal();
    var root = $('#modal-root');
    root.classList.remove('hidden');
    root.innerHTML = '<div class="modal wide update-modal" role="dialog" aria-modal="true" aria-label="更新新闻">' +
      '<div class="modal-head"><div class="modal-title">更新新闻</div>' +
      '<button class="modal-close" id="update-close" title="关闭">' + icon('close') + '</button></div>' +
      '<div class="modal-body" id="update-modal-body">' +
      '<div class="update-modal-hero"><div><strong>v' + esc(state.version || UPDATE_NEWS.version) + '</strong>' +
      '<span>' + esc(UPDATE_NEWS.release) + ' · ' + esc(UPDATE_NEWS.date) + ' · 历史 ' + UPDATE_HISTORY.length + ' 版</span></div></div>' +
      UPDATE_NEWS.sections.map(function (section) {
        return '<section class="update-modal-section"><h3>' + esc(section.title) + '</h3><ul>' +
          section.items.map(function (item) { return '<li>' + esc(item) + '</li>'; }).join('') +
          '</ul></section>';
      }).join('') +
      '<div class="update-modal-note">' + esc(UPDATE_NEWS.note) + '</div>' +
      '<div class="update-history-head"><div><h3>历史更新</h3>' +
      '<p>从 v0.7.7 往前，滚到底自动加载；记录内置，不联网。</p></div>' +
      '<span class="update-history-count">' + UPDATE_HISTORY.length + ' 个版本</span></div>' +
      '<div id="update-history-list" class="update-history-list"></div>' +
      '<div id="update-history-more" class="update-history-more" role="status">正在整理历史记录…</div>' +
      '</div><div class="modal-foot"><button class="ghost-btn" id="update-done">知道了</button></div></div>';
    var body = document.getElementById('update-modal-body');
    var cleanupHistory = initUpdateHistory(body);
    var close = function () {
      cleanupHistory();
      state.modalCancel = null;
      closeModal();
    };
    state.modalCancel = close;
    $('#update-close').addEventListener('click', close);
    $('#update-done').addEventListener('click', close);
  }

  /* ---------- version badge ---------- */

  function closeVersionPop() {
    var pop = $('#version-pop');
    var chip = $('#version-chip');
    if (!pop) return;
    pop.classList.add('hidden');
    if (chip) chip.setAttribute('aria-expanded', 'false');
  }

  function renderVersionChip() {
    var chip = $('#version-chip');
    if (!chip) return;
    chip.textContent = state.version ? 'v' + state.version : 'v…';
    chip.title = 'Tabularium ' + (state.version || '开发版') +
      (state.release ? ' · 发版 ' + state.release : '') + '；点击查看版本信息';
  }

  function openVersionPop() {
    var pop = $('#version-pop');
    var chip = $('#version-chip');
    if (!pop || !chip) return;
    var port = window.location.port || (window.location.protocol === 'https:' ? '443' : '80');
    var workspace = state.workspace || '未选择工作区';
    var signatureSql = "DELETE FROM 个人金融部.账户管理部 WHERE 逻辑 IS NULL AND 需求 LIKE '%马上要%';";
    pop.innerHTML = '<div class="version-title">Tabularium 提数归档台</div>' +
      '<div class="version-row"><span>版本</span><b>' + esc(state.version || '开发版') + '</b></div>' +
      '<div class="version-row"><span>发版序号</span><b>' + esc(state.release || 'dev') + '</b></div>' +
      '<div class="version-row"><span>端口</span><b>' + esc(port) + '</b></div>' +
      '<div class="version-row"><span>工作区</span><b title="' + esc(workspace) + '">' + esc(workspace) + '</b></div>' +
      '<div class="version-note">Esc 或点击空白处收起</div>' +
      '<div class="version-signature version-signature-sql" title="' + esc(signatureSql) + '">' + highlightSqlText(signatureSql) + '</div>';
    pop.classList.remove('hidden');
    chip.setAttribute('aria-expanded', 'true');
  }

  function toggleVersionPop() {
    var pop = $('#version-pop');
    if (!pop) return;
    if (pop.classList.contains('hidden')) openVersionPop();
    else closeVersionPop();
  }

  function initVersionBadge() {
    var chip = $('#version-chip');
    if (!chip) return;
    chip.addEventListener('click', function (ev) {
      ev.stopPropagation();
      toggleVersionPop();
    });
    document.addEventListener('click', function (ev) {
      if (!ev.target || !ev.target.closest || !ev.target.closest('#version-wrap')) closeVersionPop();
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') closeVersionPop();
    });
  }

  /* ---------- honors ---------- */

  function honorRankText(rank) {
    if (!rank) return '';
    return rank.label + ' · ' + rank.title;
  }

  function honorDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? (m[2] + '.' + m[3]) : (iso || '');
  }

  function renderHonorChip() {
    var wrap = $('#honor-wrap');
    if (!wrap) return;
    if (!state.honors || !state.honors.rank) {
      wrap.classList.add('hidden');
      return;
    }
    var rank = state.honors.rank;
    var chip = $('#honor-chip');
    var label = $('#honor-chip-label');
    var seal = $('#honor-seal');
    wrap.classList.remove('hidden');
    if (label) label.textContent = honorRankText(rank);
    if (seal) seal.textContent = '文';
    if (chip) {
      var season = state.honors.season || {};
      chip.title = '功名簿 · ' + honorRankText(rank) + ' · ' +
        (season.label || '本季') + ' · 剩余 ' + (season.days_left || 0) + ' 天';
    }
  }

  function honorMedalHtml(medal) {
    var earned = !!medal.earned;
    var tip = medal.desc + (earned && medal.earned_at ? '；获得于 ' + medal.earned_at : '；尚未获得');
    var fullName = String(medal.name || '');
    var isLong = fullName.length > 2;
    var titleText;
    var small;
    if (earned) {
      titleText = isLong ? fullName : medal.motto;
      small = isLong ? medal.motto : '已得';
    } else {
      titleText = isLong ? fullName : '待解锁';
      small = isLong ? '未解锁' : '';
    }
    var sealText = isLong ? fullName.slice(0, 2) : fullName;
    return '<div class="honor-medal' + (earned ? '' : ' locked') + '" title="' + esc(tip) + '">' +
      '<span class="honor-medal-seal">' + esc(sealText) + '</span>' +
      '<span class="honor-medal-name">' + esc(titleText) +
      (small ? '<small>' + esc(small) + '</small>' : '') + '</span>' +
      '</div>';
  }

  function renderHonorPop() {
    var pop = $('#honor-pop');
    if (!pop) return;
    var h = state.honors;
    if (!h || !h.rank) {
      pop.innerHTML = '<div class="honor-note">功名簿加载中…</div>';
      return;
    }
    var rank = h.rank;
    var season = h.season || {};
    var stats = h.stats || {};
    var next = rank.next;
    var progress = Math.max(0, Math.min(100, Number(rank.progress) || 0));
    var rankSeal = rank.seal || String(rank.label || '文').slice(0, 2);
    var nextText = next
      ? '再写 <b>' + (next.remaining * (h.chars_per_merit || 20)) + '</b> 字，升 ' + esc(honorRankText(next))
      : '本季已到最高品级';
    var medals = (h.medals || []).map(honorMedalHtml).join('');
    var history = '';
    var previous = h.previous || [];
    if (previous.length) {
      history = '<div class="honor-history">' + previous.slice(0, 2).map(function (item) {
        return '上季：<b>' + esc(item.label) + ' · ' + esc(item.final_label || '') +
          (item.final_title ? ' · ' + esc(item.final_title) : '') + '</b>' +
          '（' + esc(item.merit || 0) + ' 文功）';
      }).join('<br>') + '</div>';
    } else {
      history = '<div class="honor-history">这是第 1 季；季末会归档，下一季重新开卷。</div>';
    }
    pop.innerHTML =
      '<div class="honor-head">' +
        '<div class="honor-big-seal">' + esc(rankSeal) + '</div>' +
        '<div class="honor-head-main">' +
          '<div class="honor-rank">' + esc(honorRankText(rank)) + '</div>' +
          '<div class="honor-season">' + esc(season.label || '本季') + ' · 还剩 ' +
            esc(season.days_left || 0) + ' 天 · ' + esc(honorDate(season.start)) +
            '–' + esc(honorDate(season.end)) + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="honor-note">' + esc(rank.note || '') + '</div>' +
      '<div class="honor-progress-row"><span>本季功名</span><b>' +
        esc(rank.merit || 0) + ' 文功</b></div>' +
      '<div class="honor-progress"><span style="width:' + progress + '%"></span></div>' +
      '<div class="honor-next">' + nextText + '</div>' +
      '<div class="honor-stats">' +
        '<div class="honor-stat"><strong>' + esc(stats.chars || 0) + '</strong><span>本季字数</span></div>' +
        '<div class="honor-stat"><strong>' + esc(stats.streak || 0) + '</strong><span>连续工作日</span></div>' +
        '<div class="honor-stat"><strong>' + esc(stats.projects || 0) + '</strong><span>完成卷宗</span></div>' +
        '<div class="honor-stat"><strong>' + esc(stats.medals || 0) + '/' + esc((h.medals || []).length) + '</strong><span>本季奖章</span></div>' +
      '</div>' +
      '<div class="honor-section-title">本季奖章<span>' + esc(h.best_rank ? '历史最高 ' + honorRankText(h.best_rank) : '') + '</span></div>' +
      '<div class="honor-medals">' + medals + '</div>' +
      history +
      '<div class="honor-note-foot">只统计保存时新增的正文，单日最多计 ' +
        esc(h.daily_cap || 3000) + ' 字。每季 90 天；季末品级重开，奖章归档保留。</div>';
  }

  function closeHonorPop() {
    var pop = $('#honor-pop');
    var chip = $('#honor-chip');
    if (pop) pop.classList.add('hidden');
    if (chip) chip.setAttribute('aria-expanded', 'false');
  }

  function openHonorPop() {
    var pop = $('#honor-pop');
    var chip = $('#honor-chip');
    if (!pop || !chip) return;
    closeProjectPop();
    closeVersionPop();
    renderHonorPop();
    pop.classList.remove('hidden');
    chip.setAttribute('aria-expanded', 'true');
    if (state.honorLoading) return;
    state.honorLoading = true;
    api.get('/api/honors').then(function (data) {
      if (data && data.honors) {
        state.honors = data.honors;
        renderHonorChip();
        renderHonorPop();
      }
    }).catch(function () { /* keep the cached copy */ }).then(function () {
      state.honorLoading = false;
    });
  }

  function toggleHonorPop() {
    var pop = $('#honor-pop');
    if (!pop) return;
    if (pop.classList.contains('hidden')) openHonorPop();
    else closeHonorPop();
  }

  function initHonorBadge() {
    var chip = $('#honor-chip');
    if (!chip) return;
    chip.addEventListener('click', function (ev) {
      ev.stopPropagation();
      toggleHonorPop();
    });
    document.addEventListener('click', function (ev) {
      if (!ev.target || !ev.target.closest || !ev.target.closest('#honor-wrap')) closeHonorPop();
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') closeHonorPop();
    });
  }

  function showHonorEvents(events) {
    if (!events) return;
    if (events.promoted && events.rank) {
      toast('擢升 · ' + honorRankText(events.rank), 'honor');
    }
    if (events.medals && events.medals.length) {
      var names = events.medals.map(function (medal) { return medal.name; }).join('、');
      toast('获章 · ' + names, 'honor');
    }
  }

  function applyHonorPayload(data) {
    if (!data) return;
    if (data.honors) {
      state.honors = data.honors;
      renderHonorChip();
      var pop = $('#honor-pop');
      if (pop && !pop.classList.contains('hidden')) renderHonorPop();
    }
    showHonorEvents(data.honor_events);
    scheduleProjectRefresh();
  }

  /* ---------- project dossier ---------- */

  function activeProjectPath() {
    var tab = activeTab();
    if (!tab || state.previewPath || !state.editorVisible) return '';
    var parts = String(tab.path || '').split('/');
    for (var i = 0; i < parts.length - 2; i++) {
      if (/^\d{4}$/.test(parts[i])) return tab.path;
    }
    return '';
  }

  function updateProjectChip() {
    var wrap = $('#project-wrap');
    if (!wrap) return;
    var show = !!state.project && !!activeProjectPath();
    wrap.classList.toggle('hidden', !show);
    if (!show) return;
    var chip = $('#project-chip');
    var label = $('#project-chip-label');
    var count = state.project.count || 0;
    var total = state.project.total || 4;
    if (label) label.textContent = '卷宗 ' + count + '/' + total;
    if (chip) {
      chip.title = '项目卷宗 · ' + state.project.name + ' · ' +
        count + '/' + total + (state.project.closed_at ? ' · 已结卷' : '');
    }
  }

  function projectCheckHtml(item) {
    return '<div class="project-check' + (item.ok ? ' done' : '') + '">' +
      '<span class="project-check-mark">' + (item.ok ? '✓' : '·') + '</span>' +
      '<div><b>' + esc(item.label) + '</b><small>' + esc(item.hint) + '</small></div>' +
      '</div>';
  }

  function renderProjectPop() {
    var pop = $('#project-pop');
    if (!pop) return;
    var project = state.project;
    if (!project) {
      pop.innerHTML = '<div class="honor-note">当前文件不在「年份 / 项目」目录下。</div>';
      return;
    }
    var closed = !!project.closed_at;
    var canClose = !closed && project.checks.slice(0, 3).every(function (item) { return item.ok; });
    var action = closed
      ? '<span class="project-stamp"><span class="project-seal">结</span>已结卷</span>' +
        '<button class="project-action" data-project-undo="1">撤销</button>'
      : '<button class="project-action primary" data-project-close="1"' +
        (canClose ? '' : ' disabled') + '>结卷盖章</button>';
    pop.innerHTML =
      '<div class="honor-head">' +
        '<div class="honor-big-seal">卷</div>' +
        '<div class="honor-head-main">' +
          '<div class="honor-rank">' + esc(project.name) + '</div>' +
          '<div class="honor-season">' + esc(project.path) + ' · 卷宗 ' +
            esc(project.count) + '/' + esc(project.total) + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="honor-note">项目卷宗只做进度记录，不移动文件；三项齐后盖「结卷」印。</div>' +
      '<div class="project-checks">' + project.checks.map(projectCheckHtml).join('') + '</div>' +
      '<div class="project-actions">' + action +
      '<button class="project-action" data-project-export="1">导出 HTML</button></div>' +
      '<div class="project-footer">结卷后本季功名簿会记一笔；撤销只影响卷宗状态。</div>';
  }

  function closeProjectPop() {
    var pop = $('#project-pop');
    var chip = $('#project-chip');
    if (pop) pop.classList.add('hidden');
    if (chip) chip.setAttribute('aria-expanded', 'false');
  }

  function openProjectPop() {
    var pop = $('#project-pop');
    var chip = $('#project-chip');
    if (!pop || !chip) return;
    closeHonorPop();
    closeVersionPop();
    renderProjectPop();
    pop.classList.remove('hidden');
    chip.setAttribute('aria-expanded', 'true');
    refreshProjectStatus(true);
  }

  function toggleProjectPop() {
    var pop = $('#project-pop');
    if (!pop) return;
    if (pop.classList.contains('hidden')) openProjectPop();
    else closeProjectPop();
  }

  function refreshProjectStatus(force) {
    clearTimeout(state.projectTimer);
    var path = activeProjectPath();
    if (!path) {
      state.projectSeq += 1;
      state.project = null;
      updateProjectChip();
      return;
    }
    var seq = ++state.projectSeq;
    api.get('/api/honors/project?path=' + encodeURIComponent(path)).then(function (data) {
      if (seq !== state.projectSeq) return;
      state.project = data.project || null;
      updateProjectChip();
      var pop = $('#project-pop');
      if (pop && !pop.classList.contains('hidden')) renderProjectPop();
    }).catch(function () {
      if (seq !== state.projectSeq) return;
      state.project = null;
      updateProjectChip();
    });
  }

  function scheduleProjectRefresh(ms) {
    clearTimeout(state.projectTimer);
    state.projectTimer = setTimeout(function () { refreshProjectStatus(false); }, ms || 380);
  }

  function closeActiveProject() {
    var path = activeProjectPath();
    if (!path) return;
    confirmModal('给「' + state.project.name + '」结卷？',
      '会在本季功名簿里盖一枚「结卷」印；不会移动或修改文件。').then(function (ok) {
      if (!ok) return;
      api.post('/api/honors/project/close', { path: path, closed: true }).then(function (data) {
        state.project = data.project;
        updateProjectChip();
        renderProjectPop();
        toast('卷宗已结 · ' + state.project.name, 'honor');
      }).catch(function (err) { toast(err.message, 'error'); });
    });
  }

  function undoActiveProject() {
    var path = activeProjectPath();
    if (!path) return;
    api.post('/api/honors/project/close', { path: path, closed: false }).then(function (data) {
      state.project = data.project;
      updateProjectChip();
      renderProjectPop();
      toast('已撤销结卷', 'ok');
    }).catch(function (err) { toast(err.message, 'error'); });
  }

  function initProjectBadge() {
    var chip = $('#project-chip');
    var pop = $('#project-pop');
    if (!chip || !pop) return;
    chip.addEventListener('click', function (ev) {
      ev.stopPropagation();
      toggleProjectPop();
    });
    pop.addEventListener('click', function (ev) {
      var closeBtn = ev.target.closest('[data-project-close]');
      if (closeBtn) { closeActiveProject(); return; }
      var undoBtn = ev.target.closest('[data-project-undo]');
      if (undoBtn) { undoActiveProject(); return; }
      var exportBtn = ev.target.closest('[data-project-export]');
      if (exportBtn) { downloadProjectHtml(); return; }
    });
    document.addEventListener('click', function (ev) {
      if (!ev.target || !ev.target.closest || !ev.target.closest('#project-wrap')) closeProjectPop();
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') closeProjectPop();
    });
  }

  function bootText(message) {
    var el = $('#boot-text');
    if (el && message) el.textContent = message;
  }

  function hideBootScreen() {
    var el = $('#boot-screen');
    if (!el || state.bootHidden) return;
    state.bootHidden = true;
    el.classList.add('boot-done');
    setTimeout(function () { el.classList.add('hidden'); }, 280);
  }

  function boot() {
    readToken();
    loadDblinkText();
    loadSqlSnippets();
    if (!state.token) {
      hideBootScreen();
      showAuthError();
      return;
    }
    api.get('/api/bootstrap').then(function (data) {
      state.authed = true;
      state.version = data.version || '';
      state.release = data.release || '';
      renderVersionChip();
      renderUpdateNews();
      state.recent = (data.config && data.config.recent) || [];
      state.theme = (data.config && data.config.theme) || 'system';
      state.fontSize = (data.config && data.config.font_size) || 15;
      state.minimap = !data.config || data.config.minimap !== false;
      state.syncScroll = !data.config || data.config.sync_scroll !== false;
      state.pinTop = !!(data.config && data.config.pin_top);
      state.honors = data.honors || null;
      renderHonorChip();
      state.sidebar = !data.config || data.config.sidebar !== false;
      state.sidebarWidth = (data.config && data.config.sidebar_width) || 320;
      state.workspace = (data.config && data.config.workspace) || '';
      state.mounts = (data.config && data.config.mounts) || [];
      state.bookmarks = data.bookmarks || {};
      state.refsIndex = data.index || null;
      applySearchConfig(data.config && data.config.search);
      applyTreeFilterConfig(data.config && data.config.tree_filter);
      applyTheme();
      applyFont();
      applyMinimap();
      applySidebar();
      if (state.refsIndex) renderRefsIndex(state.refsIndex);
      renderWelcomeRecent();
      updateWelcome();
      if (state.workspace) {
        updateWorkspaceLabel();
        var session = data.session || { tabs: [], active: '' };
        if (session.tabs && session.tabs.length) {
          bootText('正在恢复上次打开的 ' + session.tabs.length + ' 个文件…');
        } else {
          bootText('正在准备工作区…');
        }
        enterWorkspace(session);
      } else {
        updateWorkspaceLabel();
        showWelcome(true);
        bootText('正在读取目录列表…');
        openWorkspaceDialog(hideBootScreen);
      }
    }).catch(function (err) {
      hideBootScreen();
      if (err.status === 403) showAuthError();
      else showAuthError('无法连接本地服务：' + err.message);
    });
  }

  /* ---------- workspace ---------- */

  function updateWorkspaceLabel() {
    var name = state.workspace ? baseName(state.workspace) : '选择工作区';
    $('#workspace-name').textContent = name;
    $('#workspace-btn').title = state.workspace || '切换工作区 (Ctrl+O)';
    $('#sidebar-foot').textContent = state.workspace || '未选择工作区';
    document.title = state.workspace ? (baseName(state.workspace) + ' · Tabularium') : 'Tabularium · 提数归档台';
  }

  function enterWorkspace(session) {
    clearTimeout(state.autoTimer);
    clearTimeout(state.previewTimer);
    clearTimeout(state.outlineTimer);
    closeVersionPop();
    closeFindBar(false);
    Object.keys(state.bookmarkSaveTimers).forEach(function (path) {
      clearTimeout(state.bookmarkSaveTimers[path]);
    });
    state.bookmarkSaveTimers = Object.create(null);
    state.bookmarkActive = [];
    if (state.cm) refreshBookmarkGutter();
    state.cache.clear();
    state.expanded.clear();
    state.selectedDir = '';
    state.tabs = [];
    state.active = '';
    state.openSeq = 0;
    state.tabMru = [];
    state.tabCycle = null;
    state.primaryPath = '';
    state.secondaryPath = '';
    state.activePane = 'left';
    state.editorSplit = false;
    state.cm = state.cm1;
    var workspaceRightPane = $('#editor-pane-right');
    var workspaceSplit = $('#editor-split');
    if (workspaceRightPane) workspaceRightPane.classList.add('hidden');
    if (workspaceSplit) workspaceSplit.classList.remove('split');
    state.editorVisible = false;
    state.quickFiles = null;
    state.fileFilterPaths = null;
    state.fileFilterAutoKey = '';
    state.filterExpanded.clear();
    state.searchResults = [];
    state.searchHasMore = false;
    state.searchQuery = '';
    clearSearchHighlights();
    state.refsResults = [];
    state.refsHasMore = false;
    state.refsQuery = '';
    state.refsIndex = null;
    state.refPeekCache = Object.create(null);
    state.refPeekDismissed = '';
    state.completionCatalog = { tables: [], fields: [] };
    state.hintCache = null;
    state.hintCandidateCache = null;
    clearTimeout(state.occurrenceTimer);
    clearOccurrenceMarks();
    closeHintPalette(false);
    hideRefPeek();
    state.refsLastToken = '';
    state.refsAutoValue = '';
    state.taskList = [];
    state.taskSelected = '';
    state.taskRunId = '';
    state.taskRun = null;
    clearTimeout(state.refsTimer);
    clearTimeout(state.refsStatusTimer);
    clearTimeout(state.refsInputTimer);
    clearTimeout(state.fileFilterTimer);
    clearTimeout(state.taskPollTimer);
    clearTimeout(state.taskRollbackTimer);
    $('#search-input').value = '';
    $('#search-results').innerHTML = '';
    $('#search-meta').textContent = '';
    $('#refs-input').value = '';
    $('#refs-results').innerHTML = '';
    $('#refs-meta').textContent = '';
    renderRefsIndex({ state: 'idle' });
    renderRefsResults({ refs: [], state: 'idle' }, '');
    updateWelcome();
    showWelcome(true);
    renderTabs();
    updateStatus();
    rebuildTree();
    loadCompletionCatalog();
    loadDblinkText();
    updateWorkspaceLabel();
    if (state.sideMode === 'refs') refreshRefsIndex();
    if (session && Array.isArray(session.tabs) && session.tabs.length) {
      state.restoring = true;
      var chain = Promise.resolve();
      session.tabs.forEach(function (path) {
        chain = chain.then(function () {
          return openFile(path, { activate: false, silent: true }).catch(function () { /* skip */ });
        });
      });
      chain.then(function () {
        state.restoring = false;
        var target = session.active && tabByPath(session.active) ? session.active : (state.tabs[0] && state.tabs[0].path);
        if (target) activateTab(target);
        else { showWelcome(true); renderTabs(); }
        requestAnimationFrame(hideBootScreen);
      });
    } else {
      showWelcome(true);
      requestAnimationFrame(hideBootScreen);
    }
  }

  function openWorkspace(path) {
    if (!path) { toast('请输入目录路径', 'error'); return; }
    if (state.tabs.some(function (tab) { return tab.savePromise; })) {
      toast('正在保存文件，请保存完成后再切换工作区', 'error');
      return;
    }
    if (state.tabs.some(function (tab) { return tab.dirty; })) {
      confirmModal('切换工作区？', '当前有未保存的修改，切换后会丢失。').then(function (ok) {
        if (ok) doOpenWorkspace(path);
      });
      return;
    }
    doOpenWorkspace(path);
  }

  function doOpenWorkspace(path) {
    api.post('/api/workspace/open', { path: path }).then(function (data) {
      state.workspace = data.workspace;
      state.bookmarks = data.bookmarks || {};
      applyHonorPayload(data);
      if (state.recent.indexOf(data.workspace) < 0) {
        state.recent.unshift(data.workspace);
        state.recent = state.recent.slice(0, 8);
      }
      closeModal();
      enterWorkspace(data.session || { tabs: [], active: '' });
      renderWelcomeRecent();
      toast('已打开：' + baseName(data.workspace), 'ok');
    }).catch(function (err) {
      toast(err.message, 'error');
    });
  }

  function updateWelcome() {
    var hasWorkspace = !!state.workspace;
    var title = $('#welcome-title');
    var desc = $('#welcome-desc');
    var primary = $('#welcome-open');
    var switchBtn = $('#welcome-switch');
    var backBtn = $('#welcome-back');
    var stateLabel = $('#welcome-workspace-state');
    if (!title || !desc || !primary) return;
    title.textContent = hasWorkspace ? '继续你的取数记录' : '把每次取数，都留在该留的地方';
    desc.textContent = hasWorkspace
      ? '工作区已经打开。新建一个项目文件夹，或从左侧文件树打开已有脚本；想找功能就按 Ctrl+Shift+P，命令、SQL 片段、历史、替换和主题都能搜到。'
      : '选一个总目录，按年份和项目归档。命令面板、SQL 结构、即时渲染、双文件分屏、本地历史和回收站都在本机，不上传。';
    primary.textContent = hasWorkspace ? '新建项目文件夹' : '选择工作区';
    if (switchBtn) switchBtn.classList.toggle('hidden', !hasWorkspace);
    if (backBtn) {
      backBtn.classList.toggle('hidden', !activeTab() && !state.welcomeOverReader);
      backBtn.textContent = state.welcomeOverReader ? '← 返回资料阅读' : '← 返回当前文件';
    }
    if (stateLabel) {
      stateLabel.textContent = hasWorkspace ? '当前：' + baseName(state.workspace) : '还没有选择工作区';
    }
  }

  function openWelcomeGuide() {
    if (!state.authed) return;
    closeFindBar(false);
    showWelcome(true);
    updateWelcome();
    renderWelcomeRecent();
    var wrap = $('#welcome');
    if (wrap) wrap.scrollTop = 0;
  }
  function closeWelcomeGuide() {
    var rep = repState();
    if (rep.active && state.welcomeOverReader) {
      showWelcome(false);
      updatePinButton();
      updateProjectChip();
      return;
    }
    if (!activeTab()) { updateWelcome(); return; }
    showWelcome(false);
    applyView(true);
    updatePinButton();
    renderPinPane(true);
    if (state.cm) setTimeout(function () { state.cm.focus(); }, 0);
  }

  function renderWelcomeRecent() {
    var wrap = $('#welcome-recent');
    if (!wrap) return;
    if (!state.recent || !state.recent.length) { wrap.innerHTML = ''; return; }
    var html = '<div class="recent-title">最近打开</div>';
    state.recent.slice(0, 5).forEach(function (path) {
      html += '<button class="recent-item" data-recent="' + esc(path) + '">' +
        '<span class="recent-name">' + esc(baseName(path)) + '</span>' + esc(path) + '</button>';
    });
    wrap.innerHTML = html;
    $$('.recent-item', wrap).forEach(function (btn) {
      btn.addEventListener('click', function () { openWorkspace(btn.getAttribute('data-recent')); });
    });
  }

  /* ---------- workspace picker ---------- */

  function openWorkspaceDialog(afterReady) {
    if (!state.authed) return;
    if (closeModalIfTitle('选择工作区')) return;
    if (!$('#modal-root').classList.contains('hidden')) cancelModal();
    state.modalCancel = null;
    state.browse = { path: '', parent: null, dirs: [] };
    var root = $('#modal-root');
    root.classList.remove('hidden');
    root.innerHTML = '<div class="modal">' +
      '<div class="modal-head"><div><div class="modal-title">选择工作区</div></div>' +
      '<button class="modal-close" id="ws-close" title="关闭">' + icon('close') + '</button></div>' +
      '<div class="modal-sub">选一个归档根目录（比如放年份与项目文件夹的 ts 目录）。下次启动会记住。</div>' +
      '<div class="modal-body">' +
      '<label class="field-label" for="ws-input">目录路径</label>' +
      '<input class="text-input" id="ws-input" placeholder="D:\\workspace\\ts" autocomplete="off" spellcheck="false">' +
      '<div class="browse-bar"><button class="ghost-btn" id="ws-up">上一级</button><div class="browse-path" id="ws-path">此电脑</div></div>' +
      '<div class="browse-list" id="ws-list"></div>' +
      '<div class="recent-list" id="ws-recent"></div>' +
      '</div>' +
      '<div class="modal-foot"><button class="ghost-btn" id="ws-cancel">取消</button>' +
      '<button class="primary-btn" id="ws-open">打开此目录</button></div>' +
      '</div>';

    $('#ws-close').addEventListener('click', closeModal);
    $('#ws-cancel').addEventListener('click', closeModal);
    $('#ws-open').addEventListener('click', function () { openWorkspace($('#ws-input').value.trim()); });
    $('#ws-input').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); browseDir($('#ws-input').value.trim()); }
    });
    $('#ws-up').addEventListener('click', function () {
      if (state.browse.parent) browseDir(state.browse.parent);
    });
    $('#ws-list').addEventListener('click', function (ev) {
      var row = ev.target.closest('.browse-row');
      if (row) browseDir(row.getAttribute('data-path'));
    });
    renderPickerRecent();
    if (typeof afterReady === 'function') state.pickerReady = afterReady;
    browseDir('');
  }

  function renderPickerRecent() {
    var wrap = $('#ws-recent');
    if (!wrap) return;
    if (!state.recent.length) { wrap.innerHTML = ''; return; }
    var html = '<div class="recent-title">最近打开</div>';
    state.recent.forEach(function (path) {
      html += '<button class="recent-item" data-recent="' + esc(path) + '">' +
        '<span class="recent-name">' + esc(baseName(path)) + '</span>' + esc(path) + '</button>';
    });
    wrap.innerHTML = html;
    $$('.recent-item', wrap).forEach(function (btn) {
      btn.addEventListener('click', function () { openWorkspace(btn.getAttribute('data-recent')); });
    });
  }

  function browseDir(path) {
    var seq = ++state.browseSeq;
    var finish = function () {
      // The startup picker's ready callback is kept across a reopened
      // picker, so pressing Ctrl+O while drives load cannot strand the
      // boot screen forever.
      var ready = state.pickerReady;
      state.pickerReady = null;
      if (typeof ready === 'function') ready();
    };
    api.get(withQuery('/api/fs/list', 'path', path || '')).then(function (data) {
      // A slow root listing must never overwrite a drive/folder the user
      // clicked after it. Only the newest request gets to paint the list.
      if (seq !== state.browseSeq) return;
      state.browse = { path: data.path || '', parent: data.parent, dirs: data.dirs || [] };
      var list = $('#ws-list');
      var upHtml = state.browse.parent
        ? '<button class="browse-row" data-path="' + esc(state.browse.parent) + '">' + icon('folder') + '<span>..</span></button>'
        : '';
      var rows = (data.dirs || []).map(function (dir) {
        return '<button class="browse-row" data-path="' + esc(dir.path || dir.name) + '">' + icon('folder') +
          '<span>' + esc(dir.label || dir.name) + '</span></button>';
      }).join('');
      list.innerHTML = upHtml + rows + (rows ? '' : '<div class="browse-empty">这里没有子文件夹</div>');
      $('#ws-path').textContent = state.browse.path || '此电脑';
      $('#ws-path').title = state.browse.path || '此电脑';
      $('#ws-input').value = state.browse.path || '';
      $('#ws-up').disabled = !state.browse.parent;
      finish();
    }).catch(function (err) {
      if (seq !== state.browseSeq) return;
      toast(err.message, 'error');
      finish();
    });
  }

  /* ---------- read-only mounts ---------- */

  function renderMountList() {
    var list = $('#mount-list');
    if (!list) return;
    var mounts = state.mounts || [];
    list.innerHTML = mounts.length ? mounts.map(function (mount) {
      return '<div class="mount-row"><span class="mount-name">' + esc(mount.label || mount.path) + '</span>' +
        '<span class="mount-path" title="' + esc(mount.path) + '">' + esc(mount.path) + '</span>' +
        '<button class="task-link mount-remove" data-path="' + esc(mount.path) + '">移除</button></div>';
    }).join('') : '<div class="mount-empty">还没有挂载目录。</div>';
    $$('.mount-remove', list).forEach(function (button) {
      button.addEventListener('click', function () {
        var path = button.getAttribute('data-path');
        button.disabled = true;
        api.post('/api/mounts/remove', { path: path }).then(function (data) {
          state.mounts = data.mounts || [];
          renderMountList();
          refreshTree();
          loadCompletionCatalog();
          refreshRefsIndex();
          toast('已移除只读挂载', 'ok');
        }).catch(function (err) {
          button.disabled = false;
          toast(err.message, 'error');
        });
      });
    });
  }

  function openMountDialog() {
    if (!state.workspace) { toast('先选择工作区', 'error'); return; }
    if (!$('#modal-root').classList.contains('hidden')) cancelModal();
    var root = $('#modal-root');
    root.classList.remove('hidden');
    root.innerHTML = '<div class="modal wide" role="dialog" aria-modal="true" aria-label="挂载只读目录">' +
      '<div class="modal-head"><div><div class="modal-title">挂载只读归档</div>' +
      '<div class="modal-sub">可挂载本机或内网 UNC 目录，参与文件树、搜索和引用；不能写入原目录。</div></div>' +
      '<button class="modal-close" id="mount-close" title="关闭">' + icon('close') + '</button></div>' +
      '<div class="modal-body"><label class="field-label" for="mount-path">目录路径</label>' +
      '<div class="mount-add-row"><input id="mount-path" class="text-input" placeholder="D:\\cases 或 \\\\fileserver\\案例库" autocomplete="off" spellcheck="false">' +
      '<button id="mount-browse-btn" class="ghost-btn small-btn">浏览</button>' +
      '<button id="mount-add" class="primary-btn small-btn">挂载</button></div>' +
      '<div id="mount-browse" class="mount-browse hidden">' +
      '<div class="browse-bar"><button type="button" class="ghost-btn small-btn" id="mount-up">上一级</button>' +
      '<div class="browse-path" id="mount-current">此电脑</div>' +
      '<button type="button" class="primary-btn small-btn" id="mount-pick" disabled>选此目录</button></div>' +
      '<div class="browse-list" id="mount-browse-list"></div></div>' +
      '<div class="mount-list" id="mount-list"></div></div>' +
      '<div class="modal-foot"><button class="ghost-btn" id="mount-done">关闭</button></div></div>';
    renderMountList();
    var browseCurrent = '';
    var browseParent = null;
    function loadMountBrowse(path) {
      api.get(withQuery('/api/fs/list', 'path', path || '')).then(function (data) {
        browseCurrent = data.path || '';
        browseParent = data.parent;
        var list = $('#mount-browse-list');
        if (!list) return;
        var up = browseParent
          ? '<button type="button" class="browse-row" data-path="' + esc(browseParent) + '">' + icon('folder') + '<span>..</span></button>'
          : '';
        var rows = (data.dirs || []).map(function (dir) {
          return '<button type="button" class="browse-row" data-path="' + esc(dir.path || dir.name) + '">' + icon('folder') +
            '<span>' + esc(dir.label || dir.name) + '</span></button>';
        }).join('');
        list.innerHTML = up + rows + (rows ? '' : '<div class="browse-empty">这里没有子文件夹</div>');
        $('#mount-current').textContent = browseCurrent || '此电脑';
        $('#mount-current').title = browseCurrent || '此电脑';
        $('#mount-pick').disabled = !browseCurrent;
        $('#mount-up').disabled = !browseParent;
      }).catch(function (err) {
        toast(err.message, 'error');
        if (path) loadMountBrowse('');
      });
    }
    $('#mount-browse-btn').addEventListener('click', function () {
      $('#mount-browse').classList.remove('hidden');
      loadMountBrowse($('#mount-path').value.trim());
    });
    $('#mount-up').addEventListener('click', function () {
      if (browseParent) loadMountBrowse(browseParent);
    });
    $('#mount-browse-list').addEventListener('click', function (ev) {
      var row = ev.target.closest('.browse-row');
      if (row) loadMountBrowse(row.getAttribute('data-path'));
    });
    $('#mount-pick').addEventListener('click', function () {
      if (!browseCurrent) return;
      $('#mount-path').value = browseCurrent;
      $('#mount-browse').classList.add('hidden');
    });
    $('#mount-close').addEventListener('click', closeModal);
    $('#mount-done').addEventListener('click', closeModal);
    $('#mount-add').addEventListener('click', addMount);
    $('#mount-path').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); addMount(); }
    });
    $('#mount-path').focus();
    state.modalCancel = function () { state.modalCancel = null; closeModal(); };
  }

  function addMount() {
    var input = $('#mount-path');
    if (!input) return;
    var path = input.value.trim();
    if (!path) { toast('请填写目录路径', 'error'); return; }
    var button = $('#mount-add');
    if (button) button.disabled = true;
    api.post('/api/mounts', { path: path }).then(function (data) {
      state.mounts = data.mounts || [];
      if (input) input.value = '';
      if (button) button.disabled = false;
      renderMountList();
      refreshTree();
      loadCompletionCatalog();
      refreshRefsIndex();
      toast('已挂载只读目录', 'ok');
    }).catch(function (err) {
      if (button) button.disabled = false;
      toast(err.message, 'error');
    });
  }

  function openFrontMatterWizard() {
    if (!state.workspace) { toast('先选择工作区', 'error'); return; }
    if (!$('#modal-root').classList.contains('hidden')) cancelModal();
    var root = $('#modal-root');
    root.classList.remove('hidden');
    root.innerHTML = '<div class="modal wide fm-modal" role="dialog" aria-modal="true" aria-label="补 front-matter">' +
      '<div class="modal-head"><div><div class="modal-title">补 front-matter</div>' +
      '<div class="modal-sub">只处理还没有 YAML 头的 Markdown；先预览、再写入，原文件备份到 data/history。</div></div>' +
      '<button class="modal-close" id="fm-close" title="关闭">' + icon('close') + '</button></div>' +
      '<div class="modal-body"><div class="fm-toolbar"><span id="fm-count">扫描中…</span>' +
      '<button id="fm-all" class="task-link">全选</button><button id="fm-none" class="task-link">全不选</button></div>' +
      '<div id="fm-list" class="fm-list"></div>' +
      '<pre id="fm-preview" class="fm-preview">点一行查看将写入的 front-matter。</pre></div>' +
      '<div class="modal-foot"><button class="ghost-btn" id="fm-cancel">取消</button>' +
      '<button class="primary-btn" id="fm-apply" disabled>应用选中</button></div></div>';
    var candidates = [];
    $('#fm-close').addEventListener('click', closeModal);
    $('#fm-cancel').addEventListener('click', closeModal);
    state.modalCancel = function () { state.modalCancel = null; closeModal(); };
    function selectedPaths() {
      return $$('#fm-list .fm-check:checked').map(function (input) { return input.getAttribute('data-path'); });
    }
    function updateApply() {
      var count = selectedPaths().length;
      var button = $('#fm-apply');
      if (button) {
        button.disabled = !count;
        button.textContent = count ? ('应用选中 ' + count + ' 个') : '应用选中';
      }
    }
    function showPreview(index) {
      var item = candidates[index];
      var preview = $('#fm-preview');
      if (item && preview) preview.textContent = item.preview || '';
    }
    api.get('/api/frontmatter/scan').then(function (data) {
      candidates = data.files || [];
      var list = $('#fm-list');
      var count = $('#fm-count');
      if (count) count.textContent = candidates.length
        ? ((data.total || candidates.length) + ' 个 Markdown 缺 front-matter' + (data.truncated ? '，只列出前 300 个' : ''))
        : '没有需要补的 Markdown。';
      if (!list) return;
      list.innerHTML = candidates.length ? candidates.map(function (item, index) {
        var info = [item.date, item.status, item.dialect].filter(Boolean).join(' · ');
        return '<label class="fm-row" data-index="' + index + '">' +
          '<input type="checkbox" class="fm-check" data-path="' + esc(item.path) + '">' +
          '<span class="fm-main"><span class="fm-path" title="' + esc(item.path) + '">' + esc(item.path) + '</span>' +
          '<span class="fm-meta">' + esc(item.title || '') + (info ? ' · ' + esc(info) : '') + '</span></span></label>';
      }).join('') : '<div class="fm-empty">这个工作区的 Markdown 都已有 front-matter。</div>';
      $$('#fm-list .fm-row').forEach(function (row) {
        row.addEventListener('click', function (ev) {
          if (ev.target && ev.target.classList && ev.target.classList.contains('fm-check')) return;
          showPreview(Number(row.getAttribute('data-index')));
        });
      });
      $$('#fm-list .fm-check').forEach(function (input) { input.addEventListener('change', updateApply); });
      if (candidates.length) showPreview(0);
      updateApply();
    }).catch(function (err) {
      var list = $('#fm-list');
      if (list) list.innerHTML = '<div class="fm-empty">扫描失败：' + esc(err.message) + '</div>';
    });
    $('#fm-all').addEventListener('click', function () {
      $$('#fm-list .fm-check').forEach(function (input) { input.checked = true; });
      updateApply();
    });
    $('#fm-none').addEventListener('click', function () {
      $$('#fm-list .fm-check').forEach(function (input) { input.checked = false; });
      updateApply();
    });
    $('#fm-apply').addEventListener('click', function () {
      var paths = selectedPaths();
      if (!paths.length) return;
      var dirtyOpen = paths.filter(function (path) {
        var tab = tabByPath(path);
        return tab && tab.dirty;
      });
      if (dirtyOpen.length) {
        toast('选中的文件里有未保存内容，请先保存或关闭：' + dirtyOpen[0], 'error');
        return;
      }
      confirmModal('补 front-matter？', '将写入 ' + paths.length + ' 个 Markdown，原文件先备份到 data/history。').then(function (ok) {
        if (!ok) return;
        var button = $('#fm-apply');
        if (button) { button.disabled = true; button.textContent = '写入中…'; }
        api.post('/api/frontmatter/apply', { paths: paths }).then(function (data) {
          var applied = (data.applied || []).length;
          var errors = (data.errors || []).length;
          (data.applied || []).forEach(reloadFileTab);
          toast('已补 ' + applied + ' 个' + (errors ? '，失败 ' + errors + ' 个' : ''), errors ? 'error' : 'ok');
          refreshTree();
          refreshRefsIndex();
          closeModal();
        }).catch(function (err) {
          if (button) { button.disabled = false; button.textContent = '应用选中'; }
          toast(err.message, 'error');
        });
      });
    });
  }

  /* ---------- tree ---------- */

  function fileFilterActive() {
    var include = $('#tree-include') ? $('#tree-include').value.trim() : '';
    var exclude = $('#tree-exclude') ? $('#tree-exclude').value.trim() : '';
    return !!(include || exclude);
  }

  function treeFilterKey() {
    var include = $('#tree-include') ? $('#tree-include').value.trim() : '';
    var exclude = $('#tree-exclude') ? $('#tree-exclude').value.trim() : '';
    return include + '\n' + exclude;
  }

  function updateTreeFilterMeta(count) {
    var meta = $('#tree-filter-meta');
    if (!meta) return;
    meta.textContent = fileFilterActive() ? ('筛出 ' + count + ' 个文件') : '';
  }

  function ensureDir(rel) {
    if (state.cache.has(rel)) return Promise.resolve(state.cache.get(rel));
    return api.get(withQuery('/api/tree', 'path', rel)).then(function (data) {
      state.cache.set(rel, data.entries || []);
      return state.cache.get(rel);
    });
  }

  function loadFilteredTree() {
    if (!state.workspace) return;
    if (!fileFilterActive()) {
      state.fileFilterPaths = null;
      state.fileFilterAutoKey = '';
      rebuildTree();
      return;
    }
    var seq = ++state.fileFilterSeq;
    state.fileFilterPaths = null;
    setTreeMessage('<div class="tree-empty">筛选中…</div>');
    var include = $('#tree-include').value.trim();
    var exclude = $('#tree-exclude').value.trim();
    api.get('/api/files?include=' + encodeURIComponent(include) + '&exclude=' + encodeURIComponent(exclude)).then(function (data) {
      if (seq !== state.fileFilterSeq) return;
      state.fileFilterPaths = data.files || [];
      state.fileFilterAutoKey = '';
      renderFilteredTree(state.fileFilterPaths);
    }).catch(function (err) {
      if (seq !== state.fileFilterSeq) return;
      state.fileFilterPaths = [];
      setTreeMessage('<div class="tree-empty">筛选失败：' + esc(err.message) + '</div>');
      var meta = $('#tree-filter-meta');
      if (meta) meta.textContent = '筛选失败';
    });
  }

  function renderFilteredTree(paths) {
    var treeEl = $('#tree');
    var scrollTop = treeEl.scrollTop;
    var root = { dirs: Object.create(null), files: [] };
    paths.forEach(function (path) {
      var parts = path.split('/');
      var node = root;
      for (var i = 0; i < parts.length - 1; i++) {
        var name = parts[i];
        if (!node.dirs[name]) {
          node.dirs[name] = {
            name: name,
            path: parts.slice(0, i + 1).join('/'),
            dirs: Object.create(null),
            files: []
          };
        }
        node = node.dirs[name];
      }
      var fileName = parts[parts.length - 1];
      var dot = fileName.lastIndexOf('.');
      node.files.push({
        name: fileName,
        path: path,
        ext: dot >= 0 ? fileName.slice(dot + 1).toLowerCase() : ''
      });
    });
    var allDirs = [];
    (function collect(node) {
      Object.keys(node.dirs).forEach(function (name) {
        var child = node.dirs[name];
        allDirs.push(child.path);
        collect(child);
      });
    })(root);
    var key = treeFilterKey();
    if (state.fileFilterAutoKey !== key) {
      state.fileFilterAutoKey = key;
      state.filterExpanded.clear();
      allDirs.forEach(function (path) { state.filterExpanded.add(path); });
    }
    var rows = [];
    (function walk(node, depth) {
      Object.keys(node.dirs).sort(function (a, b) {
        return a.toLowerCase() < b.toLowerCase() ? -1 : (a.toLowerCase() > b.toLowerCase() ? 1 : 0);
      }).forEach(function (name) {
        var child = node.dirs[name];
        rows.push({ entry: { name: child.name, path: child.path, dir: true }, depth: depth });
        if (state.filterExpanded.has(child.path)) walk(child, depth + 1);
      });
      node.files.sort(function (a, b) {
        return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : (a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0);
      }).forEach(function (file) {
        rows.push({ entry: { name: file.name, path: file.path, dir: false, ext: file.ext }, depth: depth });
      });
    })(root, 0);
    if (!rows.length) {
      setTreeMessage('<div class="tree-empty">没有匹配的文件。</div>');
    } else {
      renderTree(rows, state.filterExpanded);
      treeEl.scrollTop = scrollTop;
    }
    updateTreeFilterMeta(paths.length);
  }

  function rebuildTree() {
    var treeEl = $('#tree');
    if (!state.workspace) {
      setTreeMessage('<div class="tree-empty">还没有打开工作区。<br>点击左上角「选择工作区」开始。</div>');
      updateTreeFilterMeta(0);
      return;
    }
    if (fileFilterActive()) {
      if (state.fileFilterPaths !== null) {
        renderFilteredTree(state.fileFilterPaths);
      } else {
        loadFilteredTree();
      }
      return;
    }
    state.fileFilterPaths = null;
    var scrollTop = treeEl.scrollTop;
    setTreeMessage('<div class="tree-empty">读取中…</div>');
    updateTreeFilterMeta(0);
    var rows = [];
    function walk(rel, depth) {
      return ensureDir(rel).then(function (entries) {
        var chain = Promise.resolve();
        entries.forEach(function (entry) {
          chain = chain.then(function () {
            rows.push({ entry: entry, depth: depth });
            if (entry.dir && state.expanded.has(entry.path)) {
              return walk(entry.path, depth + 1);
            }
          });
        });
        return chain;
      });
    }
    walk('', 0).then(function () {
      renderTree(rows);
      treeEl.scrollTop = scrollTop;
    }).catch(function (err) {
      setTreeMessage('<div class="tree-empty">读取失败：' + esc(err.message) + '</div>');
    });
  }

  function setTreeMessage(html) {
    state.treeRows = [];
    state.treeExpanded = null;
    state.treeWindowEl = null;
    state.treeWindowStart = -1;
    state.treeWindowEnd = -1;
    var treeEl = $('#tree');
    if (treeEl) treeEl.innerHTML = html;
  }

  function scheduleTreeWindow() {
    if (state.treeScrollRaf) return;
    state.treeScrollRaf = requestAnimationFrame(function () {
      state.treeScrollRaf = 0;
      paintTreeWindow(false);
    });
  }

  function paintTreeWindow(force) {
    var treeEl = $('#tree');
    var wrap = state.treeWindowEl;
    var rows = state.treeRows;
    if (!treeEl || !wrap || !wrap.isConnected || !rows.length) return;
    var scrollTop = treeEl.scrollTop;
    // #tree has 2px top padding; keep row 0 aligned just below it.
    var first = Math.floor(Math.max(0, scrollTop - 2) / TREE_ROW_HEIGHT);
    var last = Math.ceil((scrollTop + treeEl.clientHeight) / TREE_ROW_HEIGHT);
    var start = Math.max(0, first - TREE_OVERSCAN);
    var end = Math.min(rows.length, last + TREE_OVERSCAN);
    if (!force && start === state.treeWindowStart && end === state.treeWindowEnd) return;
    state.treeWindowStart = start;
    state.treeWindowEnd = end;
    var frag = document.createDocumentFragment();
    for (var i = start; i < end; i++) {
      var row = treeRowElement(rows[i], state.treeExpanded || state.expanded);
      row.style.position = 'absolute';
      row.style.left = '0';
      row.style.right = '0';
      row.style.top = (i * TREE_ROW_HEIGHT) + 'px';
      frag.appendChild(row);
    }
    wrap.innerHTML = '';
    wrap.appendChild(frag);
  }

  function treeRowElement(item, expanded) {
    var entry = item.entry;
    var isOpen = entry.dir && expanded.has(entry.path);
    var isActive = !entry.dir && entry.path === state.active;
    var isSelected = entry.dir && entry.path === state.selectedDir;
    var row = document.createElement('div');
    row.className = 'tree-row' + (entry.dir ? ' dir' : ' file') + (isOpen ? ' open' : '') +
      (isActive ? ' active' : '') + (isSelected ? ' selected' : '');
    row.style.paddingLeft = (6 + item.depth * 14) + 'px';
    row.setAttribute('data-path', entry.path);
    row.setAttribute('data-dir', entry.dir ? '1' : '0');
    row.setAttribute('data-readonly', entry.readonly ? '1' : '0');

    var chevron = entry.dir ? icon('chevron', 'tree-chevron') : '';
    var marker = entry.dir
      ? icon(isOpen ? 'folder-open' : 'folder', 'icon-folder')
      : '<span class="file-dot ext-' + esc(entry.ext || '') + '"></span>';
    var actions = entry.readonly ? '' : '<span class="row-actions">' +
      (entry.dir ? '' : '<button class="icon-btn" data-action="archive" title="归档到年份 / 项目">' + icon('archive') + '</button>') +
      '<button class="icon-btn" data-action="rename" title="重命名">' + icon('edit') + '</button>' +
      '<button class="icon-btn" data-action="delete" title="删除">' + icon('trash') + '</button>' +
      '</span>';
    var readonlyBadge = entry.readonly ? '<span class="tree-readonly">只读</span>' : '';
    row.innerHTML = chevron + marker + '<span class="tree-name">' + esc(entry.name) + '</span>' + readonlyBadge + actions;

    row.addEventListener('click', function (ev) {
      if (ev.target.closest('.row-actions')) return;
      if (entry.dir) {
        state.selectedDir = entry.path;
        if (expanded.has(entry.path)) expanded.delete(entry.path);
        else expanded.add(entry.path);
        rebuildTree();
      } else {
        state.selectedDir = dirName(entry.path);
        openFile(entry.path);
      }
    });
    var renameBtn = row.querySelector('[data-action="rename"]');
    var deleteBtn = row.querySelector('[data-action="delete"]');
    var archiveBtn = row.querySelector('[data-action="archive"]');
    if (renameBtn) renameBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      renameEntry(entry);
    });
    if (deleteBtn) deleteBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      deleteEntry(entry);
    });
    if (archiveBtn) {
      archiveBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        archiveEntry(entry);
      });
    }
    return row;
  }

  function renderTree(rows, expandedSet) {
    var treeEl = $('#tree');
    var expanded = expandedSet || state.expanded;
    state.treeRows = rows;
    state.treeExpanded = expanded;
    state.treeWindowStart = -1;
    state.treeWindowEnd = -1;
    if (!rows.length) {
      setTreeMessage('这个目录还是空的。');
      return;
    }
    var wrap = document.createElement('div');
    wrap.className = 'tree-window';
    wrap.style.height = (rows.length * TREE_ROW_HEIGHT) + 'px';
    treeEl.innerHTML = '';
    treeEl.appendChild(wrap);
    state.treeWindowEl = wrap;
    paintTreeWindow(true);
  }

  function highlightTree() {
    var treeEl = $('#tree');
    if (!treeEl || treeEl.classList.contains('hidden')) return;
    var rows = $$('#tree .tree-row');
    var activeVisible = false;
    rows.forEach(function (row) {
      if (row.getAttribute('data-dir') !== '1') {
        var active = row.getAttribute('data-path') === state.active;
        row.classList.toggle('active', active);
        if (active) activeVisible = true;
      } else {
        row.classList.toggle('selected', row.getAttribute('data-path') === state.selectedDir);
      }
    });
    if (activeVisible || !state.active || !state.treeRows.length) return;
    var index = -1;
    for (var i = 0; i < state.treeRows.length; i++) {
      if (!state.treeRows[i].entry.dir && state.treeRows[i].entry.path === state.active) {
        index = i;
        break;
      }
    }
    if (index < 0) return;
    var top = index * TREE_ROW_HEIGHT;
    var current = treeEl.scrollTop;
    var view = treeEl.clientHeight;
    if (top < current || top + TREE_ROW_HEIGHT > current + view) {
      treeEl.scrollTop = Math.max(0, top - Math.floor(view / 3));
      scheduleTreeWindow();
    }
  }

  function refreshTree() {
    state.cache.clear();
    state.quickFiles = null;
    if (fileFilterActive()) {
      state.fileFilterPaths = null;
      loadFilteredTree();
      return;
    }
    rebuildTree();
  }

  /* ---------- tabs / editor ---------- */

  function tabByPath(path) {
    for (var i = 0; i < state.tabs.length; i++) {
      if (state.tabs[i].path === path) return state.tabs[i];
    }
    return null;
  }

  function ensureTabDoc(tab) {
    if (!tab || tab.doc || !window.CodeMirror) return tab && tab.doc;
    tab.doc = CodeMirror.Doc(tab.text || '', modeFor(tab));
    return tab.doc;
  }

  function remapPath(path, oldPath, newPath) {
    if (!path) return path;
    if (path === oldPath) return newPath;
    if (path.indexOf(oldPath + '/') === 0) return newPath + path.slice(oldPath.length);
    return path;
  }

  function remapOpenPaths(oldPath, newPath) {
    state.tabs.forEach(function (tab) {
      tab.path = remapPath(tab.path, oldPath, newPath);
      tab.name = baseName(tab.path);
    });
    state.active = remapPath(state.active, oldPath, newPath);
    state.primaryPath = remapPath(state.primaryPath, oldPath, newPath);
    state.secondaryPath = remapPath(state.secondaryPath, oldPath, newPath);
    [state.cm1, state.cm2].forEach(function (cm) {
      if (cm && cm.__tabPath) cm.__tabPath = remapPath(cm.__tabPath, oldPath, newPath);
    });
  }

  function activeTab() {
    return tabByPath(state.active);
  }

  function touchTabMru(path) {
    if (!path) return;
    state.tabMru = [path].concat(state.tabMru.filter(function (item) { return item !== path; }));
  }

  function editorTabOrder() {
    var order = [];
    function add(path) {
      if (path && tabByPath(path) && order.indexOf(path) < 0) order.push(path);
    }
    add(state.active);
    state.tabMru.forEach(add);
    state.tabs.forEach(function (tab) { add(tab.path); });
    return order;
  }

  function tabPaneForPath(path) {
    if (!state.editorSplit) return 'left';
    if (path === state.secondaryPath) return 'right';
    if (path === state.primaryPath) return 'left';
    return state.activePane === 'right' ? 'right' : 'left';
  }

  function activateTabInOwnPane(path, options) {
    options = options || {};
    options.pane = tabPaneForPath(path);
    return activateTab(path, options);
  }

  function cycleEditorTab(direction) {
    if (!$('#modal-root').classList.contains('hidden')) return;
    if (state.tabs.length < 2) return;
    var now = Date.now();
    if (!state.tabCycle || now - state.tabCycle.at > 1200) {
      state.tabCycle = { order: editorTabOrder(), index: 0, at: now };
    }
    var cycle = state.tabCycle;
    cycle.index = (cycle.index + direction + cycle.order.length) % cycle.order.length;
    cycle.at = now;
    var path = cycle.order[cycle.index];
    if (!path || !tabByPath(path)) return;
    activateTabInOwnPane(path, { keepCycle: true });
  }

  function renderTabs() {
    var el = $('#tabs');
    var toolbar = $('#editor-toolbar');
    var oldTabs = $$('#tabs .tab');
    var oldNodes = Object.create(null);
    var oldRects = Object.create(null);
    oldTabs.forEach(function (tab) {
      var path = tab.getAttribute('data-path');
      if (!path) return;
      oldNodes[path] = tab;
      oldRects[path] = tab.getBoundingClientRect();
    });
    var oldActive = $('#tabs .tab.active');
    var oldActivePath = oldActive ? oldActive.getAttribute('data-path') : '';
    if (!state.tabs.length) {
      if (toolbar) toolbar.classList.add('hidden');
      el.classList.add('hidden');
      el.innerHTML = '';
      animateTabStrip(oldNodes, oldRects, oldActivePath);
      updateTabScrollButtons();
      return;
    }
    if (toolbar) toolbar.classList.remove('hidden');
    el.classList.remove('hidden');
    var activeChanged = oldActivePath !== state.active;
    var previousScroll = el.scrollLeft;
    var html = '';
    state.tabs.forEach(function (tab, index) {
      html += '<div class="tab' + (tab.path === state.active ? ' active' : '') + '" data-index="' + index + '" data-path="' + esc(tab.path) + '" title="' + esc(tab.path) + '">' +
        (tab.dirty ? '<span class="dirty-dot"></span>' : '') +
        '<span class="tab-name">' + esc(tab.name) + '</span>' +
        '<button class="tab-close" title="关闭">' + icon('close') + '</button>' +
        '</div>';
    });
    el.innerHTML = html;
    if (!activeChanged) {
      el.scrollLeft = Math.max(0, Math.min(previousScroll, tabStripMaxScroll()));
    }
    animateTabStrip(oldNodes, oldRects, oldActivePath);
    requestAnimationFrame(function () {
      if (activeChanged || !oldActivePath) scrollActiveTabIntoView();
      updateTabScrollButtons();
    });
  }

  function tabStripMaxScroll() {
    var tabs = $('#tabs');
    if (!tabs) return 0;
    return Math.max(0, tabs.scrollWidth - tabs.clientWidth);
  }

  function updateTabScrollButtons() {
    var tabs = $('#tabs');
    var left = $('#tabs-scroll-left');
    var right = $('#tabs-scroll-right');
    if (!tabs || !left || !right) return;
    var max = tabStripMaxScroll();
    var atStart = tabs.scrollLeft <= 2;
    var atEnd = tabs.scrollLeft >= max - 2;
    left.classList.toggle('hidden', !(max > 2 && !atStart));
    right.classList.toggle('hidden', !(max > 2 && !atEnd));
    var wrap = tabs.parentNode;
    if (wrap) {
      wrap.classList.toggle('has-left', max > 2 && !atStart);
      wrap.classList.toggle('has-right', max > 2 && !atEnd);
    }
  }

  function scrollActiveTabIntoView() {
    var tabs = $('#tabs');
    if (!tabs) return;
    var active = tabs.querySelector('.tab.active');
    if (!active) return;
    var view = tabs.getBoundingClientRect();
    var rect = active.getBoundingClientRect();
    var pad = 26;
    if (rect.left < view.left + pad) {
      tabs.scrollLeft -= (view.left + pad - rect.left);
    } else if (rect.right > view.right - pad) {
      tabs.scrollLeft += (rect.right - (view.right - pad));
    }
    tabs.scrollLeft = Math.max(0, Math.min(tabStripMaxScroll(), tabs.scrollLeft));
  }

  function scrollTabsBy(delta) {
    var tabs = $('#tabs');
    if (!tabs) return;
    tabs.scrollLeft = Math.max(0, Math.min(tabStripMaxScroll(), tabs.scrollLeft + delta));
    updateTabScrollButtons();
  }

  function initTabScroller() {
    var tabs = $('#tabs');
    var left = $('#tabs-scroll-left');
    var right = $('#tabs-scroll-right');
    if (!tabs || !left || !right || tabs.getAttribute('data-scroll-bound')) return;
    tabs.setAttribute('data-scroll-bound', '1');
    var page = function () { return Math.max(180, Math.round(tabs.clientWidth * 0.6)); };
    left.addEventListener('click', function () { scrollTabsBy(-page()); });
    right.addEventListener('click', function () { scrollTabsBy(page()); });
    tabs.addEventListener('scroll', updateTabScrollButtons);
    tabs.addEventListener('wheel', function (ev) {
      var max = tabStripMaxScroll();
      if (max <= 0) return;
      var delta = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
      if (!delta) return;
      if (ev.deltaMode === 1) delta *= 16;
      else if (ev.deltaMode === 2) delta *= tabs.clientWidth;
      ev.preventDefault();
      scrollTabsBy(delta);
    }, { passive: false });
    window.addEventListener('resize', updateTabScrollButtons);
    updateTabScrollButtons();
  }

  function animateTabStrip(oldNodes, oldRects, oldActivePath) {
    if (!motionAllowed() || state.restoring || !state.bootHidden) return;
    var tabs = $$('#tabs .tab');
    var present = Object.create(null);
    var flipped = Object.create(null);
    tabs.forEach(function (tab) {
      var path = tab.getAttribute('data-path');
      if (!path) return;
      present[path] = true;
      var oldRect = oldRects[path];
      if (!oldRect) return;
      var rect = tab.getBoundingClientRect();
      var dx = oldRect.left - rect.left;
      if (Math.abs(dx) < 0.6) return;
      flipped[path] = true;
      tab.animate([
        { transform: 'translateX(' + dx + 'px)' },
        { transform: 'translateX(0)' }
      ], { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
    Object.keys(oldNodes).forEach(function (path) {
      if (present[path]) return;
      var old = oldNodes[path];
      var rect = oldRects[path];
      if (!old || !rect || rect.width <= 0) return;
      var ghost = old.cloneNode(true);
      ghost.classList.add('tab-leaving');
      ghost.setAttribute('aria-hidden', 'true');
      $$('button', ghost).forEach(function (button) { button.tabIndex = -1; });
      ghost.style.left = rect.left + 'px';
      ghost.style.top = rect.top + 'px';
      ghost.style.width = rect.width + 'px';
      ghost.style.height = rect.height + 'px';
      document.body.appendChild(ghost);
      var anim = ghost.animate([
        { opacity: 1, transform: 'translateY(0) scale(1)' },
        { opacity: 0, transform: 'translateY(-3px) scale(.94)' }
      ], { duration: 140, easing: 'ease-in' });
      var remove = function () { if (ghost.parentNode) ghost.parentNode.removeChild(ghost); };
      anim.onfinish = remove;
      anim.oncancel = remove;
      setTimeout(remove, 220);
    });
    if (!oldActivePath || oldActivePath === state.active) return;
    var active = $('#tabs .tab.active');
    if (!active || flipped[state.active]) return;
    active.animate([
      { opacity: .6, transform: 'translateY(2px) scale(.97)' },
      { opacity: 1, transform: 'translateY(0) scale(1)' }
    ], { duration: 160, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }

  function takeOpenOrigin() {
    var origin = state.openOrigin;
    state.openOrigin = null;
    if (origin && Date.now() - origin.t < 1000 && origin.width > 0) return origin;
    var active = $('#tabs .tab.active');
    if (!active) return null;
    var rect = active.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height, t: Date.now() };
  }

  function cancelPaperMotion() {
    state.paperToken++;
    if (state.paperAnim) {
      try { state.paperAnim.cancel(); } catch (err) { /* ignore */ }
      state.paperAnim = null;
    }
    if (state.paperGhost && state.paperGhost.parentNode) {
      state.paperGhost.parentNode.removeChild(state.paperGhost);
    }
    state.paperGhost = null;
  }

  function playPaperFly(origin, host, done) {
    if (!motionAllowed() || !origin || !host) {
      if (done) done();
      return;
    }
    var rect = host.getBoundingClientRect();
    if (rect.width < 120 || rect.height < 100) {
      if (done) done();
      return;
    }
    cancelPaperMotion();
    var token = ++state.paperToken;
    var width = Math.max(160, rect.width - 12);
    var height = Math.max(120, rect.height - 12);
    var ghost = document.createElement('div');
    ghost.className = 'paper-ghost';
    ghost.style.width = width + 'px';
    ghost.style.height = height + 'px';
    var widths = [86, 72, 91, 64, 80, 55, 88, 68, 76, 49, 83, 61];
    var lines = widths.map(function (value) {
      return '<span class="paper-ghost-line" style="width:' + value + '%"></span>';
    }).join('');
    ghost.innerHTML = '<span class="paper-ghost-bar"></span><span class="paper-ghost-title"></span>' + lines;
    document.body.appendChild(ghost);
    state.paperGhost = ghost;
    var destLeft = rect.left + 6;
    var destTop = rect.top + 6;
    var startScale = Math.max(.07, Math.min(.2, (origin.width || 180) / width));
    var midLeft = origin.left + (destLeft - origin.left) * .52;
    var midTop = origin.top + (destTop - origin.top) * .38 - 42;
    var finished = false;
    var finish = function () {
      if (finished) return;
      finished = true;
      if (token === state.paperToken) {
        if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
        state.paperGhost = null;
        state.paperAnim = null;
        if (done) done();
      }
    };
    var anim = ghost.animate([
      { transform: 'translate(' + origin.left + 'px,' + origin.top + 'px) scale(' + startScale + ') rotate(-5deg)', opacity: .55, offset: 0 },
      { transform: 'translate(' + midLeft + 'px,' + midTop + 'px) scale(.58) rotate(1.6deg)', opacity: .92, offset: .55 },
      { transform: 'translate(' + destLeft + 'px,' + destTop + 'px) scale(1) rotate(0deg)', opacity: .94, offset: .86 },
      { transform: 'translate(' + destLeft + 'px,' + destTop + 'px) scale(1.01) rotate(0deg)', opacity: 0, offset: 1 }
    ], { duration: 360, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
    state.paperAnim = anim;
    anim.onfinish = finish;
    anim.oncancel = function () {
      if (token === state.paperToken) finish();
    };
    setTimeout(finish, 620);
  }

  function livePreviewAvailable() {
    var tab = activeTab();
    return !!(tab && state.cm && !state.previewPath && isMarkdown(tab));
  }

  function updateSplitButton() {
    var button = $('#split-editor-btn');
    var statusBtn = $('#view-btn');
    var tab = activeTab();
    var visible = !!tab && state.editorVisible;
    if (button) {
      button.classList.toggle('hidden', !visible);
      button.textContent = state.editorSplit ? '单屏' : '双屏';
      button.classList.toggle('active', !!state.editorSplit);
      button.title = state.editorSplit ? '关闭右侧文件' : '左右两个文件分屏';
    }
    if (statusBtn) {
      statusBtn.classList.toggle('hidden', !visible);
      statusBtn.textContent = state.editorSplit ? '单屏' : '双屏';
    }
    var name = $('#pane-right-name');
    if (name) name.textContent = state.secondaryPath ? baseName(state.secondaryPath) : '选择右侧文件…';
  }

  function initSecondaryEditor() {
    if (state.cm2) return;
    var host = document.getElementById('editor-host-2');
    if (!host || !window.CodeMirror) return;
    state.cm2 = CodeMirror(host, {
      value: '',
      mode: 'text/plain',
      lineNumbers: true,
      lineWrapping: true,
      indentUnit: 4,
      tabSize: 4,
      styleActiveLine: true,
      matchBrackets: true,
      autoCloseBrackets: true,
      viewportMargin: 10,
      extraKeys: {
        'Tab': function (cm) {
          if (cm.somethingSelected()) cm.indentSelection('add');
          else cm.replaceSelection('    ', 'end');
        },
        'Shift-Tab': function (cm) { cm.indentSelection('subtract'); },
        'Ctrl-/': 'toggleComment',
        'Ctrl-Space': 'showTabulariumHints',
        'Ctrl-Tab': function () { cycleEditorTab(1); },
        'Shift-Ctrl-Tab': function () { cycleEditorTab(-1); },
        'Ctrl-PageDown': function () { cycleEditorTab(1); },
        'Ctrl-PageUp': function () { cycleEditorTab(-1); },
        'Alt-PageDown': function () { cycleEditorTab(1); },
        'Alt-PageUp': function () { cycleEditorTab(-1); },
        'Ctrl-Enter': function (cm) { insertLineBelow(cm); },
        'Shift-Ctrl-Enter': function (cm) { insertLineAbove(cm); }
      }
    });
    state.cm2.on('mousedown', function () { focusPane('right'); });
    state.cm2.on('focus', function () { focusPane('right'); });
    state.cm2.on('change', function () {
      if (state.activePane === 'right') onEditorChange(state.cm2);
      scheduleLayoutMarks();
    });
    state.cm2.on('cursorActivity', function () {
      if (state.activePane === 'right') { updateCursor(); scheduleLivePreview(); }
    });
    state.cm2.on('cursorActivity', scheduleOccurrenceHighlight);
    state.cm2.on('change', function () {
      clearOccurrenceMarks();
      scheduleOccurrenceHighlight();
    });
    state.cm2.on('scroll', function () {
      if (state.activePane === 'right') scheduleLivePreviewOnScroll();
      if (state.activePane === 'right' && state.focusMode) scheduleFocusMode();
      scheduleLayoutMarks();
    });
    state.cm2.on('cursorActivity', function () {
      if (state.activePane !== 'right') return;
      if (state.focusMode) applyFocusMode();
      if (state.typewriterMode) centerCursorLine();
    });
  }

  function focusPane(pane) {
    if (pane === 'right' && !state.editorSplit) return;
    if (pane === 'right' && !state.secondaryPath) { startRightPicker(); return; }
    if (state.activePane === pane) return;
    var current = activeTab();
    if (current && state.cm) rememberEditorPosition(current);
    state.activePane = pane;
    state.cm = pane === 'right' ? state.cm2 : state.cm1;
    state.active = pane === 'right' ? state.secondaryPath : state.primaryPath;
    if (state.cm) state.cm.__tabPath = state.active;
    clearOccurrenceMarks();
    scheduleOccurrenceHighlight();
    updateStatus();
    renderTabs();
    updateEditorTitle();
    updateOutline();
    highlightTree();
    updateSplitButton();
    applyLivePreview();
    applyFocusMode();
    scheduleMinimapRender();
    updatePinButton();
    if (state.cm) state.cm.focus();
  }

  function startRightPicker() {
    state.activePane = 'right';
    state.rightPicker = true;
    openQuickOpenModal();
  }

  function setEditorSplit(open) {
    open = !!open;
    var pane = $('#editor-pane-right');
    var splitEl = $('#editor-split');
    if (open) {
      initSecondaryEditor();
      if (!state.cm2) { toast('右侧编辑器没有加载起来', 'error'); return; }
      state.editorSplit = true;
      if (pane) pane.classList.remove('hidden');
      if (splitEl) splitEl.classList.add('split');
      updateSplitButton();
      if (state.secondaryPath) {
        state.activePane = 'right';
        activateTab(state.secondaryPath, { pane: 'right' });
        setTimeout(function () { if (state.cm2) state.cm2.refresh(); }, 30);
      } else {
        startRightPicker();
      }
    } else {
      if (state.secondaryPath) {
        var rightTab = tabByPath(state.secondaryPath);
        if (rightTab && rightTab.dirty && !rightTab.readonly) {
          state.activePane = 'right';
          state.active = state.secondaryPath;
          state.cm = state.cm2;
          saveActive(false, { auto: true });
        }
      }
      state.editorSplit = false;
      if (pane) pane.classList.add('hidden');
      if (splitEl) splitEl.classList.remove('split');
      state.activePane = 'left';
      state.cm = state.cm1;
      if (state.primaryPath) activateTab(state.primaryPath, { pane: 'left' });
      else showWelcome(true);
      updateSplitButton();
    }
  }

  function toggleEditorSplit() {
    setEditorSplit(!state.editorSplit);
  }

  function clearFocusClasses(cm) {
    if (!cm || !cm.__focusLines) return;
    cm.__focusLines.forEach(function (line) { cm.removeLineClass(line, 'wrap', 'cm-focus-dim'); });
    cm.__focusLines = [];
  }

  function applyFocusMode() {
    if (!state.cm) return;
    clearFocusClasses(state.cm1);
    clearFocusClasses(state.cm2);
    if (!state.focusMode || !state.editorVisible) return;
    var cursor = state.cm.getCursor().line;
    var view = state.cm.getViewport();
    var lines = [];
    for (var i = view.from; i <= view.to; i++) {
      if (Math.abs(i - cursor) <= 2) continue;
      state.cm.addLineClass(i, 'wrap', 'cm-focus-dim');
      lines.push(i);
    }
    state.cm.__focusLines = lines;
  }

  function scheduleFocusMode() {
    if (!state.focusMode || state.focusTimer) return;
    state.focusTimer = requestAnimationFrame(function () {
      state.focusTimer = null;
      applyFocusMode();
    });
  }

  function centerCursorLine() {
    if (!state.typewriterMode || !state.cm || !state.editorVisible) return;
    var info = state.cm.getScrollInfo();
    var coords = state.cm.charCoords(state.cm.getCursor(), 'local');
    state.cm.scrollTo(null, Math.max(0, coords.top - info.clientHeight / 2));
  }

  function toggleFocusMode() {
    state.focusMode = !state.focusMode;
    try { localStorage.setItem('tabularium.focusMode', state.focusMode ? '1' : '0'); } catch (err) { /* ignore */ }
    applyFocusMode();
    toast(state.focusMode ? '已开启专注模式' : '已关闭专注模式', 'ok');
  }

  function toggleTypewriterMode() {
    state.typewriterMode = !state.typewriterMode;
    try { localStorage.setItem('tabularium.typewriterMode', state.typewriterMode ? '1' : '0'); } catch (err) { /* ignore */ }
    if (state.typewriterMode) centerCursorLine();
    toast(state.typewriterMode ? '已开启打字机模式' : '已关闭打字机模式', 'ok');
  }

  function clearMarkList(cm, key) {
    if (!cm || !cm[key]) return;
    cm[key].forEach(function (mark) { try { mark.clear(); } catch (err) { /* ignore */ } });
    cm[key] = [];
  }

  function markRange(cm, line, start, end, cls, list, limit) {
    if (end <= start || list.length >= limit) return;
    list.push(cm.markText({ line: line, ch: start }, { line: line, ch: end }, { className: cls }));
  }

  function renderLayoutMarks(cm, tab) {
    if (!cm) return;
    clearMarkList(cm, '__indentMarks');
    clearMarkList(cm, '__bracketMarks');
    cm.__indentMarks = [];
    cm.__bracketMarks = [];
    if (!tab || !state.editorVisible) return;
    if (!state.indentGuides && !state.bracketColor) return;
    var total = cm.lineCount();
    var view = cm.getViewport();
    var startLine = total <= 500 ? 0 : Math.max(0, view.from - 80);
    var endLine = total <= 500 ? total - 1 : Math.min(total - 1, view.to + 80);
    cm.getWrapperElement().style.setProperty('--indent-step', Math.max(14, cm.defaultCharWidth() * 4) + 'px');
    var depth = 0;
    var inSingle = false;
    var inDouble = false;
    var inBacktick = false;
    var inBlockComment = false;
    var inFence = false;
    for (var i = startLine; i <= endLine; i++) {
      var text = cm.getLine(i) || '';
      if (/^\s*```/.test(text)) {
        inFence = !inFence;
        inBacktick = false;
        continue;
      }
      if (state.indentGuides) {
        var indent = /^\s*/.exec(text)[0].length;
        if (indent >= 4) markRange(cm, i, 0, indent, 'cm-indent-guide', cm.__indentMarks, 500);
      }
      if (!state.bracketColor) continue;
      var j = 0;
      var lineComment = false;
      while (j < text.length) {
        var ch = text.charAt(j);
        var next = text.charAt(j + 1);
        if (inBlockComment) {
          if (ch === '*' && next === '/') { inBlockComment = false; j += 2; }
          else j++;
          continue;
        }
        if (inSingle) {
          if (ch === "'" && next === "'") { j += 2; continue; }
          if (ch === "'") inSingle = false;
          j++;
          continue;
        }
        if (inDouble) {
          if (ch === '"' && next === '"') { j += 2; continue; }
          if (ch === '"') inDouble = false;
          j++;
          continue;
        }
        if (inBacktick) {
          if (ch === '`') inBacktick = false;
          j++;
          continue;
        }
        if (lineComment) break;
        if (ch === '-' && next === '-') { lineComment = true; break; }
        if (ch === '/' && next === '*') { inBlockComment = true; j += 2; continue; }
        if (ch === "'") { inSingle = true; j++; continue; }
        if (ch === '"') { inDouble = true; j++; continue; }
        if (ch === '`' && !inFence) { inBacktick = true; j++; continue; }
        if (ch === '(' || ch === '[' || ch === '{') {
          markRange(cm, i, j, j + 1, 'cm-bracket-' + (depth % 3), cm.__bracketMarks, 1200);
          depth++;
        } else if (ch === ')' || ch === ']' || ch === '}') {
          depth = Math.max(0, depth - 1);
          markRange(cm, i, j, j + 1, 'cm-bracket-' + (depth % 3), cm.__bracketMarks, 1200);
        }
        j++;
      }
    }
  }

  function refreshLayoutMarks() {
    state.layoutTimer = null;
    renderLayoutMarks(state.cm1, livePaneTab(state.cm1));
    if (state.editorSplit && state.cm2) renderLayoutMarks(state.cm2, livePaneTab(state.cm2));
  }

  function scheduleLayoutMarks() {
    clearTimeout(state.layoutTimer);
    if (!state.indentGuides && !state.bracketColor) return;
    state.layoutTimer = setTimeout(refreshLayoutMarks, 120);
  }

  function toggleIndentGuides() {
    state.indentGuides = !state.indentGuides;
    try { localStorage.setItem('tabularium.indentGuides', state.indentGuides ? '1' : '0'); } catch (err) { /* ignore */ }
    if (!state.indentGuides) {
      clearMarkList(state.cm1, '__indentMarks');
      if (state.cm2) clearMarkList(state.cm2, '__indentMarks');
    } else {
      scheduleLayoutMarks();
    }
    toast(state.indentGuides ? '已开启缩进参考线' : '已关闭缩进参考线', 'ok');
  }

  function toggleBracketColor() {
    state.bracketColor = !state.bracketColor;
    try { localStorage.setItem('tabularium.bracketColor', state.bracketColor ? '1' : '0'); } catch (err) { /* ignore */ }
    if (!state.bracketColor) {
      clearMarkList(state.cm1, '__bracketMarks');
      if (state.cm2) clearMarkList(state.cm2, '__bracketMarks');
    } else {
      scheduleLayoutMarks();
    }
    toast(state.bracketColor ? '已开启括号配色' : '已关闭括号配色', 'ok');
  }

  function updateLivePreviewButton() {
    var button = $('#live-preview-btn');
    var fullButton = $('#preview-md-btn');
    if (!button) return;
    var available = livePreviewAvailable();
    button.classList.toggle('hidden', !available);
    if (fullButton) fullButton.classList.toggle('hidden', !available);
    if (!available) return;
    button.textContent = state.livePreview ? '源码' : '即时';
    button.classList.toggle('active', !!state.livePreview);
    button.title = state.livePreview ? '当前为即时渲染；点击切回源码' : '当前为源码；点击开启即时渲染';
  }

  function livePaneTab(cm) {
    if (cm === state.cm2) return tabByPath(state.secondaryPath);
    return tabByPath(state.primaryPath) || (state.activePane === 'left' ? activeTab() : null);
  }

  function clearLiveMarks(cm) {
    var target = cm || state.cm;
    if (!target || !target.__liveMarks || !target.__liveMarks.length) return;
    target.__liveMarks.forEach(function (mark) {
      try { mark.clear(); } catch (err) { /* ignore */ }
    });
    target.__liveMarks = [];
  }

  function clearAllLiveMarks() {
    clearLiveMarks(state.cm1);
    clearLiveMarks(state.cm2);
  }

  function scheduleLivePreview() {
    clearTimeout(state.liveTimer);
    if (!state.livePreview) {
      clearAllLiveMarks();
      return;
    }
    state.liveTimer = setTimeout(refreshLivePreview, 55);
  }

  function scheduleLivePreviewOnScroll() {
    if (!state.livePreview) return;
    if (state.cm && state.cm.lineCount() <= 500) return;
    clearTimeout(state.liveScrollTimer);
    state.liveScrollTimer = setTimeout(function () {
      if (state.livePreview) refreshLivePreview();
    }, 180);
  }

  function refreshLivePreview() {
    state.liveTimer = null;
    if (state.liveBusy || !state.livePreview) return;
    state.liveBusy = true;
    try {
      renderLivePane(state.cm1, livePaneTab(state.cm1));
      if (state.editorSplit && state.cm2) renderLivePane(state.cm2, livePaneTab(state.cm2));
    } finally {
      state.liveBusy = false;
    }
  }

  function renderLivePane(cm, tab) {
    if (!cm) return;
    clearLiveMarks(cm);
    if (!tab || !isMarkdown(tab) || state.previewPath) return;
    if (cm.somethingSelected()) return;
    var total = cm.lineCount();
    var view = cm.getViewport();
    var allVisible = total <= 500;
    var startLine = allVisible ? 0 : Math.max(0, view.from - 80);
    var endLine = allVisible ? total - 1 : Math.min(total - 1, view.to + 80);
    var cursorLine = cm.getCursor().line;
    var frontEnd = -1;
    var first = cm.getLine(0) || '';
    if (/^\uFEFF?---\s*$/.test(first)) {
      for (var f = 1; f < Math.min(total, 200); f++) {
        if (/^---\s*$/.test(cm.getLine(f) || '')) { frontEnd = f; break; }
      }
    }
    var fence = false;
    for (var s = 0; s < startLine; s++) {
      if (/^\s*```/.test(cm.getLine(s) || '')) fence = !fence;
    }
    var marks = [];
    cm.__liveMarks = marks;
    var hide = function (line, start, end) {
      if (end <= start || marks.length >= 900) return;
      marks.push(cm.markText({ line: line, ch: start }, { line: line, ch: end }, {
        replacedWith: document.createTextNode(''),
        atomic: true
      }));
    };
    var style = function (line, start, end, cls) {
      if (end <= start || marks.length >= 900) return;
      marks.push(cm.markText({ line: line, ch: start }, { line: line, ch: end }, { className: cls }));
    };
    for (var i = startLine; i <= endLine; i++) {
      if (i === cursorLine || i <= frontEnd) continue;
      var text = cm.getLine(i) || '';
      if (!text) continue;
      if (/^\s*```/.test(text)) {
        hide(i, 0, text.length);
        fence = !fence;
        continue;
      }
      if (fence) continue;
      var match;
      if ((match = /^(#{1,6})(\s+)(.*)$/.exec(text))) {
        hide(i, 0, match[1].length + match[2].length);
        style(i, match[1].length + match[2].length, text.length, 'md-live-h' + match[1].length);
        continue;
      }
      if ((match = /^(\s*>\s?)(.*)$/.exec(text))) {
        hide(i, 0, match[1].length);
        style(i, match[1].length, text.length, 'md-live-quote');
      }
      if ((match = /^(\s*[-*+]\s+)\[([ xX])\]\s+/.exec(text))) {
        var box = document.createElement('span');
        box.className = 'md-live-check';
        box.textContent = match[2].toLowerCase() === 'x' ? '☑ ' : '☐ ';
        marks.push(cm.markText({ line: i, ch: 0 }, { line: i, ch: match[0].length }, {
          replacedWith: box,
          atomic: true
        }));
      }
      if (/^\s*!\[/.test(text)) continue;
      var codeRe = /`([^`]+)`/g;
      while ((match = codeRe.exec(text))) {
        hide(i, match.index, match.index + 1);
        style(i, match.index + 1, match.index + 1 + match[1].length, 'md-live-code');
        hide(i, match.index + 1 + match[1].length, match.index + match[0].length);
      }
      var boldRe = /\*\*([^*]+)\*\*/g;
      while ((match = boldRe.exec(text))) {
        hide(i, match.index, match.index + 2);
        style(i, match.index + 2, match.index + 2 + match[1].length, 'md-live-bold');
        hide(i, match.index + 2 + match[1].length, match.index + match[0].length);
      }
      var strikeRe = /~~([^~]+)~~/g;
      while ((match = strikeRe.exec(text))) {
        hide(i, match.index, match.index + 2);
        style(i, match.index + 2, match.index + 2 + match[1].length, 'md-live-strike');
        hide(i, match.index + 2 + match[1].length, match.index + match[0].length);
      }
      var italicRe = /(^|[^*])\*([^*\n]+)\*(?!\*)/g;
      while ((match = italicRe.exec(text))) {
        var italicStart = match.index + match[1].length;
        hide(i, italicStart, italicStart + 1);
        style(i, italicStart + 1, italicStart + 1 + match[2].length, 'md-live-italic');
        hide(i, italicStart + 1 + match[2].length, italicStart + match[0].length - match[1].length);
      }
      var linkRe = /\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
      while ((match = linkRe.exec(text))) {
        hide(i, match.index, match.index + 1);
        style(i, match.index + 1, match.index + 1 + match[1].length, 'md-live-link');
        hide(i, match.index + 1 + match[1].length, match.index + match[0].length);
      }
    }
  }

  function applyLivePreview() {
    updateLivePreviewButton();
    if (state.livePreview) scheduleLivePreview();
    else clearAllLiveMarks();
  }

  function toggleLivePreview() {
    if (!livePreviewAvailable()) { toast('即时渲染只用于 Markdown 文件', 'error'); return; }
    state.livePreview = !state.livePreview;
    try { localStorage.setItem('tabularium.livePreview', state.livePreview ? '1' : '0'); } catch (err) { /* ignore */ }
    applyLivePreview();
    if (state.cm) state.cm.focus();
    toast(state.livePreview ? '已开启即时渲染' : '已切回源码', 'ok');
  }

  function showWelcome(show) {
    var welcome = $('#welcome'), editor = $('#editor-area'), ws = $('#reader-workspace');
    var rep = repState();
    if (show) {
      if (rep.active) {
        state.welcomeOverReader = true;
        if (ws) ws.classList.add('hidden');
        document.body.classList.remove('reader-mode');
      }
      welcome.classList.remove('hidden');
      editor.classList.add('hidden');
      state.editorVisible = false;
      closeProjectPop();
      updateWelcome();
      updatePinButton();
      updateProjectChip();
      return;
    }
    if (state.welcomeOverReader && rep.active) {
      state.welcomeOverReader = false;
      welcome.classList.add('hidden');
      editor.classList.add('hidden');
      if (ws) ws.classList.remove('hidden');
      document.body.classList.add('reader-mode');
      state.editorVisible = false;
      updateWelcome();
      updatePinButton();
      updateProjectChip();
      var article = $('#reader-article');
      if (article && !article.classList.contains('hidden')) setTimeout(function () {
        try { article.focus({ preventScroll: true }); } catch (err) { article.focus(); }
      }, 0);
      return;
    }
    state.welcomeOverReader = false;
    welcome.classList.add('hidden');
    editor.classList.remove('hidden');
    state.editorVisible = true;
    updatePinButton();
    updateProjectChip();
    if (!show && state.cm) {
      setTimeout(function () { state.cm.refresh(); }, 0);
    }
  }

  function openFile(path, options) {
    options = options || {};
    if (isOfficePath(path)) {
      openDocPreview(path);
      return Promise.resolve(null);
    }
    var requestId = options.activate === false ? 0 : ++state.openSeq;
    var workspaceAtStart = state.workspace;
    var existing = tabByPath(path);
    if (existing) {
      if (options.activate !== false) activateTab(path, options);
      return Promise.resolve(existing);
    }
    var origin = options.activate === false ? null : (options.origin || takeOpenOrigin());
    return api.get(withQuery('/api/file', 'path', path)).then(function (data) {
      if (state.workspace !== workspaceAtStart) return null;
      var file = data.file;
      var current = tabByPath(file.path);
      if (current) {
        if (options.activate !== false && requestId === state.openSeq) activateTab(current.path, options);
        return current;
      }
      var tab = {
        path: file.path,
        name: baseName(file.path),
        text: file.text,
        savedText: file.text,
        encoding: file.encoding,
        eol: file.eol,
        mtime: file.mtime,
        readonly: !!file.readonly,
        mount: !!file.mount,
        dirty: false,
        dialect: detectDialect(file.text),
        cursor: { line: 0, ch: 0 },
        scroll: { left: 0, top: 0 },
        doc: null,
        loading: false,
        savePromise: null,
        pendingSave: null
      };
      state.tabs.push(tab);
      renderTabs();
      if (options.activate !== false && requestId === state.openSeq) {
        activateTab(tab.path, { paper: !!origin, origin: origin, pane: options.pane });
      }
      if (!options.silent) saveStateSoon();
      return tab;
    }).catch(function (err) {
      toast(err.message, 'error');
      return null;
    });
  }

  function reloadFileTab(path) {
    var tab = tabByPath(path);
    if (!tab) return;
    api.get(withQuery('/api/file', 'path', path)).then(function (data) {
      var file = data.file;
      var current = tabByPath(path);
      if (!current) return;
      current.text = file.text;
      current.savedText = file.text;
      current.mtime = file.mtime;
      current.readonly = !!file.readonly;
      current.mount = !!file.mount;
      current.dirty = false;
      current.loading = true;
      ensureTabDoc(current);
      if (current.doc) {
        current.doc.setValue(file.text);
        current.doc.clearHistory();
      }
      current.loading = false;
      if (state.active === path && state.cm) {
        if (current.doc && state.cm.getDoc() !== current.doc) state.cm.swapDoc(current.doc);
        loadBookmarksFor(path);
        state.cm.setCursor({ line: 0, ch: 0 });
        updateStatus();
      }
      renderTabs();
    }).catch(function () { /* optional */ });
  }

  function isOfficePath(path) {
    var ext = String(path || '').split('.').pop().toLowerCase();
    return ext === 'docx' || ext === 'xlsx' || ext === 'pptx' || ext === 'pdf' ||
      ext === 'wps' || ext === 'et' || ext === 'doc' || ext === 'xls' ||
      ext === 'ppt' || ext === 'dps';
  }

  function hideDocPreview(refresh) {
    state.previewPath = '';
    $('#doc-preview').classList.add('hidden');
    $('#doc-preview-body').innerHTML = '';
    if (refresh) {
      if (activeTab()) showWelcome(false);
      else showWelcome(true);
      updateStatus();
      updateEditorTitle();
      renderPinPane(true);
      refreshProjectStatus(true);
      if (state.cm) setTimeout(function () { state.cm.refresh(); }, 0);
    }
  }

  function renderSheet(index) {
    var sheets = state.previewSheets || [];
    var sheet = sheets[index];
    if (!sheet) return;
    var tabs = sheets.map(function (item, idx) {
      return '<button class="sheet-tab' + (idx === index ? ' active' : '') + '" data-sheet="' + idx + '">' + esc(item.name) + '</button>';
    }).join('');
    var rows = sheet.rows || [];
    var table = rows.map(function (row, rowIndex) {
      var cells = row.map(function (cell) {
        var tag = rowIndex === 0 ? 'th' : 'td';
        return '<' + tag + '>' + esc(cell) + '</' + tag + '>';
      }).join('');
      return '<tr>' + cells + '</tr>';
    }).join('');
    $('#doc-preview-body').innerHTML =
      (state.previewNote ? '<div class="office-note">' + esc(state.previewNote) + '</div>' : '') +
      (sheets.length > 1 ? '<div class="sheet-tabs">' + tabs + '</div>' : '') +
      '<table class="xlsx-table"><tbody>' + table + '</tbody></table>';
  }

  function renderDocPreview(path, preview) {
    var body = $('#doc-preview-body');
    state.previewNote = preview.note || '';
    if (preview.kind === 'pdf') {
      var url = '/api/raw?path=' + encodeURIComponent(path) + '&t=' + encodeURIComponent(state.token);
      body.innerHTML = '<iframe class="pdf-frame" src="' + esc(url) + '" title="PDF 预览"></iframe>' +
        '<div class="office-note">PDF 由 Chrome 内置阅读器显示，不参与全文搜索。' +
        ' 如果空白，<a href="' + esc(url) + '" target="_blank" rel="noopener">在新窗口打开</a>。</div>';
      return;
    }
    if (preview.kind === 'pptx') {
      var slides = preview.slides || [];
      if (!slides.length) {
        body.innerHTML = '<div class="unsupported-box"><h2>这个演示文稿没有可显示的文字</h2></div>';
        return;
      }
      var deck = '<div class="pptx-deck">' + slides.map(function (slide) {
        var lines = slide.lines || [];
        var title = slide.title || ('第 ' + slide.index + ' 页');
        var rest = lines.slice(1);
        return '<section class="pptx-slide">' +
          '<div class="pptx-slide-no">第 ' + slide.index + ' 页</div>' +
          '<h3>' + esc(title) + '</h3>' +
          (rest.length ? rest.map(function (line) { return '<p>' + esc(line) + '</p>'; }).join('') : '') +
          '</section>';
      }).join('') + '</div>';
      body.innerHTML = (state.previewNote ? '<div class="office-note">' + esc(state.previewNote) + '</div>' : '') + deck +
        (preview.truncated ? '<div class="office-note">幻灯片较多，只显示前 300 页。</div>' : '');
      return;
    }
    if (preview.kind === 'docx') {
      var blocks = preview.blocks || [];
      var html = '<div class="markdown-body office-doc">';
      blocks.forEach(function (block) {
        if (block.type === 'table') {
          var rows = (block.rows || []).map(function (row) {
            return '<tr>' + row.map(function (cell) { return '<td>' + esc(cell) + '</td>'; }).join('') + '</tr>';
          }).join('');
          html += '<table><tbody>' + rows + '</tbody></table>';
        } else {
          var tag = /^h[1-6]$/.test(block.type) ? block.type : 'p';
          html += '<' + tag + '>' + esc(block.text || '') + '</' + tag + '>';
        }
      });
      html += '</div>';
      body.innerHTML = (state.previewNote ? '<div class="office-note">' + esc(state.previewNote) + '</div>' : '') + html;
      return;
    }
    if (preview.kind === 'xlsx') {
      state.previewSheets = preview.sheets || [];
      if (!state.previewSheets.length) {
        body.innerHTML = '<div class="unsupported-box"><h2>这个表格是空的</h2></div>';
        return;
      }
      renderSheet(0);
      return;
    }
    var message = preview.message || '无法直接预览这个文件。';
    body.innerHTML = '<div class="unsupported-box"><h2>无法直接预览</h2><p>' + esc(message) + '</p>' +
      '<p>可以点右上角「用系统程序打开」，或把它另存为 DOCX / XLSX 后再预览。' +
      'WPS 的 .wps / .et 若是旧版二进制格式，浏览器不能直接解析；装了本机 WPS 时应用会尝试转成 DOCX / XLSX。</p></div>';
  }

  function openDocPreview(path) {
    if (!state.workspace) { toast('先选择工作区', 'error'); return; }
    closeFindBar(false);
    hideDocPreview(false);
    state.previewPath = path;
    state.selectedDir = dirName(path);
    state.previewSheets = [];
    state.previewNote = '';
    closeProjectPop();
    updateProjectChip();
    $('#welcome').classList.add('hidden');
    $('#editor-area').classList.add('hidden');
    $('#doc-preview').classList.remove('hidden');
    $('#doc-preview-title').textContent = baseName(path);
    $('#doc-preview-body').innerHTML = '<div class="office-note">读取中…</div>';
    document.title = baseName(path) + ' · Tabularium';
    updateStatus();
    api.get(withQuery('/api/preview', 'path', path)).then(function (data) {
      renderDocPreview(path, data.preview || {});
    }).catch(function (err) {
      $('#doc-preview-body').innerHTML = '<div class="unsupported-box"><h2>预览失败</h2><p>' + esc(err.message) + '</p></div>';
    });
  }

  function openWithSystem() {
    if (!state.previewPath) return;
    api.post('/api/open-external', { path: state.previewPath }).then(function () {
      toast('已交给系统默认程序打开', 'ok');
    }).catch(function (err) { toast(err.message, 'error'); });
  }

  function rememberEditorPosition(tab) {
    if (!tab || !state.cm) return;
    if (state.cm.__tabPath && state.cm.__tabPath !== tab.path) return;
    tab.text = state.cm.getValue();
    tab.cursor = state.cm.getCursor();
    var info = state.cm.getScrollInfo();
    tab.scroll = { left: info.left, top: info.top };
  }

  function activateTab(path, options) {
    options = options || {};
    var tab = tabByPath(path);
    if (!tab) return;
    if (!options.keepCycle) state.tabCycle = null;
    var requestedPane = options.pane === 'right' ? 'right' : (options.pane === 'left' ? 'left' : '');
    var pane = requestedPane || ((state.editorSplit && state.activePane === 'right') ? 'right' : 'left');
    if (pane === 'right' && !state.editorSplit) pane = 'left';
    if (pane === 'right') state.activePane = 'right';
    else if (requestedPane === 'left') state.activePane = 'left';
    if (state.editorSplit) {
      if (pane === 'right' && path === state.primaryPath) {
        toast('这个文件已经在左侧了', 'error');
        return;
      }
      if (pane === 'left' && path === state.secondaryPath) {
        toast('这个文件已经在右侧了', 'error');
        return;
      }
    }
    closeSqlMenu();
    hideDocPreview(false);
    closeFindBar(false);
    closeProjectPop();
    endColumnKeyboard(false);
    var previous = activeTab();
    var sameTab = !!(previous && previous.path === path);
    if (previous && state.editorVisible && previous.path !== path) rememberEditorPosition(previous);
    if (previous && previous.dirty && !previous.readonly) saveActive(false, { auto: true });
    var host = pane === 'right' ? $('#editor-host-2') : $('#editor-host');
    state.cm = pane === 'right' ? state.cm2 : state.cm1;
    var canMotion = motionAllowed() && state.bootHidden && !state.restoring;
    if (state.editorAnim) {
      try { state.editorAnim.cancel(); } catch (err) { /* ignore */ }
      state.editorAnim = null;
    }
    cancelPaperMotion();
    if (host) host.classList.remove('paper-waiting');
    var paper = !!(canMotion && options.paper && options.origin && host);
    if (paper) host.classList.add('paper-waiting');
    state.active = path;
    touchTabMru(path);
    if (pane === 'right') state.secondaryPath = path;
    else state.primaryPath = path;
    state.selectedDir = dirName(tab.path);
    state.hintCache = null;
    clearTimeout(state.occurrenceTimer);
    clearOccurrenceMarks();
    state.refsLastToken = '';
    state.project = null;
    showWelcome(false);
    if (state.cm) {
      ensureTabDoc(tab);
      state.cm.setOption('mode', modeFor(tab));
      state.cm.setOption('readOnly', !!tab.readonly && !tab.mount);
      tab.loading = true;
      if (tab.doc && state.cm.getDoc() !== tab.doc) state.cm.swapDoc(tab.doc);
      tab.loading = false;
      state.cm.__tabPath = path;
      if (pane === 'left') loadBookmarksFor(path);
      var pos = tab.cursor || { line: 0, ch: 0 };
      state.cm.setCursor(pos.line, pos.ch);
      if (tab.scroll) state.cm.scrollTo(tab.scroll.left, tab.scroll.top);
      else state.cm.scrollTo(0, 0);
    }
    renderTabs();
    updateStatus();
    highlightTree();
    updateEditorTitle();
    updateOutline();
    applyView(true);
    renderPinPane(true);
    updatePinButton();
    refreshProjectStatus(true);
    if (state.searchHighlightQuery) applySearchHighlights(tab, state.searchHighlightQuery);
    scheduleMinimapRender();
    setTimeout(scheduleMinimapViewport, 0);
    if (pane === 'right' && state.cm2) setTimeout(function () { state.cm2.refresh(); }, 0);
    applyLivePreview();
    applyFocusMode();
    scheduleLayoutMarks();
    if (state.typewriterMode) centerCursorLine();
    if (host && !sameTab && canMotion && state.editorVisible) {
      if (paper) {
        playPaperFly(options.origin, host, function () {
          if (host) host.classList.remove('paper-waiting');
        });
      } else {
        if (state.editorAnim) {
          try { state.editorAnim.cancel(); } catch (err) { /* ignore */ }
        }
        state.editorAnim = host.animate([
          { opacity: .5 },
          { opacity: 1 }
        ], { duration: 160, easing: 'ease-out' });
      }
    } else if (host && paper) {
      host.classList.remove('paper-waiting');
    }
    if (!state.restoring) {
      saveStateSoon();
      clearTimeout(state.autoTimer);
      if (tab.dirty) scheduleAutoSave();
      setTimeout(function () { if (state.cm) state.cm.focus(); }, 0);
    }
  }

  function updateEditorTitle() {
    var tab = activeTab();
    if (!tab) { updateWorkspaceLabel(); return; }
    document.title = tab.name + ' · Tabularium';
  }

  function closeTab(path) {
    var tab = tabByPath(path);
    if (!tab) return;
    var doClose = function () {
      clearTimeout(state.autoTimer);
      if (path === state.secondaryPath) {
        state.secondaryPath = '';
        if (state.activePane === 'right') {
          state.activePane = 'left';
          state.cm = state.cm1;
        }
      }
      if (path === state.primaryPath) state.primaryPath = '';
      var index = state.tabs.indexOf(tab);
      state.tabs.splice(index, 1);
      state.tabMru = state.tabMru.filter(function (item) { return item !== path; });
      state.tabCycle = null;
      if (state.active === path) {
        state.active = '';
        var next = state.tabs[Math.min(index, state.tabs.length - 1)];
        if (next) activateTabInOwnPane(next.path);
        else {
          showWelcome(true);
          state.bookmarkActive = [];
          refreshBookmarkGutter();
          renderTabs();
          updateStatus();
          updateEditorTitle();
        }
      } else {
        renderTabs();
      }
      var current = activeTab();
      if (current && current.dirty) scheduleAutoSave();
      if (!state.secondaryPath && state.editorSplit) {
        state.editorSplit = false;
        var rightPane = $('#editor-pane-right');
        var splitEl = $('#editor-split');
        if (rightPane) rightPane.classList.add('hidden');
        if (splitEl) splitEl.classList.remove('split');
        updateSplitButton();
      }
      saveStateSoon();
    };
    if (tab.dirty) {
      confirmModal('关闭「' + tab.name + '」？', '这个文件有未保存的修改，关闭后会丢失。').then(function (ok) {
        if (ok) doClose();
      });
    } else {
      doClose();
    }
  }

  function closeTabsUnder(path) {
    clearTimeout(state.autoTimer);
    var prefix = path + '/';
    var affected = state.tabs.filter(function (tab) {
      return tab.path === path || tab.path.indexOf(prefix) === 0;
    });
    if (!affected.length) return;
    state.tabs = state.tabs.filter(function (tab) {
      return !(tab.path === path || tab.path.indexOf(prefix) === 0);
    });
    if (affected.some(function (tab) { return tab.path === state.active; })) {
      state.active = '';
      var next = state.tabs[0];
      if (next) activateTab(next.path);
      else { showWelcome(true); updateStatus(); updateEditorTitle(); }
    }
    renderTabs();
    saveStateSoon();
  }

  function onEditorChange(cm) {
    if (state.columnKeyMode) endColumnKeyboard(false);
    var editor = cm || state.cm;
    var tab = activeTab();
    if (!tab || tab.loading || !editor) return;
    if (editor.__tabPath && editor.__tabPath !== tab.path) return;
    if (state.findOpen && !state.findUpdating) scheduleFind();
    state.hintCache = null;
    tab.text = editor.getValue();
    var wasDirty = tab.dirty;
    tab.dirty = tab.text !== tab.savedText;
    if (wasDirty !== tab.dirty) renderTabs();
    updateStatus();
    scheduleOutline();
    schedulePreview();
    schedulePinRender();
    scheduleAutoSave();
  }

  function updateTabDirty() {
    var tab = activeTab();
    if (!tab || !state.cm) return;
    if (state.cm.__tabPath && state.cm.__tabPath !== tab.path) return;
    var wasDirty = tab.dirty;
    tab.dirty = state.cm.getValue() !== tab.savedText;
    if (wasDirty !== tab.dirty) renderTabs();
    updateStatus();
  }

  function scheduleAutoSave() {
    clearTimeout(state.autoTimer);
    state.autoTimer = setTimeout(function () {
      var tab = activeTab();
      if (tab && tab.dirty && !tab.readonly) saveActive(false, { auto: true });
    }, 3000);
  }

  function saveMountToInbox(tab) {
    if (!tab || !state.cm) return;
    toast('挂载文件只读，正在另存到 _inbox…', 'ok');
    api.post('/api/file/inbox', {
      path: tab.path,
      text: state.cm.getValue(),
      encoding: tab.encoding,
      eol: tab.eol
    }).then(function (data) {
      openFile(data.file.path);
      toast('已另存到 ' + data.file.path, 'ok');
    }).catch(function (err) {
      toast(err.message, 'error');
    });
  }

  function saveTab(tab, text, force, options) {
    options = options || {};
    if (!tab) return;
    if (tab.readonly) {
      if (tab.mount) {
        if (!options.auto) saveMountToInbox(tab);
        return;
      }
      if (!options.auto) toast('这个文件是只读的', 'error');
      return;
    }
    if (tab.savePromise) {
      if (!options.auto) tab.pendingSave = { text: text, force: force, options: options };
      return tab.savePromise;
    }
    if (typeof text !== 'string') text = tab.text || '';
    tab.text = text;
    var payload = {
      path: tab.path,
      text: text,
      encoding: tab.encoding,
      eol: tab.eol,
      expectedMtime: force ? null : tab.mtime
    };
    var finishSave = function () {
      tab.savePromise = null;
      if (tab.pendingSave && tabByPath(tab.path) === tab) {
        var pending = tab.pendingSave;
        tab.pendingSave = null;
        var latest = (activeTab() === tab && state.cm &&
          (!state.cm.__tabPath || state.cm.__tabPath === tab.path))
          ? state.cm.getValue() : (tab.text || pending.text);
        setTimeout(function () {
          saveTab(tab, latest, pending.force, pending.options);
        }, 0);
      }
    };
    var request = api.put('/api/file', payload).then(function (data) {
      var editorMatches = activeTab() === tab && state.cm &&
        (!state.cm.__tabPath || state.cm.__tabPath === tab.path);
      var current = editorMatches ? state.cm.getValue() : (tab.text || text);
      tab.text = current;
      tab.savedText = text;
      tab.mtime = data.file.mtime;
      tab.dirty = current !== text;
      tab.encoding = data.file.encoding || tab.encoding;
      tab.eol = data.file.eol || tab.eol;
      if (activeTab() === tab) clearTimeout(state.autoTimer);
      renderTabs();
      updateStatus();
      if (tab.dirty && activeTab() === tab) scheduleAutoSave();
      if (state.sideMode === 'refs') {
        refreshRefsIndex();
        if ($('#refs-input').value.trim()) runRefs();
      }
      applyHonorPayload(data);
      if (!options.auto) toast('已保存', 'ok');
    }).catch(function (err) {
      if (err.status === 409) {
        tab.pendingSave = null;
        if (options.auto) {
          toast('文件已在外部修改，自动保存已暂停', 'error');
          return;
        }
        confirmModal('文件已在外部修改', '保存前它被别的程序改过了。仍然用当前内容覆盖吗？').then(function (ok) {
          if (tabByPath(tab.path) !== tab) return;
          if (!ok) {
            reloadTab(tab);
            return;
          }
          var latest = (activeTab() === tab && state.cm &&
            (!state.cm.__tabPath || state.cm.__tabPath === tab.path))
            ? state.cm.getValue() : (tab.text || text);
          saveTab(tab, latest, true, { auto: false });
        });
      } else {
        if (!options.auto) toast(err.message, 'error');
      }
    });
    tab.savePromise = request.then(finishSave, finishSave);
    return tab.savePromise;
  }

  function saveActive(force, options) {
    options = options || {};
    var tab = activeTab();
    if (!tab || !state.cm) return;
    if (state.cm.__tabPath && state.cm.__tabPath !== tab.path) {
      if (!options.auto) toast('编辑器还在切换，已取消保存；请再按一次 Ctrl+S', 'error');
      return;
    }
    return saveTab(tab, state.cm.getValue(), force, options);
  }

  function reloadTab(tab, options) {
    options = options || {};
    if (!tab) return;
    var expected = typeof tab.text === 'string' ? tab.text : '';
    api.get(withQuery('/api/file', 'path', tab.path)).then(function (data) {
      if (tabByPath(tab.path) !== tab) return;
      if ((typeof tab.text === 'string' ? tab.text : '') !== expected) {
        if (!options.silent) toast('文件已在外部变化，但当前又有新的修改，未自动覆盖', 'error');
        return;
      }
      var live = null;
      if (state.active === tab.path && state.cm &&
          (!state.cm.__tabPath || state.cm.__tabPath === tab.path)) {
        live = state.cm.getValue();
        if (live !== expected) {
          if (!options.silent) toast('当前编辑区有未同步的修改，未自动覆盖', 'error');
          return;
        }
      }
      var file = data.file;
      tab.text = file.text;
      tab.savedText = file.text;
      tab.encoding = file.encoding;
      tab.eol = file.eol;
      tab.mtime = file.mtime;
      tab.readonly = !!file.readonly;
      tab.dialect = detectDialect(file.text);
      tab.dirty = false;
      tab.loading = true;
      ensureTabDoc(tab);
      if (tab.doc) {
        tab.doc.setValue(file.text);
        tab.doc.clearHistory();
      }
      tab.loading = false;
      if (live !== null) {
        if (tab.doc && state.cm.getDoc() !== tab.doc) state.cm.swapDoc(tab.doc);
        state.cm.setOption('mode', modeFor(tab));
        state.cm.setOption('readOnly', !!tab.readonly && !tab.mount);
        updateStatus();
        updateOutline();
        renderPreview();
      }
      renderTabs();
      if (!options.silent) toast('已重新加载', 'ok');
    }).catch(function (err) {
      if (!options.silent) toast(err.message, 'error');
    });
  }

  function reloadActive() {
    return reloadTab(activeTab());
  }

  /* ---------- preview / outline ---------- */

  function resolveRelative(base, target) {
    var clean = String(target || '').split('#')[0].split('?')[0];
    if (!clean) return '';
    if (/^[a-zA-Z]+:/.test(clean) || clean.charAt(0) === '/') return '';
    var parts = (base ? base.split('/') : []).concat(clean.split('/'));
    var out = [];
    parts.forEach(function (part) {
      if (!part || part === '.') return;
      if (part === '..') { if (out.length) out.pop(); return; }
      out.push(part);
    });
    return out.join('/');
  }

  function assetUrl(rel) {
    return '/api/asset?path=' + encodeURIComponent(rel) + '&t=' + encodeURIComponent(state.token);
  }

  function applyView(force) {
    var pane = $('#preview-pane');
    if (pane) pane.classList.add('hidden');
  }

  function schedulePreview() {
    clearTimeout(state.previewTimer);
    state.previewTimer = setTimeout(renderPreview, 220);
  }

  /* ---------- split scroll sync ---------- */

  function splitPreviewVisible() {
    var pane = $('#preview-pane');
    return !!pane && !pane.classList.contains('hidden') && state.view === 'split' && isMarkdown(activeTab());
  }

  function syncPreviewToEditor(force) {
    if (!state.syncScroll || !state.cm || !splitPreviewVisible()) return;
    var now = performance.now();
    if (!force && state.scrollSyncSource === 'preview' && now < state.scrollSyncLock) return;
    var info = state.cm.getScrollInfo();
    var max = Math.max(1, info.height - info.clientHeight);
    var ratio = Math.max(0, Math.min(1, info.top / max));
    var pane = $('#preview-pane');
    var paneMax = Math.max(1, pane.scrollHeight - pane.clientHeight);
    state.scrollSyncSource = 'editor';
    state.scrollSyncLock = now + 180;
    pane.scrollTop = ratio * paneMax;
  }

  function syncEditorToPreview(force) {
    if (!state.syncScroll || !state.cm || !splitPreviewVisible()) return;
    var now = performance.now();
    if (!force && state.scrollSyncSource === 'editor' && now < state.scrollSyncLock) return;
    var pane = $('#preview-pane');
    var paneMax = Math.max(1, pane.scrollHeight - pane.clientHeight);
    var ratio = Math.max(0, Math.min(1, pane.scrollTop / paneMax));
    var info = state.cm.getScrollInfo();
    var max = Math.max(1, info.height - info.clientHeight);
    state.scrollSyncSource = 'preview';
    state.scrollSyncLock = now + 180;
    state.cm.scrollTo(null, ratio * max);
  }

  function scheduleScrollSync(target) {
    if (state.scrollSyncFrame) return;
    state.scrollSyncFrame = requestAnimationFrame(function () {
      state.scrollSyncFrame = 0;
      if (target === 'preview') syncPreviewToEditor(false);
      else syncEditorToPreview(false);
    });
  }

  function initScrollSync() {
    if (!state.cm) return;
    state.cm.on('scroll', function () {
      if (!state.syncScroll || !splitPreviewVisible()) return;
      var now = performance.now();
      if (state.scrollSyncSource === 'preview' && now < state.scrollSyncLock) return;
      scheduleScrollSync('preview');
    });
    var pane = $('#preview-pane');
    if (pane) {
      pane.addEventListener('scroll', function () {
        if (!state.syncScroll || !splitPreviewVisible()) return;
        var now = performance.now();
        if (state.scrollSyncSource === 'editor' && now < state.scrollSyncLock) return;
        scheduleScrollSync('editor');
      });
    }
  }

  function toggleSyncScroll() {
    state.syncScroll = !state.syncScroll;
    updateSyncButton();
    updateStatus();
    saveStateSoon();
    if (state.syncScroll) syncPreviewToEditor(true);
  }

  function updateSyncButton() {
    var btn = $('#sync-btn');
    if (!btn) return;
    var tab = activeTab();
    var show = !!tab && isMarkdown(tab) && state.view === 'split' && !state.previewPath;
    btn.classList.toggle('hidden', !show);
    btn.classList.toggle('active', !!state.syncScroll);
    btn.textContent = state.syncScroll ? '同步滚动' : '同步已关';
    btn.title = state.syncScroll
      ? '已同步：编辑区和 Markdown 预览一起滚动；点击关闭'
      : '同步已关闭；点击打开';
  }

  /* ---------- pinned top requirements ---------- */

  function pinHash(text) {
    var hash = 0;
    for (var i = 0; i < text.length; i++) {
      hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0;
    }
    return (hash >>> 0).toString(36) + ':' + text.length;
  }

  function extractPinSource(text) {
    var src = String(text || '');
    var lines = src.split('\n');
    var start = 0;
    var fm = parseFrontMatter(src);
    if (fm && fm.raw) {
      var fmLines = fm.raw.split(/\r?\n/);
      if (fmLines.length && fmLines[fmLines.length - 1] === '') fmLines.pop();
      start = fmLines.length;
    }

    var inFence = false;
    var fenceChar = '';
    var fenceLen = 0;
    for (var i = start; i < lines.length; i++) {
      var m = /^\s{0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i]);
      if (!m) continue;
      var marker = m[1];
      var info = String(m[2] || '').trim();
      if (!inFence) {
        if (/^(sql|gbase|oracle|mysql|gauss|postgres|postgresql|db2|hive|spark|clickhouse|sqlite|mssql)\b/i.test(info)) {
          var before = lines.slice(start, i).join('\n').trim();
          return { text: before, startLine: start + 1, endLine: i, fallback: false };
        }
        inFence = true;
        fenceChar = marker.charAt(0);
        fenceLen = marker.length;
      } else if (marker.charAt(0) === fenceChar && marker.length >= fenceLen && !info) {
        inFence = false;
      }
    }

    var limit = Math.min(lines.length, start + 160);
    return {
      text: lines.slice(start, limit).join('\n').trim(),
      startLine: start + 1,
      endLine: limit,
      fallback: true
    };
  }

  function updatePinButton() {
    var btn = $('#pin-btn');
    if (!btn) return;
    var tab = activeTab();
    var show = !!tab && isMarkdown(tab) && !state.previewPath && state.editorVisible;
    btn.classList.toggle('hidden', !show);
    btn.classList.toggle('active', show && !!state.pinTop);
    btn.setAttribute('aria-pressed', state.pinTop ? 'true' : 'false');
    btn.textContent = state.pinTop ? '已钉住' : '钉住需求';
    btn.title = state.pinTop
      ? '顶部需求已固定在编辑区上方；点击取消'
      : '把标题和需求固定在编辑区上方，往下写 SQL 时也能看见';
  }

  function renderPinPane(force) {
    var pane = $('#pin-pane');
    if (!pane) return;
    var tab = activeTab();
    var show = !!state.pinTop && !!tab && isMarkdown(tab) && !state.previewPath;
    var wasHidden = pane.classList.contains('hidden');
    pane.classList.toggle('hidden', !show);
    if (!show) {
      state.pinKey = '';
      if (!wasHidden && state.cm) setTimeout(function () { state.cm.refresh(); }, 0);
      return;
    }

    var info = extractPinSource(tab.text);
    var key = tab.path + '\u0001' + info.startLine + '\u0001' + info.endLine +
      '\u0001' + (info.fallback ? '1' : '0') + '\u0001' + pinHash(info.text);
    if (!force && key === state.pinKey) return;

    var body = $('#pin-body');
    var meta = $('#pin-meta');
    var oldMax = Math.max(1, body.scrollHeight - body.clientHeight);
    var oldRatio = body.scrollTop / oldMax;

    if (info.text) {
      if (!window.marked || !window.DOMPurify) {
        body.textContent = info.text;
      } else {
        var html = marked.parse(info.text, {
          gfm: true,
          breaks: false,
          mangle: false,
          headerIds: false
        });
        body.innerHTML = DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
        highlightSqlBlocks(body);
        var pinBase = dirName(tab.path);
        $$('#pin-body img').forEach(function (img) {
          var src = img.getAttribute('src') || '';
          var rel = resolveRelative(pinBase, src);
          if (rel) img.src = assetUrl(rel);
        });
        $$('#pin-body a').forEach(function (link) {
          var href = link.getAttribute('href') || '';
          if (/^https?:/i.test(href)) {
            link.target = '_blank';
            link.rel = 'noopener';
            return;
          }
          link.addEventListener('click', function (ev) { ev.preventDefault(); });
        });
      }
      var range = info.startLine === 1
        ? '第 1–' + info.endLine + ' 行'
        : '第 ' + info.startLine + '–' + info.endLine + ' 行';
      var fallbackNote = info.fallback
        ? ' · 未找到 SQL 块，显示前 ' + Math.max(0, info.endLine - info.startLine + 1) + ' 行'
        : ' · 到第一个 SQL 块前';
      meta.textContent = range + fallbackNote;
      meta.title = meta.textContent;
    } else {
      body.innerHTML = '<div class="pin-empty">顶部没有可固定的正文。' +
        '（第一个块就是 SQL，或者文件开头只有 front-matter。）</div>';
      meta.textContent = '';
      meta.title = '';
    }

    state.pinKey = key;
    if (wasHidden || force) {
      body.scrollTop = 0;
    } else {
      var newMax = Math.max(1, body.scrollHeight - body.clientHeight);
      body.scrollTop = Math.round(oldRatio * newMax);
    }
    if (wasHidden && state.cm) {
      setTimeout(function () { state.cm.refresh(); }, 0);
      scheduleMinimapRender();
    }
  }

  function schedulePinRender() {
    if (!state.pinTop) return;
    clearTimeout(state.pinTimer);
    state.pinTimer = setTimeout(function () { renderPinPane(false); }, 260);
  }

  function togglePinTop() {
    var tab = activeTab();
    if (!tab || !isMarkdown(tab)) return;
    state.pinTop = !state.pinTop;
    state.pinKey = '';
    updatePinButton();
    renderPinPane(true);
    saveStateSoon();
  }

  function jumpToPinTop() {
    if (!state.cm) return;
    state.cm.setCursor({ line: 0, ch: 0 });
    state.cm.scrollIntoView({ line: 0, ch: 0 }, 24);
    state.cm.focus();
  }

  function togglePinSize() {
    var pane = $('#pin-pane');
    if (!pane) return;
    var expanded = pane.classList.toggle('pin-expanded');
    var btn = $('#pin-size');
    if (btn) {
      btn.textContent = expanded ? '收起' : '展开';
      btn.title = expanded ? '收起到默认高度' : '展开需求区（约 56% 高度）';
    }
    if (state.cm) setTimeout(function () { state.cm.refresh(); }, 0);
    scheduleMinimapRender();
  }

  /* ---------- find / replace ---------- */

  function escapeRegExp(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function compileFindRegex() {
    var input = $('#find-input');
    var raw = input ? input.value : '';
    if (!raw) return null;
    var regexMode = $('#find-regex') && $('#find-regex').checked;
    var caseSensitive = $('#find-case') && $('#find-case').checked;
    var source = raw;
    var flags = 'g';
    if (regexMode) {
      var slash = /^\/([\s\S]*)\/([a-z]*)$/.exec(raw);
      if (slash) {
        source = slash[1];
        flags = 'g' + slash[2].replace(/g/g, '');
      } else {
        flags = 'gm';
      }
    } else {
      source = escapeRegExp(raw);
    }
    if (!caseSensitive && flags.indexOf('i') < 0) flags += 'i';
    return new RegExp(source, flags);
  }

  function clearFindMarks() {
    state.findMarks.forEach(function (mark) {
      try { mark.clear(); } catch (err) { /* ignore */ }
    });
    state.findMarks = [];
  }

  function updateFindCount() {
    var label = $('#find-count');
    if (!label) return;
    var total = state.findMatches.length;
    if (!total) {
      label.textContent = '0 / 0';
      return;
    }
    label.textContent = (state.findIndex + 1) + ' / ' + total + (state.findCapped ? '+' : '');
  }

  function selectFindMatch(index) {
    if (!state.cm || !state.findMatches.length) return;
    index = Math.max(0, Math.min(state.findMatches.length - 1, index));
    state.findIndex = index;
    var match = state.findMatches[index];
    state.cm.setSelection(match.from, match.to, { scroll: true });
    state.cm.scrollIntoView({ from: match.from, to: match.to }, 80);
    updateFindCount();
  }

  function performFind(resetIndex) {
    if (!state.cm || !state.findOpen) return;
    clearFindMarks();
    state.findMatches = [];
    state.findCapped = false;
    var query = $('#find-input') ? $('#find-input').value : '';
    state.findQuery = query;
    state.findRegex = null;
    var error = $('#find-error');
    if (error) error.textContent = '';
    if (!query) {
      var empty = $('#find-count');
      if (empty) empty.textContent = '0 / 0';
      scheduleMinimapRender();
      return;
    }
    var regex;
    try {
      regex = compileFindRegex();
    } catch (err) {
      if (error) error.textContent = '正则无效：' + err.message;
      var bad = $('#find-count');
      if (bad) bad.textContent = '0 / 0';
      scheduleMinimapRender();
      return;
    }
    if (!regex) return;
    state.findRegex = regex;
    var text = state.cm.getValue();
    var matches = [];
    var match;
    try {
      while ((match = regex.exec(text))) {
        if (!match[0]) {
          regex.lastIndex++;
          continue;
        }
        matches.push({
          from: state.cm.posFromIndex(match.index),
          to: state.cm.posFromIndex(match.index + match[0].length),
          start: match.index,
          text: match[0],
          match: match
        });
        if (matches.length >= 5000) {
          state.findCapped = true;
          break;
        }
      }
    } catch (err) {
      if (error) error.textContent = '查找失败：' + err.message;
      matches = [];
    }
    state.findMatches = matches;
    var cursor = state.cm.getCursor('from');
    if (resetIndex || state.findIndex >= matches.length) {
      state.findIndex = 0;
      for (var i = 0; i < matches.length; i++) {
        if (CodeMirror.cmpPos(matches[i].from, cursor) >= 0) {
          state.findIndex = i;
          break;
        }
      }
    }
    matches.slice(0, 1500).forEach(function (item) {
      state.findMarks.push(state.cm.markText(item.from, item.to, {
        className: 'cm-find-hit',
        clearOnEnter: false
      }));
    });
    if (matches.length) selectFindMatch(state.findIndex);
    else {
      state.findIndex = 0;
      updateFindCount();
    }
    scheduleMinimapRender();
  }

  function scheduleFind() {
    clearTimeout(state.findTimer);
    state.findTimer = setTimeout(function () {
      if (state.findOpen) performFind(true);
    }, 90);
  }

  function findNextMatch(direction) {
    if (!state.findOpen) return;
    if (!state.findMatches.length) performFind(true);
    if (!state.findMatches.length) return;
    var next = state.findIndex + (direction < 0 ? -1 : 1);
    if (next < 0) next = state.findMatches.length - 1;
    if (next >= state.findMatches.length) next = 0;
    selectFindMatch(next);
  }

  function replacementForMatch(item) {
    var value = $('#replace-input') ? $('#replace-input').value : '';
    if ($('#find-regex') && $('#find-regex').checked && item.match && state.findRegex) {
      var one = new RegExp(state.findRegex.source, state.findRegex.flags.replace(/[gy]/g, ''));
      return item.text.replace(one, value);
    }
    return value;
  }

  function replaceFindMatch() {
    if (!state.findOpen) return;
    if (!state.cm) return;
    if (state.cm.getOption('readOnly')) {
      toast('当前文件只读，不能替换', 'error');
      return;
    }
    if (!state.findMatches.length) performFind(true);
    var item = state.findMatches[state.findIndex];
    if (!item) return;
    var replacement = replacementForMatch(item);
    var after = Math.min(state.cm.getValue().length, item.start + replacement.length);
    state.findUpdating = true;
    try {
      state.cm.replaceRange(replacement, item.from, item.to, '+find-replace');
      state.cm.setCursor(state.cm.posFromIndex(after));
      performFind(true);
    } finally {
      state.findUpdating = false;
    }
  }

  function replaceFindAll() {
    if (!state.findOpen || !state.cm) return;
    if (state.cm.getOption('readOnly')) {
      toast('当前文件只读，不能替换', 'error');
      return;
    }
    if (!state.findMatches.length) performFind(true);
    var items = state.findMatches.slice();
    if (!items.length) return;
    var replacements = items.map(function (item) { return replacementForMatch(item); });
    state.findUpdating = true;
    var count = 0;
    try {
      state.cm.operation(function () {
        for (var i = items.length - 1; i >= 0; i--) {
          state.cm.replaceRange(replacements[i], items[i].from, items[i].to, '+find-replace-all');
          count++;
        }
      });
      performFind(true);
    } finally {
      state.findUpdating = false;
    }
    toast('已替换 ' + count + ' 处', 'ok');
  }

  function updateFindReplaceRow(show) {
    var row = $('#replace-row');
    var toggle = $('#find-replace-toggle');
    if (!row) return;
    row.classList.toggle('hidden', !show);
    if (toggle) {
      toggle.title = show ? '隐藏替换框' : '显示替换框（Ctrl+H）';
      toggle.textContent = show ? '⇅' : '⇄';
    }
  }

  function openFindBar(withReplace) {
    if (!state.cm || !state.active) return;
    var bar = $('#find-bar');
    var input = $('#find-input');
    if (!bar || !input) return;
    var wasOpen = state.findOpen;
    var selection = state.cm.getSelection();
    if (selection && selection.indexOf('\n') < 0 && selection.length <= 200) {
      input.value = selection;
    }
    state.findOpen = true;
    if (!wasOpen) state.findIndex = 0;
    updateFindReplaceRow(!!withReplace);
    bar.classList.remove('hidden');
    performFind(!wasOpen || !!selection);
    input.focus();
    input.select();
  }

  function closeFindBar(focusEditor) {
    if (!state.findOpen) return;
    state.findOpen = false;
    clearTimeout(state.findTimer);
    clearFindMarks();
    state.findMatches = [];
    state.findQuery = '';
    state.findRegex = null;
    state.findIndex = 0;
    var bar = $('#find-bar');
    if (bar) bar.classList.add('hidden');
    var error = $('#find-error');
    if (error) error.textContent = '';
    var count = $('#find-count');
    if (count) count.textContent = '0 / 0';
    state.localSearchActive = false;
    state.localSearchKey = '';
    state.localSearchLines = [];
    scheduleMinimapRender();
    if (focusEditor !== false && state.cm) state.cm.focus();
  }

  function initFindBar() {
    var input = $('#find-input');
    var replaceInput = $('#replace-input');
    if (!input || !replaceInput) return;
    var host = $('#editor-host');
    var bar = $('#find-bar');
    if (host && bar && bar.parentNode !== host) host.appendChild(bar);
    input.addEventListener('input', scheduleFind);
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        findNextMatch(ev.shiftKey ? -1 : 1);
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        closeFindBar(true);
      } else if (ev.key === 'F3') {
        ev.preventDefault();
        findNextMatch(ev.shiftKey ? -1 : 1);
      }
    });
    replaceInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        replaceFindMatch();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        closeFindBar(true);
      }
    });
    ['#find-case', '#find-regex'].forEach(function (sel) {
      var el = $(sel);
      if (el) el.addEventListener('change', function () { performFind(true); });
    });
    $('#find-next').addEventListener('click', function () { findNextMatch(1); });
    $('#find-prev').addEventListener('click', function () { findNextMatch(-1); });
    $('#find-close').addEventListener('click', function () { closeFindBar(true); });
    $('#find-replace-toggle').addEventListener('click', function () {
      var row = $('#replace-row');
      var show = row.classList.contains('hidden');
      updateFindReplaceRow(show);
      if (show) {
        replaceInput.focus();
        replaceInput.select();
      } else {
        input.focus();
        input.select();
      }
    });
    $('#replace-one').addEventListener('click', replaceFindMatch);
    $('#replace-all').addEventListener('click', replaceFindAll);
  }

  /* ---------- Mermaid preview ---------- */

  var MERMAID_MAX = 40;
  var MERMAID_CACHE_MAX = 30;
  var mermaidSeq = 0;
  function cssVar(name, fallback) {
    var value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return value || fallback;
  }

  function mermaidThemeVariables() {
    var dark = resolvedTheme() === 'dark';
    return {
      fontFamily: cssVar('--ui', '"Microsoft YaHei UI", "Segoe UI", sans-serif'),
      fontSize: '13px',
      background: cssVar('--paper', '#ffffff'),
      primaryColor: cssVar('--accent-soft', '#f5e7da'),
      primaryTextColor: cssVar('--text', '#2c2a27'),
      primaryBorderColor: cssVar('--accent', '#c4763c'),
      secondaryColor: cssVar('--side', '#f5f2ec'),
      tertiaryColor: cssVar('--paper', '#ffffff'),
      lineColor: cssVar('--line-strong', '#ded7cc'),
      textColor: cssVar('--text', '#2c2a27'),
      mainBkg: cssVar('--accent-soft', '#f5e7da'),
      nodeBorder: cssVar('--accent', '#c4763c'),
      clusterBkg: cssVar('--side', '#f5f2ec'),
      clusterBorder: cssVar('--line-strong', '#ded7cc'),
      edgeLabelBackground: cssVar('--paper', '#ffffff'),
      titleColor: cssVar('--text', '#2c2a27'),
      actorBkg: cssVar('--accent-soft', '#f5e7da'),
      actorBorder: cssVar('--accent', '#c4763c'),
      actorTextColor: cssVar('--text', '#2c2a27'),
      actorLineColor: cssVar('--line-strong', '#ded7cc'),
      signalColor: cssVar('--muted', '#8c857b'),
      signalTextColor: cssVar('--text', '#2c2a27'),
      labelBoxBkgColor: cssVar('--side', '#f5f2ec'),
      labelBoxBorderColor: cssVar('--accent', '#c4763c'),
      labelTextColor: cssVar('--text', '#2c2a27'),
      loopTextColor: cssVar('--text', '#2c2a27'),
      noteBkgColor: cssVar('--accent-soft', '#f5e7da'),
      noteBorderColor: cssVar('--accent', '#c4763c'),
      noteTextColor: cssVar('--text', '#2c2a27'),
      activationBkgColor: cssVar('--accent-soft', '#f5e7da'),
      activationBorderColor: cssVar('--accent', '#c4763c'),
      sequenceNumberColor: cssVar('--paper', '#ffffff'),
      sectionBkgColor: dark ? '#2a2723' : '#f7f1e9',
      altSectionBkgColor: dark ? '#24221f' : '#fffdf9',
      sectionBkgColor2: dark ? '#302b25' : '#f2e8dc',
      taskBkgColor: dark ? '#8f5a34' : '#d49a68',
      taskTextColor: dark ? '#f3e5d5' : '#3b2a1c',
      taskTextOutsideColor: cssVar('--text', '#2c2a27'),
      taskBorderColor: cssVar('--accent', '#c4763c'),
      activeTaskBkgColor: cssVar('--accent', '#c4763c'),
      activeTaskBorderColor: cssVar('--accent-ink', '#a95d2a'),
      gridColor: cssVar('--line', '#ece7df'),
      todayLineColor: cssVar('--green', '#3f7d57'),
      pie1: dark ? '#d98a4e' : '#b5652f',
      pie2: dark ? '#8f5a34' : '#e6c5a4',
      pie3: dark ? '#e3b58e' : '#96603a',
      pie4: dark ? '#b07a55' : '#d9a06c',
      pie5: dark ? '#c08a68' : '#e8d2bc',
      pie6: dark ? '#7f5a44' : '#a9633a',
      pie7: dark ? '#d49a68' : '#8f5a34',
      pie8: dark ? '#a47450' : '#f0e2d2',
      pie9: dark ? '#e3b58e' : '#c99568',
      pie10: dark ? '#966b4f' : '#d6b08d',
      pie11: dark ? '#c79a73' : '#9b6a45',
      pie12: dark ? '#ecd0b6' : '#e8cdb3'
    };
  }

  function ensureMermaid() {
    if (!window.mermaid || !window.mermaid.mermaidAPI) return false;
    var theme = resolvedTheme();
    if (state.mermaidTheme === theme) return true;
    try {
      window.mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'base',
        themeVariables: mermaidThemeVariables(),
        flowchart: {
          htmlLabels: false,
          curve: 'basis',
          useMaxWidth: true,
          nodeSpacing: 36,
          rankSpacing: 44,
          padding: 10
        },
        sequence: {
          useMaxWidth: true,
          wrap: true,
          diagramMarginX: 16,
          diagramMarginY: 10,
          actorMargin: 32,
          boxMargin: 8,
          messageMargin: 26,
          mirrorActors: false
        },
        gantt: {
          useMaxWidth: false,
          barHeight: 20,
          barGap: 4,
          topPadding: 46,
          leftPadding: 80,
          gridLineStartPadding: 35,
          fontSize: 11,
          sectionFontSize: 11,
          numberSectionStyles: 4,
          axisFormat: '%d'
        },
        pie: { useMaxWidth: true }
      });
      state.mermaidTheme = theme;
    } catch (err) {
      state.mermaidTheme = '';
      return false;
    }
    return true;
  }

  function prepareMermaidBlocks(container) {
    if (!container) return;
    $$('pre > code', container).forEach(function (code) {
      var cls = String(code.className || '');
      if (!/(?:^|\s)(?:language-)?mermaid(?:\s|$)/.test(cls)) return;
      var pre = code.parentNode;
      if (!pre || pre.tagName !== 'PRE') return;
      var source = code.textContent.replace(/\s+$/, '');
      if (!source) return;
      var block = document.createElement('div');
      block.className = 'mermaid-block';
      var kind = String(source.trim().split(/\s+/)[0] || '').toLowerCase();
      if (kind === 'gantt' || kind === 'journey') block.classList.add('mermaid-wide');
      if (kind === 'flowchart' && (/^\s*subgraph/m.test(source) || (source.match(/-->/g) || []).length > 5)) {
        block.classList.add('mermaid-wide', 'mermaid-flow');
      }
      block.__mermaidSource = source;
      block.innerHTML = '<div class="mermaid-loading"><span></span>正在绘制图表…</div>';
      pre.parentNode.replaceChild(block, pre);
    });
  }

  function mermaidError(block, err) {
    var message = String(err && (err.message || err) || '图表语法没有通过').replace(/\s+/g, ' ').slice(0, 360);
    var source = String(block.__mermaidSource || '').slice(0, 1800);
    block.classList.add('mermaid-failed');
    block.innerHTML = '<div class="mermaid-error"><strong>Mermaid 语法没通过</strong>' +
      '<span>' + esc(message) + '</span>' +
      '<details><summary>查看源码</summary><pre>' + esc(source) + '</pre></details></div>';
  }

  function paintMermaid(block, svg) {
    block.classList.remove('mermaid-failed');
    block.classList.add('mermaid-ready');
    block.innerHTML = '<div class="mermaid-diagram">' + svg + '</div>';
    if (block.classList.contains('mermaid-wide')) {
      var node = block.querySelector('svg');
      var viewBox = node && node.viewBox && node.viewBox.baseVal;
      if (node && viewBox && viewBox.width) {
        node.style.width = Math.ceil(viewBox.width) + 'px';
        node.style.minWidth = Math.ceil(viewBox.width) + 'px';
        node.style.maxWidth = 'none';
        node.style.height = 'auto';
      }
    }
  }

  function renderMermaidBlock(block, theme) {
    var source = block.__mermaidSource || '';
    var key = theme + '\u0001' + source;
    if (state.mermaidCache.has(key)) {
      paintMermaid(block, state.mermaidCache.get(key));
      return Promise.resolve();
    }
    return new Promise(function (resolve) {
      var finished = false;
      var id = 'tmermaid-' + Date.now().toString(36) + '-' + (++mermaidSeq);
      function finish(svg) {
        if (finished) return;
        finished = true;
        if (!block.isConnected) { resolve(); return; }
        if (!svg || svg.indexOf('<svg') < 0) {
          mermaidError(block, new Error('没有生成 SVG'));
          resolve();
          return;
        }
        try {
          var clean = DOMPurify.sanitize(svg, {
            USE_PROFILES: { svg: true, svgFilters: true },
            ADD_TAGS: ['style'],
            ADD_ATTR: ['marker-end', 'marker-start']
          });
          if (!clean || clean.indexOf('<svg') < 0) throw new Error('SVG 消毒后为空');
          if (state.mermaidCache.size >= MERMAID_CACHE_MAX) {
            state.mermaidCache.delete(state.mermaidCache.keys().next().value);
          }
          state.mermaidCache.set(key, clean);
          paintMermaid(block, clean);
        } catch (err) {
          mermaidError(block, err);
        }
        resolve();
      }
      try {
        window.mermaid.mermaidAPI.render(id, source, finish, block);
      } catch (err) {
        finished = true;
        if (block.isConnected) mermaidError(block, err);
        resolve();
      }
    });
  }

  function renderMermaidInPreview(container) {
    if (!container) return;
    prepareMermaidBlocks(container);
    var blocks = $$('.mermaid-block', container);
    if (!blocks.length) return;
    if (!ensureMermaid()) {
      blocks.forEach(function (block) { mermaidError(block, new Error('Mermaid 没有加载成功')); });
      return;
    }
    var token = ++state.mermaidToken;
    var theme = resolvedTheme();
    var queue = Promise.resolve();
    blocks.slice(0, MERMAID_MAX).forEach(function (block) {
      queue = queue.then(function () {
        if (token !== state.mermaidToken || !block.isConnected) return;
        return renderMermaidBlock(block, theme);
      });
    });
    if (blocks.length > MERMAID_MAX) {
      blocks.slice(MERMAID_MAX).forEach(function (block) {
        block.innerHTML = '<div class="mermaid-loading">图表较多，只渲染前 ' + MERMAID_MAX + ' 个。</div>';
      });
    }
  }

  var SQL_KEYWORDS = {};
  ('select from where group by order having join left right inner outer full on '
    + 'union all distinct insert into values update set delete create table view '
    + 'drop alter and or not null is in exists between like case when then else '
    + 'end as asc desc limit offset with partition over window cast interval '
    + 'current_date current_timestamp proc procedure function begin commit rollback '
    + 'declare if elsif loop while return database schema index primary key foreign '
    + 'references default check unique grant revoke truncate analyze explain'
  ).split(' ').forEach(function (word) { SQL_KEYWORDS[word] = true; });

  var SQL_BUILTINS = {};
  ('sum count avg min max ifnull nvl coalesce concat substr substring trim ltrim '
    + 'rtrim length upper lower round floor ceil abs mod now sysdate to_char to_date '
    + 'to_number date_add date_sub datediff row_number rank dense_rank lag lead '
    + 'first_value last_value listagg group_concat string_agg'
  ).split(' ').forEach(function (word) { SQL_BUILTINS[word] = true; });

  function isSqlCodeBlock(code) {
    var cls = String(code.className || '');
    if (/(?:^|\s)(?:language-)?(?:sql|gbase|oracle|mysql|gauss|gaussdb|postgres|postgresql|db2|hive|spark|clickhouse|sqlite|mssql)(?:\s|$)/i.test(cls)) {
      return true;
    }
    var text = String(code.textContent || '').trim();
    return /^(select|with|insert|update|delete|create|drop|alter|merge|truncate)\b/i.test(text);
  }

  function highlightSqlText(text) {
    var tokenRe = /(--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:[^"]|"")*"|`[^`]*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_$]*\b)/g;
    var out = '';
    var last = 0;
    var match;
    while ((match = tokenRe.exec(text))) {
      out += esc(text.slice(last, match.index));
      var token = match[0];
      var cls = '';
      if (/^--|^\/\*/.test(token)) cls = 'md-sql-comment';
      else if (/^['"`]/.test(token)) cls = 'md-sql-string';
      else if (/^\d/.test(token)) cls = 'md-sql-number';
      else {
        var word = token.toLowerCase();
        if (SQL_KEYWORDS[word]) cls = 'md-sql-keyword';
        else if (SQL_BUILTINS[word]) cls = 'md-sql-builtin';
      }
      out += cls ? '<span class="' + cls + '">' + esc(token) + '</span>' : esc(token);
      last = match.index + token.length;
    }
    return out + esc(text.slice(last));
  }

  function highlightSqlBlocks(root) {
    if (!root) return;
    $$('pre > code', root).forEach(function (code) {
      if (!isSqlCodeBlock(code)) return;
      var text = code.textContent || '';
      if (!text.trim()) return;
      code.innerHTML = highlightSqlText(text);
      code.classList.add('md-sql-code');
    });
  }

  function renderPreview() {
    var tab = activeTab();
    if (!tab || state.view !== 'split' || !isMarkdown(tab)) return;
    if (!window.marked || !window.DOMPurify) return;
    var source = tab.text;
    var fm = parseFrontMatter(source);
    if (fm) source = source.slice(fm.raw.length);
    var html = marked.parse(source, { gfm: true, breaks: false, mangle: false, headerIds: false });
    html = DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
    var preview = $('#preview');
    preview.innerHTML = html;
    highlightSqlBlocks(preview);

    var base = dirName(tab.path);
    $$('#preview img').forEach(function (img) {
      var src = img.getAttribute('src') || '';
      var rel = resolveRelative(base, src);
      if (rel) img.src = assetUrl(rel);
    });
    $$('#preview a').forEach(function (link) {
      var href = link.getAttribute('href') || '';
      if (/^(https?:|mailto:|#)/i.test(href)) return;
      var rel = resolveRelative(base, href);
      if (!rel) return;
      if (/\.(md|markdown|sql)$/i.test(rel)) {
        link.addEventListener('click', function (ev) {
          ev.preventDefault();
          openFile(rel);
        });
      } else {
        link.href = assetUrl(rel);
      }
    });
    renderMermaidInPreview(preview);
    if (state.syncScroll) {
      requestAnimationFrame(function () { syncPreviewToEditor(true); });
    }
  }

  function openMarkdownPreview() {
    var tab = activeTab();
    if (!tab || !isMarkdown(tab) || !state.cm) { toast('先打开一个 Markdown 文件', 'error'); return; }
    var source = state.cm.getValue();
    var fm = parseFrontMatter(source);
    if (fm) source = source.slice(fm.raw.length);
    var html = window.marked ? marked.parse(source, { gfm: true, breaks: false, mangle: false, headerIds: false }) : '<pre>' + esc(source) + '</pre>';
    if (window.DOMPurify) html = DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
    if (!$('#modal-root').classList.contains('hidden')) cancelModal();
    var root = $('#modal-root');
    root.classList.remove('hidden');
    root.innerHTML = '<div class="modal wide preview-modal" role="dialog" aria-modal="true" aria-label="Markdown 预览">' +
      '<div class="modal-head"><div><div class="modal-title">预览 · ' + esc(tab.name) + '</div>' +
      '<div class="modal-sub">完整渲染表格、图片和 Mermaid；关闭后回到即时渲染。</div></div>' +
      '<button class="modal-close" id="full-preview-close">' + icon('close') + '</button></div>' +
      '<div class="modal-body"><article id="full-preview" class="markdown-body">' + html + '</article></div>' +
      '<div class="modal-foot"><button class="ghost-btn" id="full-preview-done">关闭</button></div></div>';
    var preview = $('#full-preview');
    highlightSqlBlocks(preview);
    var base = dirName(tab.path);
    $$('img', preview).forEach(function (img) {
      var src = img.getAttribute('src') || '';
      var rel = resolveRelative(base, src);
      if (rel) img.src = assetUrl(rel);
    });
    $$('a', preview).forEach(function (link) {
      var href = link.getAttribute('href') || '';
      if (/^(https?:|mailto:|#)/i.test(href)) return;
      var rel = resolveRelative(base, href);
      if (!rel) return;
      if (/\.(md|markdown|sql)$/i.test(rel)) {
        link.addEventListener('click', function (ev) {
          ev.preventDefault();
          closeModal();
          openFile(rel);
        });
      } else {
        link.href = assetUrl(rel);
      }
    });
    renderMermaidInPreview(preview);
    var close = function () { state.modalCancel = null; closeModal(); };
    state.modalCancel = close;
    $('#full-preview-close').addEventListener('click', close);
    $('#full-preview-done').addEventListener('click', close);
  }

  function setView(view) {
    state.view = view === 'split' ? 'split' : 'source';
    updateStatus();
    applyView(true);
    scheduleMinimapRender();
    setTimeout(scheduleMinimapViewport, 0);
  }

  var OUTLINE_LIMIT = 800;

  function buildOutline() {
    var wrap = $('#outline');
    if (!wrap) return;
    var tab = activeTab();
    if (!tab || !state.cm) {
      wrap.innerHTML = '<div class="tree-empty">还没有打开文件。</div>';
      return;
    }
    var lines = state.cm.getValue().split('\n');
    var rows = [];
    var md = isMarkdown(tab);
    var sqlFile = isSqlFile(tab);
    var inFence = false;
    var fenceSql = false;
    var fenceLevel = 1;
    var currentHeadingLevel = 0;
    var inFrontMatter = md && /^\uFEFF?---[ \t]*$/.test(lines[0] || '');
    var push = function (line, label, kind, level) {
      rows.push({ line: line, label: label, kind: kind || '', level: level || 1 });
    };
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (inFrontMatter) {
        if (i > 0 && /^---[ \t]*$/.test(line)) inFrontMatter = false;
        continue;
      }
      if (md && /^\s*```/.test(line)) {
        if (!inFence) {
          fenceSql = /sql|oracle|mysql|gbase|gauss|plsql/i.test(line);
          fenceLevel = Math.min(6, Math.max(1, currentHeadingLevel + 1));
          inFence = true;
          if (fenceSql) push(i + 1, 'SQL 块 · 第 ' + (i + 2) + ' 行', 'block', fenceLevel);
        } else {
          inFence = false;
          fenceSql = false;
        }
        continue;
      }
      if (md && !inFence) {
        var head = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
        if (head) {
          currentHeadingLevel = head[1].length;
          push(i, head[2].replace(/[*_`]/g, ''), '', currentHeadingLevel);
        }
        continue;
      }
      if (md && !fenceSql) continue;
      if (sqlFile || fenceSql) {
        var baseLevel = md ? fenceLevel : 1;
        var cte = /^\s*(?:WITH|,)\s+(?:RECURSIVE\s+)?([A-Za-z_][A-Za-z0-9_$]*)\s+AS\s*\(/i.exec(line);
        if (cte) push(i, 'CTE · ' + cte[1], 'cte', Math.min(6, baseLevel + 1));
        var join = /^\s*((?:LEFT|RIGHT|INNER|OUTER|FULL|CROSS)\s+)?JOIN\s+([A-Za-z0-9_.$#"]+)/i.exec(line);
        if (join) push(i, 'JOIN · ' + join[2], 'join', Math.min(6, baseLevel + 1));
        var stmt = /^\s*(SELECT|WITH|INSERT|UPDATE|DELETE|MERGE|CREATE)\b(.*)$/i.exec(line);
        if (stmt) {
          var text = line.trim().replace(/\s+/g, ' ').slice(0, 100);
          if (text.length > 90) text = text.slice(0, 90) + '…';
          push(i, text, 'stmt', baseLevel);
        }
      }
    }
    if (!rows.length) {
      wrap.innerHTML = '<div class="tree-empty">' + (md ? '这个文件还没有标题或 SQL 块。' : '这个 SQL 文件还没有结构。') + '</div>';
      return;
    }

    var headingCount = 0;
    rows.forEach(function (row) { if (!row.kind) headingCount++; });
    var sqlCount = rows.length - headingCount;
    var visible = rows;
    var truncated = 0;
    if (state.outlineHeadingsOnly) {
      visible = rows.filter(function (row) { return !row.kind; });
    } else if (rows.length > OUTLINE_LIMIT) {
      var sqlBudget = Math.max(0, OUTLINE_LIMIT - headingCount);
      var usedSql = 0;
      visible = [];
      rows.forEach(function (row) {
        if (!row.kind) {
          visible.push(row);
        } else if (usedSql < sqlBudget) {
          visible.push(row);
          usedSql++;
        } else {
          truncated++;
        }
      });
    }

    var stats = '<b>' + headingCount + '</b> 个标题 <span class="outline-sql-count">· ' + sqlCount + ' 个 SQL</span>';
    if (truncated) stats += ' · 已省略 ' + truncated + ' 个 SQL';
    var filterLabel = state.outlineHeadingsOnly ? '显示全部' : '只看标题';
    var filterTitle = state.outlineHeadingsOnly
      ? '恢复显示 SQL 块和语句'
      : '隐藏 SQL 块、语句、CTE 和 JOIN，只留 Markdown 标题';
    var listHtml = visible.map(function (row) {
      var cls = row.kind
        ? 'outline-row outline-sql outline-' + row.kind + (row.kind === 'cte' || row.kind === 'join' ? ' outline-sub' : '')
        : 'outline-row outline-heading h' + row.level;
      var kind = row.kind ? row.kind.toUpperCase() : 'H' + row.level;
      return '<div class="' + cls + '" data-line="' + row.line + '" data-kind="' + esc(row.kind || 'heading') + '"' +
        ' title="' + esc(row.label) + '"' +
        ' style="padding-left:' + (8 + Math.max(0, row.level - 1) * 12) + 'px">' +
        '<span class="outline-kind">' + esc(kind) + '</span>' +
        '<span class="outline-name">' + esc(row.label) + '</span></div>';
    }).join('');
    if (!visible.length) {
      listHtml = '<div class="outline-empty-filter">这个文件没有 Markdown 标题。点「显示全部」就能看到 SQL 结构。</div>';
    }
    wrap.innerHTML = '<div class="outline-toolbar"><div class="outline-stats">' + stats + '</div>' +
      '<button id="outline-headings-only" class="outline-filter-btn' + (state.outlineHeadingsOnly ? ' active' : '') + '"' +
      ' type="button" aria-pressed="' + (state.outlineHeadingsOnly ? 'true' : 'false') + '" title="' + esc(filterTitle) + '">' +
      filterLabel + '</button></div>' +
      '<div class="outline-list">' + listHtml + '</div>' +
      (truncated ? '<div class="outline-limit">SQL 较多，已优先保留标题；打开「只看标题」可以只看标题。</div>' : '');

    wrap.onclick = function (ev) {
      var target = ev.target;
      var filter = target.closest ? target.closest('.outline-filter-btn') : null;
      if (filter) {
        state.outlineHeadingsOnly = !state.outlineHeadingsOnly;
        try { localStorage.setItem('tabularium.outlineHeadingsOnly', state.outlineHeadingsOnly ? '1' : '0'); } catch (err) { /* ignore */ }
        buildOutline();
        return;
      }
      var row = target.closest ? target.closest('.outline-row') : null;
      if (!row || !state.cm) return;
      var lineNo = Number(row.getAttribute('data-line'));
      state.cm.setCursor({ line: lineNo, ch: 0 });
      state.cm.scrollIntoView({ line: lineNo, ch: 0 }, 80);
      state.cm.focus();
    };
  }

  function scheduleOutline() {
    clearTimeout(state.outlineTimer);
    state.outlineTimer = setTimeout(function () {
      if (state.sideMode === 'outline') buildOutline();
    }, 260);
  }

  function updateOutline() {
    if (state.sideMode === 'outline') buildOutline();
  }

  function closeSideMenu() {
    var menu = $('#sidebar-menu');
    var button = $('#sidebar-more-btn');
    var focused = !!menu && (menu.contains(document.activeElement) || document.activeElement === button);
    if (menu) menu.classList.add('hidden');
    if (button) button.setAttribute('aria-expanded', 'false');
    if (focused) restoreEditorFocus(true);
  }

  function toggleSideMenu() {
    var menu = $('#sidebar-menu');
    var button = $('#sidebar-more-btn');
    if (!menu || !button) return;
    var open = menu.classList.contains('hidden');
    menu.classList.toggle('hidden', !open);
    button.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function setSideMode(mode) {
    closeSideMenu();
    var previousMode = state.sideMode;
    state.sideMode = (mode === 'outline' || mode === 'search' || mode === 'refs') ? mode : 'files';
    if (state.sideMode !== 'files') hideRefPeek();
    $('#tree').classList.toggle('hidden', state.sideMode !== 'files');
    $('#file-filter').classList.toggle('hidden', state.sideMode !== 'files');
    $('#outline').classList.toggle('hidden', state.sideMode !== 'outline');
    $('#search-panel').classList.toggle('hidden', state.sideMode !== 'search');
    $('#refs-panel').classList.toggle('hidden', state.sideMode !== 'refs');
    $('#side-files-btn').classList.toggle('active', state.sideMode === 'files');
    $('#side-outline-btn').classList.toggle('active', state.sideMode === 'outline');
    $('#side-search-btn').classList.toggle('active', state.sideMode === 'search');
    $('#side-refs-btn').classList.toggle('active', state.sideMode === 'refs');
    if (previousMode !== state.sideMode && state.bootHidden && motionAllowed()) {
      var panel = state.sideMode === 'files' ? $('#tree') :
        state.sideMode === 'outline' ? $('#outline') :
        state.sideMode === 'search' ? $('#search-panel') : $('#refs-panel');
      if (panel) {
        panel.classList.remove('side-entering');
        void panel.offsetWidth;
        panel.classList.add('side-entering');
        setTimeout(function () { panel.classList.remove('side-entering'); }, 180);
      }
    }
    if (state.sideMode === 'outline') buildOutline();
    if (state.sideMode === 'files') scheduleTreeWindow();
    if (state.sideMode === 'search') setTimeout(function () { $('#search-input').focus(); }, 0);
    if (state.sideMode === 'refs') {
      refreshRefsIndex();
      if (!$('#refs-input').value.trim()) renderRefsResults({ refs: [], state: 'idle' }, '');
      state.refsLastToken = '';
      refsScheduleFromCursor();
    }
  }

  /* ---------- workspace search ---------- */

  function renderSearchHistory() {
    var wrap = $('#search-history');
    var input = $('#search-input');
    if (!wrap || !input) return;
    var visible = document.activeElement === input && !input.value.trim() && state.searchHistory.length > 0;
    if (!visible) {
      wrap.classList.add('hidden');
      wrap.innerHTML = '';
      return;
    }
    wrap.innerHTML = state.searchHistory.map(function (query) {
      return '<button type="button" class="search-history-chip" data-query="' + esc(query) + '" title="' + esc(query) + '">' +
        esc(query) + '</button>';
    }).join('') + '<button type="button" class="search-history-clear" title="清空搜索历史">清空</button>';
    wrap.classList.remove('hidden');
    $$('.search-history-chip', wrap).forEach(function (button) {
      button.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
      button.addEventListener('click', function () {
        var query = button.getAttribute('data-query') || '';
        input.value = query;
        renderSearchHistory();
        rememberSearch(query);
        runSearch();
      });
    });
    var clear = $('.search-history-clear', wrap);
    if (clear) {
      clear.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
      clear.addEventListener('click', function () {
        state.searchHistory = [];
        renderSearchHistory();
        saveStateSoon();
      });
    }
  }

  function rememberSearch(query) {
    query = String(query || '').trim();
    if (!query) return;
    state.searchHistory = [query].concat(state.searchHistory.filter(function (item) {
      return item.toLowerCase() !== query.toLowerCase();
    })).slice(0, 8);
    renderSearchHistory();
    saveStateSoon();
    if (state.lastRecordedSearch !== query) {
      state.lastRecordedSearch = query;
      api.post('/api/events/search', { q: query }).catch(function () { /* optional */ });
    }
  }

  function formatSearchDate(ms) {
    if (!ms) return '';
    var d = new Date(ms);
    function pad(n) { return n < 10 ? '0' + n : String(n); }
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function highlightedText(item) {
    var text = item.text || '';
    var start = item.match_start;
    var end = item.match_end;
    if (start === null || start === undefined || end === null || end === undefined) return esc(text);
    return esc(text.slice(0, start)) + '<mark>' + esc(text.slice(start, end)) + '</mark>' + esc(text.slice(end));
  }

  function searchTextQuery(raw) {
    return String(raw || '')
      .replace(/(?:tag|dialect|status|year|project|path):(?:"[^"]*"|\S+)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function clearSearchMarks() {
    (state.searchMarks || []).forEach(function (mark) {
      try { mark.clear(); } catch (err) { /* ignore */ }
    });
    state.searchMarks = [];
  }

  function clearSearchHighlights() {
    clearSearchMarks();
    state.searchHighlightQuery = '';
    var chip = $('#search-hit-chip');
    if (chip) chip.classList.add('hidden');
  }

  function updateSearchHighlightChip(count, query, capped) {
    var chip = $('#search-hit-chip');
    if (!chip) return;
    if (!query) {
      chip.classList.add('hidden');
      return;
    }
    chip.classList.remove('hidden');
    chip.textContent = '高亮 ' + count + (capped ? '+' : '');
    chip.title = '清除搜索高亮：' + query;
    chip.setAttribute('data-query', query);
  }

  function applySearchHighlights(tab, query) {
    clearSearchMarks();
    if (!state.cm || !tab || tab.path !== state.active || !query) {
      if (!query) clearSearchHighlights();
      return;
    }
    state.searchHighlightQuery = query;
    var cm = state.cm;
    var count = 0;
    var capped = false;
    try {
      var cursor = cm.getSearchCursor(query, CodeMirror.Pos(0, 0), { caseFold: true });
      while (cursor.findNext()) {
        count++;
        if (state.searchMarks.length < MAX_SEARCH_MARKS) {
          state.searchMarks.push(cm.markText(cursor.from(), cursor.to(), {
            className: 'cm-search-hit',
            clearOnEnter: false
          }));
        }
        if (count >= 5000) {
          capped = true;
          break;
        }
      }
    } catch (err) {
      count = 0;
    }
    if (count > MAX_SEARCH_MARKS) capped = true;
    updateSearchHighlightChip(count, query, capped);
  }

  function renderSearchResults(data, query) {
    var results = data.results || [];
    state.searchResults = results;
    state.searchHasMore = !!data.truncated;
    scheduleMinimapRender();
    var meta = $('#search-meta');
    var list = $('#search-results');
    if (!query) { meta.textContent = ''; list.innerHTML = ''; return; }
    var fileCount = new Set(results.map(function (item) { return item.path; })).size;
    var elapsed = '';
    if (data.elapsed_ms !== undefined) {
      elapsed = data.elapsed_ms < 10 ? ' · <0.01s' : ' · ' + (data.elapsed_ms / 1000).toFixed(2) + 's';
    }
    meta.textContent = results.length
      ? '已显示 ' + results.length + ' 条 · ' + fileCount + ' 个文件 · 扫描 ' + (data.scanned || 0) + ' 个文件' + elapsed +
        (state.searchHasMore ? ' · 更早结果按需加载' : '')
      : '没有匹配 · 扫描 ' + (data.scanned || 0) + ' 个文件' + elapsed;
    if (!results.length) {
      list.innerHTML = '<div class="search-empty">没有找到「' + esc(query) + '」。</div>';
      return;
    }
    var groups = Object.create(null);
    var order = [];
    results.forEach(function (item, index) {
      if (!groups[item.path]) {
        groups[item.path] = { path: item.path, mtime: item.mtime || 0, items: [] };
        order.push(item.path);
      }
      groups[item.path].items.push({ item: item, index: index });
      groups[item.path].mtime = Math.max(groups[item.path].mtime, item.mtime || 0);
    });
    order.sort(function (a, b) { return groups[b].mtime - groups[a].mtime; });
    var showContext = $('#search-context') && $('#search-context').checked;
    list.innerHTML = order.map(function (path) {
      var group = groups[path];
      var hits = group.items.map(function (entry) {
        var item = entry.item;
        var body = '<div class="sf-text">' + highlightedText(item) + '</div>';
        if (showContext && item.before !== undefined) {
          var ctx = '';
          (item.before || []).forEach(function (line) {
            ctx += '<div class="sf-context-line">' + esc(line.text) + '</div>';
          });
          ctx += '<div class="sf-context-line hit">' + highlightedText(item) + '</div>';
          (item.after || []).forEach(function (line) {
            ctx += '<div class="sf-context-line">' + esc(line.text) + '</div>';
          });
          body = '<div class="sf-context">' + ctx + '</div>';
        }
        return '<div class="sf-hit" data-index="' + entry.index + '">' +
          '<span class="sf-line">L' + item.line + '</span>' +
          '<div class="sf-body">' + body +
          (item.meta ? '<span class="sr-badge">元数据</span>' : '') + '</div></div>';
      }).join('');
      var date = formatSearchDate(group.mtime);
      return '<div class="search-file">' +
        '<div class="sf-head"><span class="sf-name" title="' + esc(group.path) + '">' + esc(baseName(group.path)) + '</span>' +
        '<span class="sf-count">' + group.items.length + ' 处</span></div>' +
        '<div class="sf-sub"><span class="sf-dir" title="' + esc(group.path) + '">' + esc(dirName(group.path) || '.') + '</span>' +
        (date ? '<span class="sf-date">' + esc(date) + '</span>' : '') + '</div>' +
        '<div class="sf-hits">' + hits + '</div></div>';
    }).join('') + (state.searchHasMore
      ? '<button type="button" class="load-more" id="search-load-more">加载更早的结果</button>'
      : '');
  }

  function runSearch(loadMore) {
    loadMore = loadMore === true;
    var query = $('#search-input').value.trim();
    if (!state.workspace) { toast('先选择工作区', 'error'); return; }
    if (!query || searchTextQuery(query) !== state.searchHighlightQuery) clearSearchHighlights();
    if (loadMore && (query !== state.searchQuery || !state.searchResults.length)) loadMore = false;
    if (state.searchAbort) {
      try { state.searchAbort.abort(); } catch (err) { /* ignore */ }
      state.searchAbort = null;
    }
    if (!query) {
      $('#search-meta').textContent = '';
      $('#search-results').innerHTML = '';
      state.searchResults = [];
      state.searchHasMore = false;
      state.searchQuery = '';
      $('#search-cancel').classList.add('hidden');
      scheduleMinimapRender();
      return;
    }
    var offset = loadMore ? state.searchResults.length : 0;
    if (!loadMore) {
      state.searchQuery = query;
      state.searchResults = [];
      state.searchHasMore = false;
      $('#search-meta').textContent = '搜索中…';
      $('#search-results').innerHTML = '';
      scheduleMinimapRender();
    } else {
      var moreButton = $('#search-load-more');
      if (moreButton) {
        moreButton.disabled = true;
        moreButton.textContent = '加载中…';
      }
    }
    $('#search-cancel').classList.remove('hidden');
    var seq = ++state.searchSeq;
    var controller = window.AbortController ? new AbortController() : null;
    state.searchAbort = controller;
    var url = '/api/search?q=' + encodeURIComponent(query) +
      '&sql=' + ($('#search-sql').checked ? '1' : '0') +
      '&office=' + ($('#search-office') && $('#search-office').checked ? '1' : '0') +
      '&include=' + encodeURIComponent($('#search-include').value.trim()) +
      '&exclude=' + encodeURIComponent($('#search-exclude').value.trim()) +
      '&limit=' + PAGE_SIZE + '&offset=' + offset;
    fetch(url, {
      headers: { 'X-Token': state.token },
      signal: controller ? controller.signal : undefined
    }).then(function (resp) {
      return resp.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (err) { data = null; }
        if (!resp.ok) throw new Error((data && data.error) || ('HTTP ' + resp.status));
        return data || {};
      });
    }).then(function (data) {
      if (seq !== state.searchSeq) return;
      if ($('#search-input').value.trim() !== query) return;
      state.searchAbort = null;
      $('#search-cancel').classList.add('hidden');
      var page = data.results || [];
      data.results = loadMore ? state.searchResults.concat(page) : page;
      renderSearchResults(data, query);
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      if (seq !== state.searchSeq) return;
      state.searchAbort = null;
      $('#search-cancel').classList.add('hidden');
      if (loadMore) {
        var moreButton = $('#search-load-more');
        if (moreButton) {
          moreButton.disabled = false;
          moreButton.textContent = '加载更早的结果';
        }
        toast(err.message, 'error');
        return;
      }
      $('#search-meta').textContent = '';
      $('#search-results').innerHTML = '<div class="search-empty">' + esc(err.message) + '</div>';
    });
  }

  function cancelSearch() {
    if (state.searchAbort) {
      try { state.searchAbort.abort(); } catch (err) { /* ignore */ }
      state.searchAbort = null;
    }
    state.searchSeq++;
    state.searchHasMore = false;
    $('#search-cancel').classList.add('hidden');
    $('#search-meta').textContent = '已取消';
    $('#search-results').innerHTML = '';
    state.searchResults = [];
    clearSearchHighlights();
    scheduleMinimapRender();
  }

  function openSearchResult(index) {
    var item = (state.searchResults || [])[index];
    if (!item) return;
    var query = searchTextQuery(state.searchQuery || $('#search-input').value.trim());
    if (query) state.searchHighlightQuery = query;
    else clearSearchHighlights();
    rememberSearch(state.searchQuery || $('#search-input').value.trim());
    openFile(item.path).then(function (tab) {
      if (!tab || !state.cm) return;
      var line = Math.max(0, item.line - 1);
      state.cm.setCursor({ line: line, ch: 0 });
      state.cm.scrollIntoView({ line: line, ch: 0 }, 80);
      state.cm.focus();
    });
  }

  /* ---------- table references ---------- */

  function wordAtCursor() {
    if (!state.cm) return '';
    var selected = state.cm.getSelection();
    if (selected && selected.length <= 80 && !/[\r\n]/.test(selected) && /^[\w$#.]+$/.test(selected)) {
      return selected.split('.').pop();
    }
    var pos = state.cm.getCursor();
    var line = state.cm.getLine(pos.line) || '';
    var re = /[A-Za-z_\u4e00-\u9fff][A-Za-z0-9_$#\u4e00-\u9fff]*/g;
    var match;
    while ((match = re.exec(line))) {
      if (pos.ch >= match.index && pos.ch <= match.index + match[0].length) return match[0];
      if (match.index > pos.ch) break;
    }
    return '';
  }

  function renderRefsIndex(data) {
    var label = $('#refs-index');
    var button = $('#refs-rebuild');
    if (!label || !button) return;
    data = data || {};
    var text = '索引未建立';
    if (data.state === 'indexing') {
      text = '索引中 ' + (data.done || 0) + '/' + (data.total || 0);
      if (data.tables) text += ' · 表 ' + data.tables;
    } else if (data.state === 'refreshing') {
      text = '索引更新中…';
    } else if (data.state === 'ready') {
      text = '索引就绪 · ' + (data.files || 0) + ' 文件 · ' + (data.tables || 0) + ' 表';
      if (data.updated) text += ' · ' + String(data.updated).slice(5, 16);
    } else if (data.state === 'error') {
      text = '索引失败：' + (data.error || '未知错误');
    } else if (data.state === 'idle') {
      text = '索引未建立';
    }
    label.textContent = text;
    label.title = text;
    button.disabled = data.state === 'indexing';
    button.textContent = data.state === 'indexing' ? '索引中' : '重建';
  }

  function refreshRefsIndex() {
    if (state.sideMode !== 'refs') return;
    if (!state.workspace) {
      state.refsIndex = null;
      renderRefsIndex({ state: 'idle' });
      return;
    }
    clearTimeout(state.refsStatusTimer);
    api.get('/api/index/status').then(function (data) {
      var wasIndexing = state.refsIndex && state.refsIndex.state === 'indexing';
      state.refsIndex = data;
      renderRefsIndex(data);
      if (data.state === 'indexing') {
        state.refsStatusTimer = setTimeout(refreshRefsIndex, 900);
      } else if (data.state === 'refreshing') {
        state.refsStatusTimer = setTimeout(refreshRefsIndex, 500);
      } else if (wasIndexing && data.state === 'ready' && $('#refs-input') && $('#refs-input').value.trim()) {
        runRefs();
      }
      if (data.state === 'ready') loadCompletionCatalog();
    }).catch(function (err) {
      renderRefsIndex({ state: 'error', error: err.message });
    });
  }

  function rebuildRefsIndex() {
    if (!state.workspace) { toast('先选择工作区', 'error'); return; }
    if (state.refsIndex && state.refsIndex.state === 'indexing') return;
    api.post('/api/index/rebuild', { force: true }).then(function (data) {
      state.refsIndex = data;
      renderRefsIndex(data);
      state.refPeekCache = Object.create(null);
      refreshRefsIndex();
    }).catch(function (err) {
      toast(err.message, 'error');
      renderRefsIndex({ state: 'error', error: err.message });
    });
  }

  function refsScheduleFromCursor() {
    if (state.sideMode !== 'refs' || state.previewPath || !state.editorVisible || !state.active) return;
    clearTimeout(state.refsInputTimer);
    state.refsInputTimer = setTimeout(function () {
      var token = wordAtCursor();
      if (!token) return;
      if (token === state.refsLastToken) return;
      state.refsLastToken = token;
      var input = $('#refs-input');
      if (!input) return;
      var current = input.value.trim();
      if (current && current !== state.refsAutoValue) return;
      input.value = token;
      state.refsAutoValue = token;
      runRefs();
    }, 360);
  }

  function renderRefsResults(data, name) {
    var refs = data.refs || [];
    state.refsResults = refs;
    state.refsHasMore = !!data.truncated;
    var meta = $('#refs-meta');
    var list = $('#refs-results');
    if (!name) {
      state.refsHasMore = false;
      meta.textContent = '';
      list.innerHTML = '<div class="ref-empty">把光标放到 SQL 里的表名 / 字段名上，或输入表名、字段名、TABLE.COLUMN。<br>索引只扫 MD / SQL / TXT 中的 SQL 块。</div>';
      return;
    }
    var fileCount = new Set(refs.map(function (item) { return item.path; })).size;
    var total = data.count || refs.length;
    var isField = data.mode === 'field';
    var isColumn = data.mode === 'column';
    var fieldMode = isField || isColumn;
    meta.textContent = refs.length
      ? (total + (isColumn ? ' 处字段引用（跨表）' : (isField ? ' 处字段引用' : ' 处引用')) + ' · ' + fileCount + ' 个文件' +
         (state.refsHasMore ? ' · 已显示 ' + refs.length + ' 处' : ''))
      : '';
    if (!refs.length) {
      var suffix = data.state === 'indexing' ? '索引还在建立，稍后再试。'
        : (fieldMode ? '索引里没有这个字段的引用。' : '索引里没有它的引用。');
      list.innerHTML = '<div class="ref-empty"><strong>' + esc(name) + '</strong><br>' + suffix + '</div>';
      return;
    }
    var groups = Object.create(null);
    var order = [];
    refs.forEach(function (item, index) {
      if (!groups[item.path]) {
        groups[item.path] = { path: item.path, mtime: item.mtime || 0, items: [] };
        order.push(item.path);
      }
      groups[item.path].items.push({ item: item, index: index });
      groups[item.path].mtime = Math.max(groups[item.path].mtime, item.mtime || 0);
    });
    order.sort(function (a, b) { return groups[b].mtime - groups[a].mtime; });
    list.innerHTML = order.map(function (path) {
      var group = groups[path];
      var hits = group.items.map(function (entry) {
        var item = entry.item;
        var status = metaStatus(item.status);
        var dialect = DIALECT_LABELS[item.dialect] || item.dialect || '';
        var info = [];
        if (isColumn && item.table) info.push('表 ' + item.table);
        if (item.column) info.push('字段 ' + item.column);
        if (dialect) info.push(dialect);
        if (status) info.push(status.label);
        if (item.date) info.push(item.date);
        return '<div class="ref-hit" data-index="' + entry.index + '" title="打开 ' + esc(item.path) + ' 第 ' + item.line + ' 行">' +
          '<span class="ref-line">L' + item.line + '</span>' +
          '<div class="ref-body"><div class="ref-text">' + esc(item.text || '') + '</div>' +
          (info.length ? '<div class="ref-hit-meta">' + esc(info.join(' · ')) + '</div>' : '') + '</div>' +
          '<button class="ref-insert" data-insert="' + entry.index + '" title="插入整段 SQL 到当前光标">插入</button>' +
          '</div>';
      }).join('');
      var date = formatSearchDate(group.mtime);
      return '<div class="ref-group">' +
        '<div class="ref-group-head"><span class="ref-group-name" title="' + esc(group.path) + '">' + esc(baseName(group.path)) + '</span>' +
        '<span class="ref-group-count">' + group.items.length + ' 处</span></div>' +
        '<div class="ref-group-sub"><span class="ref-group-dir" title="' + esc(group.path) + '">' + esc(dirName(group.path) || '.') + '</span>' +
        (date ? '<span class="ref-group-date">' + esc(date) + '</span>' : '') + '</div>' +
        '<div class="ref-hits">' + hits + '</div></div>';
    }).join('') + (state.refsHasMore
      ? '<button type="button" class="load-more" id="refs-load-more">加载更早的引用</button>'
      : '');
  }

  function runRefs(loadMore) {
    loadMore = loadMore === true;
    var input = $('#refs-input');
    if (!input) return;
    var name = input.value.trim();
    if (!state.workspace) { toast('先选择工作区', 'error'); return; }
    if (loadMore && (name !== state.refsQuery || !state.refsResults.length)) loadMore = false;
    if (!name) {
      state.refsHasMore = false;
      state.refsQuery = '';
      renderRefsResults({ refs: [], state: 'idle' }, '');
      return;
    }
    var offset = loadMore ? state.refsResults.length : 0;
    if (!loadMore) {
      state.refsQuery = name;
      state.refsResults = [];
      state.refsHasMore = false;
      $('#refs-meta').textContent = '查找中…';
    } else {
      var moreButton = $('#refs-load-more');
      if (moreButton) {
        moreButton.disabled = true;
        moreButton.textContent = '加载中…';
      }
    }
    var seq = ++state.refsSeq;
    state.refsLoading = true;
    api.get(withQuery('/api/refs?limit=' + PAGE_SIZE + '&offset=' + offset, 'name', name)).then(function (data) {
      if (seq !== state.refsSeq) return;
      state.refsLoading = false;
      if (input.value.trim() !== name) return;
      var page = data.refs || [];
      data.refs = loadMore ? state.refsResults.concat(page) : page;
      renderRefsResults(data, name);
      if (data.state === 'indexing') refreshRefsIndex();
    }).catch(function (err) {
      if (seq !== state.refsSeq) return;
      state.refsLoading = false;
      if (loadMore) {
        var moreButton = $('#refs-load-more');
        if (moreButton) {
          moreButton.disabled = false;
          moreButton.textContent = '加载更早的引用';
        }
        toast(err.message, 'error');
        return;
      }
      $('#refs-meta').textContent = '';
      $('#refs-results').innerHTML = '<div class="ref-empty">' + esc(err.message) + '</div>';
    });
  }

  function openRefsResult(index) {
    var item = (state.refsResults || [])[index];
    if (!item) return;
    openFile(item.path).then(function (tab) {
      if (!tab || !state.cm) return;
      var line = Math.max(0, item.line - 1);
      state.cm.setCursor({ line: line, ch: 0 });
      state.cm.scrollIntoView({ line: line, ch: 0 }, 80);
      state.cm.focus();
    });
  }

  function insertRefsResult(index) {
    var item = (state.refsResults || [])[index];
    if (!item) return;
    if (!state.cm || !state.active) { toast('先打开一个文件', 'error'); return; }
    var text = item.block || item.text || '';
    if (!text) { toast('这个引用没有可插入内容', 'error'); return; }
    var cursor = state.cm.getCursor();
    var line = state.cm.getLine(cursor.line) || '';
    var prefix = line.trim() ? '\n' : '';
    state.cm.replaceSelection(prefix + text + '\n', 'end');
    state.cm.focus();
    toast('已插入整段 SQL 引用', 'ok');
  }

  function hideRefPeek() {
    state.refPeekSeq++;
    var panel = $('#ref-peek');
    var hadFocus = !!panel && panel.contains(document.activeElement);
    if (panel) {
      panel.classList.add('hidden');
      panel.innerHTML = '';
    }
    state.refPeekToken = '';
    if (hadFocus) restoreEditorFocus(true);
  }

  function scheduleRefPeek() {
    clearTimeout(state.refPeekTimer);
    if (!state.editorVisible || !state.cm || !state.active || state.previewPath ||
        state.sideMode === 'refs' || !$('#modal-root').classList.contains('hidden') ||
        state.cm.somethingSelected()) {
      hideRefPeek();
      return;
    }
    state.refPeekTimer = setTimeout(checkRefPeek, 650);
  }

  function checkRefPeek() {
    if (!state.cm || !state.cm.hasFocus() || !state.active || state.previewPath) {
      hideRefPeek();
      return;
    }
    var token = wordAtCursor();
    if (!token || token.length < 2) {
      hideRefPeek();
      return;
    }
    var ignored = {
      SELECT: 1, FROM: 1, WHERE: 1, JOIN: 1, LEFT: 1, RIGHT: 1, INNER: 1,
      OUTER: 1, GROUP: 1, ORDER: 1, HAVING: 1, UNION: 1, INSERT: 1, INTO: 1,
      UPDATE: 1, DELETE: 1, MERGE: 1, VALUES: 1, SET: 1, AND: 1, OR: 1,
      NOT: 1, NULL: 1, AS: 1, ON: 1, CASE: 1, WHEN: 1, THEN: 1, ELSE: 1,
      END: 1, DISTINCT: 1, LIMIT: 1, OFFSET: 1
    };
    if (ignored[token.toUpperCase()]) {
      hideRefPeek();
      return;
    }
    if (token === state.refPeekDismissed) {
      hideRefPeek();
      return;
    }
    if (state.refPeekToken && token !== state.refPeekToken) hideRefPeek();
    if (state.refPeekToken === token) return;
    var cached = state.refPeekCache[token.toLowerCase()];
    if (cached && Date.now() - cached.at < 30000) {
      if ((cached.data.count || 0) > 0) renderRefPeek(cached.data, token);
      return;
    }
    var seq = ++state.refPeekSeq;
    state.refPeekToken = token;
    api.get('/api/refs?limit=3&name=' + encodeURIComponent(token)).then(function (data) {
      if (seq !== state.refPeekSeq || token !== state.refPeekToken) return;
      state.refPeekCache[token.toLowerCase()] = { at: Date.now(), data: data };
      if ((data.count || 0) > 0) renderRefPeek(data, token);
      else hideRefPeek();
    }).catch(function () {
      if (seq === state.refPeekSeq) hideRefPeek();
    });
  }

  function renderRefPeek(data, token) {
    var panel = $('#ref-peek');
    if (!panel) return;
    var mode = data.mode || 'table';
    var title = mode === 'column' ? ('字段 ' + (data.name || token))
      : (mode === 'field' ? (data.name || token) : ('表 ' + (data.name || token)));
    var refs = data.refs || [];
    panel.innerHTML = '<div class="ref-peek-head"><span class="ref-peek-title" title="' + esc(title) + '">参考 · ' + esc(title) + '</span>' +
      '<span class="ref-peek-count">' + (data.count || refs.length) + ' 处</span>' +
      '<button type="button" class="ref-peek-close" id="ref-peek-close" title="关闭">' + icon('close') + '</button></div>' +
      refs.map(function (item) {
        return '<button type="button" class="ref-peek-row" data-path="' + esc(item.path) + '" data-line="' + item.line + '">' +
          '<span class="ref-peek-file"><span>' + esc(baseName(item.path)) + '</span><em>L' + item.line + '</em></span>' +
          '<span class="ref-peek-text">' + esc(item.text || '') + '</span></button>';
      }).join('') +
      '<button type="button" class="ref-peek-all" id="ref-peek-all">查看全部 ' + (data.count || refs.length) + ' 处</button>';
    panel.classList.remove('hidden');
    state.refPeekToken = token;
    $('#ref-peek-close').addEventListener('click', function () {
      state.refPeekDismissed = token;
      hideRefPeek();
    });
    $('#ref-peek-all').addEventListener('click', function () {
      hideRefPeek();
      setSideMode('refs');
      var input = $('#refs-input');
      if (input) {
        input.value = token;
        state.refsAutoValue = token;
        runRefs();
      }
    });
    $$('.ref-peek-row', panel).forEach(function (row) {
      row.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
      row.addEventListener('click', function () {
        var path = row.getAttribute('data-path');
        var line = Number(row.getAttribute('data-line')) || 1;
        hideRefPeek();
        openFile(path).then(function (tab) {
          if (!tab || !state.cm) return;
          var target = Math.max(0, line - 1);
          state.cm.setCursor({ line: target, ch: 0 });
          state.cm.scrollIntoView({ line: target, ch: 0 }, 80);
          state.cm.focus();
        });
      });
    });
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast('已复制', 'ok');
      }).catch(function () { fallbackCopy(text); });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    document.body.removeChild(ta);
    toast(ok ? '已复制' : '复制失败', ok ? 'ok' : 'error');
  }

  function collectSqlBlocks() {
    var tab = activeTab();
    if (!tab || !state.cm) return [];
    var text = state.cm.getValue();
    if (isSqlFile(tab)) {
      return [{
        text: text,
        dialect: tab.dialect || 'gbase',
        start: 0,
        end: state.cm.lineCount() - 1,
        index: 0
      }];
    }
    var lines = text.split('\n');
    var blocks = [];
    var inBlock = false;
    var start = 0;
    var info = '';
    for (var i = 0; i < lines.length; i++) {
      if (!inBlock) {
        var match = /^\s*```\s*([^\s`]*)(?:\s+([^\s`]*))?\s*$/.exec(lines[i]);
        if (match) {
          var fence = ((match[1] || '') + ' ' + (match[2] || '')).trim();
          if (/sql|oracle|mysql|gbase|gauss|plsql/i.test(fence)) {
            inBlock = true;
            start = i + 1;
            info = fence;
          }
        }
        continue;
      }
      if (/^\s*```\s*$/.test(lines[i])) {
        var body = lines.slice(start, i).join('\n');
        if (body.trim()) {
          blocks.push({
            text: body,
            dialect: normalizeDialect(info || tab.dialect),
            start: start,
            end: i - 1,
            index: blocks.length
          });
        }
        inBlock = false;
      }
    }
    if (inBlock) {
      var tail = lines.slice(start).join('\n');
      if (tail.trim()) {
        blocks.push({
          text: tail,
          dialect: normalizeDialect(info || tab.dialect),
          start: start,
          end: lines.length - 1,
          index: blocks.length
        });
      }
    }
    return blocks;
  }

  function currentSqlBlock() {
    if (!state.cm) return null;
    var line = state.cm.getCursor().line;
    var blocks = collectSqlBlocks();
    for (var i = 0; i < blocks.length; i++) {
      if (line >= blocks[i].start && line <= blocks[i].end) return blocks[i];
    }
    return null;
  }

  function formatSqlText(text) {
    var breakWords = {
      FROM: true, WHERE: true, GROUP: true, ORDER: true, HAVING: true,
      LIMIT: true, UNION: true, JOIN: true, ON: true, SET: true,
      VALUES: true, RETURNING: true
    };
    var out = '';
    var i = 0;
    var depth = 0;
    var atLineStart = true;
    var pendingSpace = false;
    var addSpace = function () {
      if (pendingSpace && out && !atLineStart && !/[\s]$/.test(out)) out += ' ';
      pendingSpace = false;
    };
    while (i < text.length) {
      var ch = text.charAt(i);
      if (ch === '-' && text.charAt(i + 1) === '-') {
        addSpace();
        var lineEnd = text.indexOf('\n', i);
        if (lineEnd < 0) lineEnd = text.length;
        out += text.slice(i, lineEnd);
        i = lineEnd;
        atLineStart = false;
        continue;
      }
      if (ch === '/' && text.charAt(i + 1) === '*') {
        addSpace();
        var blockEnd = text.indexOf('*/', i + 2);
        blockEnd = blockEnd < 0 ? text.length : blockEnd + 2;
        out += text.slice(i, blockEnd);
        i = blockEnd;
        atLineStart = false;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') {
        addSpace();
        var quote = ch;
        var j = i + 1;
        while (j < text.length) {
          if (text.charAt(j) === quote) {
            if (text.charAt(j + 1) === quote) { j += 2; continue; }
            j++;
            break;
          }
          j++;
        }
        out += text.slice(i, j);
        i = j;
        atLineStart = false;
        continue;
      }
      if (/\s/.test(ch)) {
        var newline = false;
        while (i < text.length && /\s/.test(text.charAt(i))) {
          if (text.charAt(i) === '\n') newline = true;
          i++;
        }
        if (newline) {
          out += '\n';
          atLineStart = true;
          pendingSpace = false;
        } else {
          pendingSpace = true;
        }
        continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        var start = i;
        i++;
        while (i < text.length && /[A-Za-z0-9_$]/.test(text.charAt(i))) i++;
        var word = text.slice(start, i);
        var upper = word.toUpperCase();
        var isKeyword = !!SQL_KEYWORDS[upper.toLowerCase()];
        var shouldBreak = breakWords[upper] && depth === 0 && !atLineStart;
        if (shouldBreak) {
          out = out.replace(/[ \t]+$/, '');
          out += '\n';
          if (upper === 'JOIN' || upper === 'ON') out += '    ';
          atLineStart = false;
          pendingSpace = false;
        } else {
          addSpace();
        }
        out += isKeyword ? upper : word;
        atLineStart = false;
        continue;
      }
      if (ch === '(') depth++;
      if (ch === ')') depth = Math.max(0, depth - 1);
      addSpace();
      out += ch;
      i++;
      atLineStart = false;
    }
    return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]+$/, '');
  }

  function formatSqlAtCursor() {
    if (!state.cm) return;
    var selection = state.cm.getSelection();
    if (selection.trim()) {
      var formatted = formatSqlText(selection);
      if (formatted !== selection) state.cm.replaceSelection(formatted, 'end');
      toast('已格式化选中 SQL', 'ok');
      state.cm.focus();
      return;
    }
    var block = currentSqlBlock();
    if (!block) {
      toast('光标不在 SQL 代码块里，先选中一段 SQL 也可以', 'error');
      return;
    }
    var source = block.text;
    var next = formatSqlText(source);
    if (next === source) {
      toast('这段 SQL 已经比较规整了', 'ok');
      return;
    }
    var last = state.cm.getLine(block.end) || '';
    state.cm.replaceRange(next, { line: block.start, ch: 0 }, { line: block.end, ch: last.length });
    state.cm.setCursor({ line: block.start, ch: 0 });
    state.cm.focus();
    toast('已格式化当前 SQL 块', 'ok');
  }

  var DEFAULT_SQL_SNIPPETS = [
    { id: 'date-range', label: '日期区间', hint: 'AND 时间 >= :start_date', text: 'AND pay_time >= :start_date\nAND pay_time < :end_date' },
    { id: 'paging', label: '分页', hint: 'LIMIT / OFFSET', text: 'LIMIT :page_size OFFSET :offset' },
    { id: 'count', label: '统计行数', hint: 'COUNT(1)', text: 'SELECT COUNT(1) AS cnt\n    FROM table_name\n    WHERE 1 = 1;' },
    { id: 'coalesce', label: '空值处理', hint: 'COALESCE', text: 'COALESCE(column_name, 0)' },
    { id: 'concat', label: '字符串拼接', hint: 'CONCAT', text: "CONCAT(column_a, '-', column_b)" },
    { id: 'distinct', label: '去重查询', hint: 'DISTINCT', text: 'SELECT DISTINCT column_name\n    FROM table_name;' },
    { id: 'cte', label: 'CTE 临时结果', hint: 'WITH ... AS', text: 'WITH t AS (\n    SELECT column_a, column_b\n        FROM table_name\n        WHERE 1 = 1\n)\nSELECT *\n    FROM t;' },
    { id: 'row-number', label: '分组排名', hint: 'ROW_NUMBER() OVER', text: 'ROW_NUMBER() OVER (PARTITION BY group_col ORDER BY sort_col DESC) AS rn' }
  ];

  function loadSqlSnippets() {
    if (!state.token) return;
    api.get('/api/sql-snippets').then(function (data) {
      state.sqlSnippets = Array.isArray(data.items) ? data.items : [];
    }).catch(function () {
      if (!state.sqlSnippets.length) state.sqlSnippets = DEFAULT_SQL_SNIPPETS.slice();
    });
  }

  function sqlSnippetList() {
    return state.sqlSnippets.length ? state.sqlSnippets : DEFAULT_SQL_SNIPPETS;
  }

  function insertSqlSnippet(snippet) {
    if (!state.cm || !state.active) { toast('先打开一个文件', 'error'); return; }
    var inSql = !!currentSqlBlock() || isSqlFile(activeTab());
    var text = inSql ? snippet.text : '```sql-gbase\n' + snippet.text + '\n```\n';
    state.cm.replaceSelection(text, 'end');
    state.cm.focus();
    toast('已插入 SQL 片段', 'ok');
  }

  function openWorkspaceReplace() {
    if (!state.workspace) { toast('先选择工作区', 'error'); return; }
    if (!$('#modal-root').classList.contains('hidden')) cancelModal();
    var root = $('#modal-root');
    root.classList.remove('hidden');
    root.innerHTML = '<div class="modal wide replace-modal" role="dialog" aria-modal="true" aria-label="全工作区替换">' +
      '<div class="modal-head"><div><div class="modal-title">全工作区替换</div>' +
      '<div class="modal-sub">先预览命中，确认后按文件替换；原文件备份到 data/history/replace/时间/。</div></div>' +
      '<button class="modal-close" id="replace-close">' + icon('close') + '</button></div>' +
      '<div class="modal-body"><label class="field-label">查找</label>' +
      '<input id="replace-find" class="text-input" placeholder="要查找的文字或正则" autocomplete="off" spellcheck="false">' +
      '<label class="field-label" style="margin-top:10px">替换为</label>' +
      '<input id="replace-with" class="text-input" placeholder="留空表示删除" autocomplete="off" spellcheck="false">' +
      '<div class="replace-options"><label><input type="checkbox" id="replace-regex"> 正则</label>' +
      '<label><input type="checkbox" id="replace-case"> 区分大小写</label>' +
      '<label><input type="checkbox" id="replace-word"> 全词匹配</label></div>' +
      '<div class="replace-filters"><input id="replace-include" class="text-input" placeholder="包含：2026/*.md（可空）">' +
      '<input id="replace-exclude" class="text-input" placeholder="排除：备份/（可空）"></div>' +
      '<div id="replace-result" class="replace-result"></div></div>' +
      '<div class="modal-foot"><button class="ghost-btn" id="replace-cancel">取消</button>' +
      '<button class="ghost-btn" id="replace-preview">预览命中</button>' +
      '<button class="primary-btn" id="replace-apply" disabled>替换选中文件</button></div></div>';
    var result = $('#replace-result');
    var previewGroups = [];
    var close = function () { cancelModal(); };
    state.modalCancel = function () { state.modalCancel = null; closeModal(); };
    $('#replace-close').addEventListener('click', close);
    $('#replace-cancel').addEventListener('click', close);
    var payload = function () {
      return {
        query: $('#replace-find').value,
        replacement: $('#replace-with').value,
        regex: $('#replace-regex').checked,
        caseSensitive: $('#replace-case').checked,
        wholeWord: $('#replace-word').checked,
        include: $('#replace-include').value.trim(),
        exclude: $('#replace-exclude').value.trim()
      };
    };
    $('#replace-preview').addEventListener('click', function () {
      var body = payload();
      if (!body.query) { toast('请输入要查找的内容', 'error'); return; }
      result.innerHTML = '<div class="replace-empty">扫描中…</div>';
      api.post('/api/replace/preview', body).then(function (data) {
        previewGroups = data.files || [];
        if (!previewGroups.length) {
          result.innerHTML = '<div class="replace-empty">没有命中。</div>';
          $('#replace-apply').disabled = true;
          return;
        }
        result.innerHTML = '<div class="replace-count">共命中 ' + data.total + ' 处，' + previewGroups.length + ' 个文件' +
          (data.truncated ? '（只显示前 500 处）' : '') + '</div>' +
          previewGroups.map(function (group, index) {
            var rows = (group.matches || []).slice(0, 5).map(function (match) {
              return '<div class="replace-hit"><span class="replace-line">L' + match.line + '</span>' + esc(match.text) + '</div>';
            }).join('');
            return '<label class="replace-file"><input type="checkbox" class="replace-check" data-index="' + index + '" checked>' +
              '<span class="replace-path">' + esc(group.path) + '</span><span class="replace-file-count">' + group.count + ' 处</span>' +
              '<span class="replace-hits">' + rows + '</span></label>';
          }).join('');
        $('#replace-apply').disabled = false;
      }).catch(function (err) { result.innerHTML = '<div class="replace-empty">' + esc(err.message) + '</div>'; });
    });
    $('#replace-apply').addEventListener('click', function () {
      var selected = $$('#replace-result .replace-check:checked').map(function (box) {
        var group = previewGroups[Number(box.getAttribute('data-index'))];
        return group ? group.path : '';
      }).filter(Boolean);
      if (!selected.length) { toast('至少选一个文件', 'error'); return; }
      confirmModal('替换 ' + selected.length + ' 个文件？', '会先备份原文件，再写入替换结果。这个操作不能直接撤回，但可以从 data/history/replace 找回。').then(function (ok) {
        if (!ok) return;
        var body = payload();
        body.paths = selected;
        api.post('/api/replace/apply', body).then(function (data) {
          closeModal();
          state.cache.clear();
          rebuildTree();
          var applied = Array.isArray(data.applied) ? data.applied : [];
          var stale = [];
          state.tabs.forEach(function (tab) {
            if (applied.indexOf(tab.path) < 0) return;
            if (tab.dirty) stale.push(tab.name);
            else reloadTab(tab, { silent: true });
          });
          if (stale.length) {
            toast('已替换；' + stale.join('、') + ' 还有未保存修改，未自动重载', 'error');
          } else {
            toast('已替换 ' + applied.length + ' 个文件，原文件已备份', 'ok');
          }
        }).catch(function (err) { toast(err.message, 'error'); });
      });
    });
    $('#replace-find').focus();
  }

  function trashRowsHtml(items) {
    if (!items.length) return '<div class="trash-empty">回收站是空的。</div>';
    return items.map(function (item) {
      return '<div class="trash-row">' +
        '<div class="trash-main"><span class="trash-path" title="' + esc(item.path) + '">' + esc(item.path) + '</span>' +
        '<span class="trash-time">' + esc(item.deleted_at || '') + '</span></div>' +
        '<button class="ghost-btn small-btn trash-restore" data-id="' + esc(item.id) + '" data-path="' + esc(item.path) + '"' +
        (item.exists ? '' : ' disabled title="回收站里的文件已不存在"') + '>恢复</button></div>';
    }).join('');
  }

  function openTrash() {
    if (!state.workspace) { toast('先选择工作区', 'error'); return; }
    if (closeModalIfTitle('回收站')) return;
    api.get('/api/trash').then(function (data) {
      if (!$('#modal-root').classList.contains('hidden')) cancelModal();
      var root = $('#modal-root');
      root.classList.remove('hidden');
      root.innerHTML = '<div class="modal wide trash-modal" role="dialog" aria-modal="true" aria-label="回收站">' +
        '<div class="modal-head"><div><div class="modal-title">回收站</div>' +
        '<div class="modal-sub">删除的文件在这里，恢复后会回到原来的工作区路径。</div></div>' +
        '<button class="modal-close" id="trash-close">' + icon('close') + '</button></div>' +
        '<div class="modal-body"><div id="trash-list" class="trash-list">' + trashRowsHtml(data.items || []) + '</div></div>' +
        '<div class="modal-foot"><button class="ghost-btn" id="trash-done">关闭</button></div></div>';
      var close = function () { state.modalCancel = null; closeModal(); };
      state.modalCancel = close;
      $('#trash-close').addEventListener('click', close);
      $('#trash-done').addEventListener('click', close);
      $('#trash-list').addEventListener('click', function (ev) {
        var button = ev.target.closest('.trash-restore');
        if (!button || button.disabled) return;
        var id = button.getAttribute('data-id');
        var path = button.getAttribute('data-path');
        confirmModal('恢复「' + baseName(path) + '」？', '文件会回到「' + path + '」。如果目标位置已有同名文件，会提示冲突。').then(function (ok) {
          if (!ok) return;
          api.post('/api/trash/restore', { id: id }).then(function () {
            closeModal();
            state.cache.clear();
            rebuildTree();
            toast('已恢复 ' + path, 'ok');
          }).catch(function (err) { toast(err.message, 'error'); });
        });
      });
    }).catch(function (err) { toast(err.message, 'error'); });
  }

  function openSqlSnippetPalette() {
    var items = sqlSnippetList().map(function (snippet) {
      return {
        label: snippet.label,
        hint: snippet.hint,
        keywords: (snippet.hint || '') + ' sql template',
        run: function () { insertSqlSnippet(snippet); }
      };
    });
    items.push({
      label: '编辑 SQL 模板…',
      hint: '新增 / 修改 / 删除',
      keywords: 'edit sql templates snippets load commands',
      run: openSqlTemplateEditor
    });
    openActionPalette('插入 SQL 片段', '筛选片段…', items);
  }

  function openSqlTemplateEditor() {
    var draft = sqlSnippetList().map(function (item) {
      return { id: item.id, label: item.label, hint: item.hint || '', text: item.text || '' };
    });
    var active = 0;
    var root = $('#modal-root');
    root.classList.remove('hidden');
    root.innerHTML = '<div class="modal wide sql-template-modal" role="dialog" aria-modal="true" aria-label="编辑 SQL 模板">' +
      '<div class="modal-head"><div><div class="modal-title">编辑 SQL 模板</div>' +
      '<div class="modal-sub">模板保存在本机 data/sql-snippets.json；升级 exe 不会覆盖。</div></div>' +
      '<button class="modal-close" id="sql-tpl-close" title="关闭">' + icon('close') + '</button></div>' +
      '<div class="modal-body sql-template-body">' +
      '<aside class="sql-template-side"><div class="sql-template-sidehead"><span>模板</span>' +
      '<button id="sql-tpl-add" class="ghost-btn small-btn">新增</button></div>' +
      '<div id="sql-tpl-list" class="sql-template-list"></div></aside>' +
      '<section class="sql-template-form">' +
      '<label>名称<input id="sql-tpl-label" class="text-input" maxlength="80"></label>' +
      '<label>提示<input id="sql-tpl-hint" class="text-input" maxlength="200" placeholder="可选，例如 LOAD DATA"></label>' +
      '<label>插入内容<textarea id="sql-tpl-text" class="text-input sql-template-text" spellcheck="false"></textarea></label>' +
      '<div class="sql-template-actions"><button id="sql-tpl-delete" class="ghost-btn small-btn">删除当前模板</button>' +
      '<span class="sql-template-tip">光标在 SQL 块内时插入原文，在 Markdown 正文中自动包 ```sql-gbase 代码块</span></div>' +
      '</section></div>' +
      '<div class="modal-foot"><button class="ghost-btn" id="sql-tpl-cancel">取消</button>' +
      '<span class="modal-foot-gap"></span><button class="primary-btn" id="sql-tpl-save">保存模板</button></div></div>';
    var list = $('#sql-tpl-list');
    var label = $('#sql-tpl-label');
    var hint = $('#sql-tpl-hint');
    var text = $('#sql-tpl-text');
    var capture = function () {
      var item = draft[active];
      if (!item) return;
      item.label = label.value;
      item.hint = hint.value;
      item.text = text.value;
    };
    var fill = function () {
      var item = draft[active];
      if (!item) {
        label.value = '';
        hint.value = '';
        text.value = '';
        return;
      }
      label.value = item.label || '';
      hint.value = item.hint || '';
      text.value = item.text || '';
    };
    var renderList = function () {
      list.innerHTML = draft.map(function (item, index) {
        return '<button class="sql-template-row' + (index === active ? ' active' : '') + '" data-index="' + index + '">' +
          '<span class="sql-template-row-label">' + esc(item.label || '未命名模板') + '</span>' +
          '<span class="sql-template-row-hint">' + esc(item.hint || '') + '</span></button>';
      }).join('') || '<div class="favorites-empty">还没有模板</div>';
    };
    var select = function (index) {
      capture();
      active = Math.max(0, Math.min(draft.length - 1, index));
      renderList();
      fill();
    };
    var close = function () {
      state.modalCancel = null;
      closeModal();
    };
    var save = function () {
      capture();
      var items = draft.slice();
      for (var i = 0; i < items.length; i++) {
        if (!String(items[i].label || '').trim() || !String(items[i].text || '').trim()) {
          toast('每个模板都需要名称和插入内容', 'error');
          return;
        }
      }
      if (!items.length) { toast('至少保留一个模板', 'error'); return; }
      var button = $('#sql-tpl-save');
      if (button) { button.disabled = true; button.textContent = '保存中…'; }
      api.put('/api/sql-snippets', { items: items }).then(function (data) {
        state.sqlSnippets = Array.isArray(data.items) ? data.items : items;
        close();
        toast('SQL 模板已保存', 'ok');
      }).catch(function (err) {
        toast(err.message, 'error');
        if (button) { button.disabled = false; button.textContent = '保存模板'; }
      });
    };
    list.addEventListener('click', function (ev) {
      var row = ev.target.closest('.sql-template-row');
      if (row) select(Number(row.getAttribute('data-index')));
    });
    $('#sql-tpl-add').addEventListener('click', function () {
      capture();
      draft.push({ id: 'custom-' + Date.now(), label: '新模板', hint: '', text: '' });
      active = draft.length - 1;
      renderList();
      fill();
      label.focus();
      label.select();
    });
    $('#sql-tpl-delete').addEventListener('click', function () {
      capture();
      if (draft.length <= 1) { toast('至少保留一个模板', 'error'); return; }
      draft.splice(active, 1);
      active = Math.min(active, draft.length - 1);
      renderList();
      fill();
    });
    state.modalCancel = close;
    $('#sql-tpl-close').addEventListener('click', close);
    $('#sql-tpl-cancel').addEventListener('click', close);
    $('#sql-tpl-save').addEventListener('click', save);
    [label, hint].forEach(function (input) {
      input.addEventListener('input', function () {
        capture();
        renderList();
      });
    });
    renderList();
    fill();
    label.focus();
    label.select();
  }

  function diffLines(oldText, newText) {
    var a = String(oldText || '').split('\n');
    var b = String(newText || '').split('\n');
    var start = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    var endA = a.length - 1;
    var endB = b.length - 1;
    while (endA >= start && endB >= start && a[endA] === b[endB]) { endA--; endB--; }
    var out = [];
    for (var k = 0; k < start; k++) out.push({ type: 'same', text: a[k] });
    var midA = a.slice(start, endA + 1);
    var midB = b.slice(start, endB + 1);
    var i;
    var j;
    if (midA.length * midB.length > 1400000) {
      midA.forEach(function (line) { out.push({ type: 'del', text: line }); });
      midB.forEach(function (line) { out.push({ type: 'add', text: line }); });
    } else {
      var dp = new Array(midA.length + 1);
      for (i = 0; i <= midA.length; i++) dp[i] = new Uint32Array(midB.length + 1);
      for (i = midA.length - 1; i >= 0; i--) {
        for (j = midB.length - 1; j >= 0; j--) {
          dp[i][j] = midA[i] === midB[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
      i = 0;
      j = 0;
      while (i < midA.length && j < midB.length) {
        if (midA[i] === midB[j]) { out.push({ type: 'same', text: midA[i] }); i++; j++; }
        else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push({ type: 'del', text: midA[i] }); i++; }
        else { out.push({ type: 'add', text: midB[j] }); j++; }
      }
      while (i < midA.length) out.push({ type: 'del', text: midA[i++] });
      while (j < midB.length) out.push({ type: 'add', text: midB[j++] });
    }
    for (k = endA + 1; k < a.length; k++) out.push({ type: 'same', text: a[k] });
    return out;
  }

  function compactDiffRows(rows, context) {
    var keep = new Uint8Array(rows.length);
    var changed = false;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].type === 'same') continue;
      changed = true;
      var from = Math.max(0, i - context);
      var to = Math.min(rows.length - 1, i + context);
      for (var j = from; j <= to; j++) keep[j] = 1;
    }
    if (!changed) return [];
    var out = [];
    var skipped = 0;
    for (i = 0; i < rows.length; i++) {
      if (keep[i]) {
        if (skipped) { out.push({ type: 'gap', count: skipped }); skipped = 0; }
        out.push(rows[i]);
      } else {
        skipped++;
      }
    }
    if (skipped) out.push({ type: 'gap', count: skipped });
    return out;
  }

  function displayTextSize(size) {
    if (size >= 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + ' MB';
    if (size >= 1024) return Math.round(size / 1024) + ' KB';
    return size + ' B';
  }

  function openFileHistory() {
    var tab = activeTab();
    if (!tab || !state.cm || state.previewPath) { toast('先打开一个文本文件', 'error'); return; }
    api.get(withQuery('/api/history', 'path', tab.path)).then(function (data) {
      var items = data.items || [];
      var root = $('#modal-root');
      if (!$('#modal-root').classList.contains('hidden')) cancelModal();
      root.classList.remove('hidden');
      root.innerHTML = '<div class="modal wide history-modal" role="dialog" aria-modal="true" aria-label="本地历史">' +
        '<div class="modal-head"><div><div class="modal-title">本地历史 · ' + esc(tab.name) + '</div>' +
        '<div class="modal-sub">本地保存快照，最多保留 40 个；历史记录不会上传。</div></div>' +
        '<button class="modal-close" id="history-close">' + icon('close') + '</button></div>' +
        '<div class="modal-body"><div id="history-list" class="history-list">' +
        (items.length ? items.map(function (item, index) {
          return '<button class="history-row" data-index="' + index + '">' +
            '<span class="history-time">' + esc(item.time) + '</span>' +
            '<span class="history-size">' + displayTextSize(item.size || 0) + '</span>' +
            '<span class="history-open">查看</span></button>';
        }).join('') : '<div class="history-empty">这个文件还没有本地历史；保存一次后就会出现。</div>') +
        '</div></div><div class="modal-foot"><button class="ghost-btn" id="history-done">关闭</button></div></div>';
      state.modalCancel = function () { state.modalCancel = null; closeModal(); };
      $('#history-close').addEventListener('click', function () { cancelModal(); });
      $('#history-done').addEventListener('click', function () { cancelModal(); });
      $$('#history-list .history-row').forEach(function (row) {
        row.addEventListener('click', function () {
          var item = items[Number(row.getAttribute('data-index'))];
          if (item) showHistoryDiff(tab, item);
        });
      });
    }).catch(function (err) { toast(err.message, 'error'); });
  }

  function showHistoryDiff(tab, item) {
    var current = state.cm ? state.cm.getValue() : tab.text;
    api.get(withQuery('/api/history/file', 'path', tab.path) + '&id=' + encodeURIComponent(item.id)).then(function (data) {
      var saved = data.file || {};
      var rows = diffLines(saved.text, current);
      var oldNo = 0;
      var newNo = 0;
      var numbered = rows.map(function (row) {
        if (row.type === 'same') { oldNo++; newNo++; }
        else if (row.type === 'del') oldNo++;
        else newNo++;
        return { type: row.type, text: row.text, oldNo: oldNo, newNo: newNo };
      });
      var changed = numbered.some(function (row) { return row.type !== 'same'; });
      var expanded = numbered.length <= 1800;
      var root = $('#modal-root');
      root.innerHTML = '<div class="modal wide history-modal history-diff-modal" role="dialog" aria-modal="true" aria-label="历史版本对比">' +
        '<div class="modal-head"><div><div class="modal-title">历史版本 · ' + esc(saved.time || item.time) + '</div>' +
        '<div class="modal-sub">左边是历史版本，右边是当前编辑器；绿色是新增，红色是删除。</div></div>' +
        '<button class="modal-close" id="history-close">' + icon('close') + '</button></div>' +
        '<div class="modal-body"><div id="history-diff" class="history-diff"></div></div>' +
        '<div class="modal-foot"><button class="ghost-btn" id="history-back">← 返回历史</button>' +
        '<button class="ghost-btn' + (changed && numbered.length > 1800 ? '' : ' hidden') + '" id="history-diff-toggle">' +
        (expanded ? '仅看变更' : '显示完整文件') + '</button>' +
        '<span class="modal-foot-gap"></span>' +
        '<button class="ghost-btn" id="history-cancel">关闭</button>' +
        (tab.readonly ? '' : '<button class="primary-btn" id="history-restore">恢复到编辑器</button>') + '</div></div>';
      var diffEl = $('#history-diff');
      var toggle = $('#history-diff-toggle');
      var renderDiff = function () {
        var visible = expanded ? numbered : compactDiffRows(numbered, 3);
        diffEl.classList.toggle('is-full', expanded);
        if (!visible.length) {
          diffEl.innerHTML = '<div class="history-diff-empty">这一版与当前内容没有差异。</div>';
        } else {
          diffEl.innerHTML = visible.map(function (row) {
            if (row.type === 'gap') {
              return '<div class="history-diff-gap">… 省略 ' + row.count + ' 行未变化内容 …</div>';
            }
            var sign = row.type === 'add' ? '+' : (row.type === 'del' ? '−' : ' ');
            return '<div class="history-diff-row ' + row.type + '">' +
              '<span class="history-ln">' + (row.type === 'add' ? '' : row.oldNo) + '</span>' +
              '<span class="history-ln">' + (row.type === 'del' ? '' : row.newNo) + '</span>' +
              '<span class="history-sign">' + sign + '</span>' +
              '<code>' + esc(row.text || ' ') + '</code></div>';
          }).join('');
        }
        if (toggle) toggle.textContent = expanded ? '仅看变更' : '显示完整文件';
      };
      renderDiff();
      if (toggle) toggle.addEventListener('click', function () {
        expanded = !expanded;
        diffEl.scrollTop = 0;
        renderDiff();
      });
      state.modalCancel = function () { state.modalCancel = null; closeModal(); };
      $('#history-close').addEventListener('click', function () { cancelModal(); });
      $('#history-cancel').addEventListener('click', function () { cancelModal(); });
      $('#history-back').addEventListener('click', openFileHistory);
      var restore = $('#history-restore');
      if (restore) restore.addEventListener('click', function () {
        if (activeTab() !== tab || !state.cm || (state.cm.__tabPath && state.cm.__tabPath !== tab.path)) {
          toast('当前文件已经切换，请重新打开本地历史', 'error');
          return;
        }
        state.cm.setValue(saved.text);
        state.cm.setCursor({ line: 0, ch: 0 });
        state.cm.focus();
        closeModal();
        toast('已恢复到编辑器，原当前内容仍可 Ctrl+Z 撤销', 'ok');
      });
    }).catch(function (err) { toast(err.message, 'error'); });
  }


  function copySqlBlock() {
    var block = currentSqlBlock();
    if (!block) { toast('光标不在 SQL 代码块里', 'error'); return; }
    copyText(block.text);
  }

  function sqlBaseName(tab) {
    return baseName(tab.path).replace(/\.(md|markdown|sql)$/i, '');
  }

  function saveSqlText(text, defaultName) {
    var tab = activeTab();
    if (!tab || !text) { toast('没有可保存的 SQL', 'error'); return; }
    var dir = dirName(tab.path);
    promptModal('保存 SQL 文件', '文件名（会自动补 .sql）', defaultName).then(function (name) {
      if (!name) return;
      name = String(name).trim();
      if (!/\.sql$/i.test(name)) name += '.sql';
      api.post('/api/sql/save', {
        parent: dir,
        name: name,
        text: text,
        encoding: tab.encoding,
        eol: tab.eol
      }).then(function (data) {
        state.cache.clear();
        state.quickFiles = null;
        state.expanded.add(dir);
        rebuildTree();
        applyHonorPayload(data);
        toast('已保存 ' + data.file.path, 'ok');
        openFile(data.file.path);
      }).catch(function (err) { toast(err.message, 'error'); });
    });
  }

  function saveCurrentSqlBlock() {
    closeSqlMenu();
    var tab = activeTab();
    var block = currentSqlBlock();
    if (!tab || !block) { toast('光标不在 SQL 代码块里', 'error'); return; }
    var suffix = isSqlFile(tab) ? '_copy' : '_block' + (block.index + 1);
    saveSqlText(block.text + (block.text.endsWith('\n') ? '' : '\n'), sqlBaseName(tab) + suffix + '.sql');
  }

  function saveAllSqlBlocks() {
    closeSqlMenu();
    var tab = activeTab();
    if (!tab) return;
    var blocks = collectSqlBlocks();
    if (!blocks.length) { toast('这个文件里没有 SQL 代码块', 'error'); return; }
    if (isSqlFile(tab)) {
      saveSqlText(tab.text, sqlBaseName(tab) + '_copy.sql');
      return;
    }
    var parts = blocks.map(function (block, index) {
      return '-- block ' + (index + 1) + '\n-- dialect: ' + (block.dialect || 'gbase') + '\n' + block.text;
    });
    var text = '-- source: ' + tab.path + '\n\n' + parts.join('\n\n') + '\n';
    saveSqlText(text, sqlBaseName(tab) + '_all.sql');
  }

  function closeSqlMenu() {
    var menu = $('#sql-menu');
    var button = $('#sql-menu-btn');
    var focused = !!menu && (menu.contains(document.activeElement) || document.activeElement === button);
    if (menu) menu.classList.add('hidden');
    if (button) button.setAttribute('aria-expanded', 'false');
    if (focused) restoreEditorFocus(true);
  }

  function toggleSqlMenu() {
    var menu = $('#sql-menu');
    var button = $('#sql-menu-btn');
    if (!menu || !button) return;
    var open = menu.classList.contains('hidden');
    menu.classList.toggle('hidden', !open);
    button.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  /* ---------- new / paste / upload ---------- */

  function refreshAfterImport(dir, entries, errors, openSingle) {
    state.cache.clear();
    state.quickFiles = null;
    if (dir) state.expanded.add(dir);
    state.selectedDir = dir || '';
    rebuildTree();
    if (openSingle && entries && entries.length === 1 && !entries[0].dir) {
      openFile(entries[0].path);
    }
    if (errors && errors.length) {
      toast('粘贴了 ' + entries.length + ' 项，失败 ' + errors.length + ' 项', 'error');
    } else if (entries && entries.length) {
      toast('已粘贴 ' + entries.length + ' 项' + (dir ? '到 ' + dir : '到工作区根目录'), 'ok');
    }
  }

  function importPaths(paths, dir, openSingle) {
    if (!paths || !paths.length) return;
    api.post('/api/entry/import', { parent: dir || '', paths: paths }).then(function (data) {
      refreshAfterImport(dir, data.entries || [], data.errors || [], openSingle);
    }).catch(function (err) { toast(err.message, 'error'); });
  }

  function parseClipboardPaths(text) {
    var result = [];
    String(text || '').split(/\r?\n/).forEach(function (line) {
      line = line.trim();
      if (!line || line.charAt(0) === '#') return;
      if (/^file:\/\//i.test(line)) {
        try {
          line = decodeURIComponent(line.replace(/^file:\/\/\/?/i, ''));
          line = line.replace(/^\/([A-Za-z]:)/, '$1').replace(/\//g, '\\');
        } catch (err) { return; }
      }
      if (/^[A-Za-z]:[\\/]/.test(line) || /^\\\\/.test(line)) result.push(line);
    });
    return result;
  }

  function pasteFromClipboard() {
    if (!state.workspace) { toast('先选择工作区', 'error'); return; }
    var dir = targetDir();
    api.post('/api/clipboard/paste', { parent: dir }).then(function (data) {
      refreshAfterImport(dir, data.entries || [], data.errors || [], false);
    }).catch(function (err) {
      if (err.code === 'empty_clipboard') showImportDialog();
      else toast(err.message, 'error');
    });
  }

  function showImportDialog() {
    var root = $('#modal-root');
    root.classList.remove('hidden');
    root.innerHTML = modalShell('粘贴文件',
      '<p class="prompt-message">先在资源管理器里复制文件或文件夹，再回到这里点「粘贴」；也可以直接把路径填在下面。</p>' +
      '<label class="field-label" for="import-paths">文件 / 文件夹路径（每行一个）</label>' +
      '<textarea id="import-paths" class="text-area" spellcheck="false" placeholder="D:\\workspace\\ts\\某个脚本.md"></textarea>',
      '<button class="ghost-btn" id="import-cancel">取消</button><button class="primary-btn" id="import-ok">粘贴</button>');
    var ta = $('#import-paths');
    var finish = function (text) {
      state.modalCancel = null;
      closeModal();
      if (text) {
        var paths = String(text).split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
        if (paths.length) importPaths(paths, targetDir(), true);
      }
    };
    state.modalCancel = function () { finish(''); };
    $('#import-cancel').addEventListener('click', function () { finish(''); });
    $('#import-ok').addEventListener('click', function () { finish(ta.value); });
    if (navigator.clipboard && navigator.clipboard.readText) {
      navigator.clipboard.readText().then(function (text) {
        if (text && !ta.value) ta.value = text;
        ta.focus();
      }).catch(function () { ta.focus(); });
    } else {
      ta.focus();
    }
  }

  function uploadFile(file, dir, mkdirs) {
    var name = file.name || ('pasted-' + Date.now() + '.bin');
    if (!/\.[A-Za-z0-9]+$/.test(name) && file.type && file.type.indexOf('/') > 0) {
      name += '.' + file.type.split('/')[1].replace('jpeg', 'jpg').replace(/[^A-Za-z0-9]/g, '');
    }
    var url = '/api/upload?dir=' + encodeURIComponent(dir || '') +
      '&name=' + encodeURIComponent(name) + '&mkdirs=' + (mkdirs ? '1' : '0');
    return fetch(url, {
      method: 'POST',
      headers: { 'X-Token': state.token },
      body: file
    }).then(function (resp) {
      return resp.text().then(function (text) {
        var data = null;
        try { data = JSON.parse(text); } catch (err) { data = null; }
        if (!resp.ok) {
          var error = new Error((data && data.error) || ('HTTP ' + resp.status));
          error.status = resp.status;
          error.code = data && data.code;
          throw error;
        }
        return data;
      });
    });
  }

  function uploadFiles(files, dir) {
    if (!files || !files.length) return;
    var entries = [];
    var errors = [];
    var chain = Promise.resolve();
    Array.prototype.slice.call(files).forEach(function (file) {
      chain = chain.then(function () {
        return uploadFile(file, dir, false).then(function (data) {
          entries.push(data.entry);
        }).catch(function (err) {
          errors.push({ name: file.name, error: err.message });
        });
      });
    });
    chain.then(function () {
      refreshAfterImport(dir, entries, errors, false);
    });
  }

  function relativeFrom(baseDir, target) {
    var base = baseDir ? baseDir.split('/') : [];
    var parts = target.split('/');
    var common = 0;
    while (common < base.length && common < parts.length && base[common] === parts[common]) common++;
    var out = [];
    for (var i = common; i < base.length; i++) out.push('..');
    for (var j = common; j < parts.length; j++) out.push(parts[j]);
    return out.join('/');
  }

  function pasteImages(files) {
    var tab = activeTab();
    if (!tab || !state.cm) return;
    var now = new Date();
    var month = String(now.getMonth() + 1).padStart(2, '0');
    var dir = '_assets/' + now.getFullYear() + '/' + month;
    var entries = [];
    var chain = Promise.resolve();
    Array.prototype.slice.call(files).forEach(function (file) {
      chain = chain.then(function () {
        return uploadFile(file, dir, true).then(function (data) { entries.push(data.entry); });
      });
    });
    chain.then(function () {
      if (!entries.length) return;
      var base = dirName(tab.path);
      var text = entries.map(function (entry) {
        var rel = relativeFrom(base, entry.path);
        var alt = entry.name.replace(/\.[^.]+$/, '');
        return '\n![' + alt + '](' + rel + ')\n';
      }).join('');
      state.cm.replaceSelection(text, 'end');
      state.cm.focus();
      state.cache.clear();
      state.quickFiles = null;
      toast('已插入 ' + entries.length + ' 张图片', 'ok');
    });
  }

  function handlePasteEvent(ev) {
    var dt = ev.clipboardData;
    if (!dt) return;
    var target = ev.target;
    if (target && target.closest && target.closest('#modal-root')) return;
    var files = dt.files ? Array.prototype.slice.call(dt.files) : [];
    var inEditor = !!(target && target.closest && target.closest('#editor-area'));
    if (files.length) {
      var allImages = files.every(function (file) { return /^image\//.test(file.type); });
      if (inEditor && allImages && isMarkdown(activeTab())) {
        ev.preventDefault();
        ev.stopPropagation();
        pasteImages(files);
        return;
      }
      ev.preventDefault();
      ev.stopPropagation();
      uploadFiles(files, targetDir());
      return;
    }
    if (inEditor) return;
    var text = dt.getData('text/uri-list') || dt.getData('text/plain');
    var paths = parseClipboardPaths(text);
    if (paths.length) {
      ev.preventDefault();
      ev.stopPropagation();
      importPaths(paths, targetDir(), true);
    }
  }

  function dropDir(ev) {
    var row = ev.target && ev.target.closest ? ev.target.closest('.tree-row') : null;
    if (row && row.getAttribute('data-dir') === '1') return row.getAttribute('data-path');
    return targetDir();
  }

  function bindDropZone(el) {
    if (!el) return;
    var enter = function (ev) {
      ev.preventDefault();
      el.classList.add('drop-target');
    };
    el.addEventListener('dragenter', enter);
    el.addEventListener('dragover', enter);
    el.addEventListener('dragleave', function (ev) {
      if (ev.target === el) el.classList.remove('drop-target');
    });
    el.addEventListener('drop', function (ev) {
      ev.preventDefault();
      el.classList.remove('drop-target');
      var dir = dropDir(ev);
      var files = ev.dataTransfer ? Array.prototype.slice.call(ev.dataTransfer.files || []) : [];
      if (files.length) {
        uploadFiles(files, dir);
        return;
      }
      var text = ev.dataTransfer ? (ev.dataTransfer.getData('text/uri-list') || ev.dataTransfer.getData('text/plain')) : '';
      var paths = parseClipboardPaths(text);
      if (paths.length) importPaths(paths, dir, true);
      else toast('没有可识别的文件；文件夹请用「粘贴」按钮', 'error');
    });
  }

  function updateCountStatus() {
    var el = $('#st-count');
    if (!el || !state.cm) return;
    var selected = state.cm.getSelection();
    if (selected) {
      el.textContent = '选中 ' + selected.replace(/\s/g, '').length + ' 字';
      return;
    }
    var tab = activeTab();
    var sig = (tab ? tab.path : '') + '\u0001' + state.cm.changeGeneration();
    if (sig !== state.countSig) {
      var value = state.cm.getValue();
      state.countChars = value.replace(/\s/g, '').length;
      state.countLines = state.cm.lineCount();
      state.countSig = sig;
    }
    el.textContent = state.countChars.toLocaleString() + ' 字';
  }

  function updateCursor() {
    if (!state.editorVisible || !state.cm) return;
    var pos = state.cm.getCursor();
    var total = state.cm.lineCount();
    var text = '行 ' + (pos.line + 1) + '，列 ' + (pos.ch + 1) + ' · ' + total + ' 行';
    $('#st-pos').textContent = text;
    updateCountStatus();
    if (state.sideMode === 'refs') refsScheduleFromCursor();
    else scheduleRefPeek();
    if (state.cm && state.cm.state && state.cm.state.search && state.cm.state.search.query) {
      syncLocalSearchState();
      scheduleMinimapRender();
    }
  }

  var DIALECT_LABELS = { oracle: 'Oracle', mysql: 'MySQL', gbase: 'GBase 9.5', gauss: 'GaussDB' };

  function metaStatus(value) {
    var raw = String(value || '').trim();
    if (!raw) return null;
    var v = raw.toLowerCase();
    if (v === 'done' || raw === '完成') return { label: '完成', cls: 'done' };
    if (v === 'archived' || raw === '已归档' || raw === '归档') return { label: '已归档', cls: 'archived' };
    if (v === 'draft' || raw === '草稿') return { label: '草稿', cls: 'draft' };
    return { label: raw, cls: 'custom' };
  }

  function updateDocMeta() {
    var el = $('#doc-meta');
    if (!el) return;
    var tab = activeTab();
    var isMd = !!(tab && !state.previewPath && isMarkdown(tab));
    var fm = isMd ? parseFrontMatter(tab.text) : null;
    if (isMd && (!fm || !Object.keys(fm.meta).length)) {
      if (tab.readonly) {
        el.classList.add('hidden');
        el.innerHTML = '';
        state.metaSig = '';
        return;
      }
      var emptySig = tab.path + '\u0001no-frontmatter\u0001' + (tab.dirty ? '1' : '0');
      if (emptySig === state.metaSig) return;
      state.metaSig = emptySig;
      el.innerHTML = '<span class="doc-meta-accent"></span>' +
        '<span class="doc-meta-title untitled">还没有 front-matter</span>' +
        '<span class="doc-meta-hint">补上标题、日期、方言和状态，方便以后搜索、归档和周报</span>' +
        '<button type="button" class="doc-meta-mark" id="doc-fm-create" title="用文件名、日期和内容生成，可先预览再写入">建立 front-matter</button>' +
        '<button type="button" class="doc-meta-link" id="doc-fm-spec" title="查看字段规范">看规范</button>';
      var createBtn = $('#doc-fm-create');
      if (createBtn) createBtn.addEventListener('click', openFrontMatterForCurrent);
      var specBtn = $('#doc-fm-spec');
      if (specBtn) specBtn.addEventListener('click', function () { openMarkdownHelp('front-matter'); });
      el.classList.remove('hidden');
      return;
    }
    if (!fm || !Object.keys(fm.meta).length) {
      el.classList.add('hidden');
      el.innerHTML = '';
      state.metaSig = '';
      return;
    }
    var sig = tab.path + '\u0001' + tab.dialect + '\u0001' + (tab.dirty ? '1' : '0') + '\u0001' + fm.raw;
    if (sig === state.metaSig) return;
    state.metaSig = sig;
    var meta = fm.meta;
    var tags = Array.isArray(meta.tags) ? meta.tags : (meta.tags ? [meta.tags] : []);
    var tables = Array.isArray(meta.tables) ? meta.tables : (meta.tables ? [meta.tables] : []);
    var status = metaStatus(meta.status);
    var title = meta.title || baseName(tab.path);
    var titleClass = meta.title ? 'doc-meta-title' : 'doc-meta-title untitled';
    var html = '<span class="doc-meta-accent"></span>' +
      '<span class="' + titleClass + '" title="' + esc(meta.title || tab.path) + '">' + esc(title) + '</span>';
    if (status) {
      html += '<span class="doc-meta-status ' + esc(status.cls) + '">' + esc(status.label) + '</span>';
    }
    if (!status || (status.cls !== 'done' && status.cls !== 'archived')) {
      html += '<button type="button" class="doc-meta-mark" id="doc-mark-done" title="把 front-matter status 改为 done 并保存">标记完成</button>';
    }
    if (meta.date) {
      html += '<span class="doc-meta-date">' + esc(meta.date) + '</span>';
    }
    if (meta.dialect) {
      var dialect = normalizeDialect(meta.dialect);
      html += '<span class="doc-meta-chip dialect" title="front-matter 方言">' + esc(DIALECT_LABELS[dialect] || dialect) + '</span>';
    }
    if (tags.length) {
      var visibleTags = tags.slice(0, 5);
      html += '<span class="doc-meta-tags">' + visibleTags.map(function (tag) {
        return '<span class="doc-meta-tag">#' + esc(tag) + '</span>';
      }).join('') + (tags.length > visibleTags.length ? '<span class="doc-meta-more">+' + (tags.length - visibleTags.length) + '</span>' : '') + '</span>';
    }
    if (tables.length) {
      html += '<span class="doc-meta-chip tables" title="涉及的表：' + esc(tables.join('、')) + '">表 ' +
        esc(tables.slice(0, 3).join(' · ')) + (tables.length > 3 ? ' +' + (tables.length - 3) : '') + '</span>';
    }
    if (meta.summary) {
      html += '<span class="doc-meta-summary" title="' + esc(meta.summary) + '">' + esc(meta.summary) + '</span>';
    }
    el.innerHTML = html;
    el.classList.remove('hidden');
  }

  function showFrontMatterPreview(data) {
    if (!$('#modal-root').classList.contains('hidden')) cancelModal();
    var root = $('#modal-root');
    root.classList.remove('hidden');
    root.innerHTML = '<div class="modal fm-modal" role="dialog" aria-modal="true" aria-label="建立 front-matter">' +
      '<div class="modal-head"><div><div class="modal-title">建立 front-matter</div>' +
      '<div class="modal-sub">只处理当前这一个文件；先预览，确认后再写入。</div></div>' +
      '<button class="modal-close" id="fm-one-close" title="关闭">' + icon('close') + '</button></div>' +
      '<div class="modal-body">' +
      '<div class="fm-one-note">会在文件最顶部插入下面这段 YAML 头，不改正文，也不动其他历史文档。</div>' +
      '<pre class="fm-preview">' + esc(data.preview || '') + '</pre>' +
      '<div class="fm-one-backup">写入前会把原文件备份到 <code>data/history/frontmatter/时间/</code>，写错了可以找回。</div>' +
      '</div>' +
      '<div class="modal-foot"><button class="ghost-btn" id="fm-one-spec">front-matter 规范</button>' +
      '<span class="modal-foot-gap"></span>' +
      '<button class="ghost-btn" id="fm-one-cancel">取消</button>' +
      '<button class="primary-btn" id="fm-one-write">写入当前文档</button></div></div>';
    var close = function () { closeModal(); };
    $('#fm-one-close').addEventListener('click', close);
    $('#fm-one-cancel').addEventListener('click', close);
    $('#fm-one-spec').addEventListener('click', function () { openMarkdownHelp('front-matter'); });
    $('#fm-one-write').addEventListener('click', function () {
      var button = $('#fm-one-write');
      if (button) { button.disabled = true; button.textContent = '正在写入…'; }
      api.post('/api/frontmatter/apply', { paths: [data.path] }).then(function (result) {
        if (result.errors && result.errors.length) {
          toast(result.errors[0].error || '写入失败', 'error');
          if (button) { button.disabled = false; button.textContent = '写入当前文档'; }
          return;
        }
        closeModal();
        reloadTab(tabByPath(data.path));
        toast('已建立 front-matter，原文件已备份', 'ok');
      }).catch(function (err) {
        toast(err.message, 'error');
        if (button) { button.disabled = false; button.textContent = '写入当前文档'; }
      });
    });
    state.modalCancel = close;
    var writeBtn = $('#fm-one-write');
    if (writeBtn) writeBtn.focus();
  }

  function openFrontMatterForCurrent() {
    var tab = activeTab();
    if (!tab || !isMarkdown(tab)) {
      toast('只有 Markdown 文件可以建立 front-matter', 'error');
      return;
    }
    if (tab.readonly) {
      toast('这个文件是只读的，不能写入 front-matter', 'error');
      return;
    }
    var loadPreview = function () {
      api.get(withQuery('/api/frontmatter/preview', 'path', tab.path)).then(function (data) {
        showFrontMatterPreview(data);
      }).catch(function (err) {
        if (err.status === 409) {
          toast('这个文件已经有 front-matter 了，正在刷新显示', 'ok');
          reloadTab(tab);
        } else {
          toast(err.message, 'error');
        }
      });
    };
    if (!tab.dirty) { loadPreview(); return; }
    Promise.resolve(saveActive(false)).then(function () {
      if (tab.dirty) {
        toast('当前修改还没保存成功，先处理保存提示再建立 front-matter', 'error');
        return;
      }
      loadPreview();
    });
  }

  function markCurrentDone() {
    var tab = activeTab();
    if (!tab || !state.cm || !isMarkdown(tab)) return;
    var text = state.cm.getValue();
    var fm = parseFrontMatter(text);
    if (!fm) {
      openFrontMatterForCurrent();
      return;
    }
    var next;
    if (/^\s*status\s*:/im.test(text)) {
      next = text.replace(/^(\s*status\s*:\s*).*$/im, '$1done');
    } else {
      next = text.replace(/^(\uFEFF?---[ \t]*\r?\n)/, '$1status: done\n');
    }
    if (next === text) return;
    state.cm.setValue(next);
    state.cm.focus();
    saveActive(false, { auto: true });
    toast('已标记完成', 'ok');
  }

  function updateStatus() {
    var tab = activeTab();
    updateBookmarkChip();
    updateSyncButton();
    updatePinButton();
    updateProjectChip();
    var enc = $('#st-encoding');
    var eol = $('#st-eol');
    var dialect = $('#st-dialect');
    var viewBtn = $('#view-btn');
    var minimapBtn = $('#minimap-btn');
    var sqlActions = $('#sql-actions');
    updateDocMeta();
    updateLivePreviewButton();
    if (state.previewPath) {
      var previewExt = String(state.previewPath).split('.').pop().toUpperCase();
      $('#st-path').textContent = state.previewPath;
      $('#st-path').title = state.previewPath;
      $('#st-pos').textContent = '预览';
      $('#st-mode').textContent = previewExt || '文档';
      $('#st-dirty').textContent = '预览';
      $('#st-dirty').classList.remove('dirty');
      $('#st-readonly').classList.add('hidden');
      $('#search-hit-chip').classList.add('hidden');
      viewBtn.classList.add('hidden');
      if (minimapBtn) minimapBtn.classList.add('hidden');
      sqlActions.classList.add('hidden');
      closeSqlMenu();
      enc.disabled = true;
      eol.disabled = true;
      dialect.disabled = true;
      return;
    }
    if (!tab) {
      $('#st-path').textContent = state.workspace ? '未打开文件' : '未选择工作区';
      $('#st-pos').textContent = '行 1，列 1';
      $('#st-mode').textContent = '—';
      $('#st-dirty').textContent = '未打开';
      $('#st-dirty').classList.remove('dirty');
      $('#st-readonly').classList.add('hidden');
      $('#search-hit-chip').classList.add('hidden');
      viewBtn.classList.add('hidden');
      if (minimapBtn) minimapBtn.classList.add('hidden');
      sqlActions.classList.add('hidden');
      closeSqlMenu();
      enc.disabled = true;
      eol.disabled = true;
      dialect.disabled = true;
      applyView();
      return;
    }
    $('#st-path').textContent = tab.path;
    $('#st-path').title = tab.path;
    enc.disabled = false;
    eol.disabled = false;
    enc.value = tab.encoding;
    eol.value = tab.eol;
    var readonlyBtn = $('#st-readonly');
    if (tab.mount) {
      readonlyBtn.classList.remove('hidden');
      readonlyBtn.textContent = '另存 _inbox';
      readonlyBtn.disabled = false;
    } else {
      readonlyBtn.textContent = '只读 · 解除';
      readonlyBtn.disabled = false;
      readonlyBtn.classList.toggle('hidden', !tab.readonly);
    }
    $('#st-dirty').textContent = tab.dirty ? '● 未保存' : '已保存';
    $('#st-dirty').classList.toggle('dirty', !!tab.dirty);

    var md = isMarkdown(tab);
    var sql = isSqlFile(tab);
    dialect.disabled = !(md || sql);
    dialect.value = tab.dialect || 'oracle';
    viewBtn.classList.toggle('hidden', !tab);
    viewBtn.textContent = state.editorSplit ? '单屏' : '双屏';
    updateSplitButton();
    if (minimapBtn) minimapBtn.classList.toggle('hidden', state.editorSplit);
    sqlActions.classList.toggle('hidden', !(md || sql));
    if (!(md || sql)) closeSqlMenu();
    if (md) $('#st-mode').textContent = 'Markdown';
    else if (sql) $('#st-mode').textContent = 'SQL';
    else $('#st-mode').textContent = (fileExt(tab) || 'text').toUpperCase();

    updateCursor();
    applyView();
  }

  /* ---------- state persistence ---------- */

  function saveStateSoon() {
    if (state.restoring) return;
    clearTimeout(state.stateTimer);
    state.stateTimer = setTimeout(saveState, 600);
  }

  function statePayload() {
    return {
      theme: state.theme,
      font_size: state.fontSize,
      minimap: state.minimap,
      sync_scroll: state.syncScroll,
      pin_top: state.pinTop,
      sidebar: state.sidebar,
      sidebar_width: state.sidebarWidth,
      search: {
        include: $('#search-include') ? $('#search-include').value.trim() : '',
        exclude: $('#search-exclude') ? $('#search-exclude').value.trim() : '',
        sql: $('#search-sql') ? $('#search-sql').checked : false,
        office: $('#search-office') ? $('#search-office').checked : true,
        history: state.searchHistory.slice(0, 8)
      },
      tree_filter: {
        include: $('#tree-include') ? $('#tree-include').value.trim() : '',
        exclude: $('#tree-exclude') ? $('#tree-exclude').value.trim() : ''
      },
      session: {
        tabs: state.tabs.map(function (tab) { return tab.path; }),
        active: state.active
      }
    };
  }

  function saveState() {
    if (!state.token) return;
    api.put('/api/state', statePayload()).catch(function () { /* silent */ });
  }

  /* ---------- quick open ---------- */

  function fuzzyScore(query, text) {
    if (!query) return 1;
    var q = query.toLowerCase();
    var t = text.toLowerCase();
    var qi = 0, score = 0, streak = 0;
    for (var i = 0; i < t.length && qi < q.length; i++) {
      if (t.charAt(i) === q.charAt(qi)) {
        qi++;
        streak++;
        score += 1 + streak * 0.6;
        if (i === 0 || /[\\/_.\-\s]/.test(t.charAt(i - 1))) score += 2.5;
      } else {
        streak = 0;
      }
    }
    if (qi !== q.length) return -1;
    return score - t.length * 0.002;
  }

  function quickExt(path) {
    var name = baseName(path || '');
    var index = name.lastIndexOf('.');
    return index > 0 ? name.slice(index + 1).toLowerCase() : '';
  }

  function quickTypeLabel(ext) {
    if (ext === 'md' || ext === 'markdown') return 'MD';
    if (ext === 'sql') return 'SQL';
    if (ext === 'txt') return 'TXT';
    if (ext === 'docx' || ext === 'doc') return 'WORD';
    if (ext === 'xlsx' || ext === 'xls') return 'EXCEL';
    if (ext === 'pptx' || ext === 'ppt' || ext === 'dps') return 'PPT';
    if (ext === 'pdf') return 'PDF';
    return ext ? ext.toUpperCase() : 'FILE';
  }

  function quickMatchesFilter(path, filter) {
    if (!filter || filter === 'all') return true;
    var ext = quickExt(path);
    if (filter === 'md') return ext === 'md' || ext === 'markdown';
    if (filter === 'text') return ext === 'txt';
    if (filter === 'office') {
      return ext === 'docx' || ext === 'doc' || ext === 'xlsx' || ext === 'xls' ||
        ext === 'pptx' || ext === 'ppt' || ext === 'dps' || ext === 'wps' ||
        ext === 'et' || ext === 'pdf';
    }
    return ext === filter;
  }

  function quickMiddle(text, limit) {
    text = String(text || '');
    if (text.length <= limit) return text;
    var head = Math.ceil(limit * 0.55);
    var tail = limit - head - 1;
    return text.slice(0, head) + '…' + text.slice(-tail);
  }

  function quickScore(path, query) {
    var score = fuzzyScore(query, path);
    if (score < 0 || !query) return score;
    var name = baseName(path).toLowerCase();
    var ext = quickExt(path);
    var stem = ext ? name.slice(0, -(ext.length + 1)) : name;
    var q = query.toLowerCase();
    if (stem === q) score += 1200;
    else if (stem.indexOf(q) === 0) score += 500;
    else if (name.indexOf(q) === 0) score += 160;
    if (stem.indexOf(q) === 0) {
      if (ext === 'md' || ext === 'markdown') score += 60;
      else if (ext === 'sql') score += 45;
      else if (ext === 'txt') score += 25;
    }
    return score;
  }

  function renderQuickOpen(query) {
    var files = state.quickFiles || [];
    var scored = [];
    files.forEach(function (path) {
      if (!quickMatchesFilter(path, state.quickFilter)) return;
      var score = quickScore(path, query);
      if (score >= 0) scored.push({ path: path, score: score });
    });
    scored.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return baseName(a.path).toLowerCase() < baseName(b.path).toLowerCase() ? -1 : 1;
    });
    state.quickFiltered = scored.slice(0, 80).map(function (item) { return item.path; });
    if (state.quickIndex >= state.quickFiltered.length) state.quickIndex = 0;
    var rows = state.quickFiltered.map(function (path, index) {
      var name = baseName(path);
      var ext = quickExt(path);
      var stem = ext ? name.slice(0, -(ext.length + 1)) : name;
      return '<div class="quick-row' + (index === state.quickIndex ? ' active' : '') + '" data-index="' + index + '" title="' + esc(path) + '">' +
        '<div class="q-line"><span class="q-name"><span class="q-stem">' + esc(quickMiddle(stem, 58)) + '</span>' +
        (ext ? '<span class="q-ext ext-' + esc(ext) + '">.' + esc(ext) + '</span>' : '') + '</span>' +
        '<span class="q-type">' + esc(quickTypeLabel(ext)) + '</span></div>' +
        '<div class="q-path">' + esc(dirName(path) || '根目录') + '</div></div>';
    }).join('');
    var list = $('#quick-list');
    if (list) {
      list.innerHTML = rows || '<div class="browse-empty">没有匹配的文件</div>';
      list.setAttribute('data-index', String(state.quickIndex));
    }
    $$('#quick-filters .quick-filter').forEach(function (button) {
      button.classList.toggle('active', button.getAttribute('data-filter') === state.quickFilter);
    });
  }

  function closeModalIfTitle(title) {
    var root = $('#modal-root');
    if (!root || root.classList.contains('hidden')) return false;
    var heading = root.querySelector('.modal-title');
    if (!heading || heading.textContent !== title) return false;
    cancelModal();
    return true;
  }

  function openQuickOpenModal() {
    if (!state.workspace) { toast('先选择工作区', 'error'); return; }
    if (closeModalIfTitle('快速打开')) return;
    if (!$('#modal-root').classList.contains('hidden')) cancelModal();
    state.modalCancel = null;
    var root = $('#modal-root');
    root.classList.remove('hidden');
    root.innerHTML = '<div class="modal wide">' +
      '<div class="modal-head"><div class="modal-title">快速打开</div>' +
      '<button class="modal-close" id="quick-close">' + icon('close') + '</button></div>' +
      '<div class="modal-body">' +
      '<div class="quick-input-wrap">' + icon('search') +
      '<input class="quick-input" id="quick-input" placeholder="文件名或路径片段；Tab 切换类型" autocomplete="off" spellcheck="false"></div>' +
      '<div class="quick-filters" id="quick-filters">' +
      '<button class="quick-filter active" data-filter="all">全部</button>' +
      '<button class="quick-filter" data-filter="md">MD</button>' +
      '<button class="quick-filter" data-filter="sql">SQL</button>' +
      '<button class="quick-filter" data-filter="text">TXT</button>' +
      '<button class="quick-filter" data-filter="office">办公 / PDF</button></div>' +
      '<div class="quick-list" id="quick-list"></div>' +
      '<div class="quick-hint">↑↓ 选择 · Enter 打开 · Tab 切换类型 · Esc 关闭</div>' +
      '</div></div>';
    state.quickIndex = 0;
    state.quickFilter = 'all';
    if (state.quickFiles) renderQuickOpen('');
    var input = $('#quick-input');
    input.focus();
    var filterOrder = ['all', 'md', 'sql', 'text', 'office'];
    $('#quick-filters').addEventListener('click', function (ev) {
      var button = ev.target.closest('.quick-filter');
      if (!button) return;
      state.quickFilter = button.getAttribute('data-filter') || 'all';
      state.quickIndex = 0;
      renderQuickOpen(input.value);
      input.focus();
    });
    input.addEventListener('input', function () {
      state.quickIndex = 0;
      renderQuickOpen(input.value);
    });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        state.quickIndex = Math.min(state.quickIndex + 1, state.quickFiltered.length - 1);
        renderQuickOpen(input.value);
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        state.quickIndex = Math.max(state.quickIndex - 1, 0);
        renderQuickOpen(input.value);
      } else if (ev.key === 'Tab') {
        ev.preventDefault();
        var current = filterOrder.indexOf(state.quickFilter);
        state.quickFilter = filterOrder[(current + 1) % filterOrder.length];
        state.quickIndex = 0;
        renderQuickOpen(input.value);
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        var target = state.quickFiltered[state.quickIndex];
        if (target) {
          var targetPane = (state.editorSplit && state.activePane === 'right') ? 'right' : 'left';
          if (state.rightPicker) targetPane = 'right';
          if (targetPane === 'right' && target === state.primaryPath) {
            toast('这个文件已经在左侧；右侧请选另一个文件', 'error');
            return;
          }
          if (state.rightPicker) state.rightPicker = false;
          closeModal();
          openFile(target, { pane: targetPane });
        }
      }
    });
    $('#quick-close').addEventListener('click', closeModal);
    $('#quick-list').addEventListener('click', function (ev) {
      var row = ev.target.closest('.quick-row');
      if (row) {
        var path = state.quickFiltered[Number(row.getAttribute('data-index'))];
        if (path) {
          var targetPane = (state.editorSplit && state.activePane === 'right') ? 'right' : 'left';
          if (state.rightPicker) targetPane = 'right';
          if (targetPane === 'right' && path === state.primaryPath) {
            toast('这个文件已经在左侧；右侧请选另一个文件', 'error');
            return;
          }
          if (state.rightPicker) state.rightPicker = false;
          closeModal();
          openFile(path, { pane: targetPane });
        }
      }
    });
    $('#quick-list').addEventListener('mousemove', function (ev) {
      var row = ev.target.closest('.quick-row');
      if (!row) return;
      var index = Number(row.getAttribute('data-index'));
      if (index !== state.quickIndex) {
        state.quickIndex = index;
        $$('#quick-list .quick-row').forEach(function (el) {
          el.classList.toggle('active', Number(el.getAttribute('data-index')) === index);
        });
      }
    });
    if (!state.quickFiles) {
      api.get('/api/files').then(function (data) {
        state.quickFiles = data.files || [];
        renderQuickOpen(input.value);
      }).catch(function (err) { toast(err.message, 'error'); });
    }
  }

  function closeContextMenu() {
    var menu = $('#context-menu');
    if (!menu) return;
    menu.classList.add('hidden');
    menu.innerHTML = '';
  }

  function openContextMenu(x, y, title, items) {
    var menu = $('#context-menu');
    if (!menu) return;
    menu.innerHTML = '';
    if (title) {
      var head = document.createElement('div');
      head.className = 'cm-menu-head';
      head.textContent = title;
      menu.appendChild(head);
    }
    var buttons = [];
    items.forEach(function (item) {
      if (item.sep) {
        var sep = document.createElement('div');
        sep.className = 'cm-menu-sep';
        menu.appendChild(sep);
        return;
      }
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'cm-menu-item' + (item.danger ? ' danger' : '') + (item.disabled ? ' disabled' : '');
      button.disabled = !!item.disabled;
      var iconHtml = item.icon ? '<span class="cm-menu-icon">' + icon(item.icon) + '</span>' : '<span class="cm-menu-icon"></span>';
      button.innerHTML = iconHtml + '<span class="cm-menu-label">' + esc(item.label) + '</span>' +
        (item.shortcut ? '<span class="cm-menu-shortcut">' + esc(item.shortcut) + '</span>' : '');
      button.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (item.disabled) return;
        closeContextMenu();
        item.action();
      });
      menu.appendChild(button);
      buttons.push(button);
    });
    menu.classList.remove('hidden');
    var width = menu.offsetWidth || 236;
    var height = menu.offsetHeight || 200;
    menu.style.left = Math.max(6, Math.min(x, window.innerWidth - width - 8)) + 'px';
    menu.style.top = Math.max(6, Math.min(y, window.innerHeight - height - 8)) + 'px';
    if (buttons.length) buttons[0].focus();
    menu.onkeydown = function (ev) {
      var index = buttons.indexOf(document.activeElement);
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        buttons[Math.min(buttons.length - 1, index + 1)].focus();
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        buttons[Math.max(0, index - 1)].focus();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        closeContextMenu();
      }
    };
  }

  function editorSelectionText() {
    if (!state.cm) return '';
    return state.cm.listSelections().map(function (range) {
      return state.cm.getRange(range.from(), range.to());
    }).join('\n');
  }

  function copyEditorSelection() {
    if (!state.cm) return;
    var text = editorSelectionText();
    if (text) copyText(text);
  }

  function cutEditorSelection() {
    if (!state.cm) return;
    var ranges = state.cm.listSelections();
    if (!ranges.length) return;
    var text = editorSelectionText();
    if (!text) return;
    copyText(text);
    if (ranges.length > 1) {
      state.cm.replaceSelections(ranges.map(function () { return ''; }), 'end');
    } else {
      state.cm.replaceSelection('', 'start');
    }
  }

  function pasteIntoEditor() {
    if (!state.cm) return;
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      toast('浏览器不支持读取剪贴板，请用 Ctrl+V', 'error');
      return;
    }
    navigator.clipboard.readText().then(function (text) {
      if (!text) return;
      var ranges = state.cm.listSelections();
      if (ranges.length > 1) {
        var lines = text.replace(/\r\n/g, '\n').split('\n');
        var values = ranges.map(function (_, index) {
          return lines[index] !== undefined ? lines[index] : '';
        });
        state.cm.replaceSelections(values, 'end');
      } else {
        state.cm.replaceSelection(text, 'end');
      }
      state.cm.focus();
    }).catch(function () {
      toast('没有剪贴板读取权限，请用 Ctrl+V', 'error');
    });
  }

  function closeOtherTabs(path) {
    var others = state.tabs.filter(function (tab) { return tab.path !== path; });
    if (!others.length) return;
    if (others.some(function (tab) { return tab.dirty; })) {
      toast('其他标签有未保存修改，请先保存或关闭', 'error');
      return;
    }
    state.tabs = state.tabs.filter(function (tab) { return tab.path === path; });
    activateTab(path);
    renderTabs();
    updateStatus();
    saveStateSoon();
  }

  function closeTabsToRight(path) {
    var index = -1;
    state.tabs.forEach(function (tab, idx) { if (tab.path === path) index = idx; });
    if (index < 0 || index >= state.tabs.length - 1) return;
    var right = state.tabs.slice(index + 1);
    if (right.some(function (tab) { return tab.dirty; })) {
      toast('右侧标签有未保存修改，请先保存或关闭', 'error');
      return;
    }
    state.tabs = state.tabs.slice(0, index + 1);
    if (state.active !== path) activateTab(path);
    renderTabs();
    updateStatus();
    saveStateSoon();
  }

  function toggleTreePath(path, isDir) {
    if (isDir) {
      if (state.expanded.has(path)) state.expanded.delete(path);
      else state.expanded.add(path);
      rebuildTree();
    } else {
      openFile(path);
    }
  }

  function treeContextEntry(row) {
    var path = row.getAttribute('data-path');
    if (!path) return null;
    return {
      path: path,
      name: baseName(path),
      dir: row.getAttribute('data-dir') === '1',
      readonly: row.getAttribute('data-readonly') === '1'
    };
  }

  function editorMenuItems() {
    var cm = state.cm;
    var selected = cm.somethingSelected();
    var marked = state.bookmarkActive.indexOf(cm.getCursor().line) >= 0;
    var tab = activeTab();
    var items = [
      { label: '撤销', shortcut: 'Ctrl+Z', action: function () { cm.undo(); } },
      { label: '重做', shortcut: 'Ctrl+Y', action: function () { cm.redo(); } },
      { sep: true },
      { label: '剪切', shortcut: 'Ctrl+X', disabled: !selected, action: cutEditorSelection },
      { label: '复制', shortcut: 'Ctrl+C', disabled: !selected, action: copyEditorSelection },
      { label: '粘贴', shortcut: 'Ctrl+V', action: pasteIntoEditor },
      { label: '全选', shortcut: 'Ctrl+A', action: function () { cm.execCommand('selectAll'); } },
      { sep: true },
      {
        label: marked ? '取消本行书签' : '在光标行打点',
        shortcut: 'Ctrl+F2',
        action: toggleBookmarkAtCursor
      },
      { label: '上一书签', shortcut: 'Shift+F2', disabled: !state.bookmarkActive.length, action: function () { jumpBookmark(-1); } },
      { label: '下一书签', shortcut: 'F2', disabled: !state.bookmarkActive.length, action: function () { jumpBookmark(1); } },
      { label: '清除本文件书签', disabled: !state.bookmarkActive.length, action: clearBookmarksForActive },
      { sep: true },
      { label: '复制当前行', shortcut: 'Ctrl+D', action: function () { duplicateCurrentLines(cm); } },
      { label: '删除当前行', shortcut: 'Ctrl+L', action: function () { cm.execCommand('deleteLine'); } },
      { label: '上移当前行', shortcut: 'Ctrl+Shift+↑', action: function () { moveCurrentLines(cm, -1); } },
      { label: '下移当前行', shortcut: 'Ctrl+Shift+↓', action: function () { moveCurrentLines(cm, 1); } },
      { sep: true },
      { label: '查找', shortcut: 'Ctrl+F', action: function () { openFindBar(false); } },
      { label: '替换', shortcut: 'Ctrl+H', action: function () { openFindBar(true); } },
      { label: '复制当前 SQL 块', action: copySqlBlock },
      { label: '格式化当前 SQL', action: formatSqlAtCursor },
      { label: '插入 SQL 片段', action: openSqlSnippetPalette },
      { label: '本地历史 / 对比', action: openFileHistory },
      { label: '保存', shortcut: 'Ctrl+S', action: function () { saveActive(false); } }
    ];
    if (tab && isMarkdown(tab)) {
      items.push({ sep: true });
      var fm = parseFrontMatter(tab.text);
      if (!fm || !Object.keys(fm.meta).length) {
        items.push({ label: '建立 front-matter', action: openFrontMatterForCurrent });
      } else {
        items.push({ label: '标记完成', action: markCurrentDone });
      }
    }
    return items;
  }

  function treeMenuItems(entry) {
    var items = [
      { label: entry.dir ? '展开 / 收起' : '打开', action: function () { toggleTreePath(entry.path, entry.dir); } }
    ];
    if (!entry.readonly) {
      items.push({ sep: true });
      items.push({
        label: '新建项目文件夹', icon: 'folder-plus', action: function () {
          state.selectedDir = entry.dir ? entry.path : dirName(entry.path);
          openNewProject();
        }
      });
      items.push({
        label: '新建文件', icon: 'plus', action: function () {
          state.selectedDir = entry.dir ? entry.path : dirName(entry.path);
          newEntry('file');
        }
      });
      items.push({
        label: '新建文件夹', icon: 'folder-plus', action: function () {
          state.selectedDir = entry.dir ? entry.path : dirName(entry.path);
          newEntry('dir');
        }
      });
      items.push({
        label: '粘贴文件', icon: 'clipboard', action: function () {
          state.selectedDir = entry.dir ? entry.path : dirName(entry.path);
          pasteFromClipboard();
        }
      });
      items.push({ sep: true });
      items.push({ label: '重命名', icon: 'edit', action: function () { renameEntry(entry); } });
      items.push({ label: '归档', icon: 'archive', action: function () { archiveEntry(entry); } });
      items.push({ label: '删除', icon: 'trash', danger: true, action: function () { deleteEntry(entry); } });
    }
    items.push({ sep: true });
    items.push({ label: '复制相对路径', action: function () { copyText(entry.path); } });
    items.push({ label: '复制文件名', action: function () { copyText(entry.name); } });
    items.push({ label: '刷新文件树', icon: 'refresh', action: refreshTree });
    return items;
  }

  function tabMenuItems(tab) {
    return [
      { label: '关闭', icon: 'close', action: function () { closeTab(tab.path); } },
      { label: '关闭其他', action: function () { closeOtherTabs(tab.path); } },
      { label: '关闭右侧', action: function () { closeTabsToRight(tab.path); } },
      { sep: true },
      { label: '复制路径', action: function () { copyText(tab.path); } },
      {
        label: '保存', shortcut: 'Ctrl+S', action: function () {
          activateTab(tab.path);
          saveActive(false);
        }
      }
    ];
  }

  function handleAppContextMenu(ev) {
    var target = ev.target;
    if (!target || !target.closest) return;
    var editor = target.closest('.CodeMirror');
    var treeRow = target.closest('#tree .tree-row');
    var tabEl = target.closest('#tabs .tab');
    var searchHit = target.closest('#search-results .sf-hit');
    var refHit = target.closest('#refs-results .ref-hit');
    var preview = target.closest('#doc-preview-body');
    if (!editor && !treeRow && !tabEl && !searchHit && !refHit && !preview) return;
    ev.preventDefault();
    closeContextMenu();
    if (editor) {
      if (!state.cm) return;
      if (!state.cm.somethingSelected()) {
        var pos = state.cm.coordsChar({ left: ev.clientX, top: ev.clientY }, 'window');
        state.cm.setCursor(pos);
      }
      state.cm.focus();
      openContextMenu(ev.clientX, ev.clientY, '编辑器', editorMenuItems());
      return;
    }
    if (treeRow) {
      var entry = treeContextEntry(treeRow);
      if (entry) openContextMenu(ev.clientX, ev.clientY, entry.readonly ? '只读归档' : '文件', treeMenuItems(entry));
      return;
    }
    if (tabEl) {
      var tab = state.tabs[Number(tabEl.getAttribute('data-index'))];
      if (tab) openContextMenu(ev.clientX, ev.clientY, tab.name, tabMenuItems(tab));
      return;
    }
    if (searchHit) {
      var searchIndex = Number(searchHit.getAttribute('data-index'));
      var searchItem = state.searchResults[searchIndex];
      if (!searchItem) return;
      openContextMenu(ev.clientX, ev.clientY, '搜索结果', [
        { label: '打开并定位', action: function () { openSearchResult(searchIndex); } },
        { label: '复制路径', action: function () { copyText(searchItem.path); } },
        { label: '复制命中片段', action: function () { copyText(searchItem.text || ''); } }
      ]);
      return;
    }
    if (refHit) {
      var refIndex = Number(refHit.getAttribute('data-index'));
      var refItem = state.refsResults[refIndex];
      if (!refItem) return;
      openContextMenu(ev.clientX, ev.clientY, '引用', [
        { label: '打开并跳转', action: function () { openRefsResult(refIndex); } },
        { label: '插入整段 SQL', action: function () { insertRefsResult(refIndex); } },
        { label: '复制片段', action: function () { copyText(refItem.text || ''); } }
      ]);
      return;
    }
    if (preview) {
      openContextMenu(ev.clientX, ev.clientY, '预览', [
        { label: '用系统程序打开', action: openWithSystem },
        { label: '复制路径', action: function () { copyText(state.previewPath); } }
      ]);
    }
  }

  /* ---------- prompt / confirm ---------- */

  function modalShell(title, bodyHtml, footHtml) {
    return '<div class="modal"><div class="modal-head"><div class="modal-title">' + esc(title) + '</div>' +
      '<button class="modal-close" id="prompt-close">' + icon('close') + '</button></div>' +
      '<div class="modal-body">' + bodyHtml + '</div>' +
      '<div class="modal-foot">' + footHtml + '</div></div>';
  }

  function promptModal(title, label, value) {
    return new Promise(function (resolve) {
      var root = $('#modal-root');
      root.classList.remove('hidden');
      root.innerHTML = modalShell(title,
        '<label class="field-label" for="prompt-input">' + esc(label) + '</label>' +
        '<input class="text-input" id="prompt-input" autocomplete="off" spellcheck="false" value="' + esc(value || '') + '">',
        '<button class="ghost-btn" id="prompt-cancel">取消</button><button class="primary-btn" id="prompt-ok">确定</button>');
      var input = $('#prompt-input');
      input.focus();
      input.select();
      var finish = function (result) {
        state.modalCancel = null;
        closeModal();
        resolve(result);
      };
      state.modalCancel = function () { finish(null); };
      $('#prompt-ok').addEventListener('click', function () { finish(input.value.trim()); });
      $('#prompt-cancel').addEventListener('click', function () { finish(null); });
      $('#prompt-close').addEventListener('click', function () { finish(null); });
      input.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); finish(input.value.trim()); }
        if (ev.key === 'Escape') { ev.preventDefault(); finish(null); }
      });
    });
  }

  function confirmModal(title, message) {
    return new Promise(function (resolve) {
      var root = $('#modal-root');
      root.classList.remove('hidden');
      root.innerHTML = modalShell(title,
        '<p class="prompt-message">' + esc(message) + '</p>',
        '<button class="ghost-btn" id="prompt-cancel">取消</button><button class="primary-btn" id="prompt-ok">确定</button>');
      var finish = function (result) {
        state.modalCancel = null;
        closeModal();
        resolve(result);
      };
      state.modalCancel = function () { finish(false); };
      $('#prompt-ok').addEventListener('click', function () { finish(true); });
      $('#prompt-cancel').addEventListener('click', function () { finish(false); });
      $('#prompt-close').addEventListener('click', function () { finish(false); });
      if ($('#prompt-cancel')) $('#prompt-cancel').focus();
    });
  }

  function openActionPalette(title, placeholder, items) {
    if (!$('#modal-root').classList.contains('hidden')) cancelModal();
    var root = $('#modal-root');
    root.classList.remove('hidden');
    root.innerHTML = '<div class="modal wide palette-modal" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
      '<div class="modal-head"><div class="modal-title">' + esc(title) + '</div>' +
      '<button class="modal-close" id="palette-close" title="关闭">' + icon('close') + '</button></div>' +
      '<div class="modal-body palette-body">' +
      '<input id="palette-input" class="text-input palette-input" placeholder="' + esc(placeholder) + '" autocomplete="off" spellcheck="false">' +
      '<div id="palette-list" class="palette-list"></div></div>' +
      '<div class="modal-foot"><span class="palette-hint">↑↓ 选择 · Enter 执行 · Esc 关闭</span></div></div>';
    var input = $('#palette-input');
    var list = $('#palette-list');
    var filtered = [];
    var index = 0;
    var render = function () {
      var query = input.value.trim().toLowerCase();
      var terms = query ? query.split(/\s+/).filter(Boolean) : [];
      filtered = items.filter(function (item) {
        if (!terms.length) return true;
        var haystack = (item.label + ' ' + (item.hint || '') + ' ' + (item.keywords || '')).toLowerCase();
        return terms.every(function (term) { return haystack.indexOf(term) >= 0; });
      });
      if (index >= filtered.length) index = Math.max(0, filtered.length - 1);
      list.innerHTML = filtered.length ? filtered.map(function (item, i) {
        return '<button class="palette-row' + (i === index ? ' active' : '') + '" data-index="' + i + '">' +
          '<span class="palette-label">' + esc(item.label) + '</span>' +
          (item.keywords ? '<span class="palette-keywords" title="' + esc(item.keywords) + '">' + esc(item.keywords) + '</span>' : '') +
          (item.hint ? '<span class="palette-hint">' + esc(item.hint) + '</span>' : '') + '</button>';
      }).join('') : '<div class="palette-empty">没有匹配的命令</div>';
      var activeRow = list.querySelector('.palette-row.active');
      if (activeRow) {
        var rowRect = activeRow.getBoundingClientRect();
        var listRect = list.getBoundingClientRect();
        if (rowRect.top < listRect.top) list.scrollTop -= listRect.top - rowRect.top;
        else if (rowRect.bottom > listRect.bottom) list.scrollTop += rowRect.bottom - listRect.bottom;
      }
    };
    var choose = function (i) {
      var item = filtered[i];
      if (!item) return;
      state.modalCancel = null;
      closeModal();
      setTimeout(function () { item.run(); }, 0);
    };
    input.addEventListener('input', function () { index = 0; render(); });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown') { ev.preventDefault(); index = Math.min(filtered.length - 1, index + 1); render(); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); index = Math.max(0, index - 1); render(); }
      else if (ev.key === 'Enter') { ev.preventDefault(); choose(index); }
      else if (ev.key === 'Escape') { ev.preventDefault(); cancelModal(); }
    });
    list.addEventListener('click', function (ev) {
      var row = ev.target.closest('.palette-row');
      if (!row) return;
      choose(Number(row.getAttribute('data-index')));
    });
    state.modalCancel = function () { state.modalCancel = null; closeModal(); };
    $('#palette-close').addEventListener('click', function () { cancelModal(); });
    render();
    input.focus();
  }

  function goToLine() {
    if (!state.cm || !state.active) { toast('先打开一个文件', 'error'); return; }
    var max = state.cm.lineCount();
    promptModal('跳转到行', '行号（1–' + max + '）', '').then(function (value) {
      if (!value) return;
      var line = parseInt(value, 10);
      if (!isFinite(line)) { toast('请输入行号', 'error'); return; }
      line = Math.max(1, Math.min(max, line)) - 1;
      state.cm.setCursor({ line: line, ch: 0 });
      state.cm.scrollIntoView({ line: line, ch: 0 }, 120);
      state.cm.focus();
    });
  }

  function collectSymbols() {
    if (!state.cm) return [];
    var lines = state.cm.getValue().split('\n');
    var items = [];
    var inFence = false;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (/^\s*```/.test(line)) {
        if (!inFence && /sql|oracle|mysql|gbase|gauss/i.test(line)) {
          items.push({ label: 'SQL 块 · 第 ' + (i + 2) + ' 行', hint: line.trim(), line: i + 1 });
        }
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;
      var heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
      if (heading) {
        items.push({ label: 'H' + heading[1].length + ' · ' + heading[2], hint: '第 ' + (i + 1) + ' 行', line: i });
      }
      if (!isMarkdown(activeTab()) && /^\s*(SELECT|WITH|INSERT|UPDATE|DELETE|MERGE|CREATE)\b/i.test(line)) {
        items.push({ label: line.trim().slice(0, 80), hint: '第 ' + (i + 1) + ' 行', line: i });
      }
    }
    return items;
  }

  function openSymbolPalette() {
    if (closeModalIfTitle('跳转到标题 / SQL 块')) return;
    if (!state.cm || !state.active) { toast('先打开一个文件', 'error'); return; }
    var symbols = collectSymbols();
    if (!symbols.length) { toast('这个文件还没有标题或 SQL 块', 'error'); return; }
    openActionPalette('跳转到标题 / SQL 块', '筛选标题、SQL 块…', symbols.map(function (item) {
      return {
        label: item.label,
        hint: item.hint,
        run: function () {
          state.cm.setCursor({ line: item.line, ch: 0 });
          state.cm.scrollIntoView({ line: item.line, ch: 0 }, 120);
          state.cm.focus();
        }
      };
    }));
  }

  function favoriteNeedsToken(item) {
    return !!(item && (item.url.indexOf('${token}') >= 0 || item.url.indexOf('{{token}}') >= 0));
  }

  function openFavorites() {
    if (closeModalIfTitle('收藏夹')) return;
    if (state.favoritesOpening) return;
    if (!$('#modal-root').classList.contains('hidden')) cancelModal();
    state.favoritesOpening = true;
    api.get('/api/favorites').then(function (data) {
      state.favoritesOpening = false;
      showFavorites(data.items || []);
    }).catch(function (err) {
      state.favoritesOpening = false;
      toast(err.message, 'error');
    });
  }

  function showFavorites(items) {
    var root = $('#modal-root');
    var entries = items.slice().sort(function (a, b) {
      if ((b.last_opened || 0) !== (a.last_opened || 0)) return (b.last_opened || 0) - (a.last_opened || 0);
      return (b.created || 0) - (a.created || 0);
    });
    var filtered = entries.slice();
    var index = 0;
    root.classList.remove('hidden');
    root.innerHTML = '<div class="modal wide favorites-modal" role="dialog" aria-modal="true" aria-label="收藏夹">' +
      '<div class="modal-head"><div class="modal-title">收藏夹</div>' +
      '<button class="modal-close" id="fav-close" title="关闭">' + icon('close') + '</button></div>' +
      '<div class="modal-body">' +
      '<div class="favorites-toolbar">' +
      '<input id="fav-search" class="text-input favorites-search" placeholder="搜索标题、网址、标签、备注…" autocomplete="off" spellcheck="false">' +
      '<button id="fav-add" class="ghost-btn small-btn">新增</button></div>' +
      '<div id="fav-list" class="favorites-list"></div>' +
      '<div class="favorites-note">使用系统默认 Chrome 配置打开，已登录页面会复用现有 Cookie / token；不会强制新建浏览器配置。' +
      '网址里的 <code>${token}</code> 只会在打开时询问，不保存明文。</div>' +
      '</div>' +
      '<div class="modal-foot"><button id="fav-open" class="primary-btn">打开</button>' +
      '<button id="fav-edit" class="ghost-btn">编辑</button>' +
      '<button id="fav-delete" class="ghost-btn">删除</button>' +
      '<span class="modal-foot-gap"></span><button id="fav-done" class="ghost-btn">关闭</button></div></div>';
    var search = $('#fav-search');
    var list = $('#fav-list');
    var close = function () {
      state.modalCancel = null;
      closeModal();
    };
    var select = function (next) {
      if (!filtered.length) { index = -1; render(); return; }
      index = Math.max(0, Math.min(filtered.length - 1, next));
      render(false);
    };
    var selected = function () { return filtered[index] || null; };
    var openSelected = function () {
      var item = selected();
      if (!item) return;
      openFavorite(item);
    };
    var render = function (resetIndex) {
      var terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      filtered = entries.filter(function (item) {
        if (!terms.length) return true;
        var hay = (item.title + ' ' + item.url + ' ' + (item.tags || []).join(' ') + ' ' + (item.note || '')).toLowerCase();
        return terms.every(function (term) { return hay.indexOf(term) >= 0; });
      });
      if (resetIndex !== false) index = filtered.length ? 0 : -1;
      if (index >= filtered.length) index = filtered.length - 1;
      if (index < 0 && filtered.length) index = 0;
      if (!filtered.length) {
        list.innerHTML = '<div class="favorites-empty">' +
          (entries.length ? '没有匹配的收藏。' : '还没有收藏。点「新增」添加网址。') + '</div>';
        return;
      }
      list.innerHTML = filtered.map(function (item, i) {
        var tags = (item.tags || []).slice(0, 4).map(function (tag) { return '<span>#' + esc(tag) + '</span>'; }).join('');
        var token = favoriteNeedsToken(item) ? '<span class="fav-token">需要 token</span>' : '';
        return '<div class="favorites-row' + (i === index ? ' active' : '') + '" data-index="' + i + '" title="' + esc(item.url) + '">' +
          '<div class="favorites-row-main"><span class="favorites-title">' + esc(item.title || item.url) + '</span>' +
          token + '<span class="favorites-tags">' + tags + '</span></div>' +
          '<div class="favorites-url">' + esc(item.url) + '</div></div>';
      }).join('');
    };
    var openFavorite = function (item) {
      var go = function (token) {
        api.post('/api/favorites/open', { id: item.id, token: token || '' }).then(function () {
          close();
          toast('已在 Chrome 打开：' + (item.title || item.url), 'ok');
        }).catch(function (err) { toast(err.message, 'error'); });
      };
      if (favoriteNeedsToken(item)) {
        promptModal('输入 token', '这个收藏的网址用了 ${token} 占位；token 只用于本次打开，不保存。', '').then(function (token) {
          if (token) go(token);
          else openFavorites();
        });
      } else {
        go('');
      }
    };
    var edit = function (item) {
      if (!item) return;
      closeModal();
      setTimeout(function () { openFavoriteEditor(item, openFavorites); }, 0);
    };
    var add = function () {
      closeModal();
      setTimeout(function () { openFavoriteEditor(null, openFavorites); }, 0);
    };
    var remove = function () {
      var item = selected();
      if (!item) return;
      confirmModal('删除收藏', '删除「' + (item.title || item.url) + '」？').then(function (ok) {
        if (!ok) return;
        api.post('/api/favorites/delete', { id: item.id }).then(function () {
          toast('已删除收藏', 'ok');
          openFavorites();
        }).catch(function (err) { toast(err.message, 'error'); });
      });
    };
    search.addEventListener('input', function () { render(true); });
    search.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown') { ev.preventDefault(); select(index + 1); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); select(index - 1); }
      else if (ev.key === 'Enter') { ev.preventDefault(); openSelected(); }
      else if (ev.key === 'Delete') { ev.preventDefault(); remove(); }
    });
    list.addEventListener('click', function (ev) {
      var row = ev.target.closest('.favorites-row');
      if (!row) return;
      index = Number(row.getAttribute('data-index'));
      openSelected();
    });
    $('#fav-add').addEventListener('click', add);
    $('#fav-open').addEventListener('click', openSelected);
    $('#fav-edit').addEventListener('click', function () { edit(selected()); });
    $('#fav-delete').addEventListener('click', remove);
    $('#fav-close').addEventListener('click', close);
    $('#fav-done').addEventListener('click', close);
    state.modalCancel = close;
    render(true);
    search.focus();
  }

  function openFavoriteEditor(item, done) {
    var isNew = !item;
    var editing = item || { title: '', url: '', tags: [], note: '' };
    var root = $('#modal-root');
    root.classList.remove('hidden');
    root.innerHTML = '<div class="modal wide favorites-editor" role="dialog" aria-modal="true" aria-label="' +
      (isNew ? '新增收藏' : '编辑收藏') + '">' +
      '<div class="modal-head"><div class="modal-title">' + (isNew ? '新增收藏' : '编辑收藏') + '</div>' +
      '<button class="modal-close" id="fav-edit-close" title="关闭">' + icon('close') + '</button></div>' +
      '<div class="modal-body"><div class="fav-form">' +
      '<label>标题<input id="fav-title" class="text-input" placeholder="例如：内网取数平台" value="' + esc(editing.title || '') + '"></label>' +
      '<label>网址<input id="fav-url" class="text-input" placeholder="https://… 或 http://…" value="' + esc(editing.url || '') + '"></label>' +
      '<div class="fav-form-hint">网址里可以写 <code>${token}</code>，打开时会询问 token；不会把 token 保存到收藏夹。</div>' +
      '<label>标签<input id="fav-tags" class="text-input" placeholder="用逗号分隔，例如：平台, 常用" value="' + esc((editing.tags || []).join(', ')) + '"></label>' +
      '<label>备注<textarea id="fav-note" class="text-input fav-note" rows="3" placeholder="可选">' + esc(editing.note || '') + '</textarea></label>' +
      '</div></div>' +
      '<div class="modal-foot"><button class="ghost-btn" id="fav-edit-cancel">取消</button>' +
      '<button class="primary-btn" id="fav-edit-save">保存</button></div></div>';
    var title = $('#fav-title');
    var url = $('#fav-url');
    var tags = $('#fav-tags');
    var note = $('#fav-note');
    var close = function (openList) {
      state.modalCancel = null;
      closeModal();
      if (openList && done) setTimeout(done, 0);
    };
    var save = function () {
      var payload = {
        id: editing.id || '',
        title: title.value.trim(),
        url: url.value.trim(),
        tags: tags.value.split(/[,，]/).map(function (tag) { return tag.trim(); }).filter(Boolean),
        note: note.value.trim()
      };
      if (!payload.url) { toast('请填写网址', 'error'); url.focus(); return; }
      var button = $('#fav-edit-save');
      if (button) { button.disabled = true; button.textContent = '保存中…'; }
      api.post('/api/favorites', payload).then(function () {
        close(true);
        toast('收藏已保存', 'ok');
      }).catch(function (err) {
        toast(err.message, 'error');
        if (button) { button.disabled = false; button.textContent = '保存'; }
      });
    };
    state.modalCancel = function () { close(true); };
    $('#fav-edit-close').addEventListener('click', function () { close(true); });
    $('#fav-edit-cancel').addEventListener('click', function () { close(true); });
    $('#fav-edit-save').addEventListener('click', save);
    [title, url, tags].forEach(function (input) {
      input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); save(); } });
    });
    (isNew ? url : title).focus();
    (isNew ? url : title).select();
  }

  function commandPaletteItems() {
    var items = [
      { label: '保存当前文件', hint: 'Ctrl+S', keywords: 'save file write', run: function () { saveActive(false); } },
      { label: '格式化当前 SQL', hint: '选中文本或光标所在 SQL 块', keywords: 'format sql beautify', run: formatSqlAtCursor },
      { label: '插入 SQL 片段', hint: '常用取数模板', keywords: 'insert snippet template', run: openSqlSnippetPalette },
      { label: '编辑 SQL 模板', keywords: 'edit sql templates snippets load commands', run: openSqlTemplateEditor },
      { label: '本地历史 / 对比', hint: '查看保存快照', keywords: 'local history timeline diff compare', run: openFileHistory },
      { label: '回收站', hint: '恢复已删除文件', keywords: 'trash recycle bin restore deleted', run: openTrash },
      { label: '跳转到行', hint: 'Ctrl+G', keywords: 'go to line goto line', run: goToLine },
      { label: '跳转到标题 / SQL 块', hint: 'Ctrl+Shift+O', keywords: 'go to symbol outline heading block', run: openSymbolPalette },
      { label: '查找', hint: 'Ctrl+F', keywords: 'find search', run: function () { openFindBar(false); } },
      { label: '替换', hint: 'Ctrl+H', keywords: 'replace find', run: function () { openFindBar(true); } },
      { label: '全工作区搜索', hint: 'Ctrl+Shift+F', keywords: 'search in files workspace find', run: function () { setSideMode('search'); } },
      { label: '全工作区替换', hint: '先预览，再备份替换', keywords: 'replace in files workspace', run: openWorkspaceReplace },
      { label: '添加下一行光标', hint: 'Ctrl+Alt+↓', keywords: 'add cursor below multi cursor', run: addCursorBelow },
      { label: '选中所有相同词', hint: 'Ctrl+Shift+L', keywords: 'select all occurrences same word', run: selectAllOccurrences },
      { label: '切换双文件分屏', hint: 'Ctrl+\\', keywords: 'split editor side by side', run: toggleEditorSplit },
      { label: '切换即时渲染 / 源码', hint: 'Ctrl+Shift+M', keywords: 'toggle live preview source markdown', run: toggleLivePreview },
      { label: '切换专注模式', hint: 'Alt+Z', keywords: 'focus mode zen mode', run: toggleFocusMode },
      { label: '切换打字机模式', hint: 'Alt+T', keywords: 'typewriter mode centered cursor', run: toggleTypewriterMode },
      { label: '切换缩进参考线', hint: 'Alt+I', keywords: 'toggle indent guides', run: toggleIndentGuides },
      { label: '切换括号配色', hint: 'Alt+K', keywords: 'toggle bracket color rainbow', run: toggleBracketColor },
      { label: '完整预览 Markdown', hint: '表格 / 图片 / Mermaid', keywords: 'markdown preview full', run: openMarkdownPreview },
      { label: '打开工作区', hint: 'Ctrl+O', keywords: 'open workspace folder', run: openWorkspaceDialog },
      { label: '新建项目文件夹', keywords: 'new project folder create', run: openNewProject },
      { label: '补 front-matter', keywords: 'front matter metadata wizard add', run: openFrontMatterWizard },
      { label: '建立当前文档 front-matter', keywords: 'create front matter current file metadata', run: openFrontMatterForCurrent },
      { label: '本周留痕 / 周报', keywords: 'weekly report stats', run: openWeekly },
      { label: '查看更新新闻', keywords: 'update news release notes changelog', run: openUpdateNews },
      { label: '任务 / VSS', keywords: 'tasks vss runner', run: openTasks },
      { label: '切换缩略图', keywords: 'toggle minimap', run: toggleMinimap },
      { label: '切换侧栏', hint: 'Ctrl+B', keywords: 'toggle sidebar', run: function () { state.sidebar = !state.sidebar; applySidebar(); saveStateSoon(); } },
      { label: '收藏夹', hint: 'Alt+B', keywords: 'favorites bookmarks links urls', run: openFavorites },
      { label: '插入 DBLINK', hint: 'Alt+D', keywords: 'dblink insert database link', run: openDblinkInsertPalette },
      { label: '切换主题', keywords: 'toggle theme dark light color', run: cycleTheme },
      { label: 'Markdown 语法速查', hint: 'F1', keywords: 'markdown help cheat sheet', run: function () { openMarkdownHelp(); } },
      { label: '下一个标签', hint: 'Ctrl+Tab / Alt+PageDown', keywords: 'next tab switch editor cycle', run: function () { cycleEditorTab(1); } },
      { label: '上一个标签', hint: 'Ctrl+Shift+Tab / Alt+PageUp', keywords: 'previous tab switch editor cycle', run: function () { cycleEditorTab(-1); } },
      { label: '在下方插入行', hint: 'Ctrl+Enter', keywords: 'insert line below new line', run: function () { insertLineBelow(state.cm); } },
      { label: '在上方插入行', hint: 'Ctrl+Shift+Enter', keywords: 'insert line above new line', run: function () { insertLineAbove(state.cm); } }
    ];
    if (repState().enabled) {
      items.unshift(
        { label: '资料阅读：切换阅读 / 脚本', hint: 'Alt+R', keywords: 'repertorium reader reading toggle docs', run: repToggle },
        { label: '资料阅读：搜索资料', hint: 'Alt+Q', keywords: 'repertorium search documents grouped', run: function () { if (!repState().active) repEnter(); repOpenSearch(true); } },
        { label: '资料阅读：展开 / 收起目录', hint: 'Alt+O', keywords: 'repertorium outline sidebar navigation', run: function () { if (!repState().active) repEnter(); repToggleSidebar(); } }
      );
    }
    items.push({ label: '资料阅读：接入设置（Repertorium）', hint: repState().enabled ? '已启用' : '未启用 · 手工配置', keywords: 'repertorium settings runtime reading integration', run: repOpenSettings });
    return items;
  }

  function openCommandPalette() {
    if (closeModalIfTitle('命令面板')) return;
    openActionPalette('命令面板', '输入命令…', commandPaletteItems());
  }

  var MAX_OCCURRENCE_MARKS = 500;

  function occurrenceBoundaryOk(text, index, length) {
    var before = index > 0 ? text.charAt(index - 1) : '';
    var after = index + length < text.length ? text.charAt(index + length) : '';
    return (!before || !/[A-Za-z0-9_$#]/.test(before)) &&
      (!after || !/[A-Za-z0-9_$#]/.test(after));
  }

  function findOccurrenceRanges(text, word, limit) {
    var ranges = [];
    if (!word) return ranges;
    var index = 0;
    while (ranges.length < limit) {
      var found = text.indexOf(word, index);
      if (found < 0) break;
      if (occurrenceBoundaryOk(text, found, word.length)) {
        ranges.push({ start: found, end: found + word.length });
      }
      index = found + word.length;
    }
    return ranges;
  }

  function clearOccurrenceMarks() {
    var record = state.occurrenceMarks;
    if (record) {
      (record.marks || []).forEach(function (mark) {
        try { mark.clear(); } catch (err) { /* ignore */ }
      });
    }
    state.occurrenceMarks = null;
    state.occurrenceKey = '';
  }

  function updateOccurrenceHighlight() {
    var cm = state.cm;
    if (!cm || !state.active || state.previewPath || !state.editorVisible) {
      clearOccurrenceMarks();
      return;
    }
    var selections = cm.listSelections();
    if (selections.length !== 1 || selections[0].empty()) {
      clearOccurrenceMarks();
      return;
    }
    var selection = selections[0];
    var word = cm.getSelection();
    if (!word || word.length < 2 || word.length > 120 || /[\r\n]/.test(word) ||
        !/^[A-Za-z0-9_$#.]+$/.test(word) || !/[A-Za-z0-9_$#]/.test(word)) {
      clearOccurrenceMarks();
      return;
    }
    var key = state.active + '\u0001' + word;
    if (state.occurrenceKey === key && state.occurrenceMarks) return;
    clearOccurrenceMarks();
    var matches = findOccurrenceRanges(cm.getValue(), word, MAX_OCCURRENCE_MARKS);
    if (matches.length < 2) return;
    var marks = [];
    matches.forEach(function (match) {
      var from = cm.posFromIndex(match.start);
      var to = cm.posFromIndex(match.end);
      marks.push(cm.markText(from, to, { className: 'cm-occurrence' }));
    });
    state.occurrenceMarks = { cm: cm, marks: marks };
    state.occurrenceKey = key;
  }

  function scheduleOccurrenceHighlight() {
    clearTimeout(state.occurrenceTimer);
    state.occurrenceTimer = setTimeout(updateOccurrenceHighlight, 70);
  }

  function currentWordRange() {
    if (!state.cm) return null;
    var sel = state.cm.listSelections()[0];
    if (sel && (sel.anchor.line !== sel.head.line || sel.anchor.ch !== sel.head.ch)) {
      return { text: state.cm.getSelection(), from: sel.from(), to: sel.to() };
    }
    var cur = state.cm.getCursor();
    var line = state.cm.getLine(cur.line);
    var start = cur.ch;
    var end = cur.ch;
    while (start > 0 && /[\w$#.]/.test(line.charAt(start - 1))) start--;
    while (end < line.length && /[\w$#.]/.test(line.charAt(end))) end++;
    if (start === end) return null;
    return { text: line.slice(start, end), from: { line: cur.line, ch: start }, to: { line: cur.line, ch: end } };
  }

  function selectAllOccurrences() {
    if (!state.cm) return;
    var word = currentWordRange();
    if (!word || !word.text) { toast('先把光标放到一个词上，或选中一段文字', 'error'); return; }
    var matches = findOccurrenceRanges(state.cm.getValue(), word.text, 2000);
    var ranges = matches.map(function (match) {
      return {
        anchor: state.cm.posFromIndex(match.start),
        head: state.cm.posFromIndex(match.end)
      };
    });
    if (ranges.length < 2) { toast('没有找到其他相同内容', 'ok'); return; }
    state.cm.setSelections(ranges, 0);
    state.cm.focus();
    toast('已选中 ' + ranges.length + ' 处', 'ok');
  }

  function insertLineBelow(cm) {
    if (!cm) return;
    var cur = cm.getCursor();
    var line = cm.getLine(cur.line) || '';
    var indent = /^\s*/.exec(line)[0];
    cm.replaceRange('\n' + indent, { line: cur.line, ch: line.length }, { line: cur.line, ch: line.length }, '+input');
    cm.setCursor({ line: cur.line + 1, ch: indent.length });
    cm.focus();
  }

  function insertLineAbove(cm) {
    if (!cm) return;
    var cur = cm.getCursor();
    var line = cm.getLine(cur.line) || '';
    var indent = /^\s*/.exec(line)[0];
    cm.replaceRange(indent + '\n', { line: cur.line, ch: 0 }, { line: cur.line, ch: 0 }, '+input');
    cm.setCursor({ line: cur.line, ch: indent.length });
    cm.focus();
  }

  function addCursorBelow() {
    if (!state.cm) return;
    var selections = state.cm.listSelections();
    var last = selections[selections.length - 1].head;
    if (last.line >= state.cm.lineCount() - 1) return;
    var line = last.line + 1;
    var ch = Math.min(last.ch, state.cm.getLine(line).length);
    selections.push({ anchor: { line: line, ch: ch }, head: { line: line, ch: ch } });
    state.cm.setSelections(selections);
    state.cm.focus();
  }

  function addCursorAbove() {
    if (!state.cm) return;
    var selections = state.cm.listSelections();
    var first = selections[0].head;
    if (first.line <= 0) return;
    var line = first.line - 1;
    var ch = Math.min(first.ch, state.cm.getLine(line).length);
    selections.unshift({ anchor: { line: line, ch: ch }, head: { line: line, ch: ch } });
    state.cm.setSelections(selections);
    state.cm.focus();
  }

  function cancelModal() {
    if (state.modalCancel) {
      var fn = state.modalCancel;
      state.modalCancel = null;
      fn();
      return;
    }
    closeModal();
  }

  function restoreEditorFocus(force) {
    if (!state.editorVisible || !state.cm || state.previewPath) return;
    if (!$('#modal-root').classList.contains('hidden')) return;
    var active = document.activeElement;
    if (!force && active && active !== document.body && active !== document.documentElement &&
        active.closest && active.closest('input, textarea, select, button, a, [contenteditable="true"]')) {
      return;
    }
    state.cm.focus();
  }

  function closeModal() {
    var root = $('#modal-root');
    if (!root.classList.contains('hidden') && motionAllowed() && state.bootHidden && !state.modalNoAnim) {
      var modal = root.querySelector('.modal');
      if (modal) {
        var rect = modal.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          var ghost = modal.cloneNode(true);
          ghost.classList.add('modal-leaving');
          ghost.setAttribute('aria-hidden', 'true');
          $$('[id]', ghost).forEach(function (node) { node.removeAttribute('id'); });
          $$('button, input, textarea, select, a', ghost).forEach(function (node) { node.tabIndex = -1; });
          ghost.style.position = 'fixed';
          ghost.style.left = rect.left + 'px';
          ghost.style.top = rect.top + 'px';
          ghost.style.width = rect.width + 'px';
          ghost.style.height = rect.height + 'px';
          ghost.style.maxHeight = 'none';
          ghost.style.margin = '0';
          ghost.style.zIndex = '45';
          ghost.style.pointerEvents = 'none';
          ghost.style.transformOrigin = 'center center';
          document.body.appendChild(ghost);
          var anim = ghost.animate([
            { opacity: 1, transform: 'translateY(0) scale(1)' },
            { opacity: 0, transform: 'translateY(4px) scale(.97)' }
          ], { duration: 120, easing: 'ease-in' });
          var remove = function () { if (ghost.parentNode) ghost.parentNode.removeChild(ghost); };
          anim.onfinish = remove;
          anim.oncancel = remove;
          setTimeout(remove, 180);
        }
      }
    }
    root.classList.add('hidden');
    root.classList.remove('modal-no-anim');
    root.innerHTML = '';
    state.modalCancel = null;
    if (state.rightPicker) {
      state.rightPicker = false;
      if (state.activePane === 'right' && !state.secondaryPath) {
        state.activePane = 'left';
        state.cm = state.cm1;
      }
    }
    restoreEditorFocus(false);
  }

  /* ---------- markdown cheat sheet ---------- */

  var MD_HELP = [
    { group: '文本', title: '标题', syntax: '# 一级标题\n## 二级标题\n### 三级标题', note: '# 后面留一个空格；最多 6 级。', insertable: true },
    { group: '文本', title: '强调', syntax: '**加粗**\n*斜体*\n~~删除线~~\n`行内代码`', note: '中文标点前后都能用；行内代码里的反引号不会被解析。', insertable: true },
    { group: '文本', title: '无序 / 有序列表', syntax: '- 第一项\n- 第二项\n  - 缩进子项\n\n1. 第一步\n2. 第二步', note: '行首 -、*、+ 都是无序；数字加点是有序，数字不要求连续。', insertable: true },
    { group: '文本', title: '任务列表', syntax: '- [ ] 待办\n- [x] 已完成', note: '方括号里一个空格是未完成，x 是完成。预览里显示为复选框。', insertable: true },
    { group: '文本', title: '引用', syntax: '> 一段引用\n> 第二行', note: '行首 >；引用里可以继续写列表和代码。', insertable: true },
    { group: '代码', title: 'SQL 代码块（推荐）', syntax: '```sql-gbase\nSELECT o.id, o.pay_time\n  FROM ORD_ORDER o\n WHERE o.pay_time >= :d1;\n```', note: '代码块第一行写语言名。GBase 9.5 用 sql-gbase；Oracle 用 sql-oracle；MySQL 用 sql-mysql；GaussDB 用 sql-gauss。', insertable: true },
    { group: '代码', title: '代码块方言标记', syntax: '```sql-oracle\n-- Oracle\n```\n\n```sql-gbase\n-- GBase 9.5 / MySQL 兼容\n```\n\n```sql-gauss\n-- GaussDB / openGauss\n```', note: '旧的 ```sql oracle 两段写法也兼容；单独 ```sql 跟随状态栏方言（默认 GBase 9.5）。', insertable: true },
    { group: '内容', title: '链接与图片', syntax: '[链接文字](https://example.com)\n![图片说明](../../_assets/2026/02/截图.png)', note: '图片路径相对当前 MD 文件计算；粘贴截图会自动放到 _assets/YYYY/MM。', insertable: true },
    { group: '内容', title: '表格', syntax: '| 字段 | 说明 |\n| --- | --- |\n| pay_time | 支付时间 |\n| amount | 金额 |', note: '第二行是分隔行；单元格里的 | 用 \\| 转义。', insertable: true },
    { group: '图表', title: 'Mermaid 流程图', syntax: '```mermaid\nflowchart LR\n  A[导入] --> B{校验}\n  B -->|通过| C[入库]\n  B -->|失败| D[回退]\n```', note: '代码块语言写 mermaid，预览区会直接画图；节点文字里避免未转义的括号。', insertable: true },
    { group: '图表', title: 'Mermaid 时序图', syntax: '```mermaid\nsequenceDiagram\n  participant U as 用户\n  participant A as Tabularium\n  U->>A: 打开脚本\n  A-->>U: 预览 SQL / 图表\n```', note: '->> 实线箭头，-->> 虚线返回；participant 可以起中文别名。', insertable: true },
    { group: '图表', title: 'Mermaid 状态 / 类图', syntax: '```mermaid\nstateDiagram-v2\n  [*] --> 草稿\n  草稿 --> 完成: 核对\n  完成 --> [*]\n```\n\n```mermaid\nclassDiagram\n  class Order {\n    +string order_id\n    +datetime pay_time\n  }\n  Order --> Payment\n```', note: '状态图用 stateDiagram-v2；类图用 classDiagram。两个图要各放一个 mermaid 代码块。', insertable: true },
    { group: '图表', title: 'Mermaid 甘特 / 饼图', syntax: '```mermaid\ngantt\n  title 对账进度\n  dateFormat YYYY-MM-DD\n  section 准备\n  抽取数据 :a1, 2026-02-01, 2d\n  核对 :after a1, 3d\n```\n\n```mermaid\npie title 问题分布\n  "口径" : 3\n  "数据" : 5\n```', note: '甘特图日期用 dateFormat 指定；饼图数字会自动算比例。每个图单独一个代码块。', insertable: true },
    { group: '文件', title: 'front-matter 规范（推荐）', syntax: '---\ntitle: 2026-02 订单口径核对\ndate: 2026-02-11\ndialect: gbase\ntags: [对账, 订单]\nstatus: draft\nsummary: 确认订单按支付时间统计，排除测试单\ntables: [ORD_ORDER, ORD_PAYMENT]\n---', note: '放在文件最顶部，第一行必须是 ---，再用第二行 --- 结束。title 写人能看懂的标题；date 用 YYYY-MM-DD；dialect 可选 oracle / mysql / gbase / gauss；tags、tables 用英文方括号；status 可选 draft（草稿）、done（完成）、archived（已归档）；summary 一句话说明。只影响当前文档，不会自动改历史文档。', insertable: true, atTop: true },
    { group: '文件', title: 'front-matter 每个字段怎么写', syntax: 'title     文档标题（不写就用文件名）\ndate      日期，YYYY-MM-DD\ndialect   oracle / mysql / gbase / gauss\ntags      标签，[对账, 订单]\nstatus    draft 草稿 / done 完成 / archived 已归档\nsummary   一句话摘要\ntables    涉及的表，[ORD_ORDER, ORD_PAYMENT]', note: '字段名用小写；冒号后留一个空格；值里有冒号、#、引号等特殊字符时，用英文双引号包起来。不是每个字段都必须写，最少建议 title / date / status。', insertable: false },
    { group: '文件', title: 'front-matter 什么时候写 / 会不会改旧文档', syntax: '当前文档没有 front-matter\n→ 顶部提示条「建立 front-matter」\n→ 先预览，再写入当前文档\n\n历史文档不想维护\n→ 不用批量补，保持原样也能搜索、打开和引用\n→ 需要时再点侧栏「补 front-matter」批量处理\n\n写入前自动备份\n→ data/history/frontmatter/时间/', note: '新建 Markdown 默认不强制加 front-matter；旧文档保持原样不会影响使用。批量补只处理你勾选的文件，可先预览再写入，写之前每个文件都会备份到 data/history。', insertable: false },
    { group: '文件', title: '分隔线', syntax: '---', note: '单独一行三个减号；前后留空行更稳。', insertable: true },
    { group: '文件', title: '转义', syntax: '\\# 这不是标题\n\\* 这不是斜体\n\\| 表格里的竖线', note: '想显示 Markdown 符号本身，在前面加反斜杠。', insertable: true },
    { group: '参考', title: '新建项目文件夹', syntax: '侧栏 + 或 ⋯ → 新建项目文件夹\n年份 → 项目名 → 创建\n可选：同时建 MD / 打开资源管理器', note: '默认取当前文件所在年份，也可点已有年份；创建后项目文件夹会自动选中，按 Ctrl+V 或侧栏「粘贴文件」把需求、审批和系统文件放进去。', insertable: false },
    { group: '参考', title: '查找 / 替换', syntax: 'Ctrl+F        打开查找 / 收起替换\nEnter / F3    下一个\nShift+Enter / Shift+F3  上一个\nCtrl+H        查找 + 替换\nAa            区分大小写\n.*            正则模式\n$1 / $2       替换里的捕获组', note: '查找框和替换框同时显示；替换状态下再按 Ctrl+F 可收起替换框。正则可直接替换，例如查找 `(alpha)\\s+(\\d+)`、替换 `$2-$1`；也支持输入 /.../i 形式。', insertable: false },
    { group: '参考', title: '分屏预览 / 同步滚动', syntax: '状态栏「分屏」     源码 / 分屏切换\n状态栏「同步滚动」  开 / 关同步\n编辑区 ↔ 预览       双向按相对位置滚动', note: '默认开启。Mermaid 或图片高度变化时可能有少量偏差，可以点状态栏「同步滚动」关掉，回到只手动滚预览。', insertable: false },
    { group: '参考', title: '应用快捷键', syntax: 'Ctrl+S        保存\nCtrl+P        快速打开\nCtrl+F / Ctrl+H  查找 / 替换\nCtrl+Shift+F  全工作区搜索\nAlt+/         智能联想（语法 / 本地 / 表 / 字段）\nCtrl+Space    同上\nCtrl+Shift+L  选中所有相同词\nCtrl+Tab / Ctrl+Shift+Tab  下一个 / 上一个文档\nAlt+PageDown / Alt+PageUp  备用切文档\nCtrl+Enter / Ctrl+Shift+Enter  下方 / 上方插入行\nAlt+B         收藏夹\nAlt+D         插入 DBLINK\nAlt+R         资料阅读 / 返回脚本（需启用）\nAlt+Q         资料搜索（仅阅读模式）\nAlt+O         展开 / 收起阅读目录（仅阅读模式）\nShift+滚轮    标签横向滚动\nCtrl+D        复制当前行 / 选区\nCtrl+L        删除当前行（或 Ctrl+Shift+K）\nCtrl+Shift+↑/↓ 上移 / 下移当前行\nShift+Alt+←/→/↑/↓ 列选择\nEsc           退出列选择；阅读搜索内关闭搜索\nCtrl+F2       当前行打点 / 取消\nF2 / Shift+F2 下一 / 上一书签\nF1            本速查', note: '编辑器缩进固定 4 个空格：Tab 插入 4 空格，Shift+Tab 退 4 格。双击或选中一个词时，全文相同词会自动高亮；按 Ctrl+Shift+L 再选中全部相同词。Ctrl+Tab 在 Chrome 被浏览器占用时，用 Alt+PageDown / Alt+PageUp。Ctrl+Shift+P 命令面板支持英文关键字（save、find、split editor、next tab 等）。标签页多了以后，把鼠标放在顶部标签栏上直接滚轮 / Shift+滚轮即可横向滚动，两端会出现左右箭头。Alt+/ 打开带输入框的智能联想：语法在最前，本地标识符其次，表名和字段最后；输入 FH 19 可匹配 FHXXXXXXXX19。Ctrl+W 被 Chrome 保留，关标签请用 Alt+W。Ctrl+D 以前是 CodeMirror 默认的删除行，已改成更常用的复制当前行；删除行用 Ctrl+L。点行号（或左侧圆点）可打点，只用于定位，不会执行代码。', insertable: false },
    { group: '参考', title: '资料阅读（Repertorium，可选）', syntax: 'Ctrl+Shift+P → 资料阅读：接入设置（Repertorium）\n选择 runtime.json 和 Repertorium.exe → 测试连接 → 保存并启用\nAlt+R         脚本 ↔ 资料阅读（双方保留现场）\nAlt+Q         全库搜索：正文 + 文件名，按文件归集、组内缩进命中\nCtrl+F        查找当前资料（↑↓ / Enter 跳转，Esc 关闭）\nAlt+O         展开 / 收起固定阅读目录\n工具栏「宽表」 展宽阅读区并固定首列（≥8 列表格自动开启）\n正文行号/表格源行号/右侧缩略图：点击或按住缩略图跳转\nEsc           关闭阅读搜索 / 本文档查找，不退出编辑或阅读\n\n资料内链接 repertorium://document/... 会在应用内跳转；\n外部链接仅点击后打开；图片由 Tabularium 后端代理。', note: 'Repertorium 是可选外部依赖，默认关闭，未启用不会自动启动或自动连接。启用并勾选「自动联动启动」后，使用资料库时若服务未运行，Tabularium 只启动设置中手工选择的 Repertorium.exe，并用 --data-dir 保持同一资料库，重新读取新端口/令牌；可在设置关闭或点资料库工具条「重连」。不自动搜索未知 exe。Alt+Q 搜索正文由 Repertorium 提供，文件名/标题匹配由 Tabularium 补充，文件名命中可直接打开资料。资料正文有块级行号；每张表格首列显示源行号并与 Alt+Q 表格定位对应；右侧缩略图可点击/拖动跳转。多字段宽表：8 列及以上自动展宽阅读区、首列固定、支持按住表格拖动横滑；20 列字段也可用宽表按钮/收起目录/全屏增加宽度。只保存 runtime.json 路径，不保存令牌。资料库和搜索均通过同源 /api/repertorium/... 代理。关闭接入后原编辑器、标签位置、未保存内容和撤销栈不变。', insertable: false }
  ];

  MD_HELP.push({
    group: '数据库',
    title: 'DBLINK 速查（本地可编辑）',
    syntax: '正在读取 data/dblink.md…',
    note: '内网 DBLINK 名称和主机会变，应用不硬编码；点「编辑 DBLINK 速查」修改本机 data/dblink.md。快速插入列表里每行是「名字 | @dblink | 说明」，名字只用于区分，回车只插入 @dblink。',
    insertable: false,
    dblink: true
  });

  function renderHelperToc(items) {
    var toc = $('#help-toc');
    if (!toc) return;
    if (!items.length) {
      toc.innerHTML = '<div class="help-toc-empty">无匹配条目</div>';
      return;
    }
    var html = '';
    var lastGroup = '';
    items.forEach(function (entry) {
      if (entry.item.group !== lastGroup) {
        lastGroup = entry.item.group;
        html += '<div class="help-toc-group">' + esc(lastGroup) + '</div>';
      }
      html += '<button class="help-toc-item" data-target="' + entry.index + '" title="' + esc(entry.item.title) + '">' +
        esc(entry.item.title) + '</button>';
    });
    toc.innerHTML = html;
  }

  function setActiveHelpToc(index) {
    $$('#help-toc .help-toc-item').forEach(function (btn) {
      btn.classList.toggle('active', Number(btn.getAttribute('data-target')) === index);
    });
  }

  function syncHelpToc() {
    var wrap = $('#help-content');
    if (!wrap) return;
    var sections = $$('#help-list .help-section');
    if (!sections.length) return;
    var active = sections[0];
    var edge = wrap.scrollTop + 16;
    sections.forEach(function (section) {
      if (section.offsetTop <= edge) active = section;
    });
    if (wrap.scrollTop + wrap.clientHeight >= wrap.scrollHeight - 4) {
      active = sections[sections.length - 1];
    }
    setActiveHelpToc(Number(active.getAttribute('data-index')));
  }

  function helpSyntaxHtml(item) {
    if (item.dblink && window.marked && window.DOMPurify) {
      var html = marked.parse(item.syntax || '', {
        gfm: true,
        breaks: false,
        mangle: false,
        headerIds: false
      });
      return '<div class="help-markdown markdown-body">' +
        DOMPurify.sanitize(html, { USE_PROFILES: { html: true } }) + '</div>';
    }
    return '<pre>' + esc(item.syntax) + '</pre>';
  }

  function renderMarkdownHelp(query) {
    var listEl = $('#help-list');
    if (!listEl) return;
    var lower = String(query || '').toLowerCase();
    var items = MD_HELP.map(function (item, index) { return { item: item, index: index }; })
      .filter(function (entry) {
        if (!lower) return true;
        return (entry.item.title + ' ' + entry.item.note + ' ' + entry.item.syntax).toLowerCase().indexOf(lower) >= 0;
      });
    renderHelperToc(items);
    var content = $('#help-content');
    if (content) content.scrollTop = 0;
    if (!items.length) {
      listEl.innerHTML = '<div class="help-empty">没有匹配的语法条目。</div>';
      setActiveHelpToc(-1);
      return;
    }
    listEl.innerHTML = items.map(function (entry) {
      var item = entry.item;
      var heading = '<h3>' + esc(item.title) + '</h3>';
      if (item.dblink) {
        heading = '<div class="help-section-head">' + heading +
          '<div class="help-dblink-actions">' +
          '<button class="help-insert" data-dblink-insert="1">快速插入 DBLINK</button>' +
          '<button class="help-edit" data-dblink="1">编辑 DBLINK 速查</button></div></div>';
      }
      return '<div class="help-section" id="help-sec-' + entry.index + '" data-index="' + entry.index + '">' +
        heading +
        helpSyntaxHtml(item) +
        '<p>' + esc(item.note || '') + '</p>' +
        (item.insertable ? '<button class="help-insert" data-help="' + entry.index + '">插入到光标处</button>' : '') +
        '</div>';
    }).join('');
    highlightSqlBlocks(listEl);
    syncHelpToc();
  }

  function insertMarkdownHelp(index) {
    var item = MD_HELP[index];
    if (!item || !state.cm || !state.active) {
      toast('先打开一个 Markdown 文件', 'error');
      return;
    }
    if (item.atTop) {
      var value = state.cm.getValue();
      if (/^\uFEFF?---/.test(value)) {
        toast('文件顶部已经有 front-matter', 'error');
        return;
      }
      state.cm.replaceRange(item.syntax + '\n\n', { line: 0, ch: 0 });
    } else {
      state.cm.replaceSelection(item.syntax + '\n', 'end');
    }
    state.cm.focus();
    closeModal();
    toast('已插入语法示例', 'ok');
  }

  function isMarkdownHelpOpen() {
    return !!document.querySelector('#modal-root .help-modal');
  }

  function toggleMarkdownHelp(query) {
    if (isMarkdownHelpOpen()) {
      cancelModal();
      return;
    }
    openMarkdownHelp(query);
  }

  function dblinkHelpEntry() {
    for (var i = 0; i < MD_HELP.length; i++) {
      if (MD_HELP[i].dblink) return MD_HELP[i];
    }
    return null;
  }

  function loadDblinkText() {
    if (!state.token) return;
    api.get('/api/dblink').then(function (data) {
      state.dblinkLinks = Array.isArray(data.links) ? data.links : [];
      var entry = dblinkHelpEntry();
      if (!entry) return;
      var next = data.text || entry.syntax;
      var changed = next !== entry.syntax;
      entry.syntax = next;
      if (changed && isMarkdownHelpOpen()) {
        renderMarkdownHelp($('#help-filter') ? $('#help-filter').value : '');
      }
    }).catch(function () { /* help remains usable with placeholder */ });
  }

  function insertDblink(link) {
    if (!state.cm || !state.active) {
      toast('先打开一个文件，再把光标放到要插入的位置', 'error');
      return;
    }
    var text = '@' + String(link.dblink || '').replace(/^@/, '');
    if (text === '@') return;
    state.cm.replaceSelection(text, 'end');
    state.cm.focus();
    toast('已插入 ' + text, 'ok');
  }

  function openDblinkInsertPalette() {
    if (closeModalIfTitle('插入 DBLINK')) return;
    if (state.dblinkOpening) return;
    state.dblinkOpening = true;
    var show = function (links) {
      state.dblinkOpening = false;
      if (!links || !links.length) {
        toast('data/dblink.md 的「快速插入列表」还没有条目', 'error');
        return;
      }
      openActionPalette('插入 DBLINK', '搜索名字或 @dblink…', links.map(function (link) {
        return {
          label: '【' + link.name + '】',
          hint: '@' + link.dblink + (link.note ? ' · ' + link.note : ''),
          run: function () { insertDblink(link); }
        };
      }));
    };
    // Re-read on every open so a manual edit to data/dblink.md is visible
    // without restarting the app.
    api.get('/api/dblink').then(function (data) {
      state.dblinkLinks = Array.isArray(data.links) ? data.links : [];
      show(state.dblinkLinks);
    }).catch(function (err) {
      if (state.dblinkLinks && state.dblinkLinks.length) {
        show(state.dblinkLinks);
      } else {
        state.dblinkOpening = false;
        toast(err.message, 'error');
      }
    });
  }

  function openDblinkEditor() {
    var entry = dblinkHelpEntry();
    var text = entry ? entry.syntax : '';
    var root = $('#modal-root');
    root.classList.remove('hidden');
    root.innerHTML = '<div class="modal wide dblink-modal" role="dialog" aria-modal="true" aria-label="编辑 DBLINK 速查">' +
      '<div class="modal-head"><div><div class="modal-title">编辑 DBLINK 速查</div>' +
      '<div class="modal-sub">只修改本机 data/dblink.md；不会写死链接，也不会上传。</div></div>' +
      '<button class="modal-close" id="dblink-close" title="关闭">' + icon('close') + '</button></div>' +
      '<div class="modal-body"><textarea id="dblink-editor" class="text-input dblink-editor" spellcheck="false" placeholder="在这里写当前内网的 DBLINK 名称、主机和备注…">' + esc(text) + '</textarea></div>' +
      '<div class="modal-foot"><span class="dblink-path">保存位置：data/dblink.md</span>' +
      '<span class="modal-foot-gap"></span><button class="ghost-btn" id="dblink-cancel">取消</button>' +
      '<button class="primary-btn" id="dblink-save">保存</button></div></div>';
    var editor = $('#dblink-editor');
    var close = function (reopen) {
      state.modalCancel = null;
      if (reopen) state.modalNoAnim = true;
      closeModal();
      if (reopen) setTimeout(function () { openMarkdownHelp('dblink'); }, 0);
    };
    var save = function () {
      var button = $('#dblink-save');
      if (button) { button.disabled = true; button.textContent = '保存中…'; }
      api.put('/api/dblink', { text: editor.value }).then(function (data) {
        if (entry) entry.syntax = data.text || editor.value;
        state.dblinkLinks = Array.isArray(data.links) ? data.links : state.dblinkLinks;
        close(true);
        toast('DBLINK 速查已保存', 'ok');
      }).catch(function (err) {
        toast(err.message, 'error');
        if (button) { button.disabled = false; button.textContent = '保存'; }
      });
    };
    state.modalCancel = function () { close(true); };
    $('#dblink-close').addEventListener('click', function () { close(true); });
    $('#dblink-cancel').addEventListener('click', function () { close(true); });
    $('#dblink-save').addEventListener('click', save);
    editor.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); save(); }
    });
    editor.focus();
    editor.setSelectionRange(editor.value.length, editor.value.length);
  }

  function openMarkdownHelp(query) {
    if (!$('#modal-root').classList.contains('hidden')) cancelModal();
    var initial = typeof query === 'string' ? query : '';
    var root = $('#modal-root');
    var noAnim = !!state.modalNoAnim;
    state.modalNoAnim = false;
    root.classList.remove('hidden');
    if (noAnim) root.classList.add('modal-no-anim');
    root.innerHTML = '<div class="modal help-modal" role="dialog" aria-modal="true" aria-label="Markdown 与 Mermaid 语法速查">' +
      '<div class="modal-head"><div class="modal-title">Markdown / Mermaid 语法速查</div>' +
      '<button class="modal-close" id="help-close" title="关闭">' + icon('close') + '</button></div>' +
      '<div class="modal-body">' +
      '<div class="help-filter-wrap">' + icon('search') +
      '<input id="help-filter" class="help-filter" placeholder="筛选：表格 / 代码块 / 链接 / mermaid / front-matter…" autocomplete="off" spellcheck="false">' +
      '<span class="help-hint">F1 关闭 · Esc</span></div>' +
      '<div class="help-layout">' +
      '<aside class="help-toc-wrap"><div class="help-toc-title">目录</div><nav id="help-toc" class="help-toc" aria-label="语法目录"></nav></aside>' +
      '<div id="help-content" class="help-content"><div id="help-list"></div></div>' +
      '</div></div>' +
      '<div class="modal-foot"><button class="ghost-btn" id="help-done">关闭</button></div></div>';
    renderMarkdownHelp(initial);
    loadDblinkText();
    var filter = $('#help-filter');
    filter.value = initial;
    filter.focus();
    var filterTimer = null;
    filter.addEventListener('input', function () {
      clearTimeout(filterTimer);
      filterTimer = setTimeout(function () { renderMarkdownHelp(filter.value); }, 45);
    });
    if (noAnim) setTimeout(function () { root.classList.remove('modal-no-anim'); }, 30);
    var closeHelp = function () {
      state.modalCancel = null;
      closeModal();
      if (state.cm && state.active && state.editorVisible) {
        state.cm.focus();
        setTimeout(function () {
          if (state.cm) state.cm.refresh();
        }, 0);
      }
    };
    $('#help-close').addEventListener('click', closeHelp);
    $('#help-done').addEventListener('click', closeHelp);
    var content = $('#help-content');
    var tocTick = false;
    content.addEventListener('scroll', function () {
      if (tocTick) return;
      tocTick = true;
      requestAnimationFrame(function () { tocTick = false; syncHelpToc(); });
    });
    $('#help-toc').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-target]');
      if (!btn) return;
      var index = Number(btn.getAttribute('data-target'));
      var section = document.getElementById('help-sec-' + index);
      if (!section) return;
      content.scrollTop = Math.max(0, section.offsetTop - 8);
      setActiveHelpToc(index);
    });
    $('#help-list').addEventListener('click', function (ev) {
      if (ev.target.closest('[data-dblink-insert]')) {
        openDblinkInsertPalette();
        return;
      }
      if (ev.target.closest('[data-dblink]')) {
        openDblinkEditor();
        return;
      }
      var btn = ev.target.closest('[data-help]');
      if (btn) insertMarkdownHelp(Number(btn.getAttribute('data-help')));
    });
    state.modalCancel = closeHelp;
  }

  /* ---------- weekly review ---------- */

  function weeklyEventLabel(kind) {
    return {
      open: '打开', save: '保存', archive: '归档', delete: '删除',
      rename: '重命名', import: '导入', search: '搜索', complete: '完成', task: '任务'
    }[kind] || kind;
  }

  function renderWeekly(data) {
    state.weeklyData = data;
    state.weeklyOffset = Number(data.offset || 0);
    var label = $('#weekly-label');
    var range = $('#weekly-range');
    if (!label) return;
    label.textContent = data.label || '';
    range.textContent = (data.range || '') + (data.is_current ? ' · 本周' : '');
    $('#weekly-next').disabled = !!data.is_current;
    var stats = data.stats || {};
    $('#weekly-stats').innerHTML =
      '<div class="weekly-stat"><strong>' + (stats.saves || 0) + '</strong><span>保存</span></div>' +
      '<div class="weekly-stat"><strong>' + (stats.files || 0) + '</strong><span>文件</span></div>' +
      '<div class="weekly-stat"><strong>+' + (stats.added || 0) + ' / -' + (stats.removed || 0) + '</strong><span>行数</span></div>' +
      '<div class="weekly-stat"><strong>' + (stats.archives || 0) + ' / ' + (stats.imports || 0) + '</strong><span>归档 / 导入</span></div>' +
      '<div class="weekly-stat"><strong>' + (stats.tasks || 0) + ' / ' + (stats.searches || 0) + ' / ' + (stats.completes || 0) + '</strong><span>任务 / 搜索 / 完成</span></div>' +
      '<div class="weekly-stat"><strong>' + (stats.minutes || 0) + 'm</strong><span>编辑时长</span></div>';

    var days = data.days || [];
    var maxDay = 1;
    days.forEach(function (day) { maxDay = Math.max(maxDay, day.saves || 0); });
    $('#weekly-days').innerHTML = days.map(function (day) {
      var height = day.saves ? Math.max(4, Math.round((day.saves / maxDay) * 42)) : 2;
      return '<div class="weekly-day" title="' + esc(day.date + ' · 保存 ' + day.saves + ' 次') + '">' +
        '<div class="weekly-day-track"><div class="weekly-day-fill' + (day.saves ? '' : ' zero') + '" style="height:' + height + 'px"></div></div>' +
        '<span>' + esc(day.weekday) + '</span><b>' + (day.saves || 0) + '</b></div>';
    }).join('');

    var files = data.files || [];
    $('#weekly-files').innerHTML = files.length ? files.map(function (item) {
      var meta = item.saves ? ('保存 ' + item.saves + ' 次 · +' + item.added + '/-' + item.removed) : '归档 / 导入';
      return '<div class="weekly-file"><span class="weekly-file-path" title="' + esc(item.path) + '">' + esc(item.path) + '</span>' +
        '<span class="weekly-file-meta">' + esc(meta) + '</span></div>';
    }).join('') : '<div class="weekly-empty">本周没有动过的文件。</div>';

    var tags = data.top_tags || [];
    var tables = data.top_tables || [];
    var searches = data.top_searches || [];
    $('#weekly-tops').innerHTML = (tags.length || tables.length || searches.length) ?
      tags.map(function (item) {
        return '<span class="weekly-top-chip tag">#' + esc(item.name) + ' <b>' + item.count + '</b></span>';
      }).join('') +
      tables.map(function (item) {
        return '<span class="weekly-top-chip table">' + esc(item.name) + ' <b>' + item.count + '</b></span>';
      }).join('') +
      searches.map(function (item) {
        return '<span class="weekly-top-chip search">搜 ' + esc(item.name) + ' <b>' + item.count + '</b></span>';
      }).join('') : '<div class="weekly-empty">有 front-matter 标签、SQL 表名或搜索后显示。</div>';

    var events = data.events || [];
    $('#weekly-events').innerHTML = events.length ? events.slice(0, 12).map(function (event) {
      var path = event.path || event.detail || '';
      return '<div class="weekly-event"><span class="weekly-event-kind">' + esc(weeklyEventLabel(event.kind)) + '</span>' +
        '<span class="weekly-event-path" title="' + esc(path) + '">' + esc(path) + '</span>' +
        '<span class="weekly-event-time">' + esc(String(event.ts || '').slice(5, 16)) + '</span></div>';
    }).join('') : '<div class="weekly-empty">本周还没有记录。</div>';

    $('#weekly-report').value = data.markdown || '';
  }

  function loadWeekly(offset) {
    if (!state.workspace) return;
    state.weeklyOffset = offset;
    state.weeklyLoading = true;
    var seq = ++state.weeklySeq;
    var label = $('#weekly-label');
    if (label) {
      label.textContent = '读取中…';
      $('#weekly-range').textContent = '';
    }
    api.get('/api/weekly?offset=' + offset).then(function (data) {
      state.weeklyLoading = false;
      if (seq !== state.weeklySeq || !$('#weekly-label')) return;
      renderWeekly(data);
    }).catch(function (err) {
      state.weeklyLoading = false;
      if (seq !== state.weeklySeq) return;
      var report = $('#weekly-report');
      if (report) report.value = '读取失败：' + err.message;
      if (label) label.textContent = '本周';
    });
  }

  function downloadWeeklyCsv() {
    if (!state.workspace) return;
    fetch('/api/weekly/export?offset=' + state.weeklyOffset, {
      headers: { 'X-Token': state.token }
    }).then(function (resp) {
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      return resp.blob();
    }).then(function (blob) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (state.weeklyData && state.weeklyData.report_id ? state.weeklyData.report_id : 'week') + '.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    }).catch(function (err) { toast('导出 CSV 失败：' + err.message, 'error'); });
  }

  function htmlDocument(title, subtitle, body) {
    return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + esc(title) + '</title><style>' +
      ':root{color-scheme:light}body{margin:0;background:#faf8f5;color:#2c2a27;font:15px/1.8 "Microsoft YaHei UI","Segoe UI",sans-serif}' +
      'main{max-width:820px;margin:0 auto;padding:54px 34px 80px}h1{font-size:26px;margin:0 0 6px}' +
      '.sub{color:#8c857b;font-size:12px;margin-bottom:28px}h2{font-size:18px;margin:30px 0 10px;padding-bottom:6px;border-bottom:1px solid #ece7df}' +
      'p{margin:8px 0}code{background:#f1ece4;padding:1px 4px;border-radius:4px;font-family:Consolas,monospace;font-size:.92em}' +
      'pre{background:#f5f2ec;border:1px solid #ece7df;border-radius:8px;padding:12px;overflow:auto}pre code{background:none;padding:0}' +
      'table{border-collapse:collapse;width:100%;margin:12px 0}th,td{border:1px solid #ece7df;padding:6px 8px;text-align:left}th{background:#f5f2ec}' +
      'blockquote{border-left:3px solid #c4763c;margin:12px 0;padding:2px 14px;color:#6f6b63;background:#fdfbf8}' +
      'ul,ol{padding-left:22px}hr{border:0;border-top:1px solid #ece7df;margin:24px 0}' +
      '.seal{display:inline-block;border:1px solid #c4763c;color:#a95d2a;border-radius:8px;padding:8px 12px;margin:16px 0;font-family:KaiTi,serif}' +
      '.footer{margin-top:44px;padding-top:14px;border-top:1px dashed #ded7cc;color:#b3aa9e;font-size:11px}' +
      '@media print{body{background:#fff}main{padding:20px}.footer{page-break-inside:avoid}}' +
      '</style></head><body><main><h1>' + esc(title) + '</h1><div class="sub">' + esc(subtitle) + '</div>' +
      body + '<div class="footer">Tabularium · 本地生成</div></main></body></html>';
  }

  function downloadHtmlFile(name, html) {
    var blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function downloadWeeklyHtml() {
    if (!state.weeklyData) return;
    var md = $('#weekly-report').value;
    var body = window.marked ? marked.parse(md) : '<pre>' + esc(md) + '</pre>';
    if (window.DOMPurify) body = DOMPurify.sanitize(body);
    var title = (state.weeklyData.label || '本周汇总') + ' · 周报';
    var subtitle = (state.weeklyData.range || '') + ' · ' + (state.weeklyData.report_id || '');
    downloadHtmlFile((state.weeklyData.report_id || 'week') + '.html', htmlDocument(title, subtitle, body));
    toast('已导出周报 HTML', 'ok');
  }

  function downloadProjectHtml() {
    var project = state.project;
    if (!project) { toast('当前文件不在项目卷宗里', 'error'); return; }
    var checks = (project.checks || []).map(function (item) {
      return '<h2>' + esc(item.label || '') + '</h2><p>' +
        (item.ok ? '已完成' : '未完成') + (item.detail ? ' · ' + esc(item.detail) : '') + '</p>';
    }).join('');
    var body = '<p><strong>项目：</strong>' + esc(project.path || project.name) + '</p>' +
      '<p><strong>进度：</strong>' + esc(project.count) + '/' + esc(project.total) + '</p>' +
      (project.closed_at ? '<div class="seal">已结卷 · ' + esc(project.closed_at) + '</div>' : '') + checks;
    downloadHtmlFile((project.name || 'project') + '-卷宗.html',
      htmlDocument((project.name || '项目') + ' · 项目卷宗', 'Tabularium 本地项目卷宗', body));
    toast('已导出项目卷宗 HTML', 'ok');
  }

  function openWeekly() {
    if (!state.workspace) { toast('先选择工作区', 'error'); return; }
    if (!$('#modal-root').classList.contains('hidden')) cancelModal();
    var root = $('#modal-root');
    root.classList.remove('hidden');
    root.innerHTML = '<div class="modal weekly-modal" role="dialog" aria-modal="true" aria-label="本周">' +
      '<div class="modal-head"><div><div class="modal-title">本周</div>' +
      '<div class="weekly-sub">只追加的编辑留痕 · 自动汇总</div></div>' +
      '<button class="modal-close" id="weekly-close" title="关闭">' + icon('close') + '</button></div>' +
      '<div class="modal-body weekly-body">' +
      '<div class="weekly-nav"><button id="weekly-prev" class="icon-btn" title="上一周">' + icon('chevron') + '</button>' +
      '<div class="weekly-nav-mid"><div id="weekly-label" class="weekly-label">读取中…</div><div id="weekly-range" class="weekly-range"></div></div>' +
      '<button id="weekly-next" class="icon-btn" title="下一周">' + icon('chevron') + '</button></div>' +
      '<div class="weekly-content">' +
      '<div id="weekly-stats" class="weekly-stats"></div>' +
      '<div id="weekly-days" class="weekly-days"></div>' +
      '<div class="weekly-note-row"><input id="weekly-note-input" class="weekly-note-input" placeholder="给本周记一句…" autocomplete="off" spellcheck="false">' +
      '<button id="weekly-note-add" class="ghost-btn small-btn">记下</button></div>' +
      '<div class="weekly-columns">' +
      '<div class="weekly-left"><div class="weekly-section-head">动过的文件</div><div id="weekly-files" class="weekly-list"></div>' +
      '<div class="weekly-section-head">Top 标签 / 表</div><div id="weekly-tops" class="weekly-tops"></div>' +
      '<div class="weekly-section-head">最近记录</div><div id="weekly-events" class="weekly-list weekly-events"></div></div>' +
      '<div class="weekly-right"><div class="weekly-section-head"><span>本周汇总</span>' +
      '<span class="weekly-actions"><button id="weekly-copy" class="ghost-btn small-btn">复制</button>' +
      '<button id="weekly-csv" class="ghost-btn small-btn">CSV</button>' +
      '<button id="weekly-html" class="ghost-btn small-btn">HTML</button>' +
      '<button id="weekly-save" class="ghost-btn small-btn">保存</button></span></div>' +
      '<textarea id="weekly-report" class="weekly-report" spellcheck="false"></textarea></div>' +
      '</div></div></div>' +
      '<div class="modal-foot"><button class="ghost-btn" id="weekly-done">关闭</button></div></div>';
    $('#weekly-close').addEventListener('click', closeModal);
    $('#weekly-done').addEventListener('click', closeModal);
    $('#weekly-prev').addEventListener('click', function () { loadWeekly(state.weeklyOffset - 1); });
    $('#weekly-next').addEventListener('click', function () {
      if (state.weeklyOffset < 0) loadWeekly(state.weeklyOffset + 1);
    });
    $('#weekly-copy').addEventListener('click', function () {
      var text = $('#weekly-report').value;
      if (text.trim()) copyText(text);
    });
    $('#weekly-csv').addEventListener('click', downloadWeeklyCsv);
    $('#weekly-html').addEventListener('click', downloadWeeklyHtml);
    $('#weekly-note-add').addEventListener('click', function () {
      var input = $('#weekly-note-input');
      var text = input.value.trim();
      if (!text) { input.focus(); return; }
      api.post('/api/weekly/note', { text: text }).then(function () {
        input.value = '';
        toast('已记下本周备注', 'ok');
        loadWeekly(state.weeklyOffset);
      }).catch(function (err) { toast(err.message, 'error'); });
    });
    $('#weekly-note-input').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); $('#weekly-note-add').click(); }
    });
    $('#weekly-save').addEventListener('click', function () {
      if (!state.weeklyData) return;
      api.post('/api/weekly/save', {
        report_id: state.weeklyData.report_id,
        markdown: $('#weekly-report').value
      }).then(function (data) {
        toast('已保存 ' + data.name + ' 到 data/reports/', 'ok');
      }).catch(function (err) { toast(err.message, 'error'); });
    });
    state.modalCancel = function () { state.modalCancel = null; closeModal(); };
    loadWeekly(0);
  }

  /* ---------- tasks / vss ---------- */

  function taskStateLabel(state) {
    return {
      preparing: '准备中', backing_up: '备份中', running: '运行中',
      success: '成功', failed: '失败', stopped: '已停止',
      timeout: '超时', error: '失败'
    }[state] || state || '未运行';
  }

  function taskActive(run) {
    return !!run && ['preparing', 'backing_up', 'running'].indexOf(run.state) >= 0;
  }

  function taskById(id) {
    return (state.taskList || []).find(function (task) { return task.id === id; }) || null;
  }

  function renderTaskList() {
    var list = $('#task-list');
    if (!list) return;
    var active = taskActive(state.taskRun);
    if (!state.taskList.length) {
      list.innerHTML = '<div class="task-empty">没有可运行任务。<br>把 VSCode 的 <code>.vscode/tasks.json</code> 放进工作区后点「刷新任务」，或直接「新建 VSS 预设」。</div>';
      $('#task-run').disabled = true;
      $('#task-stop').disabled = !active;
      return;
    }
    if (!taskById(state.taskSelected)) state.taskSelected = state.taskList[0].id;
    list.innerHTML = state.taskList.map(function (task) {
      var selected = task.id === state.taskSelected ? ' selected' : '';
      var source = task.source === 'preset' ? '预设' : 'tasks';
      return '<div class="task-row' + selected + '" data-task="' + esc(task.id) + '" role="button" tabindex="0">' +
        '<div class="task-row-top"><span class="task-label">' + esc(task.label) + '</span>' +
        '<span class="task-kind">' + esc(source) + ' · ' + esc(task.type) + ' · ' + esc(task.encoding) + '</span></div>' +
        '<div class="task-command" title="' + esc(task.command) + '">' + esc(task.command) + '</div>' +
        (task.backup_target ? '<div class="task-backup" title="' + esc(task.backup_target) + '">先备份：' + esc(task.backup_target) + '</div>' : '') +
        (task.preset_id ? '<button class="task-edit" data-preset="' + esc(task.preset_id) + '" title="编辑预设">编辑</button>' : '') +
        '</div>';
    }).join('');
    $('#task-run').disabled = active || !state.taskSelected;
    $('#task-stop').disabled = !active;
    if (!state.taskRunId && $('#task-status')) {
      $('#task-status').textContent = (taskById(state.taskSelected) || {}).label || '选择一个任务';
      $('#task-exit').textContent = '';
    }
  }

  function renderTaskRun(run) {
    state.taskRun = run;
    var status = $('#task-status');
    if (!status) return;
    var text = (run.label || '任务') + ' · ' + taskStateLabel(run.state);
    if (run.ended) text += ' · ' + (run.duration || 0) + 's';
    status.textContent = text;
    var extras = [];
    if (run.exit !== null && run.exit !== undefined) extras.push('退出码 ' + run.exit);
    if (run.changes) extras.push('新增 ' + run.changes.added + ' / 更新 ' + run.changes.updated + ' / 删除 ' + run.changes.deleted);
    if (run.backup_mode === 'copy') extras.push('已备份');
    if (run.backup_mode === 'manifest') extras.push('仅清单');
    if (run.rolled_back) extras.push('已回滚');
    if ((run.restored_files || []).length) extras.push('已单独恢复 ' + run.restored_files.length + ' 个');
    if (run.timed_out) extras.push('超时停止');
    if (run.error) extras.push(run.error);
    $('#task-exit').textContent = extras.join(' · ');
    var log = $('#task-log');
    var lines = run.lines || [];
    var near = log.scrollTop + log.clientHeight >= log.scrollHeight - 32;
    var previous = log.scrollTop;
    log.innerHTML = lines.length ? lines.map(function (line) {
      return '<div class="task-line ' + esc(line.stream) + '"><span class="task-ts">' + esc(line.ts) + '</span>' +
        '<span class="task-text">' + esc(line.text) + '</span></div>';
    }).join('') : '<div class="task-line info"><span class="task-text">没有输出。</span></div>';
    if (near) log.scrollTop = log.scrollHeight;
    else log.scrollTop = previous;
    var running = taskActive(run);
    $('#task-run').disabled = running || !state.taskSelected;
    $('#task-stop').disabled = !running;
    var changes = run.changes || {};
    var totalChanges = (changes.added || 0) + (changes.updated || 0) + (changes.deleted || 0);
    var hasBackup = !!run.backup_path && run.backup_mode === 'copy' && !running;
    var changesButton = $('#task-changes-btn');
    if (changesButton) {
      if (changesButton.getAttribute('data-run') !== run.id) {
        changesButton.setAttribute('data-run', run.id);
        clearTimeout(state.taskRestoreTimer);
        var panel = $('#task-changes');
        if (panel) panel.classList.add('hidden');
        var panelList = $('#task-changes-list');
        if (panelList) panelList.innerHTML = '';
      }
      var canShowChanges = hasBackup && totalChanges > 0 && !run.rolled_back;
      changesButton.classList.toggle('hidden', !canShowChanges);
      changesButton.disabled = !canShowChanges;
      changesButton.textContent = '变更 ' + totalChanges;
      if (!canShowChanges) {
        var stalePanel = $('#task-changes');
        if (stalePanel) stalePanel.classList.add('hidden');
      }
    }
    var rollback = $('#task-rollback');
    if (rollback) {
      if (rollback.getAttribute('data-run') !== run.id) {
        rollback.setAttribute('data-run', run.id);
        rollback.removeAttribute('data-armed');
        clearTimeout(state.taskRollbackTimer);
      }
      rollback.classList.toggle('hidden', !hasBackup);
      rollback.disabled = !hasBackup || !!run.rolled_back;
      rollback.textContent = run.rolled_back ? '已回滚' : (rollback.getAttribute('data-armed') === '1' ? '确认回滚' : '回滚');
    }
  }

  function pollTaskRun() {
    clearTimeout(state.taskPollTimer);
    if (!state.taskRunId) return;
    api.get('/api/tasks/status?id=' + encodeURIComponent(state.taskRunId)).then(function (data) {
      if (!$('#task-log')) return;
      renderTaskRun(data.run);
      if (taskActive(data.run)) {
        state.taskPollTimer = setTimeout(pollTaskRun, 600);
      } else {
        loadBackupInfo();
      }
    }).catch(function (err) {
      if ($('#task-status')) $('#task-status').textContent = '读取状态失败：' + err.message;
    });
  }

  function runSelectedTask() {
    if (!state.taskSelected) return;
    var tab = activeTab();
    var selected = state.cm ? state.cm.getSelection() : '';
    var user = $('#task-user') ? $('#task-user').value.trim() : '';
    var password = $('#task-pass') ? $('#task-pass').value : '';
    state.taskRun = null;
    state.taskRunId = '';
    clearTimeout(state.taskRollbackTimer);
    clearTimeout(state.taskRestoreTimer);
    var changesPanel = $('#task-changes');
    if (changesPanel) changesPanel.classList.add('hidden');
    var changesList = $('#task-changes-list');
    if (changesList) changesList.innerHTML = '';
    var rollback = $('#task-rollback');
    if (rollback) {
      rollback.removeAttribute('data-armed');
      rollback.textContent = '回滚';
    }
    var changesButton = $('#task-changes-btn');
    if (changesButton) {
      changesButton.removeAttribute('data-run');
      changesButton.classList.add('hidden');
      changesButton.disabled = true;
    }
    $('#task-run').disabled = true;
    $('#task-status').textContent = '启动中…';
    $('#task-exit').textContent = '';
    api.post('/api/tasks/run', {
      id: state.taskSelected,
      username: user,
      password: password,
      file: tab ? tab.path : '',
      selectedText: selected
    }).then(function (data) {
      state.taskRunId = data.run.id;
      renderTaskRun(data.run);
      pollTaskRun();
    }).catch(function (err) {
      $('#task-status').textContent = '启动失败';
      $('#task-exit').textContent = err.message;
      $('#task-run').disabled = false;
      toast(err.message, 'error');
    });
  }

  function stopTaskRun() {
    if (!state.taskRunId) return;
    api.post('/api/tasks/stop', { id: state.taskRunId }).then(function (data) {
      renderTaskRun(data.run);
      setTimeout(pollTaskRun, 300);
    }).catch(function (err) { toast(err.message, 'error'); });
  }

  function rollbackTaskRun() {
    var button = $('#task-rollback');
    if (!button || !state.taskRunId) return;
    if (button.getAttribute('data-armed') !== '1') {
      button.setAttribute('data-armed', '1');
      button.textContent = '确认回滚';
      clearTimeout(state.taskRollbackTimer);
      state.taskRollbackTimer = setTimeout(function () {
        if (button) {
          button.removeAttribute('data-armed');
          if (!button.disabled) button.textContent = '回滚';
        }
      }, 3200);
      return;
    }
    clearTimeout(state.taskRollbackTimer);
    button.removeAttribute('data-armed');
    button.disabled = true;
    button.textContent = '回滚中…';
    api.post('/api/tasks/rollback', { id: state.taskRunId }).then(function (data) {
      renderTaskRun(data.run);
      toast('已回滚到运行前快照', 'ok');
    }).catch(function (err) {
      button.disabled = false;
      button.textContent = '回滚';
      toast(err.message, 'error');
    });
  }

  function renderTaskChanges(data) {
    var panel = $('#task-changes');
    var list = $('#task-changes-list');
    if (!panel || !list) return;
    var counts = data.counts || {};
    var totalChanges = (counts.added || 0) + (counts.updated || 0) + (counts.deleted || 0);
    var changesButton = $('#task-changes-btn');
    if (changesButton) {
      changesButton.textContent = '变更 ' + totalChanges;
      if (!totalChanges) {
        changesButton.classList.add('hidden');
        panel.classList.add('hidden');
        return;
      }
    }
    $('#task-changes-title').textContent = '变更文件 · 新增 ' + (counts.added || 0) +
      ' / 更新 ' + (counts.updated || 0) + ' / 删除 ' + (counts.deleted || 0);
    var statusLabels = { added: '新增', updated: '更新', deleted: '删除' };
    var rows = (data.files || []).map(function (item) {
      var label = statusLabels[item.status] || item.status;
      var action = '';
      if (item.restorable) {
        action = '<button type="button" class="task-restore" data-path="' + esc(item.path) + '">恢复</button>';
      } else if (item.status === 'added') {
        action = '<span class="task-change-note">新增项不可单文件恢复</span>';
      } else {
        action = '<span class="task-change-note">快照缺失</span>';
      }
      return '<div class="task-change-row">' +
        '<span class="task-change-badge ' + esc(item.status) + '">' + esc(label) + '</span>' +
        '<span class="task-change-path" title="' + esc(item.path) + '">' + esc(item.path) + '</span>' +
        action + '</div>';
    }).join('');
    if (!rows) rows = '<div class="task-change-empty">没有可恢复的差异。</div>';
    if (data.truncated) rows += '<div class="task-change-empty">文件太多，只列出前 2000 个。</div>';
    list.innerHTML = rows;
    panel.setAttribute('data-run', data.id || '');
    panel.classList.remove('hidden');
  }

  function loadTaskChanges() {
    if (!state.taskRunId) return;
    api.get('/api/tasks/changes?id=' + encodeURIComponent(state.taskRunId)).then(function (data) {
      if (data.id !== state.taskRunId) return;
      renderTaskChanges(data);
    }).catch(function (err) {
      toast(err.message, 'error');
    });
  }

  function restoreTaskFile(path, button) {
    if (!state.taskRunId || !button) return;
    if (button.getAttribute('data-armed') !== '1') {
      $$('#task-changes-list .task-restore[data-armed="1"]').forEach(function (other) {
        other.removeAttribute('data-armed');
        if (!other.disabled) other.textContent = '恢复';
      });
      clearTimeout(state.taskRestoreTimer);
      button.setAttribute('data-armed', '1');
      button.textContent = '确认恢复';
      state.taskRestoreTimer = setTimeout(function () {
        button.removeAttribute('data-armed');
        if (!button.disabled) button.textContent = '恢复';
      }, 3200);
      return;
    }
    clearTimeout(state.taskRestoreTimer);
    button.removeAttribute('data-armed');
    button.disabled = true;
    button.textContent = '恢复中…';
    api.post('/api/tasks/restore', { id: state.taskRunId, path: path }).then(function (data) {
      renderTaskRun(data.run);
      toast('已恢复 ' + baseName(path), 'ok');
      loadTaskChanges();
    }).catch(function (err) {
      button.disabled = false;
      button.textContent = '恢复';
      toast(err.message, 'error');
    });
  }

  function formatBytes(bytes) {
    bytes = Number(bytes) || 0;
    if (bytes >= 1024 * 1024 * 1024) return (bytes / 1024 / 1024 / 1024).toFixed(1) + ' GB';
    if (bytes >= 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
    if (bytes >= 1024) return Math.round(bytes / 1024) + ' KB';
    return bytes + ' B';
  }

  function renderBackupInfo(data) {
    var info = $('#task-backup-info');
    var button = $('#task-backup-clean');
    if (!info || !button) return;
    var count = Number(data.count) || 0;
    var keep = Number(data.keep) || 10;
    var keepInput = $('#task-backup-keep');
    if (keepInput) keepInput.value = keep;
    info.textContent = count
      ? ('快照 ' + count + ' 份 · ' + formatBytes(data.total_bytes || 0))
      : '还没有运行快照';
    info.title = (data.backups || []).slice(0, 3).map(function (item) {
      return (item.created || '') + ' ' + formatBytes(item.bytes || 0);
    }).join('\n');
    button.disabled = count <= keep;
    button.textContent = '清理旧备份';
    button.removeAttribute('data-armed');
  }

  function loadBackupInfo() {
    if (!$('#task-backup-info')) return;
    api.get('/api/tasks/backups').then(function (data) {
      renderBackupInfo(data);
    }).catch(function () {
      var info = $('#task-backup-info');
      if (info) info.textContent = '备份统计读取失败';
    });
  }

  function cleanOldBackups() {
    var button = $('#task-backup-clean');
    if (!button || button.disabled) return;
    var keepInput = $('#task-backup-keep');
    var keep = keepInput ? Number(keepInput.value) : 10;
    keep = Math.max(1, Math.min(100, Math.round(keep) || 10));
    if (button.getAttribute('data-armed') !== '1') {
      button.setAttribute('data-armed', '1');
      button.textContent = '确认清理（保留 ' + keep + ' 份）';
      clearTimeout(state.taskBackupTimer);
      state.taskBackupTimer = setTimeout(function () {
        if (button) {
          button.removeAttribute('data-armed');
          button.textContent = '清理旧备份';
        }
      }, 3200);
      return;
    }
    clearTimeout(state.taskBackupTimer);
    button.removeAttribute('data-armed');
    button.disabled = true;
    button.textContent = '清理中…';
    api.post('/api/tasks/backups/clean', { keep: keep }).then(function (data) {
      renderBackupInfo(data);
      var removed = (data.removed || []).length;
      toast('已清理 ' + removed + ' 份快照，释放 ' + formatBytes(data.freed_bytes || 0), 'ok');
    }).catch(function (err) {
      button.disabled = false;
      button.textContent = '清理旧备份';
      toast(err.message, 'error');
    });
  }

  function loadTasks() {
    api.get('/api/tasks').then(function (data) {
      if (!$('#task-list')) return;
      state.taskList = data.tasks || [];
      var source = '.vscode/tasks.json';
      if (!data.exists) source += '（未找到）';
      if (data.error) source += ' · ' + data.error;
      $('#task-source').textContent = source;
      $('#task-source').title = data.path || '';
      renderTaskList();
      if (data.current) {
        state.taskRunId = data.current.id;
        renderTaskRun(data.current);
      }
      if (state.taskRunId) pollTaskRun();
    }).catch(function (err) {
      if ($('#task-source')) $('#task-source').textContent = '读取任务失败：' + err.message;
    });
  }

  function loadVssInfo() {
    api.get('/api/vss/ss').then(function (data) {
      state.vssInfo = data;
      var hint = $('#task-ss-hint');
      if (!hint) return;
      hint.textContent = data.path ? ('ss.exe：' + data.path) : '未找到 ss.exe；预设里留空会走 PATH';
      hint.title = data.path || '';
    }).catch(function () { /* optional hint */ });
  }

  function loadCredStatus() {
    api.get('/api/vss/credentials').then(function (data) {
      state.vssCred = data;
      var user = $('#task-user');
      var pass = $('#task-pass');
      var forget = $('#task-forget');
      var note = $('#task-cred-note');
      if (user && !user.value) user.value = data.username || '';
      if (pass) pass.placeholder = data.has_password ? 'SSPWD（已保存，留空使用）' : 'SSPWD（只用于本次运行）';
      if (forget) forget.classList.toggle('hidden', !data.has_password && !data.username);
      if (note) note.textContent = data.has_password ? '已用 DPAPI 保存凭据；本次留空即可' : '凭据只在本次运行使用';
    }).catch(function () { /* optional */ });
  }

  function rememberCreds() {
    var username = $('#task-user') ? $('#task-user').value.trim() : '';
    var password = $('#task-pass') ? $('#task-pass').value : '';
    var body = { username: username };
    if (password) body.password = password;
    api.post('/api/vss/credentials', body).then(function (data) {
      state.vssCred = data;
      if ($('#task-pass')) {
        $('#task-pass').value = '';
        $('#task-pass').placeholder = data.has_password ? 'SSPWD（已保存，留空使用）' : 'SSPWD（只用于本次运行）';
      }
      if ($('#task-forget')) $('#task-forget').classList.remove('hidden');
      if ($('#task-cred-note')) $('#task-cred-note').textContent = '已用 DPAPI 保存凭据；本次留空即可';
      toast('凭据已保存到本机 DPAPI', 'ok');
    }).catch(function (err) { toast(err.message, 'error'); });
  }

  function forgetCreds() {
    api.post('/api/vss/credentials', { clear: true }).then(function () {
      state.vssCred = null;
      if ($('#task-user')) $('#task-user').value = '';
      if ($('#task-pass')) {
        $('#task-pass').value = '';
        $('#task-pass').placeholder = 'SSPWD（只用于本次运行）';
      }
      if ($('#task-forget')) $('#task-forget').classList.add('hidden');
      if ($('#task-cred-note')) $('#task-cred-note').textContent = '凭据只在本次运行使用';
      toast('已清除本机保存的凭据', 'ok');
    }).catch(function (err) { toast(err.message, 'error'); });
  }

  function closeTasks() {
    clearTimeout(state.taskPollTimer);
    clearTimeout(state.taskRollbackTimer);
    clearTimeout(state.taskRestoreTimer);
    clearTimeout(state.taskBackupTimer);
    if (state.modalCancel) state.modalCancel = null;
    closeModal();
  }

  function openVssPreset(presetId) {
    if (taskActive(state.taskRun)) {
      toast('先等当前任务结束再编辑预设', 'error');
      return;
    }
    api.get('/api/vss/presets').then(function (data) {
      var preset = (data.presets || []).find(function (item) { return item.id === presetId; });
      if (presetId && !preset) { toast('预设不存在', 'error'); return; }
      preset = preset || {
        name: '', project: '', local_dir: '',
        ss_exe: (state.vssInfo && state.vssInfo.path) || '',
        ssdir: (state.vssInfo && state.vssInfo.ssdir) || '',
        recursive: true, echo_n: true, overwrite: false, extra: '', encoding: 'gbk', timeout: 600
      };
      closeTasks();
      var root = $('#modal-root');
      root.classList.remove('hidden');
      root.innerHTML = '<div class="modal vss-modal" role="dialog" aria-modal="true" aria-label="VSS 预设">' +
        '<div class="modal-head"><div><div class="modal-title">' + (presetId ? '编辑 VSS 预设' : '新建 VSS 预设') + '</div>' +
        '<div class="modal-sub">项目路径和本地目录可以按年份保存；密码不写入预设。</div></div>' +
        '<button class="modal-close" id="vss-close" title="关闭">' + icon('close') + '</button></div>' +
        '<div class="modal-body"><div class="vss-grid">' +
        '<div class="vss-field"><label for="vss-name">名称</label><input id="vss-name" class="vss-input" placeholder="vss-get-2027"></div>' +
        '<div class="vss-field"><label for="vss-encoding">编码</label><select id="vss-encoding" class="vss-input"><option value="gbk">GBK / GB18030</option><option value="gb18030">GB18030</option><option value="utf-8">UTF-8</option></select></div>' +
        '<div class="vss-field full"><label for="vss-project">VSS 项目路径</label><input id="vss-project" class="vss-input" placeholder="$/部门/项目/数据提取平台/2026"></div>' +
        '<div class="vss-field full"><label for="vss-local">本地目录（-GL）</label>' +
        '<div class="vss-path-row"><input id="vss-local" class="vss-input" placeholder="D:\\workspace\\ts\\alldata4search_vss-get\\">' +
        '<button type="button" id="vss-browse-btn" class="ghost-btn small-btn">浏览</button></div>' +
        '<div id="vss-browse" class="vss-browse hidden">' +
        '<div class="browse-bar"><button type="button" class="ghost-btn small-btn" id="vss-browse-up">上一级</button>' +
        '<div class="browse-path" id="vss-browse-path">此电脑</div>' +
        '<button type="button" class="primary-btn small-btn" id="vss-browse-pick" disabled>选此目录</button></div>' +
        '<div class="browse-list" id="vss-browse-list"></div></div></div>' +
        '<div class="vss-field"><label for="vss-exe">ss.exe 路径（留空走 PATH）</label><input id="vss-exe" class="vss-input" placeholder="C:\\Program Files\\...\\ss.exe"></div>' +
        '<div class="vss-field"><label for="vss-ssdir">SSDIR / srcsafe.ini（可选）</label><input id="vss-ssdir" class="vss-input"></div>' +
        '<div class="vss-field"><label for="vss-timeout">超时（秒）</label><input id="vss-timeout" class="vss-input" type="number" min="5" max="3600"></div>' +
        '<div class="vss-field vss-checks"><label><input id="vss-recursive" type="checkbox"> 递归 -R</label>' +
        '<label><input id="vss-echo" type="checkbox"> echo n | 自动应答</label>' +
        '<label title="给 ss get 加 -GWR：本地可写副本直接覆盖；会丢掉本地未提交修改"><input id="vss-overwrite" type="checkbox"> 覆盖本地可写副本 (-GWR)</label></div>' +
        '<div class="vss-field full"><label for="vss-extra">额外参数（可选）</label><input id="vss-extra" class="vss-input" placeholder="-V 或其他 VSS 参数"></div>' +
        '</div><div class="vss-note">保存后会出现在任务列表；运行时才填写用户名 / 密码。带 <code>-GL</code> 的任务会先备份目标目录。</div></div>' +
        '<div class="modal-foot">' + (presetId ? '<button class="ghost-btn vss-delete" id="vss-delete">删除</button>' : '') +
        '<button class="ghost-btn" id="vss-cancel">取消</button><button class="primary-btn" id="vss-save">保存</button></div></div>';
      $('#vss-name').value = preset.name || '';
      $('#vss-project').value = preset.project || '';
      $('#vss-local').value = preset.local_dir || '';
      $('#vss-exe').value = preset.ss_exe || '';
      $('#vss-ssdir').value = preset.ssdir || '';
      $('#vss-encoding').value = preset.encoding || 'gbk';
      $('#vss-timeout').value = preset.timeout || 600;
      $('#vss-extra').value = preset.extra || '';
      $('#vss-recursive').checked = preset.recursive !== false;
      $('#vss-echo').checked = preset.echo_n !== false;
      $('#vss-overwrite').checked = preset.overwrite === true;
      var vssBrowseCurrent = '';
      var vssBrowseParent = null;

      function loadVssBrowse(path) {
        api.get(withQuery('/api/fs/list', 'path', path || '')).then(function (data) {
          vssBrowseCurrent = data.path || '';
          vssBrowseParent = data.parent;
          var list = $('#vss-browse-list');
          if (!list) return;
          var upHtml = vssBrowseParent
            ? '<button type="button" class="browse-row" data-path="' + esc(vssBrowseParent) + '">' +
              icon('folder') + '<span>..</span></button>'
            : '';
          var rows = (data.dirs || []).map(function (dir) {
            return '<button type="button" class="browse-row" data-path="' + esc(dir.path || dir.name) + '">' +
              icon('folder') + '<span>' + esc(dir.label || dir.name) + '</span></button>';
          }).join('');
          list.innerHTML = upHtml + rows + (rows ? '' : '<div class="browse-empty">这里没有子文件夹</div>');
          $('#vss-browse-path').textContent = vssBrowseCurrent || '此电脑';
          $('#vss-browse-path').title = vssBrowseCurrent || '此电脑';
          $('#vss-browse-up').disabled = !vssBrowseParent;
          $('#vss-browse-pick').disabled = !vssBrowseCurrent;
        }).catch(function (err) {
          toast(err.message, 'error');
          if (path) loadVssBrowse('');
        });
      }

      $('#vss-browse-btn').addEventListener('click', function () {
        $('#vss-browse').classList.remove('hidden');
        loadVssBrowse($('#vss-local').value.trim());
      });
      $('#vss-browse-up').addEventListener('click', function () {
        if (vssBrowseParent) loadVssBrowse(vssBrowseParent);
      });
      $('#vss-browse-list').addEventListener('click', function (ev) {
        var row = ev.target.closest('.browse-row');
        if (row) loadVssBrowse(row.getAttribute('data-path'));
      });
      $('#vss-browse-pick').addEventListener('click', function () {
        if (!vssBrowseCurrent) return;
        var chosen = vssBrowseCurrent;
        if (!/[\\/]$/.test(chosen)) chosen += '\\';
        $('#vss-local').value = chosen;
        $('#vss-browse').classList.add('hidden');
      });
      var back = function () {
        state.modalCancel = null;
        closeModal();
        openTasks();
      };
      var save = function () {
        var body = {
          name: $('#vss-name').value.trim(),
          project: $('#vss-project').value.trim(),
          local_dir: $('#vss-local').value.trim(),
          ss_exe: $('#vss-exe').value.trim(),
          ssdir: $('#vss-ssdir').value.trim(),
          recursive: $('#vss-recursive').checked,
          echo_n: $('#vss-echo').checked,
          overwrite: $('#vss-overwrite').checked,
          extra: $('#vss-extra').value.trim(),
          encoding: $('#vss-encoding').value,
          timeout: Number($('#vss-timeout').value) || 600
        };
        if (presetId) body.id = presetId;
        api.post('/api/vss/presets', body).then(function (data) {
          state.taskSelected = 'v:' + data.preset.id;
          toast('已保存预设「' + data.preset.name + '」', 'ok');
          back();
        }).catch(function (err) { toast(err.message, 'error'); });
      };
      $('#vss-close').addEventListener('click', back);
      $('#vss-cancel').addEventListener('click', back);
      $('#vss-save').addEventListener('click', save);
      if (presetId) {
        var armed = false;
        var timer = null;
        $('#vss-delete').addEventListener('click', function () {
          var button = $('#vss-delete');
          if (!armed) {
            armed = true;
            button.textContent = '确认删除';
            button.classList.add('danger');
            timer = setTimeout(function () {
              armed = false;
              button.textContent = '删除';
              button.classList.remove('danger');
            }, 3200);
            return;
          }
          clearTimeout(timer);
          api.post('/api/vss/presets/delete', { id: presetId }).then(function () {
            toast('预设已删除', 'ok');
            state.taskSelected = '';
            back();
          }).catch(function (err) { toast(err.message, 'error'); });
        });
      }
      state.modalCancel = back;
    }).catch(function (err) { toast(err.message, 'error'); });
  }

  function openTasks() {
    if (!state.workspace) { toast('先选择工作区', 'error'); return; }
    if (!$('#modal-root').classList.contains('hidden')) cancelModal();
    var root = $('#modal-root');
    root.classList.remove('hidden');
    root.innerHTML = '<div class="modal tasks-modal" role="dialog" aria-modal="true" aria-label="任务">' +
      '<div class="modal-head"><div><div class="modal-title">任务 / VSS 拉取</div>' +
      '<div class="modal-sub" id="task-source">正在读取 .vscode/tasks.json…</div></div>' +
      '<button class="modal-close" id="task-close" title="关闭">' + icon('close') + '</button></div>' +
      '<div class="modal-body tasks-body">' +
      '<div class="task-toolbar"><div class="task-creds">' +
      '<input id="task-user" class="task-input" placeholder="SSUSER（留空用环境变量）" autocomplete="off" spellcheck="false">' +
      '<input id="task-pass" class="task-input" type="password" placeholder="SSPWD（只用于本次运行）" autocomplete="new-password">' +
      '</div><button id="task-refresh" class="ghost-btn small-btn">刷新任务</button>' +
      '<button id="task-new-preset" class="ghost-btn small-btn">新建 VSS 预设</button></div>' +
      '<div class="task-note">只读导入任务，不改写 <code>.vscode/tasks.json</code>；凭据只在本次运行使用，不落盘。带 <code>-GL</code> 的任务会先备份目标目录（≤2GB，超过只记清单），运行后可查看变更并单文件恢复。</div>' +
      '<div class="task-backup-row"><span id="task-backup-info">备份统计…</span>' +
      '<label class="task-backup-keep">保留最近 <input id="task-backup-keep" type="number" min="1" max="100" value="10"> 份</label>' +
      '<button id="task-backup-clean" class="task-link" disabled>清理旧备份</button></div>' +
      '<div id="task-ss-hint" class="task-ss-hint"></div>' +
      '<div class="task-cred-row"><span id="task-cred-note">凭据只在本次运行使用</span>' +
      '<button id="task-remember" class="task-link">记住凭据</button><button id="task-forget" class="task-link hidden">清除</button></div>' +
      '<div class="task-layout"><div class="task-list-wrap"><div class="task-section">任务</div><div id="task-list" class="task-list"></div></div>' +
      '<div class="task-run-wrap"><div class="task-run-head"><span id="task-status">选择一个任务</span><span id="task-exit"></span></div>' +
      '<pre id="task-log" class="task-log">运行后在这里显示输出。</pre>' +
      '<div class="task-run-actions"><button id="task-changes-btn" class="ghost-btn small-btn hidden" disabled>变更</button>' +
      '<button id="task-rollback" class="ghost-btn small-btn hidden" disabled>回滚</button>' +
      '<button id="task-stop" class="ghost-btn small-btn" disabled>停止</button>' +
      '<button id="task-run" class="primary-btn small-btn" disabled>运行</button></div>' +
      '<div id="task-changes" class="task-changes hidden">' +
      '<div class="task-changes-head"><span id="task-changes-title">变更文件</span>' +
      '<button id="task-changes-close" class="task-link">收起</button></div>' +
      '<div id="task-changes-list" class="task-changes-list"></div></div>' +
      '</div></div></div>' +
      '<div class="modal-foot"><button class="ghost-btn" id="task-done">关闭</button></div></div>';
    $('#task-close').addEventListener('click', closeTasks);
    $('#task-done').addEventListener('click', closeTasks);
    $('#task-refresh').addEventListener('click', loadTasks);
    $('#task-new-preset').addEventListener('click', function () { openVssPreset(''); });
    $('#task-backup-clean').addEventListener('click', cleanOldBackups);
    $('#task-backup-keep').addEventListener('change', function () {
      var value = Math.max(1, Math.min(100, Math.round(Number(this.value) || 10)));
      this.value = value;
      api.put('/api/state', { backup_keep: value }).then(loadBackupInfo).catch(function () { /* optional */ });
    });
    $('#task-remember').addEventListener('click', rememberCreds);
    $('#task-forget').addEventListener('click', forgetCreds);
    $('#task-run').addEventListener('click', runSelectedTask);
    $('#task-stop').addEventListener('click', stopTaskRun);
    $('#task-rollback').addEventListener('click', rollbackTaskRun);
    $('#task-changes-btn').addEventListener('click', function () {
      var panel = $('#task-changes');
      if (!panel) return;
      if (!panel.classList.contains('hidden')) {
        panel.classList.add('hidden');
        return;
      }
      loadTaskChanges();
    });
    $('#task-changes-close').addEventListener('click', function () {
      var panel = $('#task-changes');
      if (panel) panel.classList.add('hidden');
    });
    $('#task-changes-list').addEventListener('click', function (ev) {
      var button = ev.target.closest('.task-restore');
      if (button) {
        ev.preventDefault();
        restoreTaskFile(button.getAttribute('data-path'), button);
      }
    });
    $('#task-list').addEventListener('click', function (ev) {
      var edit = ev.target.closest('.task-edit');
      if (edit) {
        ev.stopPropagation();
        openVssPreset(edit.getAttribute('data-preset'));
        return;
      }
      var row = ev.target.closest('.task-row');
      if (!row) return;
      state.taskSelected = row.getAttribute('data-task');
      renderTaskList();
      if (!taskActive(state.taskRun)) {
        $('#task-status').textContent = (taskById(state.taskSelected) || {}).label || '选择一个任务';
        $('#task-exit').textContent = '';
      }
    });
    state.modalCancel = function () { state.modalCancel = null; closeTasks(); };
    loadTasks();
    loadVssInfo();
    loadCredStatus();
    loadBackupInfo();
  }

  /* ---------- file operations ---------- */

  function targetDir() {
    if (state.selectedDir) return state.selectedDir;
    var tab = activeTab();
    if (tab) return dirName(tab.path);
    return '';
  }

  function projectYearFromContext() {
    var candidates = [state.selectedDir, activeTab() ? activeTab().path : ''];
    for (var c = 0; c < candidates.length; c++) {
      var parts = String(candidates[c] || '').split('/').filter(Boolean);
      if (parts.length && /^\d{4}$/.test(parts[0])) return parts[0];
    }
    return String(new Date().getFullYear());
  }

  function openNewProject() {
    if (!state.workspace) { toast('先选择工作区', 'error'); return; }
    var root = $('#modal-root');
    if (!root.classList.contains('hidden')) cancelModal();
    var defaultYear = projectYearFromContext();
    api.get('/api/tree').then(function (data) {
      renderNewProjectModal(data.entries || [], defaultYear);
    }).catch(function () {
      renderNewProjectModal([], defaultYear);
    });
  }

  function renderNewProjectModal(entries, defaultYear) {
    var root = $('#modal-root');
    root.classList.remove('hidden');
    var years = entries.filter(function (entry) {
      return entry.dir && /^\d{4}$/.test(entry.name);
    }).map(function (entry) { return entry.name; });
    years.sort(function (a, b) { return Number(b) - Number(a); });
    var yearChips = years.length ? years.map(function (year) {
      return '<button type="button" class="project-chip" data-year="' + esc(year) + '">' + esc(year) + '</button>';
    }).join('') : '<span class="project-chip-empty">还没有年份目录，创建时会自动新建</span>';
    root.innerHTML = modalShell('新建项目文件夹',
      '<div class="project-workspace">工作区 <b>' + esc(baseName(state.workspace)) + '</b><span>年份 / 项目</span></div>' +
      '<div class="project-grid">' +
      '<div><label class="field-label" for="project-year">年份</label>' +
      '<input id="project-year" class="text-input" maxlength="4" autocomplete="off" spellcheck="false" value="' + esc(defaultYear) + '" placeholder="2026"></div>' +
      '<div><label class="field-label" for="project-name">项目名</label>' +
      '<input id="project-name" class="text-input" autocomplete="off" spellcheck="false" placeholder="例如：订单口径"></div>' +
      '</div>' +
      '<div class="project-years"><span class="field-label">已有年份</span><div class="project-year-chips">' + yearChips + '</div></div>' +
      '<div class="project-preview">将创建 <code id="project-path">2026 / 项目名</code></div>' +
      '<label class="project-option"><input id="project-create-md" type="checkbox" checked> 同时新建脚本 <b id="project-md-label">项目名.md</b></label>' +
      '<label class="project-option"><input id="project-open-explorer" type="checkbox"> 创建后用资源管理器打开</label>' +
      '<p class="project-note">创建后项目文件夹会被选中，按 <kbd>Ctrl+V</kbd> 或侧栏「粘贴文件」把需求、审批和系统文件放进去。脚本 MD 可以取消勾选，稍后再建。</p>',
      '<button class="ghost-btn" id="project-cancel">取消</button><button class="primary-btn" id="project-ok">创建</button>');
    var dialog = root.querySelector('.modal');
    if (dialog) dialog.classList.add('project-modal');
    var yearInput = $('#project-year');
    var nameInput = $('#project-name');
    var mdCheck = $('#project-create-md');
    var openCheck = $('#project-open-explorer');
    var okButton = $('#project-ok');
    var busy = false;
    var updatePreview = function () {
      var year = yearInput.value.trim() || 'YYYY';
      var project = nameInput.value.trim() || '项目名';
      $('#project-path').textContent = year + ' / ' + project;
      $('#project-md-label').textContent = project + '.md';
    };
    yearInput.addEventListener('input', updatePreview);
    nameInput.addEventListener('input', updatePreview);
    $$('#modal-root .project-chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        yearInput.value = btn.getAttribute('data-year') || '';
        updatePreview();
        nameInput.focus();
      });
    });
    var close = function () {
      state.modalCancel = null;
      closeModal();
    };
    state.modalCancel = close;
    $('#project-cancel').addEventListener('click', close);
    $('#prompt-close').addEventListener('click', close);
    var create = function () {
      if (busy) return;
      var year = yearInput.value.trim();
      var project = nameInput.value.trim();
      if (!/^\d{4}$/.test(year)) { toast('年份写四位数字，例如 2026', 'error'); yearInput.focus(); return; }
      if (!project) { toast('填写项目名', 'error'); nameInput.focus(); return; }
      if (/[\\/:*?"<>|]/.test(project)) { toast('项目名不能包含 \\ / : * ? " < > |', 'error'); nameInput.focus(); return; }
      busy = true;
      okButton.disabled = true;
      okButton.textContent = '创建中…';
      var yearEntry = entries.filter(function (entry) { return entry.name === year; })[0];
      var ensureYear = yearEntry ? Promise.resolve() : api.post('/api/entry', { parent: '', name: year, kind: 'dir' }).catch(function (err) {
        if (err.status === 409) return null;
        throw err;
      });
      ensureYear.then(function () {
        return api.get(withQuery('/api/tree', 'path', year));
      }).then(function (data) {
        var existing = (data.entries || []).filter(function (entry) { return entry.name === project; })[0];
        if (existing && !existing.dir) throw new Error('同名文件已存在，换一个项目名');
        if (existing) return { path: existing.path, existed: true };
        return api.post('/api/entry', { parent: year, name: project, kind: 'dir' }).then(function (result) {
          return { path: result.entry.path, existed: false };
        });
      }).then(function (info) {
        var mdPath = null;
        var projectPath = info.path;
        var mdPromise = mdCheck.checked ? api.post('/api/entry', {
          parent: projectPath,
          name: project + '.md',
          kind: 'file'
        }).then(function (result) {
          return result.entry.path;
        }).catch(function (err) {
          if (err.status === 409) return projectPath + '/' + project + '.md';
          throw err;
        }) : Promise.resolve(null);
        return mdPromise.then(function (path) {
          return { info: info, mdPath: path };
        });
      }).then(function (result) {
        var info = result.info;
        var projectPath = info.path;
        closeModal();
        state.cache.clear();
        state.quickFiles = null;
        state.expanded.add(year);
        state.expanded.add(projectPath);
        state.selectedDir = projectPath;
        rebuildTree();
        if (result.mdPath) openFile(result.mdPath);
        else { renderTabs(); updateStatus(); }
        if (openCheck.checked) {
          api.post('/api/open-external', { path: projectPath }).catch(function () { /* optional */ });
        }
        setTimeout(function () {
          $$('#tree .tree-row').some(function (row) {
            if (row.getAttribute('data-path') === projectPath) {
              row.scrollIntoView({ block: 'center' });
              return true;
            }
            return false;
          });
        }, 80);
        toast(info.existed
          ? '项目已存在，已选中；按 Ctrl+V 粘贴文件'
          : '已创建 ' + year + '/' + project + '；按 Ctrl+V 粘贴文件', 'ok');
      }).catch(function (err) {
        busy = false;
        okButton.disabled = false;
        okButton.textContent = '创建';
        toast(err.message, 'error');
      });
    };
    $('#project-ok').addEventListener('click', create);
    nameInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); create(); }
      if (ev.key === 'Escape') { ev.preventDefault(); close(); }
    });
    yearInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); nameInput.focus(); }
    });
    updatePreview();
    nameInput.focus();
  }

  function newEntry(kind) {
    if (!state.workspace) { toast('先选择工作区', 'error'); return; }
    var parent = targetDir();
    var label = kind === 'dir' ? '文件夹名' : '文件名（建议 .md / .sql）';
    var title = (kind === 'dir' ? '新建文件夹' : '新建文件') + ' · ' + (parent || '工作区根目录');
    var placeholder = kind === 'dir' ? '2026' : (state.active ? '2026-02-11_订单核对.md' : '2026-02-11_订单核对.md');
    promptModal(title, label, '').then(function (name) {
      if (!name) return;
      api.post('/api/entry', { parent: parent, name: name, kind: kind }).then(function (data) {
        state.cache.clear();
        state.quickFiles = null;
        state.expanded.add(parent);
        if (kind === 'dir') {
          state.selectedDir = data.entry.path;
          rebuildTree();
        } else {
          rebuildTree();
          openFile(data.entry.path);
        }
      }).catch(function (err) { toast(err.message, 'error'); });
    });
  }

  function renameEntry(entry) {
    promptModal('重命名', '新名字', entry.name).then(function (name) {
      if (!name || name === entry.name) return;
      api.post('/api/entry/rename', { path: entry.path, name: name }).then(function (data) {
        var oldPath = data.result.old;
        var newPath = data.result.new;
        remapOpenPaths(oldPath, newPath);
        state.expanded.forEach(function (value) {
          if (value === oldPath || value.indexOf(oldPath + '/') === 0) {
            state.expanded.delete(value);
            state.expanded.add(newPath + value.slice(oldPath.length));
          }
        });
        state.cache.clear();
        state.quickFiles = null;
        rebuildTree();
        renderTabs();
        updateStatus();
        saveStateSoon();
      }).catch(function (err) { toast(err.message, 'error'); });
    });
  }

  function archiveEntry(entry) {
    if (!state.workspace) return;
    var parts = entry.path.split('/');
    var year = /^\d{4}$/.test(parts[0]) ? parts[0] : String(new Date().getFullYear());
    var project = parts.length > 2 ? parts[1] : '';
    var root = $('#modal-root');
    root.classList.remove('hidden');
    root.innerHTML = modalShell('归档 · ' + entry.name,
      '<label class="field-label" for="archive-year">年份</label>' +
      '<input id="archive-year" class="text-input" value="' + esc(year) + '" autocomplete="off" spellcheck="false">' +
      '<div style="height:10px"></div>' +
      '<label class="field-label" for="archive-project">项目</label>' +
      '<input id="archive-project" class="text-input" value="' + esc(project) + '" autocomplete="off" spellcheck="false" placeholder="例如：订单口径">' +
      '<p class="prompt-message" style="margin-top:12px">移动到 <span id="archive-preview"></span>，文件名保持不变。</p>',
      '<button class="ghost-btn" id="archive-cancel">取消</button><button class="primary-btn" id="archive-ok">归档</button>');
    var yearInput = $('#archive-year');
    var projectInput = $('#archive-project');
    var updatePreview = function () {
      $('#archive-preview').textContent = (yearInput.value.trim() || 'YYYY') + '\\' + (projectInput.value.trim() || '项目') + '\\' + entry.name;
    };
    yearInput.addEventListener('input', updatePreview);
    projectInput.addEventListener('input', updatePreview);
    updatePreview();
    var finish = function (ok) {
      if (!ok) {
        state.modalCancel = null;
        closeModal();
        return;
      }
      var y = yearInput.value.trim();
      var p = projectInput.value.trim();
      if (!/^\d{4}$/.test(y) || !p) {
        toast('年份四位数字、项目不能为空', 'error');
        return;
      }
      api.post('/api/entry/archive', { path: entry.path, year: y, project: p }).then(function (data) {
        var result = data.result;
        remapOpenPaths(result.old, result.new);
        state.cache.clear();
        state.quickFiles = null;
        state.expanded.add(y);
        state.expanded.add(y + '/' + p);
        state.selectedDir = y + '/' + p;
        finish(false);
        rebuildTree();
        renderTabs();
        updateStatus();
        applyHonorPayload(data);
        scheduleProjectRefresh(0);
        saveStateSoon();
        toast('已归档到 ' + y + '\\' + p, 'ok');
      }).catch(function (err) { toast(err.message, 'error'); });
    };
    state.modalCancel = function () { finish(false); };
    $('#archive-cancel').addEventListener('click', function () { finish(false); });
    $('#archive-ok').addEventListener('click', function () { finish(true); });
    yearInput.focus();
    yearInput.select();
  }

  function deleteEntry(entry) {
    confirmModal('删除「' + entry.name + '」？', '会移到 Tabularium 的回收站，不会立刻永久删除。').then(function (ok) {
      if (!ok) return;
      api.post('/api/entry/delete', { path: entry.path }).then(function () {
        closeTabsUnder(entry.path);
        state.cache.clear();
        state.quickFiles = null;
        rebuildTree();
        toast('已移到回收站', 'ok');
      }).catch(function (err) { toast(err.message, 'error'); });
    });
  }

  function toggleReadonly() {
    var tab = activeTab();
    if (!tab || !tab.readonly) return;
    if (tab.mount) {
      saveMountToInbox(tab);
      return;
    }
    api.post('/api/file/readonly', { path: tab.path, readonly: false }).then(function () {
      tab.readonly = false;
      if (state.cm) state.cm.setOption('readOnly', false);
      updateStatus();
      toast('已解除只读，可以编辑保存了', 'ok');
    }).catch(function (err) { toast(err.message, 'error'); });
  }

  /* ---------- keyboard / events ---------- */

  function bindEvents() {
    $('#workspace-btn').addEventListener('click', openWorkspaceDialog);
    $('#welcome-open').addEventListener('click', function () {
      if (state.workspace) openNewProject();
      else openWorkspaceDialog();
    });
    $('#welcome-switch').addEventListener('click', openWorkspaceDialog);
    $('#welcome-back').addEventListener('click', closeWelcomeGuide);
    $('#guide-btn').addEventListener('click', openWelcomeGuide);
    $('#new-project-top-btn').addEventListener('click', openNewProject);
    $('#new-project-btn').addEventListener('click', openNewProject);
    $('#new-file-btn').addEventListener('click', function () { newEntry('file'); });
    $('#new-folder-btn').addEventListener('click', function () { newEntry('dir'); });
    $('#paste-btn').addEventListener('click', pasteFromClipboard);
    $('#mount-btn').addEventListener('click', openMountDialog);
    $('#frontmatter-btn').addEventListener('click', openFrontMatterWizard);
    $('#trash-btn').addEventListener('click', openTrash);
    $('#refresh-btn').addEventListener('click', refreshTree);
    $('#sidebar-more-btn').addEventListener('click', function (ev) {
      ev.stopPropagation();
      toggleSideMenu();
    });
    $('#sidebar-menu').addEventListener('click', function (ev) {
      if (ev.target.closest('.side-menu-item')) closeSideMenu();
    });
    document.addEventListener('click', function (ev) {
      var target = ev.target;
      if (target && target.closest && (target.closest('#sidebar-more-btn') || target.closest('#sidebar-menu'))) return;
      closeSideMenu();
    });
    document.addEventListener('pointerdown', function (ev) {
      var target = ev.target;
      if (!target || !target.closest) return;
      var row = target.closest('.tree-row, .sf-hit, .ref-hit, .quick-row, .ref-peek-row');
      if (!row) return;
      var rect = row.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      state.openOrigin = {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        t: Date.now()
      };
    }, true);
    document.addEventListener('mousedown', function (ev) {
      var target = ev.target;
      if (target && target.closest && (target.closest('#ref-peek') || target.closest('.CodeMirror'))) return;
      hideRefPeek();
    });
    $('#theme-btn').addEventListener('click', cycleTheme);
    $('#theme-btn').addEventListener('contextmenu', function (ev) {
      ev.preventDefault();
      useSystemTheme();
    });
    document.addEventListener('contextmenu', handleAppContextMenu, true);
    document.addEventListener('click', function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('#context-menu')) return;
      closeContextMenu();
    });
    document.addEventListener('scroll', closeContextMenu, true);
    window.addEventListener('resize', closeContextMenu);
    window.addEventListener('blur', closeContextMenu);
    $('#minimap-btn').addEventListener('click', toggleMinimap);
    $('#search-hit-chip').addEventListener('click', clearSearchHighlights);
    $('#doc-meta').addEventListener('click', function (ev) {
      if (ev.target.closest('#doc-mark-done')) markCurrentDone();
    });
    $('#sidebar-btn').addEventListener('click', function () {
      state.sidebar = !state.sidebar;
      applySidebar();
      saveStateSoon();
    });
    $('#quit-btn').addEventListener('click', function () {
      confirmModal('退出 Tabularium？', '本地服务会停止；有未保存的修改会丢失。').then(function (ok) {
        if (!ok) return;
        api.post('/api/quit', {}).then(function () {
          toast('已退出，可以直接关掉这个窗口', 'ok');
          setTimeout(function () { try { window.close(); } catch (err) { /* ignore */ } }, 250);
        }).catch(function (err) { toast(err.message, 'error'); });
      });
    });
    $('#st-readonly').addEventListener('click', toggleReadonly);
    $('#doc-close').addEventListener('click', function () { hideDocPreview(true); });
    $('#doc-external').addEventListener('click', openWithSystem);
    $('#doc-preview-body').addEventListener('click', function (ev) {
      var sheet = ev.target.closest('.sheet-tab');
      if (sheet) renderSheet(Number(sheet.getAttribute('data-sheet')));
    });
    $('#view-btn').addEventListener('click', function () {
      setEditorSplit(!state.editorSplit);
    });
    $('#split-editor-btn').addEventListener('click', toggleEditorSplit);
    $('#pane-right-open').addEventListener('click', startRightPicker);
    $('#pane-right-close').addEventListener('click', function () { setEditorSplit(false); });
    var syncBtn = $('#sync-btn');
    if (syncBtn) syncBtn.addEventListener('click', toggleSyncScroll);
    var pinBtn = $('#pin-btn');
    if (pinBtn) pinBtn.addEventListener('click', togglePinTop);
    var pinClose = $('#pin-close');
    if (pinClose) pinClose.addEventListener('click', togglePinTop);
    var pinJump = $('#pin-jump');
    if (pinJump) pinJump.addEventListener('click', jumpToPinTop);
    var pinSize = $('#pin-size');
    if (pinSize) pinSize.addEventListener('click', togglePinSize);
    $('#copy-sql').addEventListener('click', copySqlBlock);
    $('#sql-menu-btn').addEventListener('click', function (ev) {
      ev.stopPropagation();
      toggleSqlMenu();
    });
    $('#sql-save-block').addEventListener('click', saveCurrentSqlBlock);
    $('#sql-save-all').addEventListener('click', saveAllSqlBlocks);
    document.addEventListener('click', function (ev) {
      var target = ev.target;
      if (target && target.closest && (target.closest('#sql-menu-btn') || target.closest('#sql-menu'))) return;
      closeSqlMenu();
    });
    $('#side-files-btn').addEventListener('click', function () { setSideMode('files'); });
    $('#side-outline-btn').addEventListener('click', function () { setSideMode('outline'); });
    $('#side-search-btn').addEventListener('click', function () { setSideMode('search'); });
    $('#side-refs-btn').addEventListener('click', function () { setSideMode('refs'); });
    var treeFilterChanged = function () {
      saveStateSoon();
      state.fileFilterPaths = null;
      state.fileFilterAutoKey = '';
      clearTimeout(state.fileFilterTimer);
      state.fileFilterTimer = setTimeout(loadFilteredTree, 260);
    };
    $('#tree-include').addEventListener('input', treeFilterChanged);
    $('#tree-exclude').addEventListener('input', treeFilterChanged);
    $('#tree').addEventListener('scroll', scheduleTreeWindow, { passive: true });
    window.addEventListener('resize', scheduleTreeWindow);
    $('#tree-include').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); clearTimeout(state.fileFilterTimer); saveStateSoon(); loadFilteredTree(); }
    });
    $('#tree-exclude').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); clearTimeout(state.fileFilterTimer); saveStateSoon(); loadFilteredTree(); }
    });
    $('#refs-rebuild').addEventListener('click', rebuildRefsIndex);
    $('#refs-results').addEventListener('click', function (ev) {
      var more = ev.target.closest('.load-more');
      if (more) {
        ev.preventDefault();
        runRefs(true);
        return;
      }
      var insert = ev.target.closest('.ref-insert');
      if (insert) {
        ev.stopPropagation();
        insertRefsResult(Number(insert.getAttribute('data-insert')));
        return;
      }
      var row = ev.target.closest('.ref-hit');
      if (row) openRefsResult(Number(row.getAttribute('data-index')));
    });
    $('#refs-input').addEventListener('input', function () {
      state.refsAutoValue = '';
      clearTimeout(state.refsInputTimer);
      state.refsInputTimer = setTimeout(runRefs, 300);
    });
    $('#refs-input').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        clearTimeout(state.refsInputTimer);
        runRefs();
      }
    });

    var searchInput = $('#search-input');
    var searchTimer = null;
    $('#search-cancel').addEventListener('click', cancelSearch);
    searchInput.addEventListener('focus', renderSearchHistory);
    searchInput.addEventListener('blur', function () {
      var query = searchInput.value.trim();
      setTimeout(renderSearchHistory, 0);
      if (query && state.searchResults.length && state.searchQuery === query) rememberSearch(query);
    });
    searchInput.addEventListener('input', function () {
      state.lastRecordedSearch = '';
      renderSearchHistory();
      clearTimeout(searchTimer);
      searchTimer = setTimeout(runSearch, 280);
    });
    searchInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        clearTimeout(searchTimer);
        rememberSearch(searchInput.value.trim());
        runSearch();
      }
    });
    var filterChanged = function () {
      saveStateSoon();
      if (!state.workspace) return;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(runSearch, 300);
    };
    $('#search-include').addEventListener('input', filterChanged);
    $('#search-exclude').addEventListener('input', filterChanged);
    $('#search-include').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); clearTimeout(searchTimer); saveStateSoon(); runSearch(); }
    });
    $('#search-exclude').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); clearTimeout(searchTimer); saveStateSoon(); runSearch(); }
    });
    $('#search-sql').addEventListener('change', function () {
      saveStateSoon();
      runSearch();
    });
    $('#search-office').addEventListener('change', function () {
      saveStateSoon();
      runSearch();
    });
    $('#search-context').addEventListener('change', function () {
      if (state.workspace && $('#search-input').value.trim()) runSearch();
    });
    $('#search-results').addEventListener('click', function (ev) {
      var more = ev.target.closest('.load-more');
      if (more) {
        ev.preventDefault();
        runSearch(true);
        return;
      }
      var row = ev.target.closest('.sf-hit');
      if (row) openSearchResult(Number(row.getAttribute('data-index')));
    });

    initTabScroller();
    $('#tabs').addEventListener('click', function (ev) {
      var close = ev.target.closest('.tab-close');
      if (close) {
        ev.stopPropagation();
        var tabEl = close.closest('.tab');
        var index = Number(tabEl.getAttribute('data-index'));
        var tab = state.tabs[index];
        if (tab) closeTab(tab.path);
        return;
      }
      var tabNode = ev.target.closest('.tab');
      if (tabNode) {
        var idx = Number(tabNode.getAttribute('data-index'));
        var target = state.tabs[idx];
        if (target) activateTabInOwnPane(target.path);
      }
    });

    $('#st-encoding').addEventListener('change', function () {
      var tab = activeTab();
      if (!tab) return;
      tab.encoding = $('#st-encoding').value;
      tab.dirty = true;
      renderTabs();
      updateStatus();
      saveStateSoon();
    });
    $('#st-eol').addEventListener('change', function () {
      var tab = activeTab();
      if (!tab) return;
      tab.eol = $('#st-eol').value;
      tab.dirty = true;
      renderTabs();
      updateStatus();
      saveStateSoon();
    });
    $('#st-dialect').addEventListener('change', function () {
      var tab = activeTab();
      if (!tab) return;
      tab.dialect = normalizeDialect($('#st-dialect').value);
      if (state.cm) state.cm.setOption('mode', modeFor(tab));
      updateStatus();
    });

    document.addEventListener('paste', handlePasteEvent, true);
    bindDropZone($('#sidebar'));
    bindDropZone($('#editor-area'));
    $('#md-help-btn').addEventListener('click', function () { toggleMarkdownHelp(); });
    $('#live-preview-btn').addEventListener('click', toggleLivePreview);
    $('#preview-md-btn').addEventListener('click', openMarkdownPreview);
    $('#update-news-btn').addEventListener('click', openUpdateNews);
    $('#update-news').addEventListener('click', function (ev) {
      if (ev.target.closest('#update-news-btn')) return;
      openUpdateNews();
    });
    $('#tasks-btn').addEventListener('click', openTasks);
    $('#weekly-btn').addEventListener('click', openWeekly);
    initSidebarResize();

    document.addEventListener('keydown', function (ev) {
      var mod = ev.ctrlKey || ev.metaKey;
      if (ev.defaultPrevented) return;
      if (!$('#modal-root').classList.contains('hidden')) {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          cancelModal();
          return;
        }
        if (ev.key === 'F1' && isMarkdownHelpOpen()) {
          ev.preventDefault();
          toggleMarkdownHelp();
          return;
        }
        var modalTitleEl = document.querySelector('#modal-root .modal-title');
        var modalTitle = modalTitleEl ? modalTitleEl.textContent : '';
        if (mod && !ev.shiftKey && ev.key.toLowerCase() === 'p' && modalTitle === '快速打开') {
          ev.preventDefault();
          openQuickOpenModal();
          return;
        }
        if (mod && ev.shiftKey && ev.key.toLowerCase() === 'p' && modalTitle === '命令面板') {
          ev.preventDefault();
          openCommandPalette();
          return;
        }
        if (ev.altKey && ev.key.toLowerCase() === 'b' && modalTitle.indexOf('收藏夹') >= 0) {
          ev.preventDefault();
          openFavorites();
          return;
        }
        if (ev.altKey && ev.key.toLowerCase() === 'd' && modalTitle.indexOf('插入 DBLINK') >= 0) {
          ev.preventDefault();
          openDblinkInsertPalette();
          return;
        }
        return;
      }
      if (ev.altKey && ev.key.toLowerCase() === 'r' && repState().enabled) {
        ev.preventDefault();
        repToggle();
        return;
      }
      if (repState().active && ev.altKey && ev.key.toLowerCase() === 'q') {
        ev.preventDefault();
        repOpenSearch(true);
        return;
      }
      if (repState().active && ev.altKey && ev.key.toLowerCase() === 'o') {
        ev.preventDefault();
        repToggleSidebar();
        return;
      }
      if (repState().active && mod && !ev.shiftKey && ev.key.toLowerCase() === 'f') {
        if (repFindFocusAllowed()) {
          ev.preventDefault();
          repOpenFind();
        }
        return;
      }
      if (repState().active && mod && ev.key.toLowerCase() === 'h') return;
      if (repState().active && ev.key === 'Escape' && repReader().view === 'search') {
        ev.preventDefault();
        repCloseSearch();
        return;
      }
      if (repState().active && ev.key === 'Escape' && !$('#reader-find-bar').classList.contains('hidden')) {
        ev.preventDefault();
        repCloseFind(true);
        return;
      }
      if (state.hintPaletteOpen && ev.key === 'Escape') {
        ev.preventDefault();
        closeHintPalette(true);
        return;
      }
      if (ev.key === 'Escape') {
        closeContextMenu();
        setTimeout(function () {
          if (state.cm && state.cm.state && state.cm.state.search && state.cm.state.search.query) {
            CodeMirror.commands.clearSearch(state.cm);
          }
          syncLocalSearchState();
          scheduleMinimapRender();
        }, 80);
      }
      if (ev.key === 'F1') {
        ev.preventDefault();
        toggleMarkdownHelp();
      } else if (mod && ev.key.toLowerCase() === 's') {
        ev.preventDefault();
        saveActive(false);
      } else if (mod && ev.key.toLowerCase() === 'p') {
        ev.preventDefault();
        if (ev.shiftKey) openCommandPalette();
        else openQuickOpenModal();
      } else if (mod && ev.key.toLowerCase() === 'g') {
        ev.preventDefault();
        goToLine();
      } else if (mod && ev.shiftKey && ev.key.toLowerCase() === 'o') {
        ev.preventDefault();
        openSymbolPalette();
      } else if (mod && ev.shiftKey && ev.key.toLowerCase() === 'm') {
        ev.preventDefault();
        toggleLivePreview();
      } else if (mod && ev.key === '\\') {
        ev.preventDefault();
        toggleEditorSplit();
      } else if (mod && ev.key.toLowerCase() === 'o') {
        ev.preventDefault();
        openWorkspaceDialog();
      } else if (mod && ev.shiftKey && ev.key.toLowerCase() === 'f') {
        ev.preventDefault();
        setSideMode('search');
        setTimeout(function () { $('#search-input').focus(); $('#search-input').select(); }, 0);
      } else if (mod && ev.shiftKey && ev.key.toLowerCase() === 'l' && state.cm && state.active &&
                 state.cm.getWrapperElement().contains(document.activeElement)) {
        if (!ev.defaultPrevented) {
          ev.preventDefault();
          selectAllOccurrences();
        }
      } else if (!ev.defaultPrevented && mod && state.cm &&
                 state.cm.getWrapperElement().contains(document.activeElement) &&
                 (ev.key === 'Tab' || ev.key === 'PageDown' || ev.key === 'PageUp')) {
        ev.preventDefault();
        var tabDirection = ev.key === 'PageUp' ? -1 : 1;
        if (ev.key === 'Tab' && ev.shiftKey) tabDirection = -1;
        cycleEditorTab(tabDirection);
      } else if (!ev.defaultPrevented && ev.altKey && state.cm &&
                 state.cm.getWrapperElement().contains(document.activeElement) &&
                 (ev.key === 'PageDown' || ev.key === 'PageUp')) {
        ev.preventDefault();
        cycleEditorTab(ev.key === 'PageUp' ? -1 : 1);
      } else if (!ev.defaultPrevented && mod && state.cm &&
                 state.cm.getWrapperElement().contains(document.activeElement) &&
                 ev.key === 'Enter') {
        ev.preventDefault();
        if (ev.shiftKey) insertLineAbove(state.cm);
        else insertLineBelow(state.cm);
      } else if (mod && ev.key.toLowerCase() === 'f' && state.cm && state.active) {
        ev.preventDefault();
        openFindBar(false);
      } else if (mod && ev.key.toLowerCase() === 'h' && state.cm && state.active) {
        ev.preventDefault();
        openFindBar(true);
      } else if (mod && ev.key.toLowerCase() === 'b') {
        ev.preventDefault();
        state.sidebar = !state.sidebar;
        applySidebar();
        saveStateSoon();
      } else if (mod && (ev.key === '=' || ev.key === '+')) {
        ev.preventDefault();
        state.fontSize = Math.min(30, state.fontSize + 1);
        applyFont();
        if (state.cm) state.cm.refresh();
        refreshBookmarkGutter();
        saveStateSoon();
      } else if (mod && ev.key === '-') {
        ev.preventDefault();
        state.fontSize = Math.max(11, state.fontSize - 1);
        applyFont();
        if (state.cm) state.cm.refresh();
        refreshBookmarkGutter();
        saveStateSoon();
      } else if (ev.altKey && ev.key.toLowerCase() === 'w') {
        ev.preventDefault();
        if (state.active) closeTab(state.active);
      } else if (ev.altKey && ev.key.toLowerCase() === 'b') {
        ev.preventDefault();
        openFavorites();
      } else if (ev.altKey && ev.key.toLowerCase() === 'd') {
        ev.preventDefault();
        openDblinkInsertPalette();
      } else if (ev.altKey && ev.key.toLowerCase() === 'z') {
        ev.preventDefault();
        toggleFocusMode();
      } else if (ev.altKey && ev.key.toLowerCase() === 't') {
        ev.preventDefault();
        toggleTypewriterMode();
      } else if (ev.altKey && ev.key.toLowerCase() === 'i') {
        ev.preventDefault();
        toggleIndentGuides();
      } else if (ev.altKey && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        toggleBracketColor();
      } else if (ev.altKey && ev.key === '/' && state.cm && state.active && state.editorVisible &&
                 $('#modal-root').classList.contains('hidden')) {
        ev.preventDefault();
        if (state.hintPaletteOpen) closeHintPalette(true);
        else {
          state.cm.focus();
          showHints(state.cm);
        }
      } else if (ev.key === 'Escape') {
        var sideMenu = $('#sidebar-menu');
        var sqlMenu = $('#sql-menu');
        if (sqlMenu && !sqlMenu.classList.contains('hidden')) closeSqlMenu();
        else if (sideMenu && !sideMenu.classList.contains('hidden')) closeSideMenu();
        else if (!$('#modal-root').classList.contains('hidden')) cancelModal();
        else if (!$('#welcome').classList.contains('hidden') && (activeTab() || state.welcomeOverReader)) closeWelcomeGuide();
      }
    });

    var overlay = $('#modal-root');
    overlay.addEventListener('mousedown', function (ev) {
      if (ev.target === overlay) cancelModal();
    });

    window.addEventListener('beforeunload', function () {
      if (!state.workspace || !state.token) return;
      try {
        fetch('/api/state', {
          method: 'PUT',
          headers: { 'X-Token': state.token, 'Content-Type': 'application/json' },
          body: JSON.stringify(statePayload()),
          keepalive: true
        });
      } catch (err) { /* ignore */ }
    });

    if (media) {
      var onChange = function () { if (state.theme === 'system') applyTheme(); };
      if (media.addEventListener) media.addEventListener('change', onChange);
      else if (media.addListener) media.addListener(onChange);
    }

    var wakePingAt = 0;
    var pingAfterWake = function () {
      if (!state.workspace || !state.token) return;
      var now = Date.now();
      if (now - wakePingAt < 1500) return;
      wakePingAt = now;
      api.get('/api/ping').catch(function () {
        setTimeout(function () { api.get('/api/ping').catch(function () { /* ignore */ }); }, 900);
      });
      if (state.cm) {
        setTimeout(function () { if (state.cm) state.cm.refresh(); }, 60);
      }
      scheduleMinimapRender();
      if (activeTab() && activeTab().dirty) scheduleAutoSave();
    };
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) pingAfterWake();
    });
    window.addEventListener('focus', pingAfterWake);
    window.addEventListener('pageshow', pingAfterWake);
    window.addEventListener('online', pingAfterWake);

    setInterval(function () {
      if (!state.token) return;
      api.get('/api/ping').catch(function () { /* server may be gone */ });
    }, 60000);
  }

  /* ---------- optional Repertorium reading mode ---------- */

  var REP_READER_DEFAULT = {
    view: 'doc', active: false, document_id: '', version_id: '', anchor: '', scroll_ratio: 0,
    sidebar_open: true, sidebar_tab: 'library', focus: false, fullscreen: false, font_size: 16,
    search: { query: '', format: '', status: '', per_document: 5, expanded: {},
      current_document_id: '', current_version_id: '', current_label: '', scroll_ratio: 0 }
  };

  function repClone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function repReader() {
    var rep = repState();
    if (!rep.reader || typeof rep.reader !== 'object') rep.reader = repClone(REP_READER_DEFAULT);
    if (!rep.reader.search) rep.reader.search = repClone(REP_READER_DEFAULT.search);
    return rep.reader;
  }

  function repState() {
    if (!state.repertorium) {
      state.repertorium = {
        enabled: false, runtime_path: '', exe_path: '', auto_start: true, status: {}, reader: repClone(REP_READER_DEFAULT),
        active: false, lib: { items: [], cursor: null, hasMore: false, loaded: false, filter: '' },
        current: null, currentDoc: null, librarySeq: 0, docSeq: 0, searchSeq: 0,
        anchorMap: {}, searchController: null, wide: false,
        minimapMarkdown: '', minimapLineHeight: 2.05, minimapContentHeight: 0, minimapLines: 0,
        minimapViewFrame: null,
        search: { groups: [], hasMore: false, cursor: null, total: 0, loading: false, ran: false },
        saveTimer: 0, scrollTimer: 0, bound: false
      };
    }
    return state.repertorium;
  }

  function repSaveReaderSoon() {
    var rep = repState();
    if (!state.token || !rep.enabled) return;
    clearTimeout(rep.saveTimer);
    rep.saveTimer = setTimeout(function () {
      var reader = repReader();
      reader.active = !!rep.active;
      api.put('/api/repertorium/reader', { reader: reader }).catch(function () { /* state save is best effort */ });
    }, 220);
  }

  function repApplyConfig(data) {
    var rep = repState();
    rep.enabled = !!data.enabled;
    rep.runtime_path = data.runtime_path || '';
    rep.exe_path = data.exe_path || '';
    rep.auto_start = data.auto_start !== false;
    rep.status = data.status || {};
    if (data.reader && typeof data.reader === 'object') rep.reader = data.reader;
    repReader();
    var btn = $('#reader-btn');
    if (btn) btn.classList.toggle('hidden', !rep.enabled);
    repUpdateBadge();
    if (!rep.enabled && rep.active) repExit();
  }

  function repUpdateBadge() {
    var rep = repState();
    var badge = $('#reader-conn-badge');
    if (!badge) return;
    if (!rep.enabled) { badge.textContent = '未启用'; badge.className = 'reader-badge'; return; }
    if (rep.status && rep.status.connected) {
      badge.textContent = 'Repertorium ' + (rep.status.version || '') + ' · ' + (rep.status.documents_total || 0) + ' 份';
      badge.className = 'reader-badge ok';
    } else {
      badge.textContent = '未连接';
      badge.className = 'reader-badge warn';
    }
  }

  function repInit() {
    var rep = repState();
    if (rep.bound) return;
    rep.bound = true;
    var safe = function (id, fn) { var el = $(id); if (el) el.addEventListener('click', fn); };
    safe('#reader-btn', function () { repToggle(); });
    safe('#reader-back', function () { repExit(); });
    safe('#reader-settings-btn', repOpenSettings);
    safe('#reader-empty-settings', repOpenSettings);
    safe('#reader-empty-search', function () { repOpenSearch(true); });
    safe('#reader-library-btn', function () { repShowSide('library'); repOpenSidebar(); });
    safe('#reader-outline-btn', function () { repShowSide('outline'); repOpenSidebar(); });
    safe('#reader-tab-library', function () { repShowSide('library'); });
    safe('#reader-tab-outline', function () { repShowSide('outline'); });
    safe('#reader-search-btn', function () { repOpenSearch(true); });
    safe('#reader-wide-btn', repToggleWide);
    safe('#reader-search-run', function () { repRunSearch(false); });
    safe('#reader-search-close', repCloseSearch);
    safe('#reader-library-more', function () { repLoadLibrary(false); });
    safe('#reader-search-more', function () { repRunSearch(true); });
    safe('#reader-focus-btn', function () { repToggleFocus(); });
    safe('#reader-fullscreen-btn', repToggleFullscreen);
    safe('#reader-reconnect-btn', function () { repReconnect(); });
    safe('#reader-find-prev', function () { repFindStep(-1); });
    safe('#reader-find-next', function () { repFindStep(1); });
    safe('#reader-find-close', function () { repCloseFind(true); });
    var filter = $('#reader-filter');
    if (filter) filter.addEventListener('input', function () { repState().lib.filter = filter.value || ''; repRenderLibrary(); });
    var font = $('#reader-font-size');
    if (font) font.addEventListener('change', function () {
      var r = repReader(); r.font_size = Math.max(13, Math.min(24, Number(font.value) || 16));
      repApplyReaderPrefs(); repSaveReaderSoon();
    });
    var input = $('#reader-search-input');
    if (input) {
      var timer = 0;
      input.addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(function () { if (input.value.trim()) repRunSearch(false); }, 480);
      });
      input.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); clearTimeout(timer); repRunSearch(false); }
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); repCloseSearch(); }
      });
    }
    var findInput = $('#reader-find-input');
    if (findInput) {
      var findTimer = 0;
      findInput.addEventListener('input', function () {
        clearTimeout(findTimer);
        findTimer = setTimeout(function () { repRunFind(findInput.value); }, 100);
      });
      findInput.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); repFindStep(ev.shiftKey ? -1 : 1); }
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); repCloseFind(true); }
      });
    }
    ['#reader-search-format', '#reader-search-status'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('change', function () { repRunSearch(false); });
    });
    var main = $('#reader-main');
    if (main) main.addEventListener('scroll', function () {
      var rep = repState();
      // The minimap viewport must follow every wheel/scroll frame; reader state
      // persistence and outline lookup stay debounced below.
      repScheduleMinimapView();
      clearTimeout(rep.scrollTimer);
      rep.scrollTimer = setTimeout(function () {
        var max = Math.max(1, main.scrollHeight - main.clientHeight);
        var ratio = Math.max(0, Math.min(1, main.scrollTop / max));
        var reader = repReader();
        if (reader.view === 'search') reader.search.scroll_ratio = ratio;
        else reader.scroll_ratio = ratio;
        repUpdateOutlineActive();
        repSaveReaderSoon();
      }, 160);
    });
    var article = $('#reader-article');
    if (article) article.addEventListener('click', function (ev) {
      var a = ev.target.closest('a');
      if (!a) return;
      if (a.classList.contains('reader-rep-link')) {
        ev.preventDefault();
        repOpenRepUrl(a.getAttribute('data-rep-url') || '');
      } else if (a.classList.contains('reader-unresolved')) {
        ev.preventDefault();
      } else if ((a.getAttribute('href') || '').charAt(0) === '#') {
        ev.preventDefault();
        repJumpToAnchor((a.getAttribute('href') || '').slice(1));
      }
    });
    if (article) article.addEventListener('mousedown', function (ev) {
      var wrap = ev.target.closest ? ev.target.closest('.reader-table-wrap') : null;
      if (!wrap || ev.button !== 0 || wrap.scrollWidth <= wrap.clientWidth + 1) return;
      if (ev.target.closest('a, button, input, select, textarea')) return;
      var startX = ev.clientX, startLeft = wrap.scrollLeft;
      wrap.classList.add('dragging');
      ev.preventDefault();
      var onMove = function (e) { wrap.scrollLeft = startLeft - (e.clientX - startX); };
      var onUp = function () {
        wrap.classList.remove('dragging');
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
    var mini = $('#reader-minimap');
    if (mini) {
      var miniScroll = function (ev) {
        var mainNow = $('#reader-main');
        if (!mainNow) return;
        var rect = mini.getBoundingClientRect();
        var contentHeight = repState().minimapContentHeight || rect.height;
        var ratio = Math.max(0, Math.min(1, (ev.clientY - rect.top) / Math.max(1, contentHeight)));
        var maxScroll = Math.max(0, mainNow.scrollHeight - mainNow.clientHeight);
        mainNow.scrollTop = Math.max(0, Math.min(maxScroll, ratio * mainNow.scrollHeight - mainNow.clientHeight / 2));
        repScheduleMinimapView();
      };
      mini.addEventListener('mousedown', function (ev) {
        if (ev.button !== 0) return;
        ev.preventDefault();
        miniScroll(ev);
        var onMiniMove = function (e) { miniScroll(e); };
        var onMiniUp = function () {
          document.removeEventListener('mousemove', onMiniMove);
          document.removeEventListener('mouseup', onMiniUp);
        };
        document.addEventListener('mousemove', onMiniMove);
        document.addEventListener('mouseup', onMiniUp);
      });
      mini.addEventListener('wheel', function (ev) {
        ev.preventDefault();
        var mainNow = $('#reader-main');
        if (!mainNow) return;
        mainNow.scrollTop += ev.deltaY;
        repScheduleMinimapView();
      }, { passive: false });
      var miniResizeTimer = 0;
      window.addEventListener('resize', function () {
        if (!repState().active) return;
        clearTimeout(miniResizeTimer);
        miniResizeTimer = setTimeout(function () { repRenderReaderMinimap(); repUpdateMinimapView(); }, 140);
      });
    }
    var results = $('#reader-search-results');
    if (results) results.addEventListener('click', function (ev) {
      var more = ev.target.closest('[data-rep-more-group]');
      if (more) {
        var r = repReader();
        r.search.per_document = Math.min(20, (Number(r.search.per_document) || 5) + 5);
        repRunSearch(false);
        return;
      }
      var hit = ev.target.closest('[data-rep-hit]');
      if (hit) repOpenHit(hit.getAttribute('data-rep-hit'));
      var head = ev.target.closest('[data-rep-group-head]');
      if (head) {
        var docId = head.getAttribute('data-rep-group-head');
        var r2 = repReader();
        r2.search.expanded[docId] = !r2.search.expanded[docId];
        repRenderSearchResults();
        repSaveReaderSoon();
      }
    });
    var lib = $('#reader-library-list');
    if (lib) lib.addEventListener('click', function (ev) {
      var row = ev.target.closest('[data-rep-doc]');
      if (!row) return;
      repOpenDocument(row.getAttribute('data-rep-doc'), row.getAttribute('data-rep-version') || '', '');
    });
    var outline = $('#reader-outline');
    if (outline) outline.addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-rep-anchor]');
      if (btn) repJumpToAnchor(btn.getAttribute('data-rep-anchor') || '');
    });
    document.addEventListener('fullscreenchange', function () {
      var r = repReader();
      r.fullscreen = !!(document.fullscreenElement && document.fullscreenElement.id === 'reader-workspace');
      var b = $('#reader-fullscreen-btn');
      if (b) b.textContent = r.fullscreen ? '退出全屏' : '全屏';
      repSaveReaderSoon();
    });
    api.get('/api/repertorium/config').then(repApplyConfig).catch(function () {
      var rep = repState(); rep.enabled = false; repApplyConfig(rep);
    });
  }

  function repOpenSettings() {
    var rep = repState();
    var root = $('#modal-root');
    if (!root.classList.contains('hidden')) cancelModal();
    root.classList.remove('hidden');
    root.innerHTML = '<div class="modal wide rep-settings-modal" role="dialog" aria-modal="true" aria-label="资料阅读接入设置">' +
      '<div class="modal-head"><div><div class="modal-title">设置 · 资料阅读（Repertorium）</div>' +
      '<div class="modal-sub">可选本机模块，默认关闭。只保存 runtime.json 路径，不保存令牌；令牌每次连接从发现文件重读。</div></div>' +
      '<button class="modal-close" id="rep-set-close">' + icon('close') + '</button></div>' +
      '<div class="modal-body"><label class="field-label" for="rep-runtime-path">Repertorium runtime.json 发现文件</label>' +
      '<div class="rep-path-row"><input id="rep-runtime-path" class="text-input" spellcheck="false" autocomplete="off" value="' + esc(rep.runtime_path || '') + '" placeholder="例如 D:\\tabularium\\repertorium-data\\runtime.json">' +
      '<button id="rep-browse-open" class="ghost-btn small-btn">浏览…</button></div>' +
      '<div class="rep-path-actions"><button id="rep-use-hint" class="ghost-btn small-btn">填入默认提示路径</button><span class="rep-help">未保存启用前，不会向 Repertorium 发任何请求。</span></div>' +
      '<label class="field-label" for="rep-exe-path" style="margin-top:12px">Repertorium.exe 程序路径（自动联动用，可手动选择）</label>' +
      '<div class="rep-path-row"><input id="rep-exe-path" class="text-input" spellcheck="false" autocomplete="off" value="' + esc(rep.exe_path || '') + '" placeholder="例如 D:\\tabularium\\Repertorium.exe">' +
      '<button id="rep-browse-exe" class="ghost-btn small-btn">选择 EXE…</button></div>' +
      '<div id="rep-browse-box" class="rep-browse hidden"></div>' +
      '<label class="rep-auto-row"><input type="checkbox" id="rep-auto-start"' + (rep.auto_start !== false ? ' checked' : '') + '><span>使用资料库时自动联动启动 Repertorium<small>只启动上面手工选择的 Repertorium.exe，使用同一 data 目录；不自动搜索未知 exe、不安装、不自动配置。未勾选时需手动启动，再点资料库顶部的「重连」。</small></span></label>' +
      '<div id="rep-test-result" class="rep-test-result">当前状态：' + (rep.enabled ? '已启用' : '未启用') + (rep.status && rep.status.connected ? ' · 上次连接 Repertorium ' + esc(rep.status.version || '') : '') + '</div>' +
      '<div class="rep-settings-note">测试连接会显式请求 <code>/health</code> 和 <code>/documents?limit=1</code>，只显示脱敏后的应用版本、API 版本和资料数。保存并启用后，页面只调用 Tabularium 的同源代理；禁用不会删除阅读现场。</div></div>' +
      '<div class="modal-foot"><button id="rep-disable" class="ghost-btn"' + (rep.enabled ? '' : ' disabled') + '>禁用接入</button><span class="modal-foot-gap"></span>' +
      '<button id="rep-set-cancel" class="ghost-btn">取消</button><button id="rep-test" class="ghost-btn">测试连接</button>' +
      '<button id="rep-enable" class="primary-btn">保存并启用</button></div></div>';
    var pathInput = $('#rep-runtime-path');
    var exeInput = $('#rep-exe-path');
    var autoStartInput = $('#rep-auto-start');
    var result = $('#rep-test-result');
    var setResult = function (text, kind) {
      result.textContent = text;
      result.className = 'rep-test-result' + (kind ? ' ' + kind : '');
    };
    var close = function () { state.modalCancel = null; closeModal(); };
    state.modalCancel = close;
    $('#rep-set-close').addEventListener('click', close);
    $('#rep-set-cancel').addEventListener('click', close);
    $('#rep-use-hint').addEventListener('click', function () { pathInput.value = 'repertorium-data\\runtime.json'; pathInput.focus(); });
    var browseDir = function (dir, mode) {
      api.get(withQuery('/api/repertorium/browse', 'path', dir || '')).then(function (data) {
        var box = $('#rep-browse-box');
        if (!box) return;
        box.classList.remove('hidden');
        box.innerHTML = '<div class="rep-browse-head"><button class="ghost-btn small-btn" id="rep-browse-up"' + (data.parent ? '' : ' disabled') + '>上一级</button><span>' + esc(data.path || '') + '</span></div>' +
          (mode === 'exe' ? (data.exes || []) : (data.runtimes || [])).map(function (item) {
            return '<button class="rep-browse-item runtime" data-rep-pick="' + esc(item.path) + '">' + esc(item.name) + ' · ' + esc(item.path) + '</button>';
          }).join('') +
          (data.dirs || []).map(function (item) {
            return '<button class="rep-browse-item" data-rep-dir="' + esc(item.path) + '">▸ ' + esc(item.name) + '</button>';
          }).join('') + (!(data.runtimes || []).length && !(data.dirs || []).length ? '<div class="rep-browse-empty">这个目录里没有子目录或 runtime.json</div>' : '');
        var up = $('#rep-browse-up');
        if (up) up.addEventListener('click', function () { browseDir(data.parent || data.path, mode); });
        $$('[data-rep-dir]', box).forEach(function (btn) { btn.addEventListener('click', function () { browseDir(btn.getAttribute('data-rep-dir'), mode); }); });
        $$('[data-rep-pick]', box).forEach(function (btn) { btn.addEventListener('click', function () {
          (mode === 'exe' ? exeInput : pathInput).value = btn.getAttribute('data-rep-pick') || '';
          box.classList.add('hidden');
          setResult(mode === 'exe' ? '已选择 Repertorium.exe。' : '已选择发现文件，请点击「测试连接」。', '');
        }); });
      }).catch(function (err) { setResult(err.message, 'error'); });
    };
    $('#rep-browse-open').addEventListener('click', function () { browseDir(pathInput.value.trim(), 'runtime'); });
    $('#rep-browse-exe').addEventListener('click', function () { browseDir(exeInput.value.trim() || pathInput.value.trim(), 'exe'); });
    $('#rep-test').addEventListener('click', function () {
      var btn = $('#rep-test');
      btn.disabled = true; btn.textContent = '测试中…';
      setResult('正在读取发现文件并测试连接…', '');
      api.post('/api/repertorium/test', { runtime_path: pathInput.value.trim() }).then(function (data) {
        var r = data.result || {};
        setResult('连接成功：' + (r.app_id || 'Repertorium') + ' ' + (r.version || '') + ' · API ' + (r.api_version || '') + ' · 资料 ' + (r.documents_total || 0) + ' 份' + (r.reading_spec ? ' · 阅读规范 ' + r.reading_spec : ''), 'ok');
      }).catch(function (err) { setResult('连接失败：' + err.message, 'error'); }).then(function () { btn.disabled = false; btn.textContent = '测试连接'; });
    });
    $('#rep-enable').addEventListener('click', function () {
      var btn = $('#rep-enable');
      btn.disabled = true; btn.textContent = '正在连接…';
      setResult('正在测试并保存启用状态…', '');
      api.put('/api/repertorium/config', { enabled: true, runtime_path: pathInput.value.trim(), exe_path: exeInput.value.trim(), auto_start: !!(autoStartInput && autoStartInput.checked) }).then(function (data) {
        repApplyConfig(data);
        close();
        toast('资料阅读已启用', 'ok');
        if (rep.enabled) repEnter();
      }).catch(function (err) { setResult('未启用：' + err.message, 'error'); }).then(function () { btn.disabled = false; btn.textContent = '保存并启用'; });
    });
    $('#rep-disable').addEventListener('click', function () {
      api.put('/api/repertorium/config', { enabled: false, runtime_path: pathInput.value.trim(), exe_path: exeInput.value.trim(), auto_start: !!(autoStartInput && autoStartInput.checked) }).then(function (data) {
        repApplyConfig(data);
        close();
        toast('资料阅读已禁用，阅读现场已保留', 'ok');
      }).catch(function (err) { setResult(err.message, 'error'); });
    });
    pathInput.focus();
    pathInput.select();
  }

  var repFind = { marks: [], index: -1 };

  function repClearFindMarks() {
    var article = $('#reader-article');
    if (article) {
      $$('mark.reader-find-hit', article).forEach(function (mark) {
        if (mark.parentNode) {
          var parent = mark.parentNode;
          parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
          parent.normalize();
        }
      });
    }
    repFind.marks = [];
    repFind.index = -1;
    var count = $('#reader-find-count'); if (count) count.textContent = '0 / 0';
  }

  function repOpenFind() {
    var rep = repState();
    if (!rep.active) return;
    if (!rep.currentDoc || !$('#reader-article') || $('#reader-article').classList.contains('hidden')) {
      toast('先打开一份资料，再按 Ctrl+F 查找本文档', 'error');
      return;
    }
    if (repReader().view === 'search') repCloseSearch();
    var bar = $('#reader-find-bar'); if (!bar) return;
    bar.classList.remove('hidden');
    var input = $('#reader-find-input');
    if (input) { input.focus(); input.select(); if (input.value.trim()) repRunFind(input.value); }
  }

  function repFindFocusAllowed() {
    var ae = document.activeElement;
    if (!ae || ae === document.body) return true;
    if (ae.id === 'reader-find-input') return true;
    if (ae.closest && ae.closest('#reader-toolbar')) return true;
    if (ae.closest && ae.closest('#reader-article')) return true;
    if (ae.id === 'reader-main') return true;
    return false;
  }

  function repCloseFind(restoreFocus) {
    var bar = $('#reader-find-bar'); if (bar) bar.classList.add('hidden');
    repClearFindMarks();
    if (restoreFocus && repState().active) {
      var article = $('#reader-article');
      if (article && !article.classList.contains('hidden')) setTimeout(function () { article.focus(); }, 0);
    }
  }

  function repRunFind(query) {
    repClearFindMarks();
    var q = String(query || '').trim();
    var article = $('#reader-article');
    if (!q || !article || article.classList.contains('hidden')) return;
    if (!document.createTreeWalker) return;
    var walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        var parent = node.parentElement;
        if (!parent || parent.closest('.reader-table-locator, .reader-find-hit')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = [], node;
    while ((node = walker.nextNode())) nodes.push(node);
    var lower = q.toLowerCase();
    var marks = [];
    nodes.forEach(function (textNode) {
      var raw = textNode.nodeValue || '';
      var lc = raw.toLowerCase();
      var idx = lc.indexOf(lower);
      if (idx < 0) return;
      var frag = document.createDocumentFragment(), last = 0, pos = idx;
      while (pos >= 0) {
        frag.appendChild(document.createTextNode(raw.slice(last, pos)));
        var mark = document.createElement('mark');
        mark.className = 'reader-find-hit';
        mark.textContent = raw.slice(pos, pos + q.length);
        frag.appendChild(mark); marks.push(mark);
        last = pos + q.length;
        pos = lc.indexOf(lower, last);
      }
      frag.appendChild(document.createTextNode(raw.slice(last)));
      if (textNode.parentNode) textNode.parentNode.replaceChild(frag, textNode);
    });
    repFind.marks = marks;
    if (marks.length) {
      repFind.index = 0;
      marks[0].classList.add('active');
      var count = $('#reader-find-count'); if (count) count.textContent = '1 / ' + marks.length;
      repFindScroll(marks[0]);
    } else {
      var count2 = $('#reader-find-count'); if (count2) count2.textContent = '0 / 0';
    }
  }

  function repFindScroll(mark) {
    var main = $('#reader-main'); if (!main || !mark) return;
    var mr = main.getBoundingClientRect(), xr = mark.getBoundingClientRect();
    main.scrollTop += xr.top - mr.top - main.clientHeight / 2;
  }

  function repFindStep(direction) {
    if (!repFind.marks.length) return;
    if (repFind.index >= 0 && repFind.marks[repFind.index]) repFind.marks[repFind.index].classList.remove('active');
    repFind.index = (repFind.index + direction + repFind.marks.length) % repFind.marks.length;
    var mark = repFind.marks[repFind.index];
    mark.classList.add('active');
    repFindScroll(mark);
    var count = $('#reader-find-count'); if (count) count.textContent = (repFind.index + 1) + ' / ' + repFind.marks.length;
  }

  function repReconnect() {
    var rep = repState();
    if (!rep.enabled) { repOpenSettings(); return; }
    toast('正在连接 / 联动启动 Repertorium…', 'ok');
    api.post('/api/repertorium/start', {}).then(function (data) {
      var r = data.result || {};
      rep.status = { connected: true, version: r.version || '', documents_total: r.documents_total || 0 };
      repUpdateBadge();
      rep.lib.loaded = false;
      repLoadLibrary(true);
      var r0 = repReader();
      if (r0.document_id) repOpenDocument(r0.document_id, r0.version_id || '', r0.anchor || '', { restore: true });
      toast(data.started ? '已联动启动 Repertorium 并重连' : '已重新连接 Repertorium', 'ok');
    }).catch(function (err) { toast('重连失败：' + err.message, 'error'); repUpdateBadge(); });
  }

  function repToggle() {
    var rep = repState();
    if (rep.active) repExit();
    else repEnter();
  }

  function repNumberArticleLines(article) {
    if (!article) return;
    var line = 0;
    Array.prototype.forEach.call(article.children, function (el) {
      if (!el || el.tagName === 'A' || el.classList.contains('reader-table-hint')) return;
      if (!(el.textContent || '').trim() && !(el.matches && el.matches('.reader-table-block,hr,pre,img'))) return;
      if (el.matches && el.matches('h1,h2,h3,h4,h5,h6,p,ul,ol,pre,blockquote,hr,.reader-table-block')) {
        line++;
        el.setAttribute('data-rep-line', String(line));
      }
    });
    article.classList.add('line-numbers');
  }

  function repNumberTableRows(article, tablesMeta) {
    if (!article) return;
    var tables = $$('table', article);
    var meta = Array.isArray(tablesMeta) ? tablesMeta : [];
    tables.forEach(function (table, ti) {
      var origin = meta[ti] && Number(meta[ti].origin_row) > 0 ? Number(meta[ti].origin_row) : 1;
      for (var r = 0; r < table.rows.length; r++) {
        var row = table.rows[r];
        var cell = row.querySelector('.reader-rownum');
        if (!cell) {
          var inHead = row.parentNode && row.parentNode.tagName === 'THEAD';
          cell = document.createElement(inHead ? 'th' : 'td');
          cell.className = 'reader-rownum';
          row.insertBefore(cell, row.firstChild);
        }
        cell.textContent = String(origin + r);
        cell.title = '源行号 ' + (origin + r);
      }
    });
  }

  function repShowReaderMinimap(show) {
    var mini = $('#reader-minimap'), ws = $('#reader-workspace');
    if (!mini) return;
    mini.classList.toggle('hidden', !show);
    if (ws) ws.classList.toggle('has-reader-minimap', !!show);
    if (show) {
      repRenderReaderMinimap();
      repUpdateMinimapView();
    }
  }

  function repMinimapVisualLines(article) {
    var out = [];
    var add = function (text, key, alpha, chunk) {
      var value = String(text || '').replace(/\s+/g, ' ').trim();
      if (!value) return;
      chunk = chunk || 76;
      for (var p = 0; p < value.length; p += chunk) out.push({ text: value.slice(p, p + chunk), key: key, alpha: alpha == null ? 0.72 : alpha });
    };
    Array.prototype.forEach.call(article.children, function (el) {
      if (!el || el.tagName === 'A' || el.classList.contains('reader-table-hint')) return;
      var tag = el.tagName.toLowerCase();
      if (!(el.textContent || '').trim() && !el.classList.contains('reader-table-block') && tag !== 'hr') return;
      if (/^h[1-6]$/.test(tag)) {
        add(el.textContent, 'heading', 1, 64);
      } else if (tag === 'p') {
        add(el.textContent, 'text', 0.72, 76);
      } else if (tag === 'blockquote') {
        add(el.textContent, 'quote', 0.72, 76);
      } else if (tag === 'ul' || tag === 'ol') {
        $$('li', el).forEach(function (li) {
          var clone = li.cloneNode(true);
          $$('ul,ol', clone).forEach(function (sub) { if (sub.parentNode) sub.parentNode.removeChild(sub); });
          add(clone.textContent, 'list', 0.85, 72);
        });
      } else if (el.classList.contains('reader-table-block')) {
        var table = el.querySelector('table');
        if (table) {
          Array.prototype.forEach.call(table.rows, function (row) {
            var cells = [];
            Array.prototype.forEach.call(row.cells, function (cell) { if (!cell.classList.contains('reader-rownum')) cells.push(cell.textContent); });
            add(cells.join(' | '), 'table', 0.72, 88);
          });
        }
      } else if (tag === 'pre') {
        String(el.textContent || '').split('\n').forEach(function (line) { add(line, 'code', 0.85, 88); });
      } else if (tag === 'hr') {
        add('────────────────', 'hr', 0.7, 88);
      }
    });
    return out;
  }

  function repRenderReaderMinimap() {
    var rep = repState();
    if (!rep.active) return;
    var article = $('#reader-article'), mini = $('#reader-minimap'), canvas = $('#reader-minimap-canvas');
    if (!article || !mini || !canvas || article.classList.contains('hidden') || mini.classList.contains('hidden')) return;
    var surface = minimapPrepareSurface(mini, canvas);
    if (!surface) return;
    var dpr = surface.dpr, width = surface.width, height = surface.height;
    var ctx = surface.ctx, colors = surface.colors;
    var ws = $('#reader-workspace');
    if (ws) ws.style.setProperty('--reader-mini-w', width + 'px');
    var lines = repMinimapVisualLines(article);
    var total = lines.length;
    rep.minimapLines = total;
    if (!total) {
      rep.minimapContentHeight = 0;
      repUpdateMinimapView();
      return;
    }
    var lineHeight = 2 / dpr;
    var fontPx = 2 / dpr;
    var rows = Math.max(1, Math.floor(height / lineHeight));
    var sampled = total > rows;
    var contentHeight = sampled ? height : total * lineHeight;
    rep.minimapLineHeight = contentHeight / total;
    rep.minimapContentHeight = contentHeight;
    ctx.font = '400 ' + fontPx + 'px "Cascadia Mono", Consolas, "Microsoft YaHei", monospace';
    ctx.textBaseline = 'top';
    var entries = [];
    if (sampled) {
      var ratio = total / rows;
      for (var row = 0; row < rows; row++) {
        var lineNo = row === 0 ? 0 : (row === rows - 1 ? total - 1 : Math.round(row * ratio + ratio / 2));
        entries.push(lines[lineNo]);
      }
    } else {
      entries = lines;
    }
    var maxWidth = 160;
    entries.forEach(function (e) { if (e.text.trim()) maxWidth = Math.max(maxWidth, ctx.measureText(e.text).width); });
    var colorFor = function (token) {
      if (token.key === 'heading') return colors.heading;
      if (token.key === 'quote') return colors.quote;
      if (token.key === 'list') return colors.list;
      if (token.key === 'table') return colors.attribute || colors.number;
      if (token.key === 'code') return colors.code;
      if (token.key === 'hr') return colors.hr;
      return colors.text;
    };
    entries.forEach(function (e, row) {
      minimapDrawTokenLine(ctx, [e], row * lineHeight, width, maxWidth, colorFor);
    });
    ctx.globalAlpha = 1;
    repUpdateMinimapView();
  }

  function repScheduleMinimapView() {
    var rep = repState();
    if (rep.minimapViewFrame) return;
    rep.minimapViewFrame = requestAnimationFrame(function () {
      rep.minimapViewFrame = null;
      repUpdateMinimapView();
    });
  }

  function repUpdateMinimapView() {
    var rep = repState();
    if (!rep.active) return;
    var main = $('#reader-main'), mini = $('#reader-minimap'), view = $('#reader-minimap-view');
    if (!main || !mini || !view || mini.classList.contains('hidden')) return;
    var height = Math.max(1, mini.clientHeight);
    var contentHeight = Math.min(height, rep.minimapContentHeight || height);
    var totalLines = Math.max(1, rep.minimapLines || 1);
    var lineHeight = rep.minimapLineHeight || 2.05;
    var scrollHeight = Math.max(1, main.scrollHeight);
    var topRatio = Math.max(0, Math.min(1, main.scrollTop / scrollHeight));
    var bottomRatio = Math.max(0, Math.min(1, (main.scrollTop + main.clientHeight) / scrollHeight));
    var first = Math.max(0, Math.min(totalLines - 1, Math.floor(topRatio * totalLines)));
    var last = Math.max(first, Math.min(totalLines - 1, Math.ceil(bottomRatio * totalLines) - 1));
    minimapPlaceViewport(view, height, contentHeight, totalLines, lineHeight, first, last);
  }

  function repApplyWide(on) {
    var rep = repState();
    rep.wide = !!on;
    var ws = $('#reader-workspace');
    if (ws) ws.classList.toggle('reader-wide', rep.wide);
    var btn = $('#reader-wide-btn');
    if (btn) {
      btn.classList.toggle('active', rep.wide);
      btn.setAttribute('aria-pressed', rep.wide ? 'true' : 'false');
    }
  }

  function repToggleWide() {
    if (!repState().active) return;
    repApplyWide(!repState().wide);
  }

  function repResetWide() {
    repApplyWide(false);
  }

  function repDetectWideTables(article) {
    if (!article) return;
    var anyWide = false;
    $$('table', article).forEach(function (table) {
      var maxCols = 0;
      for (var r = 0; r < Math.min(table.rows.length, 6); r++) {
        var count = 0, cells = table.rows[r].cells || [];
        for (var c = 0; c < cells.length; c++) count += Math.max(1, Number(cells[c].colSpan) || 1);
        if (count > maxCols) maxCols = count;
      }
      var wrap = table.parentNode;
      if (!wrap || !wrap.classList || !wrap.classList.contains('reader-table-wrap')) return;
      wrap.setAttribute('data-rep-cols', String(maxCols));
      if (maxCols < 8) return;
      anyWide = true;
      table.classList.add('reader-wide-table');
      wrap.classList.add('reader-wide-wrap');
      var hint = document.createElement('div');
      hint.className = 'reader-table-hint';
      hint.textContent = '宽表 · ' + maxCols + ' 列 · 左右滑动或按住表格拖动查看全部字段；首列固定。';
      wrap.parentNode.insertBefore(hint, wrap);
    });
    repApplyWide(anyWide);
  }

  function repApplyReaderPrefs() {
    var rep = repState();
    var r = repReader();
    var ws = $('#reader-workspace');
    if (!ws) return;
    ws.classList.toggle('sidebar-closed', !r.sidebar_open);
    ws.classList.toggle('reader-focus', !!r.focus);
    var font = $('#reader-font-size');
    if (font) font.value = String(r.font_size || 16);
    var article = $('#reader-article');
    if (article) article.style.fontSize = (r.font_size || 16) + 'px';
    var fb = $('#reader-focus-btn');
    if (fb) fb.classList.toggle('active', !!r.focus);
    var sb = $('#reader-sidebar');
    if (sb) sb.classList.toggle('hidden', !r.sidebar_open);
    repShowSide(r.sidebar_tab || 'library', true);
  }

  function repEnter() {
    var rep = repState();
    if (rep.active) return;
    if (!rep.enabled) { repOpenSettings(); return; }
    var welcome = $('#welcome'), editor = $('#editor-area'), doc = $('#doc-preview'), ws = $('#reader-workspace');
    if (!ws) return;
    state.readerReturn = {
      welcomeHidden: welcome ? welcome.classList.contains('hidden') : true,
      editorHidden: editor ? editor.classList.contains('hidden') : true,
      docHidden: doc ? doc.classList.contains('hidden') : true,
      editorVisible: state.editorVisible, previewPath: state.previewPath
    };
    rep.active = true;
    state.welcomeOverReader = false;
    var r = repReader();
    r.active = true;
    document.body.classList.add('reader-mode');
    if (welcome) welcome.classList.add('hidden');
    if (editor) editor.classList.add('hidden');
    if (doc) doc.classList.add('hidden');
    ws.classList.remove('hidden');
    repApplyReaderPrefs();
    repUpdateBadge();
    var restoreView = r.view;
    repLoadLibrary(true);
    if (r.document_id) {
      repOpenDocument(r.document_id, r.version_id || '', r.anchor || '', { restore: true, keepSearch: restoreView === 'search' });
    } else {
      repShowEmpty();
    }
    if (restoreView === 'search' && r.search.query) repOpenSearch(false);
    repSaveReaderSoon();
  }

  function repExit() {
    var rep = repState();
    if (!rep.active) return;
    repCloseFind();
    if (document.fullscreenElement && document.fullscreenElement.id === 'reader-workspace' && document.exitFullscreen) {
      try { document.exitFullscreen(); } catch (err) { /* ignore */ }
    }
    if (state.welcomeOverReader) {
      // Closing the reader while Welcome is layered over it must leave Welcome open.
      state.welcomeOverReader = false;
      var wsOver = $('#reader-workspace');
      if (wsOver) wsOver.classList.add('hidden');
      var welcomeOver = $('#welcome'), editorOver = $('#editor-area');
      if (welcomeOver) welcomeOver.classList.remove('hidden');
      if (editorOver) editorOver.classList.add('hidden');
      state.editorVisible = false;
      rep.active = false;
      document.body.classList.remove('reader-mode');
      repReader().active = false;
      repSaveReaderSoon();
      updateWelcome();
      updatePinButton();
      updateProjectChip();
      return;
    }
    var ws = $('#reader-workspace');
    if (ws) ws.classList.add('hidden');
    var snap = state.readerReturn || {};
    var welcome = $('#welcome'), editor = $('#editor-area'), doc = $('#doc-preview');
    if (welcome) welcome.classList.toggle('hidden', snap.welcomeHidden !== false && !!state.active);
    if (editor) editor.classList.toggle('hidden', snap.editorHidden !== false && !!state.active);
    if (doc) doc.classList.toggle('hidden', snap.docHidden !== false);
    if (typeof snap.editorVisible === 'boolean') state.editorVisible = snap.editorVisible;
    if (typeof snap.previewPath === 'string') state.previewPath = snap.previewPath;
    if (state.active && state.editorVisible) {
      if (welcome) welcome.classList.add('hidden');
      if (editor) editor.classList.remove('hidden');
      if (state.cm) setTimeout(function () { state.cm.focus(); }, 0);
    }
    rep.active = false;
    document.body.classList.remove('reader-mode');
    repReader().active = false;
    repSaveReaderSoon();
  }

  function repShowEmpty() {
    var rep = repState();
    var empty = $('#reader-empty'), article = $('#reader-article'), search = $('#reader-search-panel'), warning = $('#reader-warning');
    if (empty) empty.classList.remove('hidden');
    if (article) article.classList.add('hidden');
    if (search) search.classList.add('hidden');
    if (warning) warning.classList.add('hidden');
    repShowReaderMinimap(false);
  }

  function repShowSide(tab, quiet) {
    var r = repReader();
    r.sidebar_tab = tab === 'outline' ? 'outline' : 'library';
    ['#reader-tab-library', '#reader-tab-outline'].forEach(function (id, i) {
      var el = $(id); if (el) el.classList.toggle('active', (i === 0) === (r.sidebar_tab === 'library'));
    });
    var lp = $('#reader-library-pane'), op = $('#reader-outline-pane');
    if (lp) lp.classList.toggle('hidden', r.sidebar_tab !== 'library');
    if (op) op.classList.toggle('hidden', r.sidebar_tab !== 'outline');
    if (!quiet) repSaveReaderSoon();
  }

  function repOpenSidebar() {
    var r = repReader();
    r.sidebar_open = true;
    repApplyReaderPrefs();
    repSaveReaderSoon();
  }

  function repToggleSidebar() {
    var r = repReader();
    r.sidebar_open = !r.sidebar_open;
    repApplyReaderPrefs();
    repSaveReaderSoon();
  }

  function repToggleFocus() {
    var r = repReader();
    r.focus = !r.focus;
    repApplyReaderPrefs();
    repSaveReaderSoon();
  }

  function repToggleFullscreen() {
    var ws = $('#reader-workspace');
    if (!ws) return;
    if (document.fullscreenElement) {
      if (document.exitFullscreen) document.exitFullscreen().catch(function () {});
      return;
    }
    if (ws.requestFullscreen) ws.requestFullscreen().catch(function () { toast('无法进入全屏，请使用 F11', 'error'); });
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {});
  }

  function repLoadLibrary(reset) {
    var rep = repState();
    if (!rep.enabled) return Promise.resolve();
    if (rep.libraryLoading) return rep.libraryLoading;
    var lib = rep.lib;
    if (!reset && !lib.hasMore && lib.loaded) return Promise.resolve();
    var cursor = reset ? '' : (lib.cursor || '');
    var q = 'limit=100' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : '');
    var task = api.get('/api/repertorium/documents?' + q).then(function (data) {
      var items = Array.isArray(data.items) ? data.items : [];
      lib.items = reset ? items : lib.items.concat(items);
      lib.cursor = data.next_cursor || null;
      lib.hasMore = !!data.has_more;
      lib.loaded = true;
      rep.status = Object.assign({}, rep.status || {}, { connected: true, documents_total: Number(data.total) || lib.items.length });
      repUpdateBadge();
      repRenderLibrary();
      var emptyText = $('#reader-empty p');
      if (emptyText) emptyText.textContent = lib.items.length ? '从左侧资料库打开一份资料，或按 Alt+Q 按文件名分组搜索。' : '资料库目前为空。请先在 Repertorium 分析台导入资料，或到接入设置检查连接。';
    }).catch(function (err) {
      lib.loaded = true;
      var list = $('#reader-library-list');
      if (list) list.innerHTML = '<div class="reader-error">' + esc(err.message || '资料服务未连接') + '</div>';
      rep.status = Object.assign({}, rep.status || {}, { connected: false });
      repUpdateBadge();
      var badge = $('#reader-conn-badge');
      if (badge) { badge.textContent = '未连接'; badge.className = 'reader-badge warn'; }
      var empty = $('#reader-empty');
      if (empty && !rep.active) return;
      if (empty && (!rep.current || !rep.currentDoc)) {
        var p = empty.querySelector('p');
        if (p) p.textContent = '资料服务未连接：' + (err.message || '请启动 Repertorium 后重试');
      }
    }).then(function () { rep.libraryLoading = null; });
    rep.libraryLoading = task;
    return task;
  }

  function repRenderLibrary() {
    var rep = repState();
    var list = $('#reader-library-list');
    if (!list) return;
    var filter = String(rep.lib.filter || '').trim().toLowerCase();
    var items = rep.lib.items.filter(function (item) {
      if (!filter) return true;
      return [item.source_name, item.title, item.format, item.status, item.document_id].join(' ').toLowerCase().indexOf(filter) >= 0;
    });
    var currentId = rep.current && rep.current.document_id;
    list.innerHTML = items.length ? items.map(function (item) {
      return '<button class="reader-lib-row' + (item.document_id === currentId ? ' active' : '') + '" data-rep-doc="' + esc(item.document_id) + '" data-rep-version="' + esc(item.version_id || '') + '">' +
        '<span class="reader-lib-file">' + esc(item.source_name || item.title || item.document_id) + '</span>' +
        (item.title && item.title !== item.source_name ? '<span class="reader-lib-title">' + esc(item.title) + '</span>' : '') +
        '<span class="reader-lib-meta"><span class="reader-mini-badge">' + esc(String(item.format || '').toUpperCase()) + '</span>' +
        '<span class="reader-mini-badge' + (item.status === 'partial' ? ' partial' : '') + '">' + (item.status === 'partial' ? '部分可用' : '完整') + '</span>' +
        (Number(item.warnings_count) ? '<span>' + Number(item.warnings_count) + ' 警告</span>' : '') + '</span></button>';
    }).join('') : '<div class="reader-empty-list">' + (rep.lib.loaded ? '没有匹配的资料' : '正在读取资料库…') + '</div>';
    var more = $('#reader-library-more');
    if (more) more.classList.toggle('hidden', !rep.lib.hasMore);
  }

  function repShowMarkdownError(message) {
    var article = $('#reader-article'), warning = $('#reader-warning');
    if (warning) warning.classList.add('hidden');
    repShowReaderMinimap(false);
    if (article) {
      article.classList.remove('hidden');
      article.innerHTML = '<div class="reader-empty"><h2>暂时无法打开资料</h2><p>' + esc(message || '资料不存在或已移除') + '</p></div>';
    }
  }

  function repOpenDocument(docId, versionId, anchor, opts) {
    opts = opts || {};
    var rep = repState();
    if (!docId) return;
    var seq = ++rep.docSeq;
    repCloseFind();
    repResetWide();
    var base = '/api/repertorium/documents/' + encodeURIComponent(docId);
    var vq = versionId ? '?version=' + encodeURIComponent(versionId) : '';
    repShowEmpty();
    var article = $('#reader-article');
    if (article) { article.classList.remove('hidden'); article.innerHTML = '<div class="reader-loading">正在读取资料…</div>'; }
    var empty = $('#reader-empty'); if (empty) empty.classList.add('hidden');
    Promise.all([api.get(base), api.get(base + '/outline' + vq), api.get(base + '/markdown' + vq)]).then(function (all) {
      if (seq !== rep.docSeq || !rep.active) return;
      var detail = all[0], outline = all[1], md = all[2];
      var doc = {
        document_id: detail.document_id || docId, version_id: versionId || detail.version_id || '',
        title: detail.title || docId, filename: detail.source_name || '', format: detail.format || '',
        status: detail.status || 'ready', warnings: [], warnings_count: Number(detail.warnings_count) || 0
      };
      rep.current = doc;
      rep.currentDoc = { outline: outline.items || [], content: null, detail: detail, markdown: md.markdown || '' };
      var r = repReader();
      r.document_id = doc.document_id; r.version_id = doc.version_id; r.anchor = anchor || ''; r.view = 'doc';
      if (!opts.keepSearch) r.view = 'doc';
      repSaveReaderSoon();
      var searchPanel = $('#reader-search-panel'); if (searchPanel) searchPanel.classList.add('hidden');
      if (opts.keepSearch) { r.view = 'search'; if (searchPanel) searchPanel.classList.remove('hidden'); }
      if (article) article.classList.remove('hidden');
      var titleEl = $('#reader-doc-title'); if (titleEl) titleEl.textContent = doc.title;
      var btn = $('#reader-search-btn'); if (btn) btn.classList.remove('active');
      repRenderWarnings(doc, null);
      repRenderOutline(rep.currentDoc.outline);
      repRenderMarkdown(md.markdown || '', doc, doc.version_id);
      if (opts.keepSearch) repShowReaderMinimap(false);
      repRenderLibrary();
      if (opts.hit && opts.hit.locator && opts.hit.locator.kind === 'table_row') repShowTableLocator(opts.hit.locator, doc.version_id);
      else repRemoveTableLocator();
      requestAnimationFrame(function () {
        if (seq !== rep.docSeq) return;
        if (opts.hit && opts.hit.locator) {
          var loc = opts.hit.locator;
          repJumpToAnchor(loc.anchor || loc.block_id || '');
          if (loc.kind === 'table_row') {
            var box = $('#reader-table-locator'); if (box) repScrollElementIntoView(box);
          }
        } else if (anchor) repJumpToAnchor(anchor);
        else if (opts.restore) {
          var main = $('#reader-main');
          if (main) main.scrollTop = Math.max(0, Math.min(1, Number(r.scroll_ratio) || 0)) * Math.max(0, main.scrollHeight - main.clientHeight);
        } else { var main2 = $('#reader-main'); if (main2) main2.scrollTop = 0; }
        repUpdateOutlineActive();
      });
      if (!opts.keepSearch && !opts.restore && article) setTimeout(function () {
        try { article.focus({ preventScroll: true }); } catch (errFocus) { article.focus(); }
      }, 0);
      // Warnings/details are bulky on long documents; fetch them after the article is already readable.
      api.get(base + '/content' + vq).then(function (content) {
        if (seq !== rep.docSeq || !rep.active || !rep.currentDoc) return;
        rep.currentDoc.content = content;
        doc.status = content.status || doc.status;
        doc.warnings = Array.isArray(content.warnings) ? content.warnings : [];
        doc.warnings_count = doc.warnings.length;
        repRenderWarnings(doc, content);
      }).catch(function () { /* article stays readable; detail warnings_count still shown */ });
      api.get(base + '/tables' + vq).then(function (tables) {
        if (seq !== rep.docSeq || !rep.active || !article) return;
        if (tables && Array.isArray(tables.items)) repNumberTableRows(article, tables.items);
      }).catch(function () { /* table row numbers already fall back to source row 1 */ });
    }).catch(function (err) {
      if (seq !== rep.docSeq) return;
      rep.current = null; rep.currentDoc = null;
      repShowMarkdownError(err.message || '资料不存在或已移除');
      var titleEl = $('#reader-doc-title'); if (titleEl) titleEl.textContent = '资料不可用';
      var w = $('#reader-outline'); if (w) w.innerHTML = '<div class="reader-error">没有可显示的目录</div>';
    });
  }

  function repRenderWarnings(doc, content) {
    var id = doc.document_id || '', ver = doc.version_id || '';
    $('#reader-library-list');
    var el = $('#reader-warning');
    if (!el) return;
    var warnings = content && Array.isArray(content.warnings) ? content.warnings : (Array.isArray(doc.warnings) ? doc.warnings : []);
    var partial = (content && content.status === 'partial') || doc.status === 'partial';
    if (!partial && !warnings.length && !(doc.warnings_count > 0)) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    el.classList.remove('hidden');
    el.innerHTML = '<strong>' + (partial ? '部分可用' : '资料提示') + '</strong>正文可能缺少部分内容或转换不完整。' +
      (warnings.length ? '<details><summary>查看 ' + warnings.length + ' 条警告</summary><ul>' + warnings.map(function (w) {
        return '<li>' + esc((w && (w.message || w.code)) || String(w || '')) + '</li>';
      }).join('') + '</ul></details>' : (doc.warnings_count > 0 && !content ? '<span class="reader-warning-loading">正在读取警告明细…</span>' : ''));
  }

  function repRenderOutline(items) {
    var el = $('#reader-outline');
    if (!el) return;
    var build = function (nodes) {
      if (!nodes || !nodes.length) return '';
      return '<ul>' + nodes.map(function (node) {
        return '<li><button class="reader-outline-btn" data-rep-anchor="' + esc(node.anchor || node.block_id || '') + '" title="' + esc(node.title || '') + '">' + esc(node.title || '未命名标题') + '</button>' + build(node.children || []) + '</li>';
      }).join('') + '</ul>';
    };
    el.innerHTML = items && items.length ? build(items) : '<div class="reader-empty-list">这份资料没有可用的标题目录</div>';
  }

  function repFindAnchor(id) {
    if (!id) return null;
    var mapped = repState().anchorMap && repState().anchorMap[id];
    if (mapped && mapped.isConnected) return mapped;
    var article = $('#reader-article');
    if (!article) return null;
    var ids = article.querySelectorAll('[id]');
    for (var i = 0; i < ids.length; i++) if (ids[i].getAttribute('id') === id) return ids[i];
    return null;
  }

  function repScrollElementIntoView(el) {
    var main = $('#reader-main');
    if (!main || !el) return;
    var mr = main.getBoundingClientRect(), er = el.getBoundingClientRect();
    main.scrollTop += er.top - mr.top - 14;
  }

  function repJumpToAnchor(anchor) {
    if (!anchor) return;
    var id = String(anchor);
    try { id = decodeURIComponent(id); } catch (err) { /* keep */ }
    var el = repFindAnchor(id);
    if (!el) return;
    repScrollElementIntoView(el);
    var r = repReader(); r.anchor = id; repSaveReaderSoon();
    repUpdateOutlineActive();
  }

  function repUpdateOutlineActive() {
    var main = $('#reader-main'), article = $('#reader-article');
    if (!main || !article || main.classList.contains('hidden') || article.classList.contains('hidden')) return;
    var top = main.getBoundingClientRect().top + 80;
    var best = '';
    var buttons = $$('#reader-outline [data-rep-anchor]');
    for (var i = 0; i < buttons.length; i++) {
      var id = buttons[i].getAttribute('data-rep-anchor');
      var el = repFindAnchor(id);
      if (el && el.getBoundingClientRect().top <= top) best = id;
    }
    buttons.forEach(function (btn) { btn.classList.toggle('active', btn.getAttribute('data-rep-anchor') === best); });
    if (best) { var r = repReader(); if (r.anchor !== best) { r.anchor = best; repSaveReaderSoon(); } }
  }

  function repScrollElementIntoView(el) {
    var main = $('#reader-main');
    if (!main || !el) return;
    var mr = main.getBoundingClientRect(), er = el.getBoundingClientRect();
    main.scrollTop += er.top - mr.top - 14;
  }

  function repOpenRepUrl(url) {
    var m = /^repertorium:\/\/document\/([^/?#]+)(?:\?([^#]*))?/.exec(String(url || ''));
    if (!m) return;
    var doc = m[1], version = '', anchor = '';
    try {
      var params = new URLSearchParams(m[2] || '');
      version = params.get('version') || '';
      anchor = params.get('anchor') || '';
    } catch (err) { /* ignore */ }
    repOpenDocument(doc, version, anchor, {});
  }

  function repHighlight(text, terms) {
    var raw = String(text || '');
    var list = (terms || []).filter(Boolean).map(function (t) { return String(t); }).sort(function (a, b) { return b.length - a.length; });
    if (!list.length) return esc(raw);
    var rx;
    try { rx = new RegExp('(' + list.map(function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')', 'gi'); }
    catch (err) { return esc(raw); }
    var out = '', last = 0;
    raw.replace(rx, function (match, _group, offset) {
      out += esc(raw.slice(last, offset)) + '<mark>' + esc(match) + '</mark>';
      last = offset + match.length;
      return match;
    });
    return out + esc(raw.slice(last));
  }

  function repRenderMarkdown(source, doc, versionId) {
    var article = $('#reader-article');
    if (!article) return;
    var text = String(source || '');
    text = text.replace(/\]\(repertorium:\/\/(document\/[^)\s]+)\)/g, '](https://repertorium.invalid/$1)');
    text = text.replace(/href=(["'])repertorium:\/\//g, 'href=$1https://repertorium.invalid/');
    var html = window.marked ? marked.parse(text, { gfm: true, breaks: false, mangle: false, headerIds: false }) : '<pre>' + esc(text) + '</pre>';
    var clean = window.DOMPurify ? DOMPurify.sanitize(html, { USE_PROFILES: { html: true }, ADD_ATTR: ['id'] }) : esc(text);
    article.innerHTML = clean;
    $$('img', article).forEach(function (img) {
      var src = img.getAttribute('src') || '';
      var m = /\/api\/v1\/assets\/(ast_[0-9a-f]{24})/.exec(src);
      if (m) {
        img.setAttribute('src', '/api/repertorium/assets/' + m[1] + '?t=' + encodeURIComponent(state.token));
        img.addEventListener('error', function () {
          img.classList.add('reader-img-error');
          img.setAttribute('alt', (img.getAttribute('alt') || '图片') + '（加载失败）');
          img.setAttribute('title', '图片加载失败，可能已移除或资料服务不可用');
        });
      } else if (/^https?:\/\//i.test(src)) {
        img.removeAttribute('src');
        img.setAttribute('alt', (img.getAttribute('alt') || '图片') + '（远程图片不预取）');
      }
    });
    $$('table', article).forEach(function (table) {
      if (table.parentNode && table.parentNode.classList && table.parentNode.classList.contains('reader-table-wrap')) return;
      var wrap = document.createElement('div'); wrap.className = 'reader-table-wrap';
      var block = document.createElement('div'); block.className = 'reader-table-block';
      table.parentNode.insertBefore(block, table); block.appendChild(wrap); wrap.appendChild(table);
    });
    $$('a', article).forEach(function (a) {
      var href = a.getAttribute('href') || '';
      if (href.indexOf('https://repertorium.invalid/document/') === 0) {
        var original = 'repertorium://document/' + href.slice('https://repertorium.invalid/document/'.length);
        a.setAttribute('data-rep-url', original);
        a.setAttribute('href', '#');
        a.classList.add('reader-rep-link');
      } else if (href.indexOf('repertorium://') === 0) {
        a.setAttribute('data-rep-url', href);
        a.setAttribute('href', '#');
        a.classList.add('reader-rep-link');
      } else if (href.charAt(0) === '#') {
        a.classList.add('reader-anchor-link');
      } else if (/^https?:\/\//i.test(href)) {
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer');
      } else {
        a.removeAttribute('href');
        a.classList.add('reader-unresolved');
        a.setAttribute('title', '未解析的本地链接或附件：' + href);
      }
    });
    repDetectWideTables(article);
    article.classList.toggle('reader-long', text.length > 50000);
    repNumberTableRows(article, null);
    repNumberArticleLines(article);
    repState().minimapMarkdown = String(source || '');
    repShowReaderMinimap(true);
    requestAnimationFrame(function () { repRenderReaderMinimap(); });
    var repNow = repState();
    repNow.anchorMap = {};
    $$('[id]', article).forEach(function (el) { repNow.anchorMap[el.getAttribute('id')] = el; });
    var r = repReader(); r.anchor = r.anchor || '';
    var titleEl = $('#reader-doc-title'); if (titleEl) titleEl.textContent = doc.title || doc.filename || doc.document_id;
  }

  function repRemoveTableLocator() {
    var old = $('#reader-table-locator'); if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  function repShowTableLocator(locator, versionId) {
    repRemoveTableLocator();
    if (!locator || !locator.table_id) return;
    var start = Math.max(0, Number(locator.row_index) || 0);
    start = Math.max(0, start - 20);
    api.get('/api/repertorium/tables/' + encodeURIComponent(locator.table_id) + '/rows?start=' + start + '&limit=50').then(function (data) {
      var article = $('#reader-article'); if (!article) return;
      var cols = data.columns || [];
      var box = document.createElement('div'); box.id = 'reader-table-locator'; box.className = 'reader-table-locator';
      var head = '<tr><th>源行号</th>' + cols.map(function (c) { return '<th>' + esc(c.label || c.letter || '') + '</th>'; }).join('') + '</tr>';
      var rows = (data.items || []).map(function (row) {
        var cls = row.row_index === locator.row_index || row.original_row === locator.original_row ? ' class="hit"' : '';
        return '<tr' + cls + '><td>' + esc(String(row.original_row == null ? row.row_index : row.original_row)) + '</td>' + (row.cells || []).map(function (cell) {
          return '<td>' + esc(String(cell.display == null ? (cell.value == null ? '' : cell.value) : cell.display)) + '</td>';
        }).join('') + '</tr>';
      }).join('');
      box.innerHTML = '<h4>表格定位 · ' + esc(locator.table_name || locator.table_id) + ' · 第 ' + (Number(locator.row_index) + 1) + ' 行附近</h4><table><thead>' + head + '</thead><tbody>' + rows + '</tbody></table>';
      article.parentNode.insertBefore(box, article);
      repScrollElementIntoView(box);
    }).catch(function (err) {
      var article = $('#reader-article'); if (!article) return;
      var box = document.createElement('div'); box.id = 'reader-table-locator'; box.className = 'reader-table-locator';
      box.textContent = '表格行定位失败：' + (err.message || '无法读取附近行');
      article.parentNode.insertBefore(box, article);
    });
  }

  function repOpenSearch(focus) {
    var rep = repState();
    var r = repReader(), s = r.search;
    var panel = $('#reader-search-panel'), article = $('#reader-article'), warning = $('#reader-warning'), empty = $('#reader-empty');
    if (!panel) return;
    r.view = 'search';
    if (article) article.classList.add('hidden');
    if (warning) warning.classList.add('hidden');
    if (empty) empty.classList.add('hidden');
    panel.classList.remove('hidden');
    repShowReaderMinimap(false);
    var input = $('#reader-search-input'), fmt = $('#reader-search-format'), st = $('#reader-search-status');
    if (input) input.value = s.query || '';
    if (fmt) fmt.value = s.format || '';
    if (st) st.value = s.status || '';
    var btn = $('#reader-search-btn'); if (btn) btn.classList.add('active');
    if (input && focus) { input.focus(); input.select(); }
    if (s.query && !rep.search.ran) repRunSearch(false);
    repSaveReaderSoon();
  }

  function repCloseSearch() {
    var rep = repState();
    if (rep.searchController) { try { rep.searchController.abort(); } catch (errAbort) { /* ignore */ } rep.searchController = null; }
    var r = repReader();
    var panel = $('#reader-search-panel');
    if (panel) panel.classList.add('hidden');
    var btn = $('#reader-search-btn'); if (btn) btn.classList.remove('active');
    r.view = 'doc';
    if (rep.currentDoc) {
      var article = $('#reader-article'), warning = $('#reader-warning'), empty = $('#reader-empty');
      if (article) article.classList.remove('hidden');
      if (warning && r.document_id) repRenderWarnings(rep.current, rep.currentDoc.content);
      if (empty) empty.classList.add('hidden');
      repShowReaderMinimap(true);
    } else repShowEmpty();
    repSaveReaderSoon();
  }

  function repRunSearch(more) {
    var rep = repState();
    var r = repReader(), s = r.search;
    var input = $('#reader-search-input'), fmt = $('#reader-search-format'), st = $('#reader-search-status');
    var query = String((input ? input.value : s.query) || '').trim();
    if (fmt) s.format = fmt.value || '';
    if (st) s.status = st.value || '';
    s.query = query;
    if (input) input.value = query;
    var summary = $('#reader-search-summary'), results = $('#reader-search-results'), moreBtn = $('#reader-search-more');
    if (!query) {
      rep.search = { groups: [], hasMore: false, cursor: null, total: 0, loading: false, ran: true };
      if (results) results.innerHTML = '<div class="reader-empty"><p>输入关键词开始搜索资料；结果按文件名归集，文件内命中缩进显示。</p></div>';
      if (summary) summary.textContent = '';
      if (moreBtn) moreBtn.classList.add('hidden');
      repSaveReaderSoon();
      return;
    }
    var seq = ++rep.searchSeq;
    var per = Math.max(1, Math.min(20, Number(s.per_document) || 5));
    var params = 'q=' + encodeURIComponent(query) + '&group_by=document&per_document=' + per + '&limit=20';
    if (s.format) params += '&format=' + encodeURIComponent(s.format);
    if (s.status) params += '&status=' + encodeURIComponent(s.status);
    if (more && rep.search.cursor) params += '&cursor=' + encodeURIComponent(rep.search.cursor);
    if (!more) rep.search = { groups: [], hasMore: false, cursor: null, total: 0, loading: true, ran: true };
    if (summary) summary.textContent = '正在搜索…';
    if (rep.searchController) { try { rep.searchController.abort(); } catch (errAbort) { /* ignore */ } }
    var controller = window.AbortController ? new AbortController() : null;
    rep.searchController = controller;
    api.get('/api/repertorium/search?' + params, controller ? { signal: controller.signal } : undefined).then(function (data) {
      if (seq !== rep.searchSeq) return;
      if (rep.searchController === controller) rep.searchController = null;
      var groups = Array.isArray(data.groups) ? data.groups : [];
      rep.search.groups = more ? rep.search.groups.concat(groups) : groups;
      rep.search.cursor = data.next_cursor || null;
      rep.search.hasMore = !!data.has_more;
      if (!more || !rep.search.total) rep.search.total = Number(data.total) || rep.search.groups.length;
      rep.search.loading = false;
      if (!more) {
        groups.forEach(function (g, i) {
          var id = g.document_id;
          if (!Object.prototype.hasOwnProperty.call(s.expanded, id)) s.expanded[id] = i === 0 || groups.length <= 2;
        });
      }
      repRenderSearchResults();
      repSaveReaderSoon();
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      if (seq !== rep.searchSeq) return;
      if (rep.searchController === controller) rep.searchController = null;
      rep.search.loading = false;
      if (results) results.innerHTML = '<div class="reader-empty"><h2>搜索失败</h2><p>' + esc(err.message || '资料服务未连接') + '</p></div>';
      if (summary) summary.textContent = '';
      repSaveReaderSoon();
    });
  }

  function repRenderSearchResults() {
    var rep = repState();
    var r = repReader(), s = r.search;
    var results = $('#reader-search-results'), summary = $('#reader-search-summary'), moreBtn = $('#reader-search-more');
    if (!results) return;
    var groups = rep.search.groups;
    if (!groups.length) {
      results.innerHTML = rep.search.loading ? '' : '<div class="reader-empty"><h2>没有找到匹配资料</h2><p>换一个关键词，或检查格式 / 状态筛选；已归档、已移除和失败的资料不会出现在结果中。</p></div>';
      if (summary) summary.textContent = rep.search.ran && s.query ? '没有找到匹配“' + s.query + '”的已发布资料' : '';
      if (moreBtn) moreBtn.classList.add('hidden');
      return;
    }
    if (summary) summary.textContent = '搜索“' + s.query + '” · ' + (rep.search.total || groups.length) + ' 个文件分组' + (rep.search.hasMore ? ' · 还有更多文件' : '');
    results.innerHTML = groups.map(function (g, gi) {
      var id = g.document_id;
      var expanded = !!s.expanded[id];
      var heads = Array.isArray(g.matches) ? g.matches : [];
      var branches = [], index = {};
      heads.forEach(function (m, mi) {
        var label = String(m.label || (m.locator && (m.locator.table_name || m.locator.kind)) || '命中');
        if (!index[label]) { index[label] = { label: label, items: [] }; branches.push(index[label]); }
        index[label].items.push({ match: m, index: mi });
      });
      var count = Number(g.match_count) || heads.length;
      var moreMatches = !!g.has_more_matches || Number(g.shown_match_count || heads.length) < count;
      var moreText = Number(s.per_document) >= 20 ? '已达每文件 20 条，打开资料后可在文内查找' : '还有 ' + Math.max(0, count - Number(g.shown_match_count || heads.length)) + ' 处 · 显示更多';
      var html = '<section class="reader-search-group" data-rep-group="' + esc(id) + '">' +
        '<button class="reader-group-head" data-rep-group-head="' + esc(id) + '" aria-expanded="' + (expanded ? 'true' : 'false') + '">' +
        '<span class="reader-group-caret">' + (expanded ? '▾' : '▸') + '</span><span class="reader-group-copy">' +
        '<span class="reader-group-file">' + esc(g.filename || g.title || id) + '</span>' +
        '<span class="reader-group-title">' + esc(g.title || '') + (g.title !== g.filename ? '' : '') + '</span></span>' +
        '<span class="reader-group-meta"><span class="reader-mini-badge">' + esc(String(g.format || '').toUpperCase()) + '</span>' +
        '<span class="reader-mini-badge' + (g.status === 'partial' ? ' partial' : '') + '">' + (g.status === 'partial' ? '部分可用' : '完整') + '</span>' +
        (Number(g.warnings_count) ? '<span class="reader-mini-badge partial">' + Number(g.warnings_count) + ' 警告</span>' : '') +
        '<span class="reader-match-count">' + count + ' 处命中</span></span></button>';
      if (expanded) {
        html += '<div class="reader-group-hits">' + (branches.length ? branches.map(function (branch) {
          return '<div class="reader-hit-branch"><div class="reader-hit-label">' + esc(branch.label) + '</div><ul class="reader-hit-list">' + branch.items.map(function (item) {
            var m = item.match, loc = m.locator || {};
            var active = s.current_document_id === id && (s.current_label === branch.label + '\u0001' + item.index);
            return '<li><button class="reader-hit' + (active ? ' active' : '') + '" data-rep-hit="' + gi + ':' + item.index + '">' +
              '<span class="reader-hit-kind">' + esc(String(m.kind || loc.kind || '命中')) + '</span>' +
              repHighlight(m.snippet || '', m.matched_terms || []) + '</button></li>';
          }).join('') + '</ul></div>';
        }).join('') : '<div class="reader-empty-list">这份资料没有可展开的命中摘要</div>') +
          (moreMatches ? '<button class="reader-more" data-rep-more-group="' + esc(id) + '"' + (Number(s.per_document) >= 20 ? ' disabled' : '') + '>' + moreText + '</button>' : '') + '</div>';
      }
      return html + '</section>';
    }).join('');
    if (moreBtn) moreBtn.classList.toggle('hidden', !rep.search.hasMore);
  }

  function repOpenHit(token) {
    var parts = String(token || '').split(':');
    var group = repState().search.groups[Number(parts[0])];
    var match = group && group.matches ? group.matches[Number(parts[1])] : null;
    if (!group || !match) return;
    var r = repReader(), s = r.search;
    s.current_document_id = group.document_id || '';
    s.current_version_id = group.version_id || match.version_id || '';
    s.current_label = String(match.label || (match.locator && (match.locator.table_name || match.locator.kind)) || '命中') + '\u0001' + parts[1];
    repSaveReaderSoon();
    var loc = match.locator || {};
    repOpenDocument(s.current_document_id, s.current_version_id, loc.anchor || loc.block_id || '', { hit: match });
    repRenderSearchResults();
  }

  /* ---------- go ---------- */

  document.addEventListener('DOMContentLoaded', function () {
    initEditor();
    initVersionBadge();
    initHonorBadge();
    initProjectBadge();
    bindEvents();
    boot();
    repInit();
  });
})();
