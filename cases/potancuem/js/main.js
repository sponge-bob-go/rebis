/* «Потанцуем!» — интерактив. Без зависимостей. */
(function () {
  'use strict';

  /* =====================================================================
     НАСТРОЙКИ, которые меняет студия
     ===================================================================== */

  // Фото тренеров (только с разрешения): положите файл в img/ и впишите имя, например 'ulyana.jpg'.
  // Пока имя пустое — на карточке монограмма, пустых рамок нет.
  var PHOTOS = { tatyana: '', ulyana: '', yulia: '', karina: '', elena: '' };

  // Мастер-классы и события. Время — московское (+03:00).
  // Событие показывается в «ближайших», пока не наступил until; потом уходит в «прошедшие»
  // и через PAST_DAYS дней пропадает совсем. Будущие события добавляйте только из анонсов студии.
  var EVENTS = [
    {
      title: 'Мастер-класс «Домашний ночник»',
      start: '2026-09-26T16:00:00+03:00',
      until: '2026-09-26T18:00:00+03:00',
      price: '1 000 ₽'
    },
    {
      title: 'Мастер-класс «Домашние тапочки своими руками»',
      start: '2026-09-27T11:00:00+03:00',
      until: '2026-09-27T13:00:00+03:00',
      who: 'дети 5–8 лет'
    },
    {
      title: 'Мастер-класс по Contemporary для взрослых',
      start: '2026-09-09T19:00:00+03:00',
      until: '2026-09-09T21:00:00+03:00',
      price: '500 ₽'
    }
  ];
  var PAST_DAYS = 120;

  var doc = document.documentElement;
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  var finePointer = matchMedia('(hover: hover) and (pointer: fine)');

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      localStorage.setItem(key, value);
    } catch (e) { return null; }
  }

  /* ---------- Занавес ---------- */
  function initCurtain() {
    var curtain = $('#curtain');
    if (!curtain) return;
    var done = function () { curtain.inert = true; doc.classList.add('curtain-done'); };
    if (doc.classList.contains('curtain-open')) { done(); return; }

    var opened = false;
    var open = function () {
      if (opened) return;
      opened = true;
      doc.classList.add('curtain-open');
      try { sessionStorage.setItem('pt-curtain', '1'); } catch (e) {}
      setTimeout(done, 1700);
    };
    // Раскрываем, когда готовы шрифты (но не дольше 700 мс), или по первому касанию.
    var fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    Promise.race([fonts, new Promise(function (r) { setTimeout(r, 700); })]).then(function () {
      requestAnimationFrame(function () { requestAnimationFrame(open); });
    });
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (type) {
      addEventListener(type, open, { once: true, passive: true });
    });
  }

  /* ---------- Луч прожектора следует за указателем ---------- */
  function initBeam() {
    var stage = $('.stage');
    var beam = $('#beam');
    if (!stage || !beam || reduceMotion.matches || !finePointer.matches) return;
    var target = 0, current = 0, raf = 0;
    var tick = function () {
      current += (target - current) * 0.08;
      beam.style.setProperty('--a', current.toFixed(2) + 'deg');
      raf = Math.abs(target - current) > 0.05 ? requestAnimationFrame(tick) : 0;
    };
    stage.addEventListener('pointermove', function (e) {
      var r = stage.getBoundingClientRect();
      target = ((e.clientX - r.left) / r.width - 0.5) * -26;
      if (!raf) raf = requestAnimationFrame(tick);
    });
    stage.addEventListener('pointerleave', function () {
      target = 0;
      if (!raf) raf = requestAnimationFrame(tick);
    });
  }

  /* ---------- Лента пуанта по скроллу ---------- */
  function initRibbon() {
    var svg = $('#ribbon');
    if (!svg) return;
    var tracks = $$('.ribbon__track', svg);
    var inks = $$('.ribbon__ink', svg);
    var lengths = [0, 0];
    var raf = 0;

    var build = function () {
      var h = innerHeight;
      var w = svg.getBoundingClientRect().width || 20;
      var c = w / 2, amp = w * 0.36, step = 72;
      var paths = [0, 1].map(function (strand) {
        var d = 'M' + c + ' 0';
        for (var y = 0, i = 0; y < h; y += step, i++) {
          var dir = (i + strand) % 2 ? 1 : -1;
          d += ' Q' + (c + amp * dir * 2).toFixed(1) + ' ' + (y + step / 2) + ' ' + c + ' ' + (y + step);
        }
        return d;
      });
      [0, 1].forEach(function (i) {
        tracks[i].setAttribute('d', paths[i]);
        inks[i].setAttribute('d', paths[i]);
        lengths[i] = inks[i].getTotalLength();
        inks[i].style.strokeDasharray = lengths[i] + ' ' + lengths[i];
      });
      update();
    };
    var update = function () {
      raf = 0;
      var max = document.documentElement.scrollHeight - innerHeight;
      var p = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
      inks.forEach(function (path, i) { path.style.strokeDashoffset = (lengths[i] * (1 - p)).toFixed(1); });
    };
    addEventListener('scroll', function () { if (!raf) raf = requestAnimationFrame(update); }, { passive: true });
    addEventListener('resize', build);
    build();
  }

  /* ---------- Бегущая строка: пауза ---------- */
  function initPlaybill() {
    var btn = $('.playbill__pause');
    if (!btn) return;
    var bill = btn.closest('.playbill');
    var set = function (paused) {
      bill.classList.toggle('is-paused', paused);
      btn.setAttribute('aria-pressed', String(paused));
      btn.setAttribute('aria-label', paused ? 'Запустить бегущую строку' : 'Остановить бегущую строку');
    };
    if (reduceMotion.matches) set(true);
    btn.addEventListener('click', function () { set(!bill.classList.contains('is-paused')); });
  }

  /* ---------- Мобильное меню и активный раздел ---------- */
  function initNav() {
    var toggle = $('.nav-toggle');
    var nav = $('#nav');
    if (!toggle || !nav) return;
    var close = function () { nav.classList.remove('is-open'); toggle.setAttribute('aria-expanded', 'false'); };
    toggle.addEventListener('click', function () {
      var open = !nav.classList.contains('is-open');
      nav.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
    });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) close(); });
    addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

    var links = $$('a[href^="#"]', nav);
    if (!('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        links.forEach(function (a) {
          a.setAttribute('aria-current', String(a.getAttribute('href') === '#' + entry.target.id));
        });
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    links.forEach(function (a) {
      var target = $(a.getAttribute('href'));
      if (target) io.observe(target);
    });
  }

  /* =====================================================================
     Данные расписания и форматирование
     ===================================================================== */
  var DATA = window.SCHEDULE || { groups: [], source: '' };
  var GROUPS = DATA.groups;
  var DAYS = ['mon', 'tue', 'wed', 'thu', 'fri'];
  var DAY_SHORT = { mon: 'Пн', tue: 'Вт', wed: 'Ср', thu: 'Чт', fri: 'Пт', sat: 'Сб', sun: 'Вс' };
  var DAY_FULL = { mon: 'понедельник', tue: 'вторник', wed: 'среда', thu: 'четверг', fri: 'пятница', sat: 'суббота', sun: 'воскресенье' };
  var DAY_ACC = { mon: 'в понедельник', tue: 'во вторник', wed: 'в среду', thu: 'в четверг', fri: 'в пятницу' };
  var ADDRESS_HINT = 'уточните при записи: Университетская,\u00a02/1 или Чапаева,\u00a019';
  var VK_ME = 'https://vk.me/potancuem21';
  var BOT_TRIAL = 'https://t.me/potancuem_dance_bot?start=trial'; // запись на пробное в Telegram-боте студии

  function esc(text) {
    return String(text).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toMin(t) { var p = t.split(':'); return +p[0] * 60 + +p[1]; }
  function plural(n, forms) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b > 1 && b < 5) return forms[1];
    if (b === 1) return forms[0];
    return forms[2];
  }
  function years(n) { return plural(n, ['год', 'года', 'лет']); }
  function durationText(slot) {
    var m = toMin(slot.end) - toMin(slot.start);
    if (m === 60) return '1 час';
    if (m === 90) return '1,5 часа';
    return m + ' мин';
  }
  function teacherShort(full) { return full.split(' ').slice(1).join(' '); }
  function groupById(id) { return GROUPS.filter(function (g) { return g.id === id; })[0]; }
  function groupWhen(g) {
    var buckets = [];
    g.slots.forEach(function (s) {
      var key = s.start + '–' + s.end;
      var b = buckets.filter(function (x) { return x.key === key; })[0];
      if (!b) { b = { key: key, days: [] }; buckets.push(b); }
      b.days.push(DAY_SHORT[s.day]);
    });
    return buckets.map(function (b) { return b.days.join(', ') + ' ' + b.key; }).join('; ');
  }
  function groupDuration(g) {
    var list = g.slots.map(durationText).filter(function (v, i, a) { return a.indexOf(v) === i; });
    return list.join(' / ');
  }
  function ageLabel(g) { return g.ageFrom == null ? 'возраст в расписании не указан' : g.ageFrom + '–' + g.ageTo + ' ' + years(g.ageTo); }
  function chipLabel(g) { return g.ageFrom == null ? 'смешанная' : g.ageFrom + '–' + g.ageTo; }
  function mskDay() {
    try {
      return new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Europe/Moscow' }).format(new Date()).toLowerCase().slice(0, 3);
    } catch (e) {
      return ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date().getDay()];
    }
  }

  /* переход к форме с подстановкой группы и возраста */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-trial]');
    if (!el) return;
    document.dispatchEvent(new CustomEvent('pt:trial', { detail: { group: el.getAttribute('data-trial'), age: el.getAttribute('data-age') } }));
  });

  /* =====================================================================
     «Мой план»
     ===================================================================== */
  var plan = (function () {
    var ids = [];
    try { ids = JSON.parse(store('pt-plan') || '[]').filter(groupById); } catch (e) { ids = []; }
    var listeners = [];
    return {
      has: function (id) { return ids.indexOf(id) > -1; },
      list: function () { return ids.slice(); },
      toggle: function (id) {
        var i = ids.indexOf(id);
        if (i > -1) ids.splice(i, 1); else ids.push(id);
        store('pt-plan', JSON.stringify(ids));
        listeners.forEach(function (fn) { fn(); });
      },
      onChange: function (fn) { listeners.push(fn); }
    };
  })();

  /* =====================================================================
     АКТ II: подборщик по возрасту
     ===================================================================== */
  function initPicker() {
    var input = $('#age');
    var out = $('#age-out');
    var result = $('#age-result');
    if (!input || !result) return;
    var ticks = $$('.picker__ticks li');
    var mixed = GROUPS.filter(function (g) { return g.ageFrom == null; })[0];
    var lastKey = '';

    var mixedNote = mixed
      ? '<p class="picker__aside">Ещё есть смешанная группа: ' + esc(groupWhen(mixed)) + ', тренер ' + esc(mixed.teacher) +
        '. Возраст в расписании не указан — уточните у администратора.</p>'
      : '';
    var recruitNote = 'Для 3–5 лет студия объявляла дополнительный набор в центре: напишите нам, подскажем.';

    var render = function () {
      var age = +input.value;
      var label = age + ' ' + years(age);
      out.innerHTML = '<b>' + age + '</b> <span>' + years(age) + '</span>';
      input.setAttribute('aria-valuetext', label);
      input.style.setProperty('--fill', ((age - 3) / 13 * 100).toFixed(1) + '%');
      ticks.forEach(function (li) { li.classList.toggle('is-on', +li.textContent === age); });

      var g = GROUPS.filter(function (x) { return x.ageFrom != null && age >= x.ageFrom && age <= x.ageTo; })[0];
      var key = g ? g.id : 'none';
      var html;
      if (g) {
        html =
          '<article class="loge">' +
            '<p class="loge__kicker">Подходит группа</p>' +
            '<h3 class="loge__title">' + esc(g.title) + '</h3>' +
            '<dl class="loge__facts">' +
              '<div><dt>Дни и время</dt><dd>' + esc(groupWhen(g)) + '</dd></div>' +
              '<div><dt>Длительность</dt><dd>' + esc(groupDuration(g)) + '</dd></div>' +
              '<div><dt>Тренер</dt><dd>' + esc(g.teacher) + '</dd></div>' +
              '<div><dt>Адрес</dt><dd>' + esc(ADDRESS_HINT) + '</dd></div>' +
            '</dl>' +
            (age === 5 ? '<p class="loge__text">' + recruitNote + '</p>' : '') +
            '<div class="loge__actions">' +
              '<a class="btn" href="#signup" data-trial="' + g.id + '" data-age="' + age + '"><span>Хочу на пробное в эту группу</span></a>' +
              '<a class="text-btn tg-link" href="' + BOT_TRIAL + '" target="_blank" rel="noopener">Записаться через Telegram</a>' +
              '<button class="text-btn" type="button" data-show-group="' + g.id + '">Показать в расписании</button>' +
            '</div>' +
          '</article>' + mixedNote;
      } else {
        html =
          '<article class="loge">' +
            '<p class="loge__kicker">' + esc(label) + '</p>' +
            '<h3 class="loge__title">Группы в расписании сезона нет</h3>' +
            '<p class="loge__text">' + recruitNote + '</p>' +
            '<div class="loge__actions">' +
              '<a class="btn" href="' + VK_ME + '" target="_blank" rel="noopener"><span>Написать во ВКонтакте</span></a>' +
              '<a class="text-btn" href="tel:+79053422966">Позвонить: +7 905 342-29-66</a>' +
            '</div>' +
          '</article>' + mixedNote;
      }
      result.innerHTML = html;
      if (key !== lastKey && lastKey && !reduceMotion.matches) {
        var card = $('.loge', result);
        card.classList.add('is-swap');
      }
      lastKey = key;
    };
    input.addEventListener('input', render);
    ticks.forEach(function (li) {
      li.addEventListener('click', function () { input.value = li.textContent; render(); });
    });
    render();
  }

  /* =====================================================================
     Чек-лист «Что взять с собой»
     ===================================================================== */
  function initKit() {
    var boxes = $$('#kit input');
    if (!boxes.length) return;
    var saved = [];
    try { saved = JSON.parse(store('pt-kit') || '[]'); } catch (e) {}
    boxes.forEach(function (b) {
      b.checked = saved.indexOf(b.value) > -1;
      b.addEventListener('change', function () {
        store('pt-kit', JSON.stringify(boxes.filter(function (x) { return x.checked; }).map(function (x) { return x.value; })));
      });
    });
  }

  /* =====================================================================
     АКТ III: расписание-афиша
     ===================================================================== */
  function initSchedule() {
    var grid = $('#sgrid');
    var list = $('#daylist');
    var daysBox = $('#days');
    var poster = $('.poster');
    if (!grid || !list || !daysBox) return;

    var today = mskDay();
    var isWeekday = DAYS.indexOf(today) > -1;
    var state = { group: null, teacher: null, day: isWeekday ? today : 'mon' };

    $('#schedule-source').textContent = DATA.source;
    if (!isWeekday) {
      var notice = $('#day-notice');
      notice.textContent = 'Сегодня ' + DAY_FULL[today] + ': занятий в расписании нет. Ближайшие занятия ' + DAY_ACC.mon + '.';
      notice.hidden = false;
    }

    /* фильтры */
    var groupChips = $('[data-filter="group"]');
    var teacherChips = $('[data-filter="teacher"]');
    var teachers = GROUPS.map(function (g) { return g.teacher; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
    var chip = function (kind, value, label, tone) {
      return '<button class="chip" type="button" data-kind="' + kind + '" data-value="' + esc(value) + '" aria-pressed="' + (value === '' ? 'true' : 'false') + '"' +
        (tone ? ' style="--c: var(--tone-' + tone + ')"' : '') + '>' + esc(label) + '</button>';
    };
    groupChips.innerHTML = chip('group', '', 'Все') + GROUPS.map(function (g) { return chip('group', g.id, chipLabel(g), g.tone); }).join('');
    teacherChips.innerHTML = chip('teacher', '', 'Все') + teachers.map(function (t) { return chip('teacher', t, teacherShort(t)); }).join('');

    var matches = function (g) {
      return (!state.group || state.group === g.id) && (!state.teacher || state.teacher === g.teacher);
    };
    var applyFilters = function () {
      $$('.chip', poster).forEach(function (c) {
        var kind = c.getAttribute('data-kind');
        c.setAttribute('aria-pressed', String((state[kind] || '') === c.getAttribute('data-value')));
      });
      $$('.slot', poster).forEach(function (el) {
        el.classList.toggle('is-dim', !matches(groupById(el.getAttribute('data-group'))));
      });
    };
    $('#filters').addEventListener('click', function (e) {
      var c = e.target.closest('.chip');
      if (!c) return;
      state[c.getAttribute('data-kind')] = c.getAttribute('data-value') || null;
      applyFilters();
    });

    /* лента-занятие */
    var slotEl = function (g, s, index) {
      var el = document.createElement('div');
      el.className = 'slot tone-' + g.tone + (plan.has(g.id) ? ' in-plan' : '');
      el.setAttribute('data-group', g.id);
      el.style.setProperty('--i', index);
      el.innerHTML =
        '<button class="slot__open" type="button" aria-haspopup="dialog" data-open="' + g.id + '">' +
          '<span class="slot__title">' + esc(g.title) + '</span>' +
          '<span class="slot__time">' + s.start + '–' + s.end + '</span>' +
          '<span class="slot__who">' + esc(teacherShort(g.teacher)) + '</span>' +
        '</button>' +
        '<button class="slot__plan" type="button" data-plan="' + g.id + '" aria-pressed="' + plan.has(g.id) + '" aria-label="' +
          (plan.has(g.id) ? 'Убрать из моего плана: ' : 'Добавить в мой план: ') + esc(g.title) + ', ' + DAY_FULL[s.day] + ' ' + s.start + '"></button>';
      return el;
    };
    var entriesFor = function (day) {
      var out = [];
      GROUPS.forEach(function (g) { g.slots.forEach(function (s) { if (s.day === day) out.push({ g: g, s: s }); }); });
      return out.sort(function (a, b) { return toMin(a.s.start) - toMin(b.s.start); });
    };

    /* сетка: Пн–Пт × 15:00–20:00, шаг 30 минут */
    var START = 15 * 60, STEP = 30;
    var row = function (t) { return 2 + (toMin(t) - START) / STEP; };
    var buildGrid = function () {
      var html = '';
      DAYS.forEach(function (d, i) {
        var isToday = d === today;
        if (isToday) html += '<div class="sgrid__col-today" style="grid-column:' + (i + 2) + '"></div>';
        html += '<div class="sgrid__day' + (isToday ? ' is-today' : '') + '" style="grid-column:' + (i + 2) + '">' +
          DAY_SHORT[d] + (isToday ? '<small>сегодня</small>' : '') + '</div>';
      });
      for (var h = 15; h <= 20; h++) {
        var r = 2 + (h * 60 - START) / STEP;
        html += '<div class="sgrid__line" style="grid-row:' + r + '"></div>';
        html += '<div class="sgrid__time" style="grid-row:' + r + '" aria-hidden="true">' + h + ':00</div>';
      }
      grid.innerHTML = html;
      DAYS.forEach(function (d, i) {
        entriesFor(d).forEach(function (e, j) {
          var el = slotEl(e.g, e.s, i + j);
          el.style.gridColumn = String(i + 2);
          el.style.gridRow = row(e.s.start) + ' / ' + row(e.s.end);
          grid.appendChild(el);
        });
      });
    };

    /* телефон: вкладки дней + список */
    daysBox.innerHTML = DAYS.map(function (d) {
      return '<button class="day-tab" type="button" data-day="' + d + '" aria-pressed="false" aria-label="' + DAY_SHORT[d] + ', ' + DAY_FULL[d] + (d === today ? ', сегодня' : '') + '">' +
        DAY_SHORT[d] + (d === today ? '<small aria-hidden="true">сегодня</small>' : '') + '</button>';
    }).join('');
    var renderDay = function () {
      $$('.day-tab', daysBox).forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-day') === state.day)); });
      var entries = entriesFor(state.day);
      list.innerHTML = '';
      if (!entries.length) {
        list.innerHTML = '<p class="daylist__empty">Занятий в расписании нет.</p>';
        return;
      }
      entries.forEach(function (e, j) {
        var rowEl = document.createElement('div');
        rowEl.className = 'dayrow';
        rowEl.innerHTML = '<p class="dayrow__time">' + e.s.start + '<small>до ' + e.s.end + ', ' + durationText(e.s) + '</small></p>';
        rowEl.appendChild(slotEl(e.g, e.s, j));
        list.appendChild(rowEl);
      });
      applyFilters();
    };
    daysBox.addEventListener('click', function (e) {
      var b = e.target.closest('.day-tab');
      if (!b) return;
      state.day = b.getAttribute('data-day');
      renderDay();
    });

    /* «ложа» с подробностями */
    var loge = $('#loge');
    var logeBody = $('#loge-body');
    var lastFocus = null;
    var renderLoge = function (g) {
      logeBody.innerHTML =
        '<p class="loge__kicker">' + esc(ageLabel(g)) + '</p>' +
        '<h3 class="loge-dialog__title" id="loge-title">' + esc(g.title) + '</h3>' +
        '<dl class="loge__facts">' +
          '<div><dt>Дни и время</dt><dd>' + esc(groupWhen(g)) + '</dd></div>' +
          '<div><dt>Длительность</dt><dd>' + esc(groupDuration(g)) + '</dd></div>' +
          '<div><dt>Тренер</dt><dd>' + esc(g.teacher) + '</dd></div>' +
          '<div><dt>Адрес</dt><dd>' + esc(ADDRESS_HINT) + '</dd></div>' +
        '</dl>' +
        '<div class="loge-dialog__actions">' +
          '<a class="btn" href="#signup" data-trial="' + g.id + '" data-close><span>Записаться на пробное</span></a>' +
          '<a class="text-btn tg-link" href="' + BOT_TRIAL + '" target="_blank" rel="noopener">или через Telegram-бота</a>' +
          '<button class="btn btn--light" type="button" data-plan="' + g.id + '" aria-pressed="' + plan.has(g.id) + '"><span>' +
            (plan.has(g.id) ? 'Убрать из моего плана' : 'Добавить в мой план') + '</span></button>' +
        '</div>';
    };
    var openLoge = function (id) {
      var g = groupById(id);
      if (!g || !loge.showModal) return;
      lastFocus = document.activeElement;
      loge.setAttribute('data-group', id);
      renderLoge(g);
      loge.showModal();
    };

    /* клики по лентам и кнопкам плана */
    document.addEventListener('click', function (e) {
      var open = e.target.closest('[data-open]');
      if (open) { openLoge(open.getAttribute('data-open')); return; }
      var add = e.target.closest('[data-plan]');
      if (add) plan.toggle(add.getAttribute('data-plan'));
    });
    plan.onChange(function () {
      $$('.slot', poster).forEach(function (el) {
        var id = el.getAttribute('data-group');
        el.classList.toggle('in-plan', plan.has(id));
      });
      $$('.slot__plan').forEach(function (b) {
        var id = b.getAttribute('data-plan');
        b.setAttribute('aria-pressed', String(plan.has(id)));
        b.setAttribute('aria-label', b.getAttribute('aria-label').replace(/^(Убрать из моего плана|Добавить в мой план): /, plan.has(id) ? 'Убрать из моего плана: ' : 'Добавить в мой план: '));
      });
      if (loge.open) {
        renderLoge(groupById(loge.getAttribute('data-group')));
        var again = $('[data-plan]', logeBody);
        if (again) again.focus();
      }
    });

    /* «Показать в расписании» из подборщика */
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-show-group]');
      if (!b) return;
      var id = b.getAttribute('data-show-group');
      var g = groupById(id);
      state.group = id;
      state.teacher = null;
      if (!g.slots.some(function (s) { return s.day === state.day; })) { state.day = g.slots[0].day; renderDay(); }
      applyFilters();
      $('#schedule').scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      setTimeout(function () {
        $$('.slot[data-group="' + id + '"]', poster).forEach(function (el) {
          el.classList.remove('is-flash'); void el.offsetWidth; el.classList.add('is-flash');
        });
      }, 700);
    });

    buildGrid();
    renderDay();
    applyFilters();

    if ('IntersectionObserver' in window && !reduceMotion.matches) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) { poster.classList.add('is-in'); io.disconnect(); } });
      }, { threshold: 0.12 });
      io.observe(poster);
    } else {
      poster.classList.add('is-in');
    }
  }

  /* =====================================================================
     Панель «Мой план» и сообщение студии
     ===================================================================== */
  function initPlanBar() {
    var bar = $('#planbar');
    var dialog = $('#plan-dialog');
    if (!bar || !dialog) return;
    var nameIn = $('#plan-name');
    var ageIn = $('#plan-age');
    var text = $('#plan-text');
    var status = $('#plan-status');

    var groupsText = function () {
      return plan.list().map(groupById).map(function (g) { return '«' + g.title + '» (' + groupWhen(g) + ')'; });
    };
    var message = function () {
      var name = nameIn.value.trim();
      var age = ageIn.value.trim();
      var groups = groupsText();
      return 'Здравствуйте! Хочу записать ребёнка на пробное занятие.\n' +
        'Имя ребёнка: ' + (name || '…') + '\n' +
        'Возраст: ' + (age ? age + ' ' + years(+age) : '…') + '\n' +
        (groups.length > 1 ? 'Группы: ' : 'Группа: ') + groups.join('; ');
    };
    var refresh = function () {
      var ids = plan.list();
      bar.hidden = !ids.length;
      if (!ids.length) return;
      var count = ids.map(groupById).reduce(function (n, g) { return n + g.slots.length; }, 0);
      $('#plan-summary').textContent = ids.map(function (id) { return groupById(id).title; }).join(', ');
      $('#plan-count').textContent = String(count);
      if (dialog.open) text.value = message();
    };
    var copy = function () {
      var value = text.value;
      var ok = function () { status.textContent = 'Текст скопирован. Вставьте его в сообщение студии.'; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(value).then(ok, function () { text.select(); document.execCommand('copy'); ok(); });
      } else { text.select(); document.execCommand('copy'); ok(); }
    };

    $('#plan-send').addEventListener('click', function () {
      var picked = $('#age');
      if (!ageIn.value && picked && plan.list().some(function (id) {
        var g = groupById(id);
        return g.ageFrom != null && +picked.value >= g.ageFrom && +picked.value <= g.ageTo;
      })) ageIn.value = picked.value;
      text.value = message();
      status.textContent = '';
      dialog.showModal();
    });
    [nameIn, ageIn].forEach(function (el) { el.addEventListener('input', function () { text.value = message(); }); });
    $('#plan-copy').addEventListener('click', copy);
    $('#plan-vk').addEventListener('click', copy);
    plan.onChange(refresh);
    refresh();
  }

  /* закрытие диалогов: кнопка, клик по фону, возврат фокуса */
  function initDialogs() {
    $$('dialog').forEach(function (d) {
      var opener = null;
      d.addEventListener('click', function (e) {
        if (e.target === d || e.target.closest('[data-close]')) d.close();
      });
      new MutationObserver(function () {
        if (d.open) opener = opener || document.activeElement;
      }).observe(d, { attributes: true, attributeFilter: ['open'] });
      d.addEventListener('close', function () {
        if (opener && document.contains(opener) && !opener.closest('dialog')) opener.focus({ preventScroll: true });
        opener = null;
      });
    });
  }

  /* блик заголовков при появлении */
  function initReveal() {
    var items = $$('.shine, [data-reveal]');
    if (!('IntersectionObserver' in window) || reduceMotion.matches) {
      items.forEach(function (el) { el.classList.add('is-lit', 'is-in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('is-lit', 'is-in');
        io.unobserve(en.target);
      });
    }, { threshold: 0.25, rootMargin: '0px 0px -8% 0px' });
    items.forEach(function (el) { io.observe(el); });
  }

  /* =====================================================================
     АКТ IV: карточки-перевёртыши и фото
     ===================================================================== */
  function initCast() {
    $$('[data-flip]').forEach(function (card) {
      var btn = $('.persona__flip', card);
      var label = btn.textContent;
      var toggle = function () {
        var on = !card.classList.contains('is-flipped');
        card.classList.toggle('is-flipped', on);
        btn.setAttribute('aria-expanded', String(on));
        btn.textContent = on ? 'Вернуть карточку' : label;
      };
      btn.addEventListener('click', toggle);
      $('.persona__inner', card).addEventListener('click', toggle);
    });
    $$('img[data-photo]').forEach(function (img) {
      var file = PHOTOS[img.getAttribute('data-photo')];
      if (!file) return;
      var name = $('.persona__name', img.closest('.persona'));
      img.alt = name ? name.textContent : '';
      img.onload = function () { img.hidden = false; };
      img.src = './img/' + file;
    });
  }

  /* =====================================================================
     АКТ VI: лента занятия загорается при прокрутке
     ===================================================================== */
  function initTimeline() {
    var items = $$('#timeline li');
    if (!items.length) return;
    if (!('IntersectionObserver' in window) || reduceMotion.matches) {
      items.forEach(function (li) { li.classList.add('is-lit'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-lit'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -38% 0px' });
    items.forEach(function (li) { io.observe(li); });
  }

  /* =====================================================================
     АКТ VII: листание афиш
     ===================================================================== */
  function initBills() {
    var list = $('#bills');
    if (!list) return;
    $$('.bills__arrow').forEach(function (b) {
      b.addEventListener('click', function () {
        var card = $('.bill', list);
        var step = card ? card.getBoundingClientRect().width + 18 : 300;
        list.scrollBy({ left: step * +b.getAttribute('data-dir'), behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      });
    });
  }

  /* =====================================================================
     АКТ VIII: события с автоскрытием по дате
     ===================================================================== */
  function initEvents() {
    var upBox = $('#events-upcoming');
    var empty = $('#events-empty');
    var pastBox = $('#events-past-box');
    var pastList = $('#events-past');
    if (!upBox) return;
    var now = Date.now();
    var fmt = function (iso, opts) {
      try { return new Intl.DateTimeFormat('ru-RU', Object.assign({ timeZone: 'Europe/Moscow' }, opts)).format(new Date(iso)); }
      catch (e) { return ''; }
    };
    var month = function (iso) {
      try {
        var parts = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'long' }).formatToParts(new Date(iso));
        return parts.filter(function (p) { return p.type === 'month'; })[0].value;
      } catch (e) { return ''; }
    };
    var thisYear = fmt(new Date(now).toISOString(), { year: 'numeric' });
    var item = function (ev, past) {
      var year = fmt(ev.start, { year: 'numeric' });
      var meta = [fmt(ev.start, { weekday: 'long' }) + ', ' + fmt(ev.start, { hour: '2-digit', minute: '2-digit' })];
      if (ev.who) meta.push(ev.who);
      if (ev.price) meta.push(ev.price);
      return '<li class="event' + (past ? ' event--past' : '') + '">' +
        '<p class="event__date"><span class="event__day">' + fmt(ev.start, { day: 'numeric' }) + '</span>' +
          '<span class="event__month">' + month(ev.start) + (year !== thisYear ? ' ' + year : '') + '</span></p>' +
        '<h3 class="event__title">' + esc(ev.title) + '</h3>' +
        '<p class="event__meta">' + esc(meta.join(', ')) + '</p>' +
        (past
          ? '<p class="event__badge">прошёл</p>'
          : '<a class="btn btn--ink btn--sm" href="' + VK_ME + '" target="_blank" rel="noopener"><span>Записаться</span></a>') +
        '</li>';
    };
    var end = function (ev) { return Date.parse(ev.until || ev.start); };
    var upcoming = EVENTS.filter(function (ev) { return end(ev) > now; })
      .sort(function (a, b) { return Date.parse(a.start) - Date.parse(b.start); });
    var past = EVENTS.filter(function (ev) { return end(ev) <= now && now - end(ev) < PAST_DAYS * 864e5; })
      .sort(function (a, b) { return Date.parse(b.start) - Date.parse(a.start); });

    if (upcoming.length) {
      upBox.innerHTML = '<ul class="events__list">' + upcoming.map(function (ev) { return item(ev, false); }).join('') + '</ul>';
      empty.hidden = true;
    }
    if (past.length) {
      pastList.innerHTML = past.map(function (ev) { return item(ev, true); }).join('');
      pastBox.hidden = false;
    }
  }

  /* =====================================================================
     АКТ IX: демо-форма заявки
     ===================================================================== */
  function initForm() {
    var form = $('#trial-form');
    if (!form) return;
    var sheet = $('#form-sheet');
    var done = $('#form-done');
    var name = $('#f-name');
    var age = $('#f-age');
    var group = $('#f-group');
    var phone = $('#f-phone');
    var consent = $('#f-consent');
    var autoGroup = true;
    var tried = false;

    var digits = function () {
      var d = phone.value.replace(/\D/g, '');
      if (d.length && (d[0] === '7' || d[0] === '8')) d = d.slice(1);
      return d.slice(0, 10);
    };
    var formatPhone = function (d) {
      if (!d) return '';
      var out = '+7 (' + d.slice(0, 3);
      if (d.length >= 3) out += ') ' + d.slice(3, 6);
      if (d.length >= 6) out += '-' + d.slice(6, 8);
      if (d.length >= 8) out += '-' + d.slice(8, 10);
      return out;
    };
    phone.addEventListener('input', function () {
      phone.value = formatPhone(digits());
      if (tried) check(phone);
    });
    phone.addEventListener('focus', function () { if (!phone.value) phone.value = '+7 ('; });
    phone.addEventListener('blur', function () { if (phone.value === '+7 (') phone.value = ''; });

    var syncLabels = function () {
      var adult = age.value === 'adult';
      $('#f-name-label').textContent = adult ? 'Ваше имя' : 'Имя ребёнка';
      $('.field__label', phone.closest('.field')).textContent = adult ? 'Телефон' : 'Телефон родителя';
    };
    var suggest = function () {
      if (!autoGroup) return;
      var v = age.value;
      if (v === 'adult') { group.value = 'morning'; return; }
      var g = GROUPS.filter(function (x) { return x.ageFrom != null && +v >= x.ageFrom && +v <= x.ageTo; })[0];
      group.value = g ? g.id : 'help';
    };
    age.addEventListener('change', function () { syncLabels(); suggest(); if (tried) check(age); });
    group.addEventListener('change', function () { autoGroup = false; });

    document.addEventListener('pt:trial', function (e) {
      var d = e.detail || {};
      if (d.group && $('option[value="' + d.group + '"]', group)) { group.value = d.group; autoGroup = false; }
      if (d.group === 'morning') age.value = 'adult';
      if (d.age && $('option[value="' + d.age + '"]', age)) age.value = d.age;
      syncLabels();
      if (!done.hidden) reset();
    });

    var rules = {
      'f-name': function () { return name.value.trim().length >= 2 ? '' : 'Напишите имя: от 2 букв.'; },
      'f-age': function () { return age.value ? '' : 'Выберите возраст.'; },
      'f-phone': function () { return digits().length === 10 ? '' : 'Нужен номер из 10 цифр после +7.'; },
      'f-consent': function () { return consent.checked ? '' : 'Без согласия студия не сможет перезвонить.'; }
    };
    var check = function (el) {
      var msg = rules[el.id]();
      el.setAttribute('aria-invalid', String(!!msg));
      $('#' + el.id + '-err').textContent = msg;
      return !msg;
    };
    [name, consent].forEach(function (el) {
      el.addEventListener('input', function () { if (tried) check(el); });
      el.addEventListener('change', function () { if (tried) check(el); });
    });

    var reset = function () {
      form.reset();
      autoGroup = true;
      tried = false;
      $$('[aria-invalid]', form).forEach(function (el) { el.removeAttribute('aria-invalid'); });
      $$('.field__error', form).forEach(function (el) { el.textContent = ''; });
      syncLabels();
      done.hidden = true;
      sheet.hidden = false;
    };
    $('#form-again').addEventListener('click', function () { reset(); name.focus(); });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      tried = true;
      var bad = [name, age, phone, consent].filter(function (el) { return !check(el); });
      if (bad.length) { bad[0].focus(); return; }

      var d = digits();
      var now = new Date();
      var no = 'П-' + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0') + '-' + String(Math.floor(Math.random() * 900) + 100);
      var ageText = age.value === 'adult' ? 'взрослый' : age.value + ' ' + years(+age.value);
      var facts = [
        [age.value === 'adult' ? 'Имя' : 'Имя ребёнка', name.value.trim()],
        ['Возраст', ageText],
        ['Группа', group.options[group.selectedIndex].text],
        ['Телефон', '+7 (' + d.slice(0, 3) + ') •••-••-' + d.slice(8)]
      ];
      $('#slip-no').textContent = '№ ' + no;
      $('#slip-facts').innerHTML = facts.map(function (f) { return '<div><dt>' + f[0] + '</dt><dd>' + esc(f[1]) + '</dd></div>'; }).join('');

      var show = function () {
        sheet.hidden = true;
        done.hidden = false;
        done.classList.remove('is-printing');
        if (!reduceMotion.matches) { void done.offsetWidth; done.classList.add('is-printing'); }
        done.focus({ preventScroll: true });
        form.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
      };
      if (reduceMotion.matches) { show(); return; }
      form.classList.add('is-closing');
      setTimeout(function () { show(); form.classList.remove('is-closing'); }, 900);
    });
  }

  /* =====================================================================
     Финал: штора опускается
     ===================================================================== */
  function initFinale() {
    var f = $('#finale');
    if (!f) return;
    if (!('IntersectionObserver' in window) || reduceMotion.matches) { f.classList.add('is-in'); return; }
    var io = new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) { f.classList.add('is-in'); io.disconnect(); }
    }, { threshold: 0.2 });
    io.observe(f);
  }

  /* ---------- запуск ---------- */
  initCurtain();
  initBeam();
  initRibbon();
  initPlaybill();
  initNav();
  initPicker();
  initKit();
  initSchedule();
  initPlanBar();
  initDialogs();
  initCast();
  initTimeline();
  initBills();
  initEvents();
  initForm();
  initFinale();
  initReveal();
})();
