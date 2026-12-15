/* Register lexicon — shared by the local analysis engine. */
(function () {
  'use strict';

  var MIN_WORDS = 10;
  var MAX_CHARS = 120000;

  var SAMPLE_TEXT = 'Nowadays, a lot of students think that good academic writing simply means using long and difficult words. I think that this view is misleading, and it doesn\u2019t really help writers make their arguments clearer. A strong essay should begin with a precise question, talk about the available evidence, and make sure that every claim is supported. Writers can\u2019t rely on personal experience alone; they need to look into the issue from several perspectives. A bit of planning often makes a big difference to the final draft.';

  var CONTRACTION_NOTE = '学术写作通常避免缩合形式；展开后请检查主谓一致与时态。';
  var AMBIGUOUS_NOTE = '展开缩合形式；it\u2019s / that\u2019s / there\u2019s 需先判断是 is 还是 has。';

  function contraction(id, pattern, text, note) {
    return {
      id: id,
      category: '缩合形式',
      group: 'contraction',
      weight: 0.5,
      pattern: pattern,
      options: [{ text: text, tag: '' }],
      note: note || CONTRACTION_NOTE
    };
  }

  var TERMS = [
    /* ---------------- Informal phrases ---------------- */
    {
      id: 'nowadays',
      category: '口语短语',
      group: 'phrase',
      weight: 1.1,
      pattern: '\\bnowadays\\b',
      options: [{ text: 'in contemporary society', tag: '语境状语' }, { text: 'at present', tag: '时间状语' }],
      note: '议论文开头常见的时间口语词；可改为更正式的时间或语境状语，并保留原句后面的逗号。'
    },
    {
      id: 'a lot of',
      category: '口语短语',
      group: 'phrase',
      weight: 1.1,
      pattern: '\\ba lot of\\b',
      options: [{ text: 'a substantial number of', tag: '可数' }, { text: 'a considerable amount of', tag: '不可数' }, { text: 'numerous', tag: '可数' }],
      note: '按后接名词的可数性选择：可数复数用 a substantial number of，不可数名词用 a considerable amount of。'
    },
    {
      id: 'lots of',
      category: '口语短语',
      group: 'phrase',
      weight: 1.05,
      pattern: '\\blots of\\b',
      options: [{ text: 'numerous', tag: '可数' }, { text: 'a considerable amount of', tag: '不可数' }, { text: 'a wide range of', tag: '可数' }],
      note: '口语化量词；先判断后面名词是否可数，再选择对应表达。'
    },
    {
      id: 'a lot',
      category: '口语短语',
      group: 'phrase',
      weight: 1,
      pattern: '\\ba lot\\b(?!\\s+of\\b)',
      options: [{ text: 'considerably', tag: '' }, { text: 'substantially', tag: '' }, { text: 'frequently', tag: '频率' }],
      note: '作副词时偏口语；按语境选择“程度”或“频率”含义。'
    },
    {
      id: 'a bit of',
      category: '模糊表达',
      group: 'vague',
      weight: 0.85,
      pattern: '\\ba bit of\\b',
      options: [{ text: 'a modest amount of', tag: '' }, { text: 'a limited degree of', tag: '' }],
      note: '模糊量词；学术写作中可改为更明确的量度，或直接给出具体数量。'
    },
    {
      id: 'a bit',
      category: '模糊表达',
      group: 'vague',
      weight: 0.85,
      pattern: '\\ba bit\\b(?!\\s+of\\b)',
      options: [{ text: 'slightly', tag: '' }, { text: 'somewhat', tag: '' }],
      note: '作程度状语时偏口语；按搭配选择 slightly 或 somewhat。'
    },
    {
      id: 'i think',
      category: '口语短语',
      group: 'phrase',
      weight: 1.1,
      pattern: '\\bi think\\b(?:\\s+that)?',
      options: [{ text: 'it is arguable that', tag: '学术论断' }, { text: 'this paper contends that', tag: '论文立场' }],
      note: '将第一人称主观判断转为可论证的学术立场；若并非论文写作，也可直接陈述论点。'
    },
    {
      id: 'in my opinion',
      category: '口语短语',
      group: 'phrase',
      weight: 1.1,
      pattern: '\\bin my opinion\\b,?',
      options: [{ text: 'it is arguable that', tag: '学术论断' }, { text: 'the evidence suggests that', tag: '证据导向' }],
      note: '把个人意见包装成可检验的论断；替换时会同时处理后面的逗号。'
    },
    {
      id: 'talk about',
      category: '口语短语',
      group: 'phrase',
      weight: 1.05,
      pattern: '\\btalk about\\b',
      options: [{ text: 'discuss', tag: '' }, { text: 'examine', tag: '' }, { text: 'address', tag: '' }],
      note: 'discuss 是及物动词，替换后不要再保留 about。'
    },
    {
      id: 'look into',
      category: '口语短语',
      group: 'phrase',
      weight: 1.05,
      pattern: '\\blook into\\b',
      options: [{ text: 'investigate', tag: '' }, { text: 'examine', tag: '' }, { text: 'explore', tag: '' }],
      note: '偏口语的动词短语；investigate 更适合研究语境，examine 更中性。'
    },
    {
      id: 'make sure',
      category: '口语短语',
      group: 'phrase',
      weight: 1.05,
      pattern: '\\bmake sure\\b',
      options: [{ text: 'ensure', tag: '' }, { text: 'verify', tag: '' }, { text: 'confirm', tag: '' }],
      note: '后接 that 从句时 ensure that 最自然；若是 make sure of，请改用 verify。'
    },
    {
      id: 'come up with',
      category: '口语短语',
      group: 'phrase',
      weight: 1.05,
      pattern: '\\bcome up with\\b',
      options: [{ text: 'devise', tag: '' }, { text: 'formulate', tag: '' }, { text: 'develop', tag: '' }],
      note: '口语动词短语；formulate 适合搭配 argument / framework / question。'
    },
    {
      id: 'deal with',
      category: '口语短语',
      group: 'phrase',
      weight: 1.05,
      pattern: '\\bdeal with\\b',
      options: [{ text: 'address', tag: '' }, { text: 'examine', tag: '' }, { text: 'manage', tag: '' }],
      note: 'address 适合“处理议题/问题”；manage 更强调“应对、管理”。'
    },
    {
      id: 'find out',
      category: '口语短语',
      group: 'phrase',
      weight: 1.05,
      pattern: '\\bfind out\\b',
      options: [{ text: 'determine', tag: '' }, { text: 'ascertain', tag: '' }, { text: 'identify', tag: '' }],
      note: '研究语境中常用 determine / ascertain；identify 强调“识别出”。'
    },
    {
      id: 'put off',
      category: '口语短语',
      group: 'phrase',
      weight: 1.05,
      pattern: '\\bput off\\b',
      options: [{ text: 'postpone', tag: '' }, { text: 'defer', tag: '' }],
      note: 'postpone 最常用；defer 更正式，常用于决定、审议或支付。'
    },
    {
      id: 'maybe',
      category: '模糊表达',
      group: 'vague',
      weight: 0.85,
      pattern: '\\bmaybe\\b',
      options: [{ text: 'possibly', tag: '' }, { text: 'perhaps', tag: '' }],
      note: '口语化模糊限制语；学术写作中可改为 possibly / perhaps，或使用情态动词。'
    },
    {
      id: 'really',
      category: '模糊表达',
      group: 'vague',
      weight: 0.85,
      pattern: '\\breally\\b',
      options: [{ text: 'markedly', tag: '' }, { text: 'considerably', tag: '' }, { text: 'particularly', tag: '' }],
      note: '程度副词偏口语；按搭配选择，或直接删去，让论断更克制。'
    },
    {
      id: 'actually',
      category: '模糊表达',
      group: 'vague',
      weight: 0.85,
      pattern: '\\bactually\\b',
      options: [{ text: 'indeed', tag: '' }, { text: 'in fact', tag: '' }],
      note: '句首或句中常作填充词；若并非转折强调，可直接删除。'
    },
    {
      id: 'basically',
      category: '模糊表达',
      group: 'vague',
      weight: 0.85,
      pattern: '\\bbasically\\b',
      options: [{ text: 'fundamentally', tag: '' }, { text: 'essentially', tag: '' }],
      note: '口语中常作填充词；只有在确实表达“根本上/本质上”时才保留替换。'
    },
    {
      id: 'totally',
      category: '模糊表达',
      group: 'vague',
      weight: 0.85,
      pattern: '\\btotally\\b',
      options: [{ text: 'entirely', tag: '' }, { text: 'wholly', tag: '' }],
      note: '绝对化口语副词；学术写作中也应检查论断是否过强。'
    },
    {
      id: 'good',
      category: '模糊表达',
      group: 'vague',
      weight: 0.85,
      pattern: '\\bgood\\b',
      options: [{ text: 'effective', tag: '' }, { text: 'rigorous', tag: '' }, { text: 'valuable', tag: '' }],
      note: '宽泛评价词；请按语境选择更精确的形容词，或直接说明“好在哪里”。'
    },
    {
      id: 'bad',
      category: '模糊表达',
      group: 'vague',
      weight: 0.85,
      pattern: '\\bbad\\b',
      options: [{ text: 'adverse', tag: '' }, { text: 'detrimental', tag: '' }, { text: 'unfavorable', tag: '' }],
      note: '宽泛评价词；adverse 常搭配 effect / conditions，detrimental 强调有害。'
    },
    {
      id: 'big',
      category: '模糊表达',
      group: 'vague',
      weight: 0.85,
      pattern: '\\bbig\\b',
      options: [{ text: 'substantial', tag: '' }, { text: 'considerable', tag: '' }, { text: 'significant', tag: '' }],
      note: '口语化大词；学术写作中优先选择能说明“程度或意义”的形容词。'
    },
    {
      id: 'huge',
      category: '模糊表达',
      group: 'vague',
      weight: 0.85,
      pattern: '\\bhuge\\b',
      options: [{ text: 'substantial', tag: '' }, { text: 'considerable', tag: '' }, { text: 'enormous', tag: '' }],
      note: '程度夸张的口语词；需要更克制的学术表达，除非确实强调极大差异。'
    },
    {
      id: 'things',
      category: '模糊表达',
      group: 'vague',
      weight: 0.85,
      pattern: '\\bthings\\b',
      options: [{ text: 'factors', tag: '' }, { text: 'aspects', tag: '' }, { text: 'issues', tag: '' }],
      note: '语义宽泛；优先直接写明具体对象，再考虑 factors / aspects / issues。'
    },

    /* ---------------- Contractions ---------------- */
    contraction("don't", "\\bdon['\u2019]t\\b", 'do not'),
    contraction("doesn't", "\\bdoesn['\u2019]t\\b", 'does not'),
    contraction("didn't", "\\bdidn['\u2019]t\\b", 'did not'),
    contraction("isn't", "\\bisn['\u2019]t\\b", 'is not'),
    contraction("aren't", "\\baren['\u2019]t\\b", 'are not'),
    contraction("wasn't", "\\bwasn['\u2019]t\\b", 'was not'),
    contraction("weren't", "\\bweren['\u2019]t\\b", 'were not'),
    contraction("can't", "\\bcan['\u2019]t\\b", 'cannot', 'cannot 通常连写为一个词；展开后请检查语气是否仍然自然。'),
    contraction("couldn't", "\\bcouldn['\u2019]t\\b", 'could not'),
    contraction("won't", "\\bwon['\u2019]t\\b", 'will not'),
    contraction("wouldn't", "\\bwouldn['\u2019]t\\b", 'would not'),
    contraction("shouldn't", "\\bshouldn['\u2019]t\\b", 'should not'),
    contraction("haven't", "\\bhaven['\u2019]t\\b", 'have not'),
    contraction("hasn't", "\\bhasn['\u2019]t\\b", 'has not'),
    contraction("hadn't", "\\bhadn['\u2019]t\\b", 'had not'),
    contraction("it's", "\\bit['\u2019]s\\b", 'it is', AMBIGUOUS_NOTE),
    contraction("that's", "\\bthat['\u2019]s\\b", 'that is', AMBIGUOUS_NOTE),
    contraction("there's", "\\bthere['\u2019]s\\b", 'there is', AMBIGUOUS_NOTE),
    contraction("we're", "\\bwe['\u2019]re\\b", 'we are'),
    contraction("they're", "\\bthey['\u2019]re\\b", 'they are'),
    contraction("you're", "\\byou['\u2019]re\\b", 'you are'),
    contraction("i'm", "\\bi['\u2019]m\\b", 'I am'),
    contraction("i've", "\\bi['\u2019]ve\\b", 'I have'),
    contraction("we've", "\\bwe['\u2019]ve\\b", 'we have'),
    contraction("they've", "\\bthey['\u2019]ve\\b", 'they have'),
    contraction("i'd", "\\bi['\u2019]d\\b", 'I would', 'I\u2019d 可能是 I would 或 I had，请按语义确认后再替换。'),
    contraction("we'd", "\\bwe['\u2019]d\\b", 'we would', 'we\u2019d 可能是 we would 或 we had，请按语义确认后再替换。'),
    contraction("i'll", "\\bi['\u2019]ll\\b", 'I will'),
    contraction("we'll", "\\bwe['\u2019]ll\\b", 'we will'),
    contraction("let's", "\\blet['\u2019]s\\b", 'let us', 'let us 更正式；若只是口语过渡，建议直接改写句子以避免命令口吻。'),
    contraction("mustn't", "\\bmustn['\u2019]t\\b", 'must not')
  ];

  window.RegisterLexicon = {
    MIN_WORDS: MIN_WORDS,
    MAX_CHARS: MAX_CHARS,
    SAMPLE_TEXT: SAMPLE_TEXT,
    TERMS: TERMS
  };
})();
