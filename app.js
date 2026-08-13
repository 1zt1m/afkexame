(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var el = function (t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
  var LET = ['А', 'Б', 'В', 'Г', 'Д', 'Е'];
  var PTS = { mc: 2, fill: 3, seq: 8, match: 9 };
  var TNAME = { mc: 'Выбор ответа', fill: 'Вставка слова', seq: 'Последовательность', match: 'Сопоставление' };

  function shuffle(a) { var b = a.slice(), i, j; for (i = b.length - 1; i > 0; i--) { j = Math.floor(Math.random() * (i + 1)); var t = b[i]; b[i] = b[j]; b[j] = t; } return b; }
  function norm(s) {
    return String(s).toLowerCase().replace(/ё/g, 'е').replace(/[«»"'()\[\].,;:!?—–-]/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  // мягкая проверка вставки слова: принимаем основу без окончания
  function fillOk(given, expect) {
    var g = norm(given), e = norm(expect);
    if (!g) return false;
    if (g === e) return true;
    var eAlt = e.split(' ').filter(function (w) { return w.length > 2; });
    if (g === eAlt.join(' ')) return true;
    // ответ вида "вывих luxatio" — принимаем первое слово
    if (eAlt.length > 1 && g === eAlt[0]) return true;
    // совпадение по основе (отбрасываем 2 последних символа)
    var stem = function (w) { return w.length > 5 ? w.slice(0, w.length - 2) : w; };
    var gs = g.split(' ').map(stem).join(' '), es = e.split(' ').map(stem).join(' ');
    if (gs === es) return true;
    if (eAlt.length > 1 && gs === stem(eAlt[0])) return true;
    return false;
  }

  /* ================= вкладки ================= */
  $$('.tab').forEach(function (t) {
    t.addEventListener('click', function () {
      $$('.tab').forEach(function (x) { x.classList.remove('is-on'); });
      t.classList.add('is-on');
      $$('.view').forEach(function (v) { v.hidden = true; });
      $('#view-' + t.dataset.view).hidden = false;
      window.scrollTo(0, 0);
    });
  });

  /* ================= настройка теста ================= */
  var BANK = window.BANK || [];
  var sel = { mode: 'exam', topic: 'all', type: 'all' };

  var topics = ['all'].concat(BANK.map(function (q) { return q.topic; })
    .filter(function (v, i, a) { return a.indexOf(v) === i; }));
  var tc = $('#topic-chips');
  topics.forEach(function (t, i) {
    var b = el('button', 'chip' + (i === 0 ? ' is-on' : ''), t === 'all' ? 'Все разделы' : t);
    b.dataset.topic = t; tc.appendChild(b);
  });

  function chipGroup(root, key) {
    $(root).addEventListener('click', function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      $$('.chip', $(root)).forEach(function (x) { x.classList.remove('is-on'); });
      b.classList.add('is-on'); sel[key] = b.dataset[key]; poolNote();
    });
  }
  chipGroup('#mode-chips', 'mode'); chipGroup('#topic-chips', 'topic'); chipGroup('#type-chips', 'type');

  function pool() {
    return BANK.filter(function (q) {
      return (sel.topic === 'all' || q.topic === sel.topic) && (sel.type === 'all' || q.type === sel.type);
    });
  }
  function poolNote() {
    var n = pool().length;
    $('#pool-note').textContent = 'Доступно вопросов по текущему фильтру: ' + n + ' из ' + BANK.length + '.';
  }
  poolNote();

  /* ================= сбор набора ================= */
  function buildSet() {
    var p = pool(), out = [];
    var counts = { exam: 30, short: 10, long: 60 }[sel.mode];
    if (sel.mode === 'exam' && sel.type === 'all') {
      var plan = { mc: 12, fill: 14, seq: 2, match: 2 };
      Object.keys(plan).forEach(function (t) {
        out = out.concat(shuffle(p.filter(function (q) { return q.type === t; })).slice(0, plan[t]));
      });
      // добор, если чего-то не хватило
      if (out.length < 30) {
        var rest = shuffle(p.filter(function (q) { return out.indexOf(q) < 0; }));
        out = out.concat(rest.slice(0, 30 - out.length));
      }
      out = shuffle(out);
    } else {
      out = shuffle(p).slice(0, Math.min(counts, p.length));
    }
    // не даём два вопроса из одного источника
    var used = {}, filtered = [];
    out.forEach(function (q) { if (!used[q.src]) { used[q.src] = 1; filtered.push(q); } });
    return filtered;
  }

  /* ================= прогон ================= */
  var S = null, timer = null;

  $('#start').addEventListener('click', function () {
    var set = buildSet();
    if (!set.length) { $('#pool-note').textContent = 'По этому фильтру вопросов нет — измените выбор.'; return; }
    S = { qs: set, i: 0, res: [], answered: false, limit: sel.mode === 'exam' ? 3600 : null, left: 3600 };
    $('#setup').hidden = true; $('#result').hidden = true; $('#runner').hidden = false;
    drawMarks(); startClock(); render();
  });
  $('#quit').addEventListener('click', function () { stopClock(); finish(true); });

  function startClock() {
    stopClock();
    if (!S.limit) { $('#clock').textContent = '—'; return; }
    tick();
    timer = setInterval(function () { S.left--; tick(); if (S.left <= 0) { stopClock(); finish(false); } }, 1000);
  }
  function stopClock() { if (timer) { clearInterval(timer); timer = null; } }
  function tick() {
    var m = Math.floor(S.left / 60), s = S.left % 60;
    var c = $('#clock');
    c.textContent = m + ':' + (s < 10 ? '0' : '') + s;
    c.classList.toggle('low', S.left <= 300);
  }

  function drawMarks() {
    var ol = $('#marks'); ol.innerHTML = '';
    S.qs.forEach(function (_, i) {
      var li = el('li', '', String(i + 1));
      if (S.res[i]) li.className = S.res[i].ok ? 'ok' : 'no';
      if (i === S.i) li.className += ' now';
      ol.appendChild(li);
    });
  }

  function render() {
    var q = S.qs[S.i];
    S.answered = false;
    $('#qnum').textContent = 'Вопрос ' + (S.i + 1) + ' / ' + S.qs.length;
    $('#qtype').textContent = TNAME[q.type];
    $('#qpts').textContent = PTS[q.type] + ' балла'.replace('а', PTS[q.type] > 4 ? 'ов' : 'а');
    $('#qtext').textContent = q.q;
    $('#verdict').hidden = true; $('#verdict').className = 'verdict';
    $('#check').hidden = false; $('#next').hidden = true;
    var body = $('#qbody'); body.innerHTML = '';

    if (q.type === 'mc') {
      var box = el('div', 'opts');
      q.o.forEach(function (o, i) {
        var b = el('button', 'opt'); b.type = 'button';
        b.appendChild(el('span', 'ltr', LET[i] + ')'));
        b.appendChild(el('span', '', o));
        b.dataset.i = i;
        b.addEventListener('click', function () {
          if (S.answered) return;
          $$('.opt', box).forEach(function (x) { x.classList.remove('pick'); });
          b.classList.add('pick');
        });
        box.appendChild(b);
      });
      body.appendChild(box);
    }
    else if (q.type === 'fill') {
      var inp = el('input', 'fillbox'); inp.type = 'text'; inp.id = 'fin';
      inp.placeholder = 'Впишите слово или словосочетание';
      inp.autocomplete = 'off'; inp.spellcheck = false;
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); S.answered ? nextQ() : check(); } });
      body.appendChild(inp); setTimeout(function () { inp.focus(); }, 30);
    }
    else if (q.type === 'seq') {
      var ul = el('ul', 'seqlist'); ul.id = 'sq';
      q.items.forEach(function (t) {
        var li = el('li'); li.dataset.v = t;
        li.appendChild(el('span', 'ord', ''));
        li.appendChild(el('span', '', t));
        var mv = el('div', 'mv');
        [['↑', -1], ['↓', 1]].forEach(function (p) {
          var b = el('button', '', p[0]); b.type = 'button';
          b.addEventListener('click', function () {
            if (S.answered) return;
            var items = $$('li', ul), idx = items.indexOf(li), to = idx + p[1];
            if (to < 0 || to >= items.length) return;
            p[1] < 0 ? ul.insertBefore(li, items[to]) : ul.insertBefore(items[to], li);
            renumber(ul);
          });
          mv.appendChild(b);
        });
        li.appendChild(mv); ul.appendChild(li);
      });
      body.appendChild(ul); renumber(ul);
    }
    else if (q.type === 'match') {
      var g = el('div', 'matchgrid'); g.id = 'mg';
      q.left.forEach(function (L, i) {
        var row = el('div', 'mrow');
        var lft = el('div', 'mleft');
        lft.appendChild(el('b', '', (i + 1) + '.'));
        lft.appendChild(el('span', '', L));
        var s = el('select', 'msel'); s.dataset.i = i;
        s.appendChild(new Option('— выберите —', ''));
        q.right.forEach(function (R, j) { s.appendChild(new Option(LET[j] + ') ' + R, R)); });
        row.appendChild(lft); row.appendChild(s); g.appendChild(row);
      });
      body.appendChild(g);
    }
    drawMarks();
  }
  function renumber(ul) { $$('li', ul).forEach(function (li, i) { $('.ord', li).textContent = i + 1; }); }

  /* ================= проверка ================= */
  $('#check').addEventListener('click', check);
  $('#next').addEventListener('click', nextQ);

  function check() {
    if (S.answered) return;
    var q = S.qs[S.i], ok = false, shown = '';

    if (q.type === 'mc') {
      var pick = $('.opt.pick');
      if (!pick) return;
      var pi = +pick.dataset.i; ok = pi === q.a;
      $$('.opt').forEach(function (b, i) {
        b.disabled = true; b.classList.remove('pick');
        if (i === q.a) b.classList.add('right');
        else if (i === pi) b.classList.add('wrong');
      });
      shown = q.o[q.a];
    }
    else if (q.type === 'fill') {
      var v = $('#fin').value;
      if (!v.trim()) return;
      ok = fillOk(v, q.a); $('#fin').disabled = true; shown = q.a;
    }
    else if (q.type === 'seq') {
      var got = $$('#sq li').map(function (li) { return li.dataset.v; });
      ok = got.join('|') === q.a.join('|');
      $$('#sq li').forEach(function (li, i) {
        li.classList.add(li.dataset.v === q.a[i] ? 'right' : 'wrong');
        $$('button', li).forEach(function (b) { b.disabled = true; });
      });
      shown = q.a.join(' → ');
    }
    else if (q.type === 'match') {
      var sels = $$('#mg .msel');
      if (sels.some(function (s) { return !s.value; })) return;
      ok = sels.every(function (s, i) { return s.value === q.a[i]; });
      sels.forEach(function (s, i) {
        s.disabled = true; s.classList.add(s.value === q.a[i] ? 'right' : 'wrong');
      });
      shown = q.left.map(function (L, i) { return (i + 1) + ' — ' + q.a[i]; }).join('; ');
    }

    S.answered = true;
    S.res[S.i] = { ok: ok, pts: ok ? PTS[q.type] : 0, q: q, shown: shown };

    var v = $('#verdict');
    v.className = 'verdict ' + (ok ? 'ok' : 'no');
    v.innerHTML = '';
    v.appendChild(el('span', 'vhead', ok ? 'Верно · +' + PTS[q.type] : 'Неверно · 0'));
    if (!ok) { var a = el('div'); a.innerHTML = 'Правильный ответ: <span class="ans"></span>'; $('.ans', a).textContent = shown; v.appendChild(a); }
    if (q.w) v.appendChild(el('span', 'why', q.w));
    v.hidden = false;

    $('#check').hidden = true;
    $('#next').hidden = false;
    $('#next').textContent = S.i + 1 < S.qs.length ? 'Дальше' : 'Итог';
    $('#next').focus();
    drawMarks();
  }

  function nextQ() {
    if (S.i + 1 < S.qs.length) { S.i++; render(); }
    else { stopClock(); finish(false); }
  }

  /* ================= итог ================= */
  function finish(early) {
    $('#runner').hidden = true;
    var r = $('#result'); r.hidden = false; r.innerHTML = '';

    var done = S.res.filter(Boolean);
    var got = done.reduce(function (a, x) { return a + x.pts; }, 0);
    var max = S.qs.reduce(function (a, q) { return a + PTS[q.type]; }, 0);
    var pct = max ? Math.round(got / max * 100) : 0;
    var isExam = sel.mode === 'exam' && sel.type === 'all' && !early;

    r.appendChild(el('span', 'eyebrow', early ? 'Прогон прерван' : 'Протокол результата'));

    var sb = el('div', 'scoreblock');
    var n = el('div', 'scorenum'); n.textContent = got;
    n.appendChild(el('small', '', ' / ' + max));
    sb.appendChild(n);
    var verd = el('p', 'lede');
    verd.textContent = isExam
      ? (got >= 50 ? 'Порог пройден. На реальном тесте этого достаточно для участия в конкурсе.' : 'Порог не пройден. До зачёта не хватает ' + (50 - got) + ' баллов.')
      : ('Выполнено ' + done.length + ' из ' + S.qs.length + ' вопросов, верных ответов — ' + done.filter(function (x) { return x.ok; }).length + '.');
    sb.appendChild(verd);

    if (isExam) {
      var sw = el('div', 'scaleWrap');
      var lab = el('div', 'threshlab', 'Порог 50'); lab.style.left = '50%'; sw.appendChild(lab);
      var sc = el('div', 'scale');
      var fb = el('div', 'fillbar' + (got < 50 ? ' under' : '')); fb.style.width = '0%'; sc.appendChild(fb);
      sw.appendChild(sc);
      var th = el('div', 'thresh'); th.style.left = '50%'; sw.appendChild(th);
      var ends = el('div', 'scaleends'); ends.appendChild(el('span', '', '0')); ends.appendChild(el('span', '', '100'));
      sw.appendChild(ends); sb.appendChild(sw);
      setTimeout(function () { fb.style.width = Math.min(got, 100) + '%'; }, 60);
    }
    r.appendChild(sb);

    // разбивка по типам
    var tb = el('table', 'breakdown');
    var head = el('tr');
    ['Тип задания', 'Верно', 'Всего', 'Баллы'].forEach(function (h) { head.appendChild(el('th', '', h)); });
    tb.appendChild(head);
    ['mc', 'fill', 'seq', 'match'].forEach(function (t) {
      var qs = S.qs.filter(function (q) { return q.type === t; });
      if (!qs.length) return;
      var rs = S.res.filter(function (x, i) { return x && S.qs[i].type === t; });
      var tr = el('tr');
      tr.appendChild(el('td', '', TNAME[t]));
      tr.appendChild(el('td', '', String(rs.filter(function (x) { return x.ok; }).length)));
      tr.appendChild(el('td', '', String(qs.length)));
      tr.appendChild(el('td', '', String(rs.reduce(function (a, x) { return a + x.pts; }, 0))));
      tb.appendChild(tr);
    });
    r.appendChild(tb);

    // разбор ошибок
    var bad = S.res.filter(function (x) { return x && !x.ok; });
    if (bad.length) {
      var rv = el('div', 'review');
      rv.appendChild(el('h3', '', 'Разбор ошибок · ' + bad.length));
      bad.forEach(function (x) {
        var d = el('div', 'rev');
        d.appendChild(el('p', 'rq', x.q.q));
        var a = el('p', 'ra'); a.innerHTML = 'Правильно: <b></b>';
        $('b', a).textContent = x.shown;
        if (x.q.w) { a.appendChild(document.createElement('br')); a.appendChild(document.createTextNode(x.q.w)); }
        d.appendChild(a); rv.appendChild(d);
      });
      r.appendChild(rv);
    }

    var again = el('button', 'go', 'Новый прогон');
    again.addEventListener('click', function () { $('#result').hidden = true; $('#setup').hidden = false; window.scrollTo(0, 0); });
    r.appendChild(again);
    window.scrollTo(0, 0);
  }

  /* ================= справочник ================= */
  var REF = window.REF || { parts: [], cheat: {} };
  var toc = $('#toc'), rb = $('#refbody');

  REF.parts.forEach(function (p) {
    var h = el('h4', '', 'Раздел ' + p.num);
    toc.appendChild(h);
    var ph = el('h2', '', 'Раздел ' + p.num + '. ' + p.title);
    ph.id = 'p' + p.num; rb.appendChild(ph);

    p.sections.forEach(function (sec) {
      var id = 's' + sec.code.replace(/\./g, '-');
      var a = el('a', '', sec.code + ' ' + sec.title); a.href = '#' + id; toc.appendChild(a);
      var h3 = el('h3', '', sec.code + '. ' + sec.title); h3.id = id; rb.appendChild(h3);

      sec.items.forEach(function (it) {
        if (it.title) rb.appendChild(el('h4', '', it.title));
        if (it.t === 'defs' || it.t === 'nums') {
          var t = el('table', 'dtable');
          it.v.forEach(function (row) {
            var tr = el('tr');
            tr.appendChild(el('td', '', row[0]));
            tr.appendChild(el('td', '', row[1]));
            t.appendChild(tr);
          });
          rb.appendChild(t);
        } else if (it.t === 'seq') {
          var ol = el('ol', 'oli');
          it.v.forEach(function (s) { ol.appendChild(el('li', '', s)); });
          rb.appendChild(ol);
        } else if (it.t === 'list') {
          var ul = el('ul', 'uli');
          it.v.forEach(function (s) { ul.appendChild(el('li', '', s)); });
          rb.appendChild(ul);
        } else if (it.t === 'warn') {
          rb.appendChild(el('div', 'callout', it.v));
        }
      });
    });
  });

  /* ================= шпаргалки ================= */
  var cb = $('#cheatbody'), C = REF.cheat || {};
  if (C.seqs) {
    var s1 = el('section', 'cheatsec');
    s1.appendChild(el('h2', '', 'Последовательности'));
    s1.appendChild(el('p', '', C.seq_note || ''));
    C.seqs.forEach(function (p) {
      var d = el('div', 'chain');
      d.appendChild(el('div', 'cn', p[0]));
      d.appendChild(el('div', 'cv', p[1]));
      s1.appendChild(d);
    });
    cb.appendChild(s1);
  }
  if (C.matches) {
    var s2 = el('section', 'cheatsec');
    s2.appendChild(el('h2', '', 'Сопоставления'));
    s2.appendChild(el('p', '', C.match_note || ''));
    C.matches.forEach(function (m) {
      s2.appendChild(el('h4', '', m.name));
      var t = el('table', 'dtable');
      m.pairs.forEach(function (pr) {
        var tr = el('tr');
        tr.appendChild(el('td', '', pr[0]));
        tr.appendChild(el('td', '', pr[1]));
        t.appendChild(tr);
      });
      s2.appendChild(t);
    });
    cb.appendChild(s2);
  }
})();
