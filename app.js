/* ==========================================================================
   Korean Sound Lab — 된소리 Ear Training (app)
   Static HTML + bundled MP3. No dependencies, no server, no tracking.
   ========================================================================== */
(function () {
  'use strict';

  var CFG = window.KSL_CONFIG || {};
  var DATA = window.KSL_DATA || { sets: [], guide: {} };
  var UI = window.KSL_UI || {};

  var LANGS = ['en', 'jp', 'de'];
  var HTML_LANG = { en: 'en', jp: 'ja', de: 'de' };
  var ROLE_CLASS = { plain: 'is-plain', tense: 'is-tense', aspirated: 'is-aspirated' };
  var STORE = (CFG.storagePrefix || 'ksl.v1');

  var BY_ID = {};
  var SET_BY_ID = {};
  (DATA.sets || []).forEach(function (s) {
    SET_BY_ID[s.id] = s;
    s.items.forEach(function (it) { BY_ID[it.id] = { item: it, set: s }; });
  });

  var state = {
    lang: 'en',
    view: 'explore',
    quiz: null,
    result: null,
    lastPlayed: null
  };

  /* ---------- tiny helpers ---------- */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function t(key, vars) {
    var dict = UI[state.lang] || UI.en || {};
    var s = dict[key];
    if (s == null) s = (UI.en || {})[key];
    if (s == null) s = key;
    if (typeof s !== 'string') return s;
    if (vars) {
      s = s.replace(/\{(\w+)\}/g, function (m, k) { return (vars[k] != null) ? String(vars[k]) : m; });
    }
    return s;
  }
  function itemById(id) { return BY_ID[id] ? BY_ID[id].item : null; }
  function setById(id) { return SET_BY_ID[id] || null; }
  function roleLabel(role) {
    return role === 'tense' ? t('legendTense') : role === 'aspirated' ? t('legendAspirated') : t('legendPlain');
  }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }
  function wait(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  /* ---------- language ---------- */

  function detectLang() {
    try {
      var q = new URLSearchParams(location.search).get('lang');
      if (q && LANGS.indexOf(q.toLowerCase()) >= 0) return q.toLowerCase();
    } catch (e) {}
    var dl = document.documentElement.getAttribute('data-default-lang');
    if (dl && LANGS.indexOf(dl) >= 0) return dl;
    try {
      var saved = localStorage.getItem(STORE + '.lang');
      if (saved && LANGS.indexOf(saved) >= 0) return saved;
    } catch (e) {}
    var nl = (navigator.language || 'en').toLowerCase();
    if (nl.indexOf('ja') === 0) return 'jp';
    if (nl.indexOf('de') === 0) return 'de';
    return 'en';
  }

  function applyI18n() {
    document.documentElement.lang = HTML_LANG[state.lang] || 'en';
    document.title = t('metaTitle');
    var md = document.querySelector('meta[name="description"]');
    if (md) md.setAttribute('content', t('metaDesc'));
    $$('[data-i18n]').forEach(function (el) {
      var key = el.getAttribute('data-i18n');
      var val = t(key);
      if (typeof val === 'string') el.textContent = val;
    });
  }

  function setLang(lang) {
    if (LANGS.indexOf(lang) < 0) return;
    state.lang = lang;
    try { localStorage.setItem(STORE + '.lang', lang); } catch (e) {}
    $$('.lang-btn').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-lang') === lang));
    });
    applyI18n();
    renderGuide();
    renderSets();
    renderSlots();
    renderCrossPromo();
    if (state.view === 'quiz') renderQuiz();
  }

  /* ---------- audio ---------- */

  var audio = new Audio();
  audio.preload = 'auto';
  var playToken = 0;
  var playSeq = 0;
  var activeDone = null;

  function markPlaying(id, on) {
    if (!id) return;
    $$('[data-play="' + id + '"]').forEach(function (el) { el.classList.toggle('is-playing', on); });
    $$('[data-hero-word="' + id + '"]').forEach(function (el) { el.classList.toggle('is-playing', on); });
  }

  function _play(id, speed) {
    speed = speed === 'slow' ? 'slow' : 'normal';
    return new Promise(function (resolve) {
      var token = ++playToken;
      try { audio.pause(); } catch (e) {}
      if (state.lastPlayed) markPlaying(state.lastPlayed, false);
      if (activeDone) { var prev = activeDone; activeDone = null; prev(false); }
      audio.src = 'audio/' + speed + '/' + id + '.mp3';
      try { audio.currentTime = 0; } catch (e) {}
      state.lastPlayed = id;
      state.lastSpeed = speed;
      var finished = false;
      function done(ok) {
        if (finished) return;
        finished = true;
        if (activeDone === done) activeDone = null;
        if (token === playToken) markPlaying(id, false);
        resolve(ok);
      }
      activeDone = done;
      audio.onended = function () { done(true); };
      audio.onerror = function () { done(false); };
      markPlaying(id, true);
      var p;
      try { p = audio.play(); } catch (e) { done(false); return; }
      if (p && p.then) p.catch(function () { done(false); });
    });
  }

  function playWord(id, speed) {
    playSeq = 0;
    return _play(id, speed);
  }

  function playSet(setId, speed) {
    var s = setById(setId);
    if (!s) return Promise.resolve();
    var my = ++playSeq;
    var chain = Promise.resolve();
    s.items.forEach(function (it) {
      chain = chain.then(function () {
        if (playSeq !== my) return;
        return _play(it.id, speed).then(function () {
          if (playSeq !== my) return;
          return wait(speed === 'slow' ? 320 : 230);
        });
      });
    });
    return chain;
  }

  /* ---------- feedback chime (WebAudio, no files) ---------- */

  var actx = null;
  function chime(good) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      actx = actx || new AC();
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(good ? 740 : 240, actx.currentTime);
      if (good) o.frequency.setValueAtTime(988, actx.currentTime + 0.09);
      g.gain.setValueAtTime(0.0001, actx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.07, actx.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + (good ? 0.24 : 0.30));
      o.connect(g); g.connect(actx.destination);
      o.start(); o.stop(actx.currentTime + 0.32);
    } catch (e) {}
  }

  /* ---------- explore view ---------- */

  function renderGuide() {
    var g = (DATA.guide || {})[state.lang];
    var body = $('#guideBody');
    if (!g || !body) return;
    body.innerHTML =
      '<p class="guide-lead">' + esc(g.lead) + '</p>' +
      '<div class="guide-roles">' + g.roles.map(function (r) {
        return '<div class="guide-role ' + ROLE_CLASS[r.role] + '">' +
          '<h3>' + esc(r.name) + '</h3>' +
          '<span class="role-tag">' + esc(r.tag) + '</span>' +
          '<p>' + esc(r.body) + '</p></div>';
      }).join('') + '</div>' +
      '<div class="guide-cols">' +
        '<div class="guide-box"><h3>🧻 ' + esc(g.paperTitle) + '</h3><ol>' +
          g.paperSteps.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol></div>' +
        '<div class="guide-box"><h3>⚠️ ' + esc(g.notesTitle) + '</h3><ul>' +
          g.notes.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' +
        '<div class="guide-box" style="grid-column:1/-1"><h3>⏱ ' + esc(g.drillTitle) + '</h3><ol>' +
          g.drill.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol></div>' +
      '</div>';
  }

  function renderSets() {
    var grid = $('#setsGrid');
    if (!grid) return;
    grid.innerHTML = DATA.sets.map(function (s) {
      var items = s.items.map(function (it) {
        return '<div class="item" data-item="' + it.id + '">' +
          '<button type="button" class="syllable ' + ROLE_CLASS[it.role] + '" data-play="' + it.id + '" data-speed="normal" ' +
            'aria-label="' + esc(it.ko + ' (' + it.rr + ') — ' + roleLabel(it.role)) + '">' + esc(it.ko) + '</button>' +
          '<div class="item-info"><span class="item-rr">' + esc(it.rr) + '</span> · ' +
            '<span class="item-mean">' + esc(it[state.lang] || it.en) + '</span></div>' +
          '<div class="item-btns">' +
            '<button type="button" class="mini-btn" data-play="' + it.id + '" data-speed="normal" title="' + esc(t('btnNormal')) + '" aria-label="' + esc(t('btnNormal') + ' ' + it.ko) + '">▶</button>' +
            '<button type="button" class="mini-btn slow" data-play="' + it.id + '" data-speed="slow" title="' + esc(t('playSlow')) + '" aria-label="' + esc(t('playSlow') + ' ' + it.ko) + '">0.7×</button>' +
          '</div></div>';
      }).join('');
      return '<article class="set-card" data-set="' + s.id + '">' +
        '<div class="set-head"><span class="set-no">' + String(s.no).padStart(2, '0') + '</span>' +
          '<span class="set-letters">' + esc(s.letters) + '</span></div>' +
        '<div class="set-items">' + items + '</div>' +
        '<p class="set-tip"><strong>' + esc(t('tipLabel')) + '.</strong> ' + esc(s.tip[state.lang] || s.tip.en) + '</p>' +
        '<div class="set-foot">' +
          '<button type="button" class="set-play" data-play-set="' + s.id + '" data-speed="normal">▶ ' + esc(t('playAll')) + '</button>' +
          '<button type="button" class="set-play" data-play-set="' + s.id + '" data-speed="slow" style="flex:0 0 auto" aria-label="' + esc(t('playAllSlow')) + '">0.7×</button>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  /* ---------- quiz ---------- */

  function renderQuiz() {
    if (state.quiz) renderQuestion();
    else if (state.result) renderResult();
    else renderIntro();
  }

  function renderIntro() {
    var shell = $('#quizShell');
    var bullets = (UI[state.lang] || UI.en).quizBullets || [];
    shell.innerHTML =
      '<div class="quiz-card quiz-intro">' +
        '<h2>' + esc(t('quizIntroTitle')) + '</h2>' +
        '<p>' + esc(t('quizIntroBody')) + '</p>' +
        '<ul class="quiz-bullets">' + bullets.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul>' +
        '<div class="quiz-start-row">' +
          '<button type="button" class="btn btn-primary" data-action="start">' + esc(t('quizStart')) + ' →</button>' +
          '<label class="quiz-slow-toggle"><input type="checkbox" id="slowModeCheck"> ' + esc(t('quizSlowMode')) + '</label>' +
        '</div>' +
      '</div>';
  }

  function startQuiz(opts) {
    opts = opts || {};
    var mode = opts.mode === 'slow' ? 'slow' : 'normal';
    var rounds;
    if (opts.weakList && opts.weakList.length) {
      rounds = opts.weakList.map(function (a) { return { setId: a.setId, targetId: a.targetId }; });
    } else {
      var sets = shuffle(DATA.sets).slice(0, 10);
      rounds = sets.map(function (s) { return { setId: s.id, targetId: pick(s.items).id }; });
    }
    state.quiz = {
      rounds: rounds,
      i: 0,
      score: 0,
      streak: 0,
      bestStreak: 0,
      answers: [],
      answered: false,
      mode: mode,
      weak: !!opts.weakList,
      before: opts.before || null
    };
    state.result = null;
    switchView('quiz');
    renderQuiz();
    playWord(rounds[0].targetId, mode);
  }

  function renderQuestion() {
    var q = state.quiz;
    var r = q.rounds[q.i];
    var s = setById(r.setId);
    var last = q.answers.length ? q.answers[q.answers.length - 1] : null;
    var opts = shuffle(s.items);
    var pct = Math.round(((q.i + (q.answered ? 1 : 0)) / q.rounds.length) * 100);

    var optionsHtml = opts.map(function (it) {
      var cls = ['option', ROLE_CLASS[it.role]];
      if (q.answered && it.id === r.targetId) cls.push('is-correct');
      else if (q.answered && last && it.id === last.chosenId) cls.push('is-wrong');
      return '<button type="button" class="' + cls.join(' ') + '" data-action="option" data-option-id="' + it.id + '"' +
        (q.answered ? ' disabled' : '') + '>' +
        '<span class="opt-ko">' + esc(it.ko) + '</span>' +
        '<span class="opt-mid"><span class="opt-rr">' + esc(it.rr) + '</span> · ' +
          '<span class="opt-mean">' + esc(it[state.lang] || it.en) + '</span></span>' +
        '<span class="opt-role">' + esc(roleLabel(it.role)) + '</span></button>';
    }).join('');

    var html = '<div class="quiz-card">' +
      '<div class="quiz-top">' +
        '<span class="quiz-round">' + esc(t('round', { i: q.i + 1, n: q.rounds.length })) + '</span>' +
        '<span class="quiz-streak' + (q.streak >= 2 ? ' is-hot' : '') + '">🔥 ' + esc(t('streak')) + ' ' + q.streak + '</span>' +
      '</div>' +
      '<div class="progress" aria-hidden="true"><i style="width:' + pct + '%"></i></div>' +
      '<div class="quiz-play-row">' +
        '<button type="button" class="play-big" data-action="replay">▶ ' + esc(t('playAgain')) + '</button>' +
        '<button type="button" class="play-small' + (q.mode === 'slow' ? ' is-on' : '') + '" data-action="replaySlow">' + esc(t('playSlow')) + '</button>' +
      '</div>' +
      '<p class="quiz-question">' + esc(t('whichWord')) + ' <span class="set-letters">' + esc(s.letters) + '</span></p>' +
      '<div class="options">' + optionsHtml + '</div>' +
      (q.answered ? feedbackHtml() : '') +
    '</div>';

    $('#quizShell').innerHTML = html;

    if (q.answered) {
      var nb = $('[data-action="next"]', $('#quizShell'));
      if (nb) { try { nb.focus({ preventScroll: true }); } catch (e) {} }
    }
  }

  function feedbackHtml() {
    var q = state.quiz;
    var a = q.answers[q.answers.length - 1];
    var s = setById(a.setId);
    var target = itemById(a.targetId);
    var chosen = itemById(a.chosenId);
    var good = a.correct;
    var head = good ? t('correct') : t('wrongAnswer', { ko: target.ko, rr: target.rr });
    var isLast = q.i === q.rounds.length - 1;

    var replay = '<div class="feedback-replay"><span>' + esc(t('hearItAgain')) + ':</span>' +
      '<button type="button" class="mini-btn" data-action="replay2" data-word="' + target.id + '" data-speed="normal">▶ ' + esc(target.ko) + ' (' + esc(target.rr) + ')</button>' +
      '<button type="button" class="mini-btn slow" data-action="replay2" data-word="' + target.id + '" data-speed="slow">0.7× ' + esc(target.ko) + '</button>';
    if (!good && chosen) {
      replay += '<button type="button" class="mini-btn" data-action="replay2" data-word="' + chosen.id + '" data-speed="normal" style="border-style:dashed">' + esc(chosen.ko) + ' · ' + esc(t('weakPickedPrefix')) + '</button>';
    }
    replay += '</div>';

    return '<div class="feedback ' + (good ? 'good' : 'bad') + '" role="status" aria-live="polite">' +
      '<p class="feedback-head">' + (good ? '✓ ' : '✗ ') + esc(head) + '</p>' +
      '<p class="feedback-tip"><strong>' + esc(t('tipLabel')) + '.</strong> ' + esc(s.tip[state.lang] || s.tip.en) + '</p>' +
      replay +
      '<div class="feedback-actions">' +
        '<button type="button" class="btn btn-primary btn-small" id="quizNextBtn" data-action="next">' +
          (isLast ? esc(t('seeResult')) : esc(t('next'))) + ' →</button>' +
      '</div></div>';
  }

  function answer(optId) {
    var q = state.quiz;
    if (!q || q.answered) return;
    var r = q.rounds[q.i];
    var correct = optId === r.targetId;
    q.answered = true;
    q.answers.push({ setId: r.setId, targetId: r.targetId, chosenId: optId, correct: correct });
    if (correct) {
      q.score++; q.streak++;
      q.bestStreak = Math.max(q.bestStreak, q.streak);
      chime(true);
    } else {
      q.streak = 0;
      chime(false);
    }
    renderQuiz();
  }

  function nextRound() {
    var q = state.quiz;
    if (!q || !q.answered) return;
    if (q.i >= q.rounds.length - 1) {
      finishQuiz();
      return;
    }
    q.i++;
    q.answered = false;
    renderQuiz();
    playWord(q.rounds[q.i].targetId, q.mode);
  }

  function finishQuiz() {
    var q = state.quiz;
    var total = q.rounds.length;
    var missed = q.answers.filter(function (a) { return !a.correct; });
    state.result = {
      score: q.score,
      total: total,
      accuracy: Math.round((q.score / total) * 100),
      bestStreak: q.bestStreak,
      weakCount: missed.length,
      answers: q.answers.slice(),
      mode: q.mode,
      weak: q.weak,
      before: q.before
    };
    state.quiz = null;
    renderQuiz();
  }

  function weakSectionHtml() {
    var res = state.result;
    var missed = res.answers.filter(function (a) { return !a.correct; });
    var note = '';
    if (res.weak) {
      note = missed.length === 0
        ? '<p class="weak-note">🎉 ' + esc(t('weakCleared')) + '</p>'
        : '<p class="weak-note">' + esc(t('weakStill', { n: missed.length })) + '</p>';
    }
    if (!missed.length) {
      if (res.weak) return '<div class="weak">' + note + '</div>';
      return '<div class="weak"><h3>' + esc(t('weakTitle')) + '</h3><p>' + esc(t('weakNone')) + '</p></div>';
    }
    var rows = missed.map(function (a) {
      var s = setById(a.setId);
      var tgt = itemById(a.targetId);
      var pk = itemById(a.chosenId);
      return '<div class="weak-row">' +
        '<div class="weak-row-info"><strong>' + esc(tgt.ko) + '</strong> <span>(' + esc(tgt.rr) + ')</span> — ' +
          esc(tgt[state.lang] || tgt.en) + '<br>' +
          '<span style="font-size:12px;color:var(--ink-soft)">' + esc(t('weakPickedPrefix')) + ': ' + esc(pk.ko) + ' (' + esc(pk.rr) + ') · ' + esc(s.letters) + '</span></div>' +
        '<div class="weak-row-btns">' +
          '<button type="button" class="weak-btn" data-action="weakPair" data-set="' + s.id + '">▶ ' + esc(t('weakPlayBoth')) + '</button>' +
          '<button type="button" class="weak-btn" data-action="weakPairSlow" data-set="' + s.id + '">0.7×</button>' +
        '</div></div>';
    }).join('');
    return '<div class="weak">' +
      '<h3>' + esc(t('weakTitle')) + '</h3>' +
      (note || '<p>' + esc(t('weakLead')) + '</p>') +
      '<div class="weak-list">' + rows + '</div>' +
      '<div class="weak-actions">' +
        '<button type="button" class="btn btn-primary btn-small" data-action="weakPractice">↻ ' +
          esc(t('weakPractice', { n: missed.length })) + '</button>' +
      '</div></div>';
  }

  function renderResult() {
    var res = state.result;
    var shell = $('#quizShell');
    shell.innerHTML =
      '<div class="quiz-card">' +
        '<div class="result-head">' +
          '<h2 class="result-title">' + esc(res.weak ? t('weakPracticeTag') : t('resultTitle')) + '</h2>' +
          '<div class="result-score-big">' + res.score + '<span style="font-size:26px;color:var(--ink-faint)"> / ' + res.total + '</span></div>' +
        '</div>' +
        (res.weak && res.before ? '<p class="weak-note">' + esc(t('weakResultLine', {
          before: res.before.score, bTotal: res.before.total, now: res.score, n: res.total
        })) + '</p>' : '') +
        '<div class="result-stats">' +
          '<div class="stat-chip"><strong>' + res.accuracy + '%</strong>' + esc(t('resultAccuracy')) + '</div>' +
          '<div class="stat-chip"><strong>' + res.bestStreak + '</strong>' + esc(t('resultBestStreak')) + '</div>' +
          (res.weakCount ? '<div class="stat-chip"><strong>' + res.weakCount + '</strong>' + esc(t('resultWeak', { n: res.weakCount })) + '</div>' : '') +
        '</div>' +
        '<div class="result-card-wrap">' +
          '<h3 style="margin:4px 0 6px;font-size:14px;color:var(--ink-soft)">' + esc(t('resultCardTitle')) + '</h3>' +
          '<canvas id="shareCanvas" width="1080" height="1080" aria-label="' + esc(t('resultCardTitle')) + '"></canvas>' +
        '</div>' +
        '<div class="result-actions">' +
          '<button type="button" class="btn btn-primary btn-small" data-action="download">⬇ ' + esc(t('downloadPng')) + '</button>' +
          '<button type="button" class="btn btn-ghost btn-small" data-action="share">' + esc(t('share')) + '</button>' +
          '<button type="button" class="btn btn-ghost btn-small" data-action="copy">' + esc(t('copyResult')) + '</button>' +
        '</div>' +
        weakSectionHtml() +
        '<div class="weak-actions" style="margin-top:14px">' +
          '<button type="button" class="btn btn-ghost btn-small" data-action="newQuiz">' + esc(t('newQuiz')) + '</button>' +
          '<button type="button" class="btn btn-ghost btn-small" data-action="backExplore">' + esc(t('backToExplore')) + '</button>' +
        '</div>' +
      '</div>';
    drawShareCard($('#shareCanvas'), res);
  }

  /* ---------- share card (canvas) ---------- */

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function fitText(ctx, text, x, y, maxW, size, weight, family) {
    var s = size;
    do {
      ctx.font = weight + ' ' + s + 'px ' + family;
      if (ctx.measureText(text).width <= maxW) break;
      s -= 2;
    } while (s > 14);
    ctx.fillText(text, x, y);
  }

  function drawShareCard(canvas, res) {
    if (!canvas || !canvas.getContext) return;
    var S = 1080;
    canvas.width = S; canvas.height = S;
    var ctx = canvas.getContext('2d');
    var serif = '"Iowan Old Style", Palatino, Georgia, "AppleMyungjo", "Noto Serif CJK KR", "Noto Serif KR", serif';
    var sans = '-apple-system, "Apple SD Gothic Neo", "Segoe UI", "Noto Sans CJK KR", "Noto Sans KR", sans-serif';

    var g = ctx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#FFF8EF'); g.addColorStop(0.5, '#F8F1FF'); g.addColorStop(1, '#ECEEFF');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);

    var blobs = [
      [120, 120, 240, 'rgba(63,155,124,.12)'],
      [980, 180, 280, 'rgba(216,88,60,.12)'],
      [180, 980, 300, 'rgba(76,84,200,.12)'],
      [920, 940, 220, 'rgba(242,193,78,.18)']
    ];
    blobs.forEach(function (b) {
      ctx.fillStyle = b[3];
      ctx.beginPath(); ctx.arc(b[0], b[1], b[2], 0, Math.PI * 2); ctx.fill();
    });

    ctx.fillStyle = 'rgba(255,255,255,.86)';
    rr(ctx, 60, 60, 960, 960, 64); ctx.fill();
    ctx.strokeStyle = 'rgba(91,97,214,.16)'; ctx.lineWidth = 3; ctx.stroke();

    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';

    ctx.fillStyle = '#4C54C8'; ctx.font = '800 34px ' + sans;
    ctx.fillText('KOREAN SOUND LAB', 540, 152);
    ctx.fillStyle = '#928AA3'; ctx.font = '700 28px ' + sans;
    fitText(ctx, t('shareCardTop'), 540, 196, 800, 28, '700', sans);

    ctx.fillStyle = '#2E2A3B';
    fitText(ctx, res.score + ' / ' + res.total, 540, 470, 860, 250, '700', serif);

    ctx.fillStyle = '#625B73';
    fitText(ctx, t('resultAccuracy') + ' ' + res.accuracy + '%  ·  ' + t('resultBestStreak') + ' ' + res.bestStreak,
      540, 548, 840, 40, '700', sans);

    var chips = [['달', '#2F8F72', '#E2F3EB'], ['딸', '#D8583C', '#FDE8E0'], ['탈', '#4C54C8', '#E9EAFF']];
    chips.forEach(function (c, i) {
      var x = 540 + (i - 1) * 168;
      ctx.fillStyle = c[2]; ctx.beginPath(); ctx.arc(x, 670, 66, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = c[1]; ctx.lineWidth = 4; ctx.stroke();
      ctx.fillStyle = c[1]; ctx.font = '700 62px ' + serif; ctx.textBaseline = 'middle';
      ctx.fillText(c[0], x, 675);
      ctx.textBaseline = 'alphabetic';
    });

    ctx.fillStyle = '#2E2A3B';
    fitText(ctx, t('shareCardCta'), 540, 822, 820, 46, '700', serif);

    if (res.weakCount) {
      ctx.fillStyle = '#D8583C'; ctx.font = '700 30px ' + sans;
      fitText(ctx, t('resultWeak', { n: res.weakCount }), 540, 868, 800, 30, '700', sans);
    }

    ctx.fillStyle = '#928AA3'; ctx.font = '600 26px ' + sans;
    var url = (CFG.siteUrl || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
    fitText(ctx, url ? t('shareCardFree') + ' · ' + url : t('shareCardFree'), 540, 952, 820, 26, '600', sans);
  }

  function downloadCard() {
    var c = document.getElementById('shareCanvas');
    if (!c || !c.toBlob || !state.result) return;
    c.toBlob(function (blob) {
      if (!blob) return;
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'korean-sound-lab-' + state.result.score + '-of-' + state.result.total + '.png';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      toast(t('downloadPng'));
    }, 'image/png');
  }

  function resultShareText() {
    var res = state.result;
    var text = t('shareLine', { score: res.score, total: res.total });
    var url = CFG.siteUrl || location.href;
    return text + '\n' + url;
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  function shareCard() {
    var res = state.result;
    if (!res) return;
    var text = resultShareText();
    var c = document.getElementById('shareCanvas');
    function fallback() {
      copyText(text).then(function () { toast(t('copied')); });
    }
    try {
      if (navigator.share) {
        if (c && c.toBlob && navigator.canShare) {
          c.toBlob(function (blob) {
            if (blob) {
              try {
                var file = new File([blob], 'korean-sound-lab.png', { type: 'image/png' });
                if (navigator.canShare({ files: [file] })) {
                  navigator.share({ files: [file], title: 'Korean Sound Lab', text: text }).catch(function () {});
                  return;
                }
              } catch (e) {}
            }
            navigator.share({ title: 'Korean Sound Lab', text: text }).catch(function () { fallback(); });
          }, 'image/png');
          return;
        }
        navigator.share({ title: 'Korean Sound Lab', text: text }).catch(function () { fallback(); });
        return;
      }
    } catch (e) {}
    fallback();
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-show'); }, 1800);
  }

  /* ---------- slots / cross promo ---------- */

  function loadAdsense() {
    if (window.__kslAdLoaded) return;
    window.__kslAdLoaded = true;
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(CFG.adsense.client || '');
    s.crossOrigin = 'anonymous';
    document.head.appendChild(s);
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
  }

  function renderSlots() {
    var lang = state.lang;

    /* Audio Training Pack CTA */
    var pack = CFG.audioPack || {};
    var packEl = $('#packSlot');
    var packUrl = (pack.links || {})[lang] || (pack.links || {}).en || '';
    if (pack.enabled && packUrl) {
      packEl.hidden = false;
      packEl.innerHTML = '<div class="promo-card"><div class="promo-icon" aria-hidden="true">🎧</div><div>' +
        '<span class="promo-badge">' + esc(pack.badge[lang] || pack.badge.en) + '</span>' +
        '<h3>' + esc(pack.title[lang] || pack.title.en) + '</h3>' +
        '<p>' + esc(pack.desc[lang] || pack.desc.en) + '</p>' +
        '<a class="btn btn-primary" href="' + esc(packUrl) + '" target="_blank" rel="noopener noreferrer">' +
          esc(pack.cta[lang] || pack.cta.en) + ' →</a></div></div>';
    } else if (pack.enabled && pack.showPlaceholder) {
      packEl.hidden = false;
      packEl.innerHTML = '<div class="promo-card"><div class="promo-icon" aria-hidden="true">🎧</div><div>' +
        '<span class="promo-badge">' + esc(pack.badge[lang] || pack.badge.en) + '</span>' +
        '<h3>' + esc(pack.title[lang] || pack.title.en) + '</h3>' +
        '<p>' + esc(pack.desc[lang] || pack.desc.en) + '</p></div></div>';
    } else {
      packEl.hidden = true; packEl.innerHTML = '';
    }

    /* Korean Tutor Pack */
    var tp = CFG.tutorPack || {};
    var tpEl = $('#tutorSlot');
    if (tp.enabled) {
      var tpUrl = tp.url || '';
      tpEl.hidden = false;
      tpEl.innerHTML = '<div class="promo-card"><div class="promo-icon" aria-hidden="true">🧑‍🏫</div><div>' +
        '<span class="promo-badge">' + esc(tp.badge[lang] || tp.badge.en) + '</span>' +
        '<h3>' + esc(tp.title[lang] || tp.title.en) + '</h3>' +
        '<p>' + esc(tp.desc[lang] || tp.desc.en) + '</p>' +
        (tpUrl ? '<a class="btn btn-ghost" href="' + esc(tpUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(tp.cta[lang] || tp.cta.en) + ' →</a>' : '') +
        '</div></div>';
    } else {
      tpEl.hidden = true; tpEl.innerHTML = '';
    }

    /* Reserved AdSense / sponsor slot */
    var ad = CFG.adsense || {};
    var adEl = $('#adSlot');
    if (ad.enabled && ad.client) {
      adEl.hidden = false;
      adEl.innerHTML = '<p class="ad-label">' + esc((ad.label || {})[lang] || 'Sponsored') + '</p>' +
        '<ins class="adsbygoogle" style="display:block" data-ad-client="' + esc(ad.client) + '" data-ad-slot="' + esc(ad.slot || '') + '"' +
        ' data-ad-format="' + esc(ad.format || 'auto') + '" data-full-width-responsive="true"></ins>';
      loadAdsense();
    } else {
      adEl.hidden = true; adEl.innerHTML = '';
    }
  }

  function renderCrossPromo() {
    var cp = CFG.crossPromo || {};
    var el = $('#crossPromo');
    if (!cp.enabled) { el.hidden = true; el.innerHTML = ''; return; }
    var lang = state.lang;
    var items = (cp.items || []).filter(function (it) { return (it.langs || []).indexOf(lang) >= 0; });
    if (!items.length) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = '<h2>' + esc(cp.heading[lang] || cp.heading.en) + '</h2>' +
      '<p class="cross-lead">' + esc(cp.lead[lang] || cp.lead.en) + '</p>' +
      '<div class="cross-grid">' + items.map(function (it) {
        return '<a class="cross-item" href="' + esc(it.url) + '" target="_blank" rel="noopener noreferrer">' +
          '<span class="ci-top"><span aria-hidden="true">' + esc(it.icon || '✦') + '</span>' +
            esc(it.title[lang] || it.title.en) + '</span>' +
          '<span class="ci-desc">' + esc(it.desc[lang] || it.desc.en) + '</span>' +
          '<span class="ci-cta">' + esc(it.cta[lang] || it.cta.en) + ' →</span></a>';
      }).join('') + '</div>';
  }

  /* ---------- view switching & events ---------- */

  function switchView(view) {
    state.view = view;
    var explore = $('#exploreView'), quiz = $('#quizView');
    if (explore) explore.hidden = view !== 'explore';
    if (quiz) quiz.hidden = view !== 'quiz';
    $$('.mode-tab').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.getAttribute('data-view') === view));
    });
    try { history.replaceState(null, '', '#' + view); } catch (e) {}
    if (view === 'quiz') renderQuiz();
  }

  function globalClick(e) {
    var heroBtn = e.target.closest ? e.target.closest('[data-hero-word]') : null;
    if (heroBtn) { playWord(heroBtn.getAttribute('data-hero-word'), 'normal'); return; }
    var setBtn = e.target.closest ? e.target.closest('[data-play-set]') : null;
    if (setBtn) { playSet(setBtn.getAttribute('data-play-set'), setBtn.getAttribute('data-speed')); return; }
    var playBtn = e.target.closest ? e.target.closest('[data-play]') : null;
    if (playBtn) { playWord(playBtn.getAttribute('data-play'), playBtn.getAttribute('data-speed')); return; }
  }

  function quizClick(e) {
    var el = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!el) return;
    var act = el.getAttribute('data-action');

    if (act === 'start') {
      var cb = document.getElementById('slowModeCheck');
      startQuiz({ mode: cb && cb.checked ? 'slow' : 'normal' });
    } else if (act === 'replay') {
      if (state.quiz) playWord(state.quiz.rounds[state.quiz.i].targetId, state.quiz.mode);
    } else if (act === 'replaySlow') {
      if (state.quiz) playWord(state.quiz.rounds[state.quiz.i].targetId, 'slow');
    } else if (act === 'replay2') {
      playWord(el.getAttribute('data-word'), el.getAttribute('data-speed') || 'normal');
    } else if (act === 'option') {
      answer(el.getAttribute('data-option-id'));
    } else if (act === 'next') {
      nextRound();
    } else if (act === 'newQuiz') {
      startQuiz({ mode: state.result ? state.result.mode : 'normal' });
    } else if (act === 'backExplore') {
      switchView('explore');
    } else if (act === 'weakPair') {
      playSet(el.getAttribute('data-set'), 'normal');
    } else if (act === 'weakPairSlow') {
      playSet(el.getAttribute('data-set'), 'slow');
    } else if (act === 'weakPractice') {
      var res = state.result;
      if (!res) return;
      var missed = res.answers.filter(function (a) { return !a.correct; });
      if (!missed.length) return;
      var before = res.weak ? { score: res.score, total: res.total } : { score: 0, total: missed.length };
      startQuiz({ weakList: missed, mode: res.mode, before: before });
    } else if (act === 'download') {
      downloadCard();
    } else if (act === 'share') {
      shareCard();
    } else if (act === 'copy') {
      if (state.result) copyText(resultShareText()).then(function () { toast(t('copied')); });
    }
  }

  /* ---------- init ---------- */

  function init() {
    state.lang = detectLang();
    document.documentElement.lang = HTML_LANG[state.lang] || 'en';
    $$('.lang-btn').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-lang') === state.lang));
      b.addEventListener('click', function () { setLang(b.getAttribute('data-lang')); });
    });
    $('#tabExplore').addEventListener('click', function () { switchView('explore'); });
    $('#tabQuiz').addEventListener('click', function () { switchView('quiz'); });
    $('#heroQuizBtn').addEventListener('click', function () { startQuiz({ mode: 'normal' }); });
    $('#heroExploreBtn').addEventListener('click', function () {
      switchView('explore');
      var g = $('#setsGrid');
      if (g && g.scrollIntoView) g.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    document.addEventListener('click', globalClick);
    $('#quizShell').addEventListener('click', quizClick);

    applyI18n();
    renderGuide();
    renderSets();
    renderSlots();
    renderCrossPromo();

    if (location.hash === '#quiz') switchView('quiz');
  }

  window.KSL = {
    state: state, DATA: DATA, CFG: CFG, UI: UI,
    startQuiz: startQuiz, answer: answer, nextRound: nextRound,
    switchView: switchView, setLang: setLang, renderQuiz: renderQuiz,
    renderSets: renderSets, renderSlots: renderSlots, renderCrossPromo: renderCrossPromo,
    playWord: playWord, playSet: playSet, drawShareCard: drawShareCard
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
