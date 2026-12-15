/* Register UI controller — DOM, interactions, export. */
(function () {
  'use strict';

  var LEX = window.RegisterLexicon;
  var Analysis = window.RegisterAnalysis;

  var MIN_WORDS = LEX.MIN_WORDS;
  var MAX_CHARS = LEX.MAX_CHARS;
  var SAMPLE_TEXT = LEX.SAMPLE_TEXT;

  var $ = function (id) { return document.getElementById(id); };

  var els = {
    textarea: $('essayInput'),
    editView: $('editView'),
    annotatedView: $('annotatedView'),
    annotatedContent: $('annotatedContent'),
    annotatedLegend: $('annotatedLegend'),
    tabEdit: $('tabEdit'),
    tabAnnotated: $('tabAnnotated'),
    tabIssueCount: $('tabIssueCount'),
    sampleBtn: $('sampleBtn'),
    clearBtn: $('clearBtn'),
    importBtn: $('importBtn'),
    fileInput: $('fileInput'),
    analyzeBtn: $('analyzeBtn'),
    draftCount: $('draftCount'),
    draftStatus: $('draftStatus'),
    statWords: $('statWords'),
    statSentences: $('statSentences'),
    statAvgSentence: $('statAvgSentence'),
    statAvgWord: $('statAvgWord'),
    statTtr: $('statTtr'),
    statTtrSub: $('statTtrSub'),
    easeScore: $('easeScore'),
    easeBand: $('easeBand'),
    easeMarker: $('easeMarker'),
    easeDesc: $('easeDesc'),
    fkScore: $('fkScore'),
    fkBand: $('fkBand'),
    fkMarker: $('fkMarker'),
    fkDesc: $('fkDesc'),
    registerScore: $('registerScore'),
    registerBand: $('registerBand'),
    registerBar: $('registerBar'),
    registerDesc: $('registerDesc'),
    registerBreakdown: $('registerBreakdown'),
    exportBtn: $('exportBtn'),
    issueBadge: $('issueBadge'),
    issueSub: $('issueSub'),
    replaceAllBtn: $('replaceAllBtn'),
    undoBtn: $('undoBtn'),
    issuesEmpty: $('issuesEmpty'),
    issuesList: $('issuesList'),
    dropOverlay: $('dropOverlay'),
    toast: $('toast')
  };

  var state = {
    text: '',
    analysis: null,
    history: [],
    tab: 'edit',
    debounceTimer: null,
    analyzing: false,
    toastTimer: null,
    bumpTimer: null,
    lastIssueCount: 0,
    dragDepth: 0
  };

  var ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) { return ESC_MAP[ch]; });
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function applyCase(original, replacement) {
    if (!original) return replacement;
    if (/^[A-Z]/.test(original)) {
      if (original.length > 2 && original === original.toUpperCase()) {
        return replacement.toUpperCase();
      }
      return replacement.charAt(0).toUpperCase() + replacement.slice(1);
    }
    return replacement;
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('is-visible');
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(function () {
      els.toast.classList.remove('is-visible');
    }, 2800);
  }

  /* ------------------------------------------------------------------------
     Render: metrics & status
     ------------------------------------------------------------------------ */

  function updateDraftStatus() {
    var el = els.draftStatus;
    var a = state.analysis;
    el.classList.remove('is-dirty');

    if (state.analyzing) {
      el.textContent = '正在审读…';
      el.classList.add('is-dirty');
      return;
    }
    if (!state.text.trim()) {
      el.textContent = '等待输入原稿';
      return;
    }
    if (!a || a.words === 0) {
      el.textContent = '未识别到英文单词';
      el.classList.add('is-dirty');
      return;
    }
    if (!a.valid) {
      el.textContent = '文本过短 · 可读性暂不评估（至少 10 词）';
      el.classList.add('is-dirty');
      return;
    }
    el.textContent = '已自动审读 · 结果随文本更新';
  }

  function renderMetrics(a) {
    if (!a || a.words === 0) {
      els.statWords.textContent = '—';
      els.statSentences.textContent = '—';
      els.statAvgSentence.textContent = '—';
      els.statAvgWord.textContent = '—';
      els.statTtr.textContent = '—';
      els.statTtrSub.textContent = '类符 ÷ 形符';
      els.draftCount.textContent = '0 words · 0 sentences';
      updateDraftStatus();
      return;
    }

    els.statWords.textContent = String(a.words);
    els.statSentences.textContent = String(a.sentences);
    els.statAvgSentence.textContent = a.avgSentence.toFixed(1);
    els.statAvgWord.textContent = a.avgWord.toFixed(2);
    els.statTtr.textContent = a.ttr.toFixed(2);
    els.statTtrSub.textContent = '类符 ' + a.types + ' / 形符 ' + a.words;

    els.draftCount.textContent = a.words + (a.words === 1 ? ' word' : ' words') + ' · ' +
      a.sentences + (a.sentences === 1 ? ' sentence' : ' sentences');
    updateDraftStatus();
  }

  /* ------------------------------------------------------------------------
     Render: diagnosis
     ------------------------------------------------------------------------ */

  function setBand(el, text, tone) {
    el.textContent = text;
    el.dataset.tone = tone || 'neutral';
  }

  function renderDiagnosis(a) {
    var hasText = a && a.words > 0;
    var valid = !!(a && a.valid);
    var shortNote = valid && a.shortSample ? ' 样本不足 50 词，分数波动较大。' : '';

    /* Reading ease */
    if (valid) {
      var eb = a.easeBand;
      els.easeScore.textContent = a.ease.toFixed(1);
      setBand(els.easeBand, eb.label, eb.tone);
      els.easeMarker.style.left = clamp(a.ease, 0, 100) + '%';
      els.easeMarker.parentElement.classList.add('is-ready');
      els.easeDesc.textContent = eb.label + '（' + eb.en + '）：' + eb.desc + shortNote;
      els.easeDesc.classList.remove('is-empty');
    } else {
      els.easeScore.textContent = '—';
      setBand(els.easeBand, hasText ? '文本过短' : '等待文本', 'neutral');
      els.easeMarker.style.left = '50%';
      els.easeMarker.parentElement.classList.remove('is-ready');
      els.easeDesc.textContent = hasText
        ? '至少输入 10 个英文单词，才能生成可读性判断。'
        : '输入文本后，这里会给出阅读难度判断与写作提示。';
      els.easeDesc.classList.add('is-empty');
    }

    /* Flesch-Kincaid grade */
    if (valid) {
      var fb = a.fkBand;
      els.fkScore.textContent = a.fk.toFixed(1);
      setBand(els.fkBand, fb.label, a.fk <= 12 ? 'easy' : (a.fk <= 16 ? 'mid' : 'hard'));
      els.fkMarker.style.left = (clamp(a.fk, 0, 18) / 18 * 100) + '%';
      els.fkMarker.parentElement.classList.add('is-ready');
      els.fkDesc.textContent = '约相当于美国 ' + a.fk.toFixed(1) + ' 年级（' + fb.label + '）：' + fb.note + shortNote;
      els.fkDesc.classList.remove('is-empty');
    } else {
      els.fkScore.textContent = '—';
      setBand(els.fkBand, hasText ? '文本过短' : '等待文本', 'neutral');
      els.fkMarker.style.left = '50%';
      els.fkMarker.parentElement.classList.remove('is-ready');
      els.fkDesc.textContent = '年级指数预测文本所需的英文阅读年级，学术说明文常见于 10–16 级。';
      els.fkDesc.classList.add('is-empty');
    }

    /* Register */
    if (valid) {
      var rb = a.registerBand;
      els.registerScore.textContent = String(a.registerScore);
      els.registerBand.textContent = rb.label;
      els.registerBar.style.width = a.registerScore + '%';
      els.registerBar.parentElement.setAttribute('aria-label', '学术语域分数条：' + a.registerScore + ' / 100');
      els.registerDesc.textContent = rb.desc + shortNote;
    } else {
      els.registerScore.textContent = '—';
      els.registerBand.textContent = hasText ? '文本过短' : '等待文本';
      els.registerBar.style.width = '0%';
      els.registerBar.parentElement.setAttribute('aria-label', '学术语域分数条');
      els.registerDesc.textContent = hasText
        ? '至少输入 10 个英文单词，才能评估学术语域。'
        : '替换口语化表达后，语域分数会随之更新。';
    }

    var counts = a ? a.counts : { phrase: 0, contraction: 0, vague: 0 };
    els.registerBreakdown.innerHTML =
      '<span>口语短语 <b>' + counts.phrase + '</b></span>' +
      '<span>缩合形式 <b>' + counts.contraction + '</b></span>' +
      '<span>模糊表达 <b>' + counts.vague + '</b></span>';

    els.exportBtn.disabled = !valid;
  }

  /* ------------------------------------------------------------------------
     Render: register issues
     ------------------------------------------------------------------------ */

  function contextHtml(text, start, end) {
    var ctx = Analysis.contextParts(text, start, end, 54);
    return ctx.lead + esc(ctx.before) + '<mark>' + esc(ctx.hit) + '</mark>' + esc(ctx.after) + ctx.trail;
  }

  function issueCardHtml(issue, index) {
    var term = issue.term;
    var selected = term.options[issue.optionIndex] || term.options[0];
    var chips = term.options.map(function (opt, optIndex) {
      var pressed = optIndex === issue.optionIndex;
      var label = '将 ' + issue.text + ' 替换为 ' + opt.text + (opt.tag ? '（' + opt.tag + '）' : '');
      return '<button type="button" class="option-chip" data-issue="' + index + '" data-option="' + optIndex + '" aria-pressed="' + pressed + '" aria-label="' + esc(label) + '">' +
        esc(opt.text) + (opt.tag ? '<small>' + esc(opt.tag) + '</small>' : '') +
        '</button>';
    }).join('');

    var delay = Math.min(index, 9) * 32;
    var replacementLabel = '将第 ' + (index + 1) + ' 处替换为 ' + selected.text;

    return '<article class="issue-card" id="issue-' + index + '" data-issue="' + index + '" tabindex="-1" style="animation-delay:' + delay + 'ms">' +
      '<div class="issue-meta">' +
        '<span class="issue-no">' + pad2(index + 1) + '</span>' +
        '<span class="issue-cat">' + esc(term.category) + '</span>' +
        '<span class="issue-sentence">第 ' + issue.sentenceNumber + ' 句</span>' +
      '</div>' +
      '<h3 class="issue-term">“' + esc(issue.text) + '”<span class="arrow" aria-hidden="true">→</span><span class="to">' + esc(selected.text) + '</span></h3>' +
      '<p class="issue-context">' + contextHtml(state.text, issue.start, issue.end) + '</p>' +
      '<p class="issue-note"><span>提示</span>' + esc(term.note) + '</p>' +
      '<div class="issue-options">' +
        '<p class="option-label">推荐表达 · 点击切换</p>' +
        '<div class="option-chips" role="group" aria-label="' + esc(issue.text) + ' 的替代表达">' + chips + '</div>' +
      '</div>' +
      '<div class="issue-foot">' +
        '<span class="issue-foot-hint">替换后自动重新审读</span>' +
        '<button type="button" class="btn-replace" data-issue="' + index + '" aria-label="' + esc(replacementLabel) + '">替换这一处' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m0 0-6-6m6 6-6 6"/></svg>' +
        '</button>' +
      '</div>' +
    '</article>';
  }

  function renderIssues(a) {
    var issues = a ? a.issues : [];
    var n = issues.length;

    els.tabIssueCount.textContent = String(n);
    els.issueBadge.textContent = String(n);
    els.replaceAllBtn.disabled = n === 0;
    els.replaceAllBtn.setAttribute('aria-label', '一键全部替换，共 ' + n + ' 处');
    els.undoBtn.disabled = state.history.length === 0;

    if (n > 0) {
      els.issueSub.textContent = '共 ' + n + ' 处非学术表达，按原文顺序排列。选择推荐表达后，可逐处替换或一键全部替换；替换后自动重新审读。';
      els.issuesEmpty.hidden = true;
      els.issuesList.hidden = false;
      els.issuesList.innerHTML = issues.map(issueCardHtml).join('');
    } else {
      els.issuesList.hidden = true;
      els.issuesList.innerHTML = '';
      els.issuesEmpty.hidden = false;

      var hasEnglish = !!(a && a.words > 0);
      var titleEl = els.issuesEmpty.querySelector('h3');
      var paraEl = els.issuesEmpty.querySelector('p');
      if (hasEnglish) {
        titleEl.textContent = '未发现明显口语化表达';
        paraEl.textContent = '这段话没有命中内置词表。可读性分数与句长分布仍值得结合读者对象判断。';
        els.issueSub.textContent = '没有命中口语化词表；这不等于文本已经完美，仍建议复核论证密度与句式变化。';
      } else {
        titleEl.textContent = '还没有批注';
        paraEl.textContent = '在左侧粘贴一段英文，或点击「载入示例」，看看哪些表达可以把语域再推进一步。';
        els.issueSub.textContent = '审读后，非学术表达会按原文顺序列在这里。';
      }
    }

    if (n !== state.lastIssueCount && n > 0) {
      els.issueBadge.classList.remove('is-bump');
      void els.issueBadge.offsetWidth;
      els.issueBadge.classList.add('is-bump');
      window.clearTimeout(state.bumpTimer);
      state.bumpTimer = window.setTimeout(function () {
        els.issueBadge.classList.remove('is-bump');
      }, 280);
    }
    state.lastIssueCount = n;
  }

  /* ------------------------------------------------------------------------
     Render: annotated view & tabs
     ------------------------------------------------------------------------ */

  function renderAnnotated(a) {
    if (!state.text.trim()) {
      els.annotatedContent.innerHTML = '<div class="annotated-placeholder">暂无原稿。回到「编辑」粘贴文本后，这里会显示带标记的批注视图。</div>';
      els.annotatedLegend.hidden = true;
      return;
    }

    var issues = a ? a.issues : [];
    var html = '';
    var cursor = 0;

    for (var i = 0; i < issues.length; i += 1) {
      var issue = issues[i];
      html += esc(state.text.slice(cursor, issue.start));
      html += '<mark class="flag" data-issue="' + i + '" data-index="' + (i + 1) + '" tabindex="0" role="button" aria-label="批注 ' + (i + 1) + '：' + esc(issue.text) + '">' +
        esc(state.text.slice(issue.start, issue.end)) + '</mark>';
      cursor = issue.end;
    }
    html += esc(state.text.slice(cursor));

    if (issues.length === 0) {
      html += '\n\n<span class="annotated-placeholder">未检测到内置词表中的口语化表达。</span>';
    }

    els.annotatedContent.innerHTML = html;
    els.annotatedLegend.hidden = issues.length === 0;
  }

  function renderTabs() {
    var editing = state.tab === 'edit';
    els.editView.hidden = !editing;
    els.annotatedView.hidden = editing;
    els.tabEdit.classList.toggle('is-active', editing);
    els.tabAnnotated.classList.toggle('is-active', !editing);
    els.tabEdit.setAttribute('aria-selected', String(editing));
    els.tabAnnotated.setAttribute('aria-selected', String(!editing));
    els.tabEdit.tabIndex = editing ? 0 : -1;
    els.tabAnnotated.tabIndex = editing ? -1 : 0;
    if (!editing) renderAnnotated(state.analysis);
  }

  function switchTab(tab, focusTab) {
    state.tab = tab === 'annotated' ? 'annotated' : 'edit';
    renderTabs();
    if (focusTab) {
      (state.tab === 'edit' ? els.tabEdit : els.tabAnnotated).focus();
    }
  }

  function renderAll() {
    renderMetrics(state.analysis);
    renderDiagnosis(state.analysis);
    renderIssues(state.analysis);
    renderAnnotated(state.analysis);
    renderTabs();
  }

  /* ------------------------------------------------------------------------
     Analysis & text mutations
     ------------------------------------------------------------------------ */

  function applyStateText(value) {
    state.text = value;
    els.textarea.value = value;
  }

  function runAnalysis() {
    window.clearTimeout(state.debounceTimer);
    state.analyzing = false;
    state.text = els.textarea.value;
    state.analysis = Analysis.analyzeText(state.text);
    renderAll();
  }

  function pushHistory(previousText) {
    state.history.push(previousText);
    if (state.history.length > 20) state.history.shift();
  }

  function handleInput() {
    state.text = els.textarea.value;
    state.history = [];
    state.analyzing = true;
    els.undoBtn.disabled = true;
    updateDraftStatus();
    window.clearTimeout(state.debounceTimer);
    state.debounceTimer = window.setTimeout(runAnalysis, 340);
  }

  function handleManualAnalyze() {
    runAnalysis();
    var a = state.analysis;
    if (!a || a.words < MIN_WORDS) {
      showToast('至少输入 10 个英文单词，才能生成完整审读报告');
      els.textarea.focus({ preventScroll: true });
      return;
    }
    showToast(a.issues.length
      ? '审读完成：发现 ' + a.issues.length + ' 处可升格表达'
      : '审读完成：未发现明显口语化表达');
  }

  function selectOption(issueIndex, optionIndex) {
    var a = state.analysis;
    if (!a || !a.issues[issueIndex]) return;
    var issue = a.issues[issueIndex];
    if (optionIndex < 0 || optionIndex >= issue.term.options.length) return;
    issue.optionIndex = optionIndex;
    renderIssues(a);
    var chip = els.issuesList.querySelector('.option-chip[data-issue="' + issueIndex + '"][data-option="' + optionIndex + '"]');
    if (chip) chip.focus({ preventScroll: true });
  }

  function replaceIssue(issueIndex) {
    var a = state.analysis;
    if (!a || !a.issues[issueIndex]) return;
    var issue = a.issues[issueIndex];
    var opt = issue.term.options[issue.optionIndex] || issue.term.options[0];
    var replacement = applyCase(issue.text, opt.text);
    var before = state.text;

    pushHistory(before);
    applyStateText(before.slice(0, issue.start) + replacement + before.slice(issue.end));
    runAnalysis();
    showToast('已将“' + issue.text + '”替换为“' + replacement + '”');
  }

  function replaceAllIssues() {
    var a = state.analysis;
    if (!a || !a.issues.length) return;

    var before = state.text;
    var next = before;
    var ordered = a.issues.slice().sort(function (x, y) { return y.start - x.start; });
    var count = ordered.length;

    for (var i = 0; i < ordered.length; i += 1) {
      var issue = ordered[i];
      var opt = issue.term.options[issue.optionIndex] || issue.term.options[0];
      var replacement = applyCase(issue.text, opt.text);
      next = next.slice(0, issue.start) + replacement + next.slice(issue.end);
    }

    pushHistory(before);
    applyStateText(next);
    runAnalysis();
    showToast('已替换 ' + count + ' 处表达，请复核单复数、搭配与语义');
  }

  function undoLastReplace() {
    if (!state.history.length) return;
    var previous = state.history.pop();
    applyStateText(previous);
    runAnalysis();
    showToast('已撤销上一次替换');
  }

  function clearText() {
    var hadText = state.text.trim().length > 0;
    window.clearTimeout(state.debounceTimer);
    applyStateText('');
    state.history = [];
    runAnalysis();
    switchTab('edit');
    if (hadText) showToast('原稿已清空');
  }

  function loadSample() {
    window.clearTimeout(state.debounceTimer);
    applyStateText(SAMPLE_TEXT.slice(0, MAX_CHARS));
    state.history = [];
    runAnalysis();
    switchTab('edit');
    els.textarea.focus({ preventScroll: true });
    var n = state.analysis ? state.analysis.issues.length : 0;
    showToast('示例已载入：发现 ' + n + ' 处可升格表达');
  }

  function focusIssue(issueIndex) {
    var card = document.getElementById('issue-' + issueIndex);
    if (!card) return;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    card.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    card.focus({ preventScroll: true });
    card.classList.remove('is-flash');
    void card.offsetWidth;
    card.classList.add('is-flash');
    window.setTimeout(function () { card.classList.remove('is-flash'); }, 1400);
  }

  /* ------------------------------------------------------------------------
     File import & drag-and-drop
     ------------------------------------------------------------------------ */

  function loadFile(file) {
    if (!file) return;
    var isTxt = /\.txt$/i.test(file.name || '') || file.type === 'text/plain';
    if (!isTxt) {
      showToast('目前仅支持导入 .txt 文本文件');
      return;
    }
    if (file.size > 500 * 1024) {
      showToast('文件过大，请导入 500 KB 以内的 .txt 文件');
      return;
    }

    var reader = new FileReader();
    reader.onload = function () {
      var content = String(reader.result == null ? '' : reader.result).replace(/^\ufeff/, '');
      if (!content.trim()) {
        showToast('文件内容为空');
        return;
      }
      var truncated = content.length > MAX_CHARS;
      if (truncated) content = content.slice(0, MAX_CHARS);

      window.clearTimeout(state.debounceTimer);
      applyStateText(content);
      state.history = [];
      runAnalysis();
      switchTab('edit');
      els.textarea.focus({ preventScroll: true });
      showToast(truncated
        ? '文件较长，已截取前 120,000 个字符进行审读'
        : '已导入 ' + file.name);
    };
    reader.onerror = function () {
      showToast('读取文件失败，请重试');
    };
    reader.readAsText(file, 'utf-8');
  }

  function hasFiles(event) {
    var dt = event.dataTransfer;
    if (!dt) return false;
    if (dt.types) {
      for (var i = 0; i < dt.types.length; i += 1) {
        if (dt.types[i] === 'Files') return true;
      }
    }
    return false;
  }

  function showDropOverlay(show) {
    els.dropOverlay.hidden = !show;
  }

  /* ------------------------------------------------------------------------
     Export
     ------------------------------------------------------------------------ */

  function pad4(n) {
    return String(n).padStart(4, '0');
  }

  function formatDateTime(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function fileStamp(d) {
    return String(d.getFullYear()) + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes());
  }

  function plainContext(text, start, end) {
    var ctx = Analysis.contextParts(text, start, end, 46);
    return (ctx.lead + ctx.before + ctx.hit + ctx.after + ctx.trail).replace(/\s+/g, ' ').trim();
  }

  function buildReport(a) {
    var now = new Date();
    var sep = '========================================================';
    var thin = '--------------------------------------------------------';
    var lines = [];

    lines.push('REGISTER · 英文学术写作审读报告');
    lines.push('生成时间：' + formatDateTime(now));
    lines.push(sep);
    lines.push('');

    lines.push('一、文本统计');
    lines.push('总词数：' + a.words);
    lines.push('句子数：' + a.sentences);
    lines.push('平均词长：' + a.avgWord.toFixed(2) + ' 字母/词');
    lines.push('平均句长：' + a.avgSentence.toFixed(1) + ' 词/句');
    lines.push('词汇丰富度（TTR）：' + a.ttr.toFixed(2) + '（类符 ' + a.types + ' / 形符 ' + a.words + '）');
    lines.push('');

    lines.push('二、可读性分析');
    if (a.valid) {
      lines.push('Flesch Reading Ease：' + a.ease.toFixed(1) + ' / 100（' + a.easeBand.label + ' · ' + a.easeBand.en + '）');
      lines.push('  说明：' + a.easeBand.desc);
      lines.push('Flesch-Kincaid Grade Level：' + a.fk.toFixed(1) + '（' + a.fkBand.label + '）');
      lines.push('  说明：约相当于美国 ' + a.fk.toFixed(1) + ' 年级阅读水平；' + a.fkBand.note);
      if (a.shortSample) lines.push('  注：样本不足 50 词，可读性分数波动较大，建议结合更长文本判断。');
    } else {
      lines.push('文本不足 10 个英文单词，未生成可读性评分。');
    }
    lines.push('');

    lines.push('三、学术语域');
    if (a.valid) {
      lines.push('语域正式度（启发式）：' + a.registerScore + ' / 100（' + a.registerBand.label + '）');
      lines.push('  说明：' + a.registerBand.desc);
    } else {
      lines.push('文本不足 10 个英文单词，未评估学术语域。');
    }
    lines.push('检测到非学术表达：' + a.issues.length + ' 处（口语短语 ' + a.counts.phrase + '，缩合形式 ' + a.counts.contraction + '，模糊表达 ' + a.counts.vague + '）');
    lines.push('');

    lines.push('四、修改建议（按原文顺序）');
    if (a.issues.length) {
      for (var i = 0; i < a.issues.length; i += 1) {
        var issue = a.issues[i];
        var opt = issue.term.options[issue.optionIndex] || issue.term.options[0];
        lines.push(pad2(i + 1) + '. “' + issue.text + '” → ' + opt.text + '  [' + issue.term.category + ' · 第 ' + issue.sentenceNumber + ' 句]');
        lines.push('   提示：' + issue.term.note);
        lines.push('   语境：' + plainContext(a.text, issue.start, issue.end));
        lines.push('');
      }
    } else {
      lines.push('未检测到内置词表中的非学术表达。');
      lines.push('');
    }

    lines.push(thin);
    lines.push('五、当前原稿');
    lines.push(a.text.trim());
    lines.push('');

    lines.push(thin);
    lines.push('六、方法说明');
    lines.push('· 词数按英文词形切分，缩合形式计为一个词；句数按 . ! ? 切分并排除常见缩写与小数。');
    lines.push('· TTR = 不重复词形数 ÷ 总词数（均转为小写）；TTR 对文本长度敏感，宜做同篇幅比较。');
    lines.push('· Flesch Reading Ease = 206.835 − 1.015 × (词数/句数) − 84.6 × (音节数/词数)。');
    lines.push('· Flesch-Kincaid Grade = 0.39 × (词数/句数) + 11.8 × (音节数/词数) − 15.59。');
    lines.push('· 音节数由规则估算；语域正式度为启发式反馈，不是标准化考试评分。');
    lines.push('· 替换建议不理解整段论证，一键替换后请复核单复数、时态、搭配与语义。');
    lines.push('· 本报告由浏览器本地生成，原稿未上传。');

    return lines.join('\n');
  }

  function exportReport() {
    var a = state.analysis;
    if (!a || !a.valid) {
      showToast('至少输入 10 个英文单词，才能导出完整报告');
      return;
    }

    var now = new Date();
    var content = '\ufeff' + buildReport(a) + '\n';
    var blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'register-report-' + fileStamp(now) + '.txt';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
    showToast('审读报告已导出为 .txt 文件');
  }

  /* ------------------------------------------------------------------------
     Events
     ------------------------------------------------------------------------ */

  function bindEvents() {
    els.textarea.addEventListener('input', handleInput);

    els.analyzeBtn.addEventListener('click', handleManualAnalyze);
    els.sampleBtn.addEventListener('click', loadSample);
    els.clearBtn.addEventListener('click', clearText);
    els.undoBtn.addEventListener('click', undoLastReplace);
    els.replaceAllBtn.addEventListener('click', replaceAllIssues);
    els.exportBtn.addEventListener('click', exportReport);

    els.importBtn.addEventListener('click', function () { els.fileInput.click(); });
    els.fileInput.addEventListener('change', function () {
      var file = els.fileInput.files && els.fileInput.files[0];
      loadFile(file);
      els.fileInput.value = '';
    });

    els.tabEdit.addEventListener('click', function () { switchTab('edit'); });
    els.tabAnnotated.addEventListener('click', function () { switchTab('annotated'); });

    [els.tabEdit, els.tabAnnotated].forEach(function (tab) {
      tab.addEventListener('keydown', function (event) {
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          event.preventDefault();
          switchTab(state.tab === 'edit' ? 'annotated' : 'edit', true);
        }
      });
    });

    els.issuesList.addEventListener('click', function (event) {
      var chip = event.target.closest('.option-chip');
      if (chip) {
        selectOption(Number(chip.dataset.issue), Number(chip.dataset.option));
        return;
      }
      var replaceBtn = event.target.closest('.btn-replace');
      if (replaceBtn) {
        replaceIssue(Number(replaceBtn.dataset.issue));
      }
    });

    els.annotatedContent.addEventListener('click', function (event) {
      var mark = event.target.closest('mark.flag');
      if (mark) focusIssue(Number(mark.dataset.issue));
    });

    els.annotatedContent.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      var mark = event.target.closest('mark.flag');
      if (!mark) return;
      event.preventDefault();
      focusIssue(Number(mark.dataset.issue));
    });

    document.addEventListener('keydown', function (event) {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        handleManualAnalyze();
      }
    });

    /* Drag & drop a .txt file anywhere on the page */
    window.addEventListener('dragenter', function (event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      state.dragDepth += 1;
      showDropOverlay(true);
    });

    window.addEventListener('dragover', function (event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    });

    window.addEventListener('dragleave', function (event) {
      if (!hasFiles(event)) return;
      state.dragDepth = Math.max(0, state.dragDepth - 1);
      if (state.dragDepth === 0) showDropOverlay(false);
    });

    window.addEventListener('drop', function (event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      state.dragDepth = 0;
      showDropOverlay(false);
      var files = event.dataTransfer && event.dataTransfer.files;
      if (files && files.length) loadFile(files[0]);
    });
  }

  function init() {
    var kbd = els.analyzeBtn.querySelector('kbd');
    if (kbd) {
      var isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '');
      kbd.textContent = isMac ? '⌘↵' : 'Ctrl↵';
    }
    bindEvents();
    runAnalysis();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
