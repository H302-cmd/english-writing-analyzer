/* Register analysis engine — metrics, readability formulas, register detection. */
(function () {
  'use strict';

  var LEX = window.RegisterLexicon;
  var TERMS = LEX.TERMS;
  var MIN_WORDS = LEX.MIN_WORDS;

  var TERM_INDEX = new Map();
  TERMS.forEach(function (term, index) { TERM_INDEX.set(term, index); });

  /* Longest patterns first so "a lot of" is consumed before "a lot". */
  var ORDERED = TERMS
    .map(function (term, index) { return { term: term, index: index }; })
    .sort(function (a, b) { return b.term.pattern.length - a.term.pattern.length; });

  var MASTER_REGEX = new RegExp(
    ORDERED.map(function (entry) { return '(?<t' + entry.index + '>' + entry.term.pattern + ')'; }).join('|'),
    'gi'
  );

  var UNCOUNTABLE = new Set([
    'information', 'research', 'evidence', 'money', 'time', 'water', 'work', 'knowledge',
    'advice', 'equipment', 'software', 'traffic', 'progress', 'literature', 'attention',
    'energy', 'furniture', 'homework', 'news', 'feedback', 'education', 'access', 'support',
    'help', 'luck', 'food', 'wealth', 'poverty', 'violence', 'pollution', 'transport',
    'transportation', 'behaviour', 'behavior', 'material', 'rubbish', 'garbage', 'patience',
    'data', 'money', 'research'
  ]);

  var PLURAL_IRREGULAR = new Set(['people', 'children', 'women', 'men', 'police', 'cattle', 'criteria', 'phenomena']);

  var SYLLABLE_EXCEPTIONS = {
    people: 2, business: 2, businesses: 3, every: 2, vegetable: 3, comfortable: 3,
    really: 3, create: 2, creates: 2, created: 3, creating: 3, creation: 3,
    idea: 3, ideas: 3, area: 3, areas: 3, science: 2, sciences: 3,
    being: 2, doing: 2, going: 2, evening: 2, quiet: 2, quite: 1, queue: 1,
    ratio: 3, ratios: 3, various: 3, previous: 3, obvious: 3, serious: 3,
    experience: 4, experiences: 4, experienced: 4, recipe: 3, recipes: 3,
    poem: 2, poems: 2, poetry: 3,
    something: 2, sometimes: 2, someone: 2, everyone: 3, everything: 3, everybody: 4,
    therefore: 2, values: 2, issues: 2, argues: 2, continues: 3, influences: 4
  };

  var WORD_RE = /[A-Za-z]+(?:['\u2019\-][A-Za-z]+)*/g;
  var DOT_MASK = '\u0001';

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function normApos(value) {
    return String(value).replace(/\u2019/g, "'");
  }

  function round1(value) {
    return Math.round(value * 10) / 10;
  }

  /* ------------------------------------------------------------------------
     Syllables
     ------------------------------------------------------------------------ */

  function countSyllablesInPart(rawWord) {
    var w = String(rawWord).toLowerCase().replace(/[^a-z]/g, '');
    if (!w) return 0;
    if (Object.prototype.hasOwnProperty.call(SYLLABLE_EXCEPTIONS, w)) {
      return SYLLABLE_EXCEPTIONS[w];
    }
    if (w.length <= 3) return 1;

    var extra = 0;

    if (/[^aeiouy]le$/.test(w)) {
      /* table, people, simple */
      extra = 1;
      w = w.slice(0, -2);
    } else if (/(?:s|x|z|ch|sh|g)es$/.test(w)) {
      /* boxes, watches, changes */
      extra = 1;
      w = w.slice(0, -2);
    } else if (/[td]ed$/.test(w)) {
      /* wanted, needed, decided */
      extra = 1;
      w = w.slice(0, -2);
    } else if (/[^aeiouy]ed$/.test(w)) {
      /* walked, jumped */
      w = w.slice(0, -2);
    } else {
      /* silent final e; "makes" -> "ma", "played" -> "play" */
      w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '');
    }

    w = w.replace(/^y/, '');
    var groups = w.match(/[aeiouy]+/g);
    return Math.max(1, (groups ? groups.length : 0) + extra);
  }

  function countSyllablesInToken(token) {
    var core = normApos(token).replace(/'s$/i, '');
    var parts = core.split('-').filter(Boolean);
    if (!parts.length) return 1;
    return parts.reduce(function (sum, part) {
      return sum + Math.max(1, countSyllablesInPart(part));
    }, 0);
  }

  /* ------------------------------------------------------------------------
     Sentences (with character offsets, so each issue knows its sentence)
     ------------------------------------------------------------------------ */

  function getSentenceSpans(text) {
    if (!text) return [];

    var masked = text
      .replace(/\b(?:e\.g|i\.e)\./gi, function (m) { return m.replace(/\./g, DOT_MASK); })
      .replace(/\b(?:U\.S|U\.K|Ph\.D|M\.A|B\.A|a\.m|p\.m)\./gi, function (m) { return m.replace(/\./g, DOT_MASK); })
      .replace(/\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|Fig|Eq|No|Vol|pp|p|Ch|al|cf|ibid)\./gi, function (m) {
        return m.slice(0, -1) + DOT_MASK;
      })
      .replace(/(\d)\.(\d)/g, '$1' + DOT_MASK + '$2');

    var spans = [];
    var n = masked.length;
    var segStart = 0;
    var i = 0;

    function pushSpan(start, end) {
      if (/[A-Za-z]/.test(text.slice(start, end))) {
        spans.push({ start: start, end: end });
      }
    }

    while (i < n) {
      var ch = masked[i];
      if (ch === '.' || ch === '!' || ch === '?') {
        var j = i + 1;
        while (j < n && /[.!?]/.test(masked[j])) j += 1;
        while (j < n && /["'\u201d\u2019)\]]/.test(masked[j])) j += 1;
        pushSpan(segStart, j);
        segStart = j;
        i = j;
      } else {
        i += 1;
      }
    }
    pushSpan(segStart, n);
    return spans;
  }

  /* ------------------------------------------------------------------------
     Register detection
     ------------------------------------------------------------------------ */

  function chooseDefault(term, text, matchEnd) {
    if (term.id !== 'a lot of' && term.id !== 'lots of') return 0;
    var rest = text.slice(matchEnd);
    var next = rest.match(/^\s+([A-Za-z][A-Za-z'\u2019-]*)/);
    if (!next) return 1;
    var word = next[1].toLowerCase();
    if (UNCOUNTABLE.has(word)) return 1;
    if (PLURAL_IRREGULAR.has(word) || (/[^s]s$/.test(word))) return 0;
    return 1;
  }

  function detectIssues(text, spans) {
    var issues = [];
    if (!text) return issues;

    MASTER_REGEX.lastIndex = 0;
    var match;
    while ((match = MASTER_REGEX.exec(text)) !== null) {
      if (!match[0]) {
        MASTER_REGEX.lastIndex += 1;
        continue;
      }
      var groups = match.groups || {};
      var termIndex = -1;
      var keys = Object.keys(groups);
      for (var k = 0; k < keys.length; k += 1) {
        if (groups[keys[k]] !== undefined) {
          termIndex = Number(keys[k].slice(1));
          break;
        }
      }
      if (termIndex < 0) continue;

      var term = TERMS[termIndex];
      var start = match.index;
      var end = start + match[0].length;

      var sentenceNumber = 1;
      for (var s = 0; s < spans.length; s += 1) {
        if (start >= spans[s].start && start < spans[s].end) {
          sentenceNumber = s + 1;
          break;
        }
      }

      issues.push({
        start: start,
        end: end,
        text: match[0],
        term: term,
        termIndex: termIndex,
        optionIndex: chooseDefault(term, text, end),
        sentenceNumber: sentenceNumber
      });
    }

    return issues;
  }

  /* ------------------------------------------------------------------------
     Bands / interpretation
     ------------------------------------------------------------------------ */

  function getEaseBand(score) {
    if (score >= 90) {
      return { label: '非常容易', en: 'Very Easy', tone: 'easy', desc: '句子短、词形简单，接近日常说明文。若用于学术写作，可适当增加论证密度与限定语。' };
    }
    if (score >= 80) {
      return { label: '容易', en: 'Easy', tone: 'easy', desc: '阅读门槛低，适合导论或面向大众的说明文字；学术论文可增加必要的限定与例证。' };
    }
    if (score >= 70) {
      return { label: '较容易', en: 'Fairly Easy', tone: 'easy', desc: '行文清晰、节奏轻快，适合课程导论或通识阅读；论证复杂时可适度提升句间衔接。' };
    }
    if (score >= 60) {
      return { label: '标准', en: 'Standard', tone: 'mid', desc: '清晰易读的标准英语，适合通识说明文与本科课程作业，长句比例适中。' };
    }
    if (score >= 50) {
      return { label: '较难', en: 'Fairly Difficult', tone: 'mid', desc: '句式与词汇已具一定学术密度，适合大学阶段读者；可检查长句是否影响清晰度。' };
    }
    if (score >= 30) {
      return { label: '困难', en: 'Difficult', tone: 'hard', desc: '阅读门槛较高，常见于专业论文；若面向低年级读者，建议拆分长句、解释关键术语。' };
    }
    return { label: '非常困难', en: 'Very Confusing', tone: 'hard', desc: '文本非常艰深。除非读者具备专业背景，否则建议缩短句子并降低抽象名词密度。' };
  }

  function getFkBand(grade) {
    if (grade <= 5) return { label: '小学高年级', note: '低于 10–16 的学术说明文参考区间，文本偏易读。' };
    if (grade <= 8) return { label: '初中', note: '低于 10–16 的学术说明文参考区间，文本偏易读。' };
    if (grade <= 12) return { label: '高中', note: '接近 10–16 学术说明文参考区间的下沿。' };
    if (grade <= 16) return { label: '大学本科', note: '位于 10–16 的学术说明文参考区间。' };
    return { label: '研究生及以上', note: '高于 10–16 的参考区间，需留意句子密度与术语负荷。' };
  }

  function getRegisterBand(score) {
    if (score >= 90) {
      return { label: '语域清晰', desc: '表达总体正式、克制，符合学术写作的语域期待。' };
    }
    if (score >= 75) {
      return { label: '基本正式', desc: '仍有少量口语痕迹；处理高权重短语后会更稳定。' };
    }
    if (score >= 60) {
      return { label: '口语痕迹可见', desc: '部分表达偏日常或模糊，建议优先替换口语短语与缩合形式。' };
    }
    if (score >= 40) {
      return { label: '口语化较明显', desc: '口语表达较密集，建议逐处替换，并复核句式与搭配。' };
    }
    return { label: '需系统改写', desc: '当前文本接近口语或草稿语体，建议先重构句子，再处理词汇。' };
  }

  /* ------------------------------------------------------------------------
     Main analysis
     ------------------------------------------------------------------------ */

  function analyzeText(rawText) {
    var text = String(rawText == null ? '' : rawText);
    var tokens = text.match(WORD_RE) || [];

    var words = tokens.length;
    var typesSet = new Set();
    var syllables = 0;
    var letters = 0;

    for (var i = 0; i < tokens.length; i += 1) {
      var token = tokens[i];
      typesSet.add(normApos(token).toLowerCase());
      syllables += countSyllablesInToken(token);
      letters += token.replace(/[^A-Za-z]/g, '').length;
    }

    var types = typesSet.size;
    var spans = getSentenceSpans(text);
    var sentences = spans.length;
    var issues = detectIssues(text, spans);

    var ttr = words ? types / words : 0;
    var avgWord = words ? letters / words : 0;
    var avgSentence = sentences ? words / sentences : 0;

    var valid = words >= MIN_WORDS && sentences > 0;

    var ease = null;
    var fk = null;
    var easeBand = null;
    var fkBand = null;

    if (valid) {
      var spp = syllables / words;
      ease = clamp(206.835 - 1.015 * avgSentence - 84.6 * spp, 0, 100);
      fk = Math.max(0, 0.39 * avgSentence + 11.8 * spp - 15.59);
      ease = round1(ease);
      fk = round1(fk);
      easeBand = getEaseBand(ease);
      fkBand = getFkBand(fk);
    }

    var counts = { phrase: 0, contraction: 0, vague: 0 };
    var weighted = 0;
    for (var j = 0; j < issues.length; j += 1) {
      var group = issues[j].term.group;
      counts[group] = (counts[group] || 0) + 1;
      weighted += issues[j].term.weight;
    }

    var registerScore = null;
    var registerBand = null;
    if (valid) {
      var density = (weighted / words) * 100;
      registerScore = clamp(Math.round(100 - density * 3.6), 0, 100);
      registerBand = getRegisterBand(registerScore);
    }

    return {
      text: text,
      words: words,
      types: types,
      sentences: sentences,
      syllables: syllables,
      letters: letters,
      ttr: ttr,
      avgWord: avgWord,
      avgSentence: avgSentence,
      valid: valid,
      shortSample: words > 0 && words < 50,
      ease: ease,
      fk: fk,
      easeBand: easeBand,
      fkBand: fkBand,
      issues: issues,
      counts: counts,
      weighted: weighted,
      registerScore: registerScore,
      registerBand: registerBand,
      spans: spans
    };
  }

  /* Extract a readable window around an occurrence, without cutting words. */
  function contextParts(text, start, end, radius) {
    var r = radius == null ? 54 : radius;
    var from = Math.max(0, start - r);
    var to = Math.min(text.length, end + r);

    if (from > 0) {
      var rel = text.slice(from, start).search(/\s/);
      if (rel !== -1) from = from + rel + 1;
    }
    if (to < text.length) {
      var seg = text.slice(end, to);
      var lastWs = Math.max(seg.lastIndexOf(' '), seg.lastIndexOf('\n'), seg.lastIndexOf('\t'));
      if (lastWs !== -1) to = end + lastWs;
    }

    var before = text.slice(from, start).replace(/\s+/g, ' ').replace(/^\s+/, '');
    var after = text.slice(end, to).replace(/\s+/g, ' ').replace(/\s+$/, '');

    return {
      lead: from > 0 ? '… ' : '',
      before: before,
      hit: text.slice(start, end),
      after: after,
      trail: to < text.length ? ' …' : ''
    };
  }

  window.RegisterAnalysis = {
    analyzeText: analyzeText,
    getEaseBand: getEaseBand,
    getFkBand: getFkBand,
    getRegisterBand: getRegisterBand,
    getSentenceSpans: getSentenceSpans,
    contextParts: contextParts,
    countSyllablesInToken: countSyllablesInToken
  };
})();
