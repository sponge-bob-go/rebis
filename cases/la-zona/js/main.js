'use strict';

const { days, styles, slots, lessonLabel, styleLabel } = LAZONA;
const $ = id => document.getElementById(id);
const selected = new Set();
const filterDays = new Set();
const filterStyles = new Set();
const slotButtons = new Map();
const dayButtons = new Map();
const wide = matchMedia('(min-width: 860px)');
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const lamp = '<span class="pilot" aria-hidden="true"></span>';
let activeDay = days[0].id;
let highlightedCoach = null;

function toggle(set, value) {
  if (set.has(value)) set.delete(value);
  else set.add(value);
}

function slotLabel(slot) {
  return slot.day.short + ' ' + slot.time + ' ' + styleLabel(slot.style);
}

function navigateSection(hash) {
  const section = $(hash.slice(1));
  if (location.hash !== hash) history.pushState(null, '', hash);
  section.querySelector('h2').focus({ preventScroll: true });
  section.scrollIntoView();
}

function setupMenu() {
  const menu = $('mobile-menu');
  const opener = document.querySelector('.menu-button');
  opener.hidden = false;
  opener.addEventListener('click', () => menu.showModal());
  menu.querySelector('.close-button').addEventListener('click', () => menu.close());
  menu.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const focusable = [...menu.querySelectorAll('button, a')];
    if (event.shiftKey && document.activeElement === focusable[0]) {
      event.preventDefault();
      focusable.at(-1).focus();
    } else if (!event.shiftKey && document.activeElement === focusable.at(-1)) {
      event.preventDefault();
      focusable[0].focus();
    }
  });
  menu.querySelectorAll('nav a').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      menu.close();
      navigateSection(link.hash);
    });
  });
  wide.addEventListener('change', event => {
    if (event.matches && menu.open) menu.close();
  });
}

function setupMotion() {
  document.documentElement.classList.add('motion');
  const bulbs = [...document.querySelectorAll('.progress i')];
  let frame = 0;
  function paint() {
    const total = document.documentElement.scrollHeight - innerHeight;
    const amount = Math.min(1, Math.max(0, scrollY / Math.max(1, total)));
    bulbs.forEach((bulb, index) => bulb.classList.toggle('is-lit', index < Math.max(1, Math.floor(amount * bulbs.length + .001))));
    frame = 0;
  }
  function onScroll() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  addEventListener('load', onScroll, { once: true });
  paint();

  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('arrived');
      observer.unobserve(entry.target);
    });
  }, { threshold: .12 });
  document.querySelectorAll('.section-heading, .board, .principles').forEach(item => observer.observe(item));
}

function textButton(text, className, callback) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = text;
  button.addEventListener('click', callback);
  return button;
}

function filterButton(item, set) {
  const button = textButton(item.short || item.name, 'filter-button', () => {
    toggle(set, item.id);
    button.setAttribute('aria-pressed', set.has(item.id));
    updateMatches(true);
  });
  button.prepend(document.createRange().createContextualFragment(lamp));
  button.setAttribute('aria-pressed', 'false');
  return button;
}

function slotButton(slot, index) {
  const button = textButton('', 'slot', () => {
    toggle(selected, slot.id);
    updateSelection((selected.has(slot.id) ? 'Добавлено: ' : 'Убрано: ') + slotLabel(slot));
  });
  button.innerHTML = lamp + ' <strong class="slot-time">' + slot.time + '</strong> <span class="slot-style">' + slot.style.name + '</span>' +
    (slot.style.level ? ' <span class="slot-level">' + slot.style.level + '</span>' : '') +
    ' <span class="slot-coach">' + slot.style.coach + '</span>';
  button.setAttribute('aria-pressed', 'false');
  button.setAttribute('aria-label', button.textContent.trim() + ', ' + slot.day.name);
  button.style.setProperty('--slot-order', index);
  slotButtons.set(slot.id, button);
  return button;
}

function currentSlots() {
  return slots.filter(slot => selected.has(slot.id));
}

function chooseDay(day, scroll = true) {
  activeDay = day;
  for (const [id, button] of dayButtons) button.setAttribute('aria-pressed', id === day);
  for (const lane of $('board').children) {
    lane.classList.toggle('is-current', lane.dataset.day === day);
    if (wide.matches || !scroll || lane.dataset.day !== day) continue;
    $('board').scrollTo({ left: lane.offsetLeft, behavior: motion.matches ? 'smooth' : 'instant' });
  }
}

function updateMatches(moveToMatch = false) {
  const matches = slots.filter(slot =>
    (!filterDays.size || filterDays.has(slot.day.id)) &&
    (!filterStyles.size || filterStyles.has(slot.style.id)) &&
    (!highlightedCoach || highlightedCoach === slot.style.coach));
  const matchingIds = new Set(matches.map(slot => slot.id));
  const usingFilters = Boolean(filterDays.size || filterStyles.size || highlightedCoach);
  slots.forEach(({ id }) => {
    const button = slotButtons.get(id);
    button.classList.toggle('is-match', usingFilters && matchingIds.has(id));
    button.classList.toggle('is-muted', !matchingIds.has(id));
  });
  $('match-count').textContent = (highlightedCoach ? highlightedCoach + ' · ' : '') + (usingFilters ? 'Совпадений: ' + matches.length : 'Все занятия недели');
  $('no-matches').hidden = matches.length > 0;
  $('reset-filters').disabled = !usingFilters;
  if (moveToMatch && matches.length && !matches.some(slot => slot.day.id === activeDay)) chooseDay(matches[0].day.id);
}

function resetFilters() {
  filterDays.clear();
  filterStyles.clear();
  highlightedCoach = null;
  document.querySelectorAll('.filter-button, .coach-button').forEach(button => button.setAttribute('aria-pressed', 'false'));
  updateMatches();
}

function removeFromTray(slot, index) {
  selected.delete(slot.id);
  updateSelection('Убрано: ' + slotLabel(slot));
  const buttons = $('tray-list').querySelectorAll('button');
  (buttons[Math.min(index, buttons.length - 1)] || slotButtons.get(slot.id)).focus();
}

function updateSelection(announcement = '') {
  const items = currentSlots();
  const count = items.length;
  const distinct = new Set(items.map(slot => slot.style.id)).size;
  for (const [id, button] of slotButtons) button.setAttribute('aria-pressed', selected.has(id));
  $('tray').hidden = !count;
  $('selection-hint').hidden = Boolean(count);
  document.body.classList.toggle('has-selection', Boolean(count));
  $('tray-count').textContent = count + ' ' + lessonLabel(count) + ' в неделю · Направлений: ' + distinct;
  $('tray-list').replaceChildren(...items.map((slot, index) => {
    const row = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = slotLabel(slot);
    const remove = textButton('×', 'remove-button', () => removeFromTray(slot, index));
    remove.setAttribute('aria-label', 'Убрать ' + slotLabel(slot));
    row.innerHTML = lamp;
    row.append(label, remove);
    return row;
  }));
  if (announcement) $('selection-status').textContent = announcement;

  // Additional sections subscribe to the shared selection.
  document.dispatchEvent(new CustomEvent('weekchange', { detail: { items, count, distinct } }));
}

function setupWeek() {
  $('planner').hidden = false;
  $('filter-days').append(...days.map(day => filterButton(day, filterDays)));
  $('filter-styles').append(...styles.map(style => filterButton(style, filterStyles)));
  days.forEach(day => {
    const control = textButton('', 'day-control', () => chooseDay(day.id));
    control.innerHTML = lamp + day.short;
    control.setAttribute('aria-label', day.short + ', ' + day.name);
    dayButtons.set(day.id, control);
    $('day-controls').append(control);

    const lane = document.createElement('section');
    lane.className = 'lane';
    lane.dataset.day = day.id;
    const heading = document.createElement('h3');
    heading.textContent = day.name;
    lane.append(heading, ...slots.filter(slot => slot.day === day).map(slotButton));
    $('board').append(lane);
  });
  chooseDay(activeDay, false);

  let scrollTimer;
  $('board').addEventListener('scroll', () => {
    if (wide.matches) return;
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      const lane = [...$('board').children].reduce((nearest, item) =>
        Math.abs(item.offsetLeft - $('board').scrollLeft) < Math.abs(nearest.offsetLeft - $('board').scrollLeft) ? item : nearest);
      chooseDay(lane.dataset.day, false);
    }, 110);
  }, { passive: true });
  $('board').addEventListener('focusin', event => {
    const lane = event.target.closest('.lane');
    if (lane && lane.dataset.day !== activeDay && !wide.matches) chooseDay(lane.dataset.day);
  });
  wide.addEventListener('change', () => chooseDay(activeDay));
  $('reset-filters').addEventListener('click', () => {
    resetFilters();
    $('filter-days').firstElementChild.focus();
  });
  $('tray-toggle').addEventListener('click', event => {
    const expanded = event.currentTarget.getAttribute('aria-expanded') === 'true';
    event.currentTarget.setAttribute('aria-expanded', !expanded);
    event.currentTarget.textContent = expanded ? 'Показать' : 'Свернуть';
  });
  document.querySelectorAll('[data-hero-day]').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      resetFilters();
      chooseDay(link.dataset.heroDay);
      navigateSection(link.hash);
    });
  });
  updateMatches();
  updateSelection();
}

const { passGroups, passes, passLabel } = LAZONA;
const numbers = new Intl.NumberFormat('ru-RU');
const rubles = value => numbers.format(value) + ' ₽';
const weeks = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pricePerLesson = pass => pass.price / pass.lessons;

function setupZones() {
  const list = $('zones');
  styles.forEach(style => {
    const schedule = slots.filter(slot => slot.style === style);
    const zone = document.createElement('article');
    zone.className = 'zone';
    const time = schedule.map(slot => slot.day.short + ' ' + slot.time).join(' / ');
    zone.innerHTML = lamp + '<div class="zone-name"><h3>' + style.name + '</h3>' +
      (style.level ? '<p>' + style.level + '</p>' : '') + '</div>' +
      '<p class="zone-meta"><strong>' + time + '</strong><span>' + style.coach + '</span></p>';

    const action = textButton('Хочу в эту зону', 'switch zone-switch', () => {
      const remove = schedule.every(slot => selected.has(slot.id));
      schedule.forEach(slot => remove ? selected.delete(slot.id) : selected.add(slot.id));
      updateSelection((remove ? 'Убрано направление: ' : 'Добавлено направление: ') + style.name);
    });
    action.setAttribute('aria-label', 'Хочу в эту зону: ' + style.name);
    action.setAttribute('aria-pressed', 'false');
    zone.append(action);
    list.append(zone);
    document.addEventListener('weekchange', () => {
      const isSelected = schedule.every(slot => selected.has(slot.id));
      zone.toggleAttribute('data-selected', isSelected);
      action.setAttribute('aria-pressed', isSelected);
    });
  });
}

function setupPasses() {
  const deck = $('pass-deck');
  const durations = new Map();
  passGroups.forEach(({ id, name }) => {
    const group = document.createElement('section');
    group.className = 'pass-group pass-group--' + id;
    const heading = document.createElement('h3');
    heading.textContent = name;
    const choices = document.createElement('div');
    choices.className = 'pass-options';
    const groupPasses = passes.filter(pass => pass.group === id);
    const lowest = Math.min(...groupPasses.map(pricePerLesson));
    groupPasses.forEach(pass => {
      const panel = document.createElement('article');
      const best = groupPasses.length > 1 && pricePerLesson(pass) === lowest;
      panel.className = 'pass';
      panel.dataset.pass = pass.id;
      panel.innerHTML = '<div class="pass-qty">' + lamp + '<strong>' + pass.lessons + '</strong><span>' + lessonLabel(pass.lessons) + '</span></div>' +
        '<p class="pass-qualifier">' + (pass.qualifier === 'разные направления' ? pass.qualifier : '') + '</p>' +
        '<p class="pass-price">' + rubles(pass.price) + '</p>' +
        '<p class="pass-unit">≈ ' + rubles(Math.round(pricePerLesson(pass))) + ' за занятие<span>расчёт сайта</span></p>' +
        (best ? '<p class="pass-best">Выгоднее всего за занятие</p>' : '');
      const duration = document.createElement('p');
      duration.className = 'pass-duration';
      duration.hidden = true;
      durations.set(pass, duration);
      panel.append(duration);
      choices.append(panel);
    });
    group.append(heading, choices);
    deck.append(group);
  });

  document.addEventListener('weekchange', ({ detail: { count, distinct } }) => {
    $('pass-variety').hidden = distinct < 2;
    for (const [pass, duration] of durations) {
      duration.hidden = count === 0;
      duration.textContent = count ? 'При ' + count + ' в неделю хватит ≈ ' + weeks.format(pass.lessons / count) + ' нед.' : '';
    }
  });
}

function setupTeam() {
  const orderedCoaches = new Set(styles.map(style => style.coach));
  orderedCoaches.forEach(coach => {
    const coachSlots = slots.filter(slot => slot.style.coach === coach);
    const coaching = styles.filter(style => style.coach === coach).map(style => style.name);
    const workingDays = days.filter(day => coachSlots.some(slot => slot.day === day)).map(day => day.short);
    const button = textButton('', 'coach-button', () => {
      const remove = highlightedCoach === coach;
      resetFilters();
      highlightedCoach = remove ? null : coach;
      button.setAttribute('aria-pressed', !remove);
      updateMatches(true);
      navigateSection('#week');
    });
    button.innerHTML = '<span class="coach-lamp" aria-hidden="true">' + coach[0] + '</span>' +
      '<span class="coach-info"><strong>' + coach + '</strong><span>' + coaching.join(' / ') + '</span>' +
      '<span class="coach-days">' + workingDays.join(', ') + '</span></span>' + lamp;
    button.setAttribute('aria-pressed', 'false');
    $('team-grid').append(button);
  });
}

function phoneDigits(value) {
  const digits = value.replace(/\D/g, '');
  if (digits.startsWith('7') || digits.startsWith('8')) return digits.slice(1);
  return digits;
}

function setupForm() {
  const form = $('demo-form');
  const panel = $('request-panel');
  const result = $('form-result');
  const name = $('visitor-name');
  const phone = $('visitor-phone');
  const consent = $('consent');
  const passSelect = $('request-pass');
  const omitted = new Set();
  const checks = [
    { field: name, error: $('name-error'), message: 'Введите имя.', valid: () => Boolean(name.value.trim()) },
    { field: phone, error: $('phone-error'), message: 'Введите телефон из 10 цифр после +7.', valid: () => phoneDigits(phone.value).length === 10 },
    { field: consent, error: $('consent-error'), message: 'Поставьте галочку, чтобы продолжить.', valid: () => consent.checked },
  ];

  passes.forEach(pass => passSelect.add(new Option(passLabel(pass) + ' · ' + rubles(pass.price), pass.id)));
  function validate(check) {
    const valid = check.valid();
    check.error.textContent = valid ? '' : check.message;
    check.error.hidden = valid;
    check.field.toggleAttribute('data-invalid', !valid);
    check.field.setAttribute('aria-invalid', !valid);
    return valid;
  }

  function includedSlots() {
    return currentSlots().filter(slot => !omitted.has(slot.id));
  }

  function renderSlots() {
    const list = $('form-slots');
    const items = includedSlots();
    list.hidden = !items.length;
    $('form-slots-empty').hidden = Boolean(items.length);
    list.replaceChildren(...items.map((slot, index) => {
      const row = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = slotLabel(slot);
      const remove = textButton('×', 'remove-button', () => {
        omitted.add(slot.id);
        renderSlots();
        const buttons = list.querySelectorAll('button');
        (buttons[Math.min(index, buttons.length - 1)] || $('form-slots-empty').querySelector('a')).focus();
      });
      remove.setAttribute('aria-label', 'Убрать из заявки ' + slotLabel(slot));
      row.append(label, remove);
      return row;
    }));
  }

  document.addEventListener('weekchange', () => {
    for (const id of omitted) {
      if (!selected.has(id)) omitted.delete(id);
    }
    renderSlots();
  });

  // Сохраняем позицию курсора при редактировании середины номера.
  phone.addEventListener('input', () => {
    const typingAtEnd = phone.selectionStart === phone.value.length;
    const digitsBefore = phoneDigits(phone.value.slice(0, phone.selectionStart)).length;
    const raw = phoneDigits(phone.value);
    if (!raw.length && !/\d/.test(phone.value)) {
      phone.value = '';
      return;
    }
    const digits = raw.slice(0, 10);
    phone.value = '+7' +
      (digits ? ' (' + digits.slice(0, 3) : '') +
      (digits.length > 3 ? ') ' + digits.slice(3, 6) : '') +
      (digits.length > 6 ? '-' + digits.slice(6, 8) : '') +
      (digits.length > 8 ? '-' + digits.slice(8, 10) : '');
    if (!typingAtEnd) {
      const match = [...phone.value.matchAll(/\d/g)][digitsBefore];
      const cursor = match ? match.index + 1 : phone.value.length;
      phone.setSelectionRange(cursor, cursor);
    }
  });

  checks.forEach(check => {
    check.field.addEventListener(check.field === consent ? 'change' : 'input', () => {
      if (!check.error.hidden) validate(check);
    });
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    const invalid = checks.filter(check => !validate(check));
    if (invalid.length) {
      invalid[0].field.focus();
      return;
    }

    const detail = $('result-detail');
    const items = includedSlots();
    detail.replaceChildren();
    if (items.length) {
      const list = document.createElement('ul');
      items.forEach(slot => {
        const row = document.createElement('li');
        row.textContent = slotLabel(slot);
        list.append(row);
      });
      detail.append(list);
    }
    const pass = passes.find(option => option.id === passSelect.value);
    if (pass) {
      const summary = document.createElement('p');
      summary.textContent = passLabel(pass) + ' · ' + rubles(pass.price);
      detail.append(summary);
    }
    form.hidden = true;
    result.hidden = false;
    result.focus();
  });

  function showForm() {
    form.hidden = false;
    result.hidden = true;
    renderSlots();
  }
  $('reset-form').addEventListener('click', () => {
    form.reset();
    omitted.clear();
    checks.forEach(check => {
      check.field.removeAttribute('aria-invalid');
      check.field.removeAttribute('data-invalid');
      check.error.hidden = true;
    });
    showForm();
    name.focus();
  });
  $('use-selection').addEventListener('click', event => {
    event.preventDefault();
    omitted.clear();
    showForm();
    navigateSection('#request');
  });

  const observer = new IntersectionObserver(([entry]) => {
    document.body.classList.toggle('at-request', entry.isIntersecting && entry.intersectionRect.height >= 90);
  }, { threshold: [0, .15, .35] });
  observer.observe($('request'));
  panel.hidden = false;
}

setupMenu();
setupZones();
setupPasses();
setupTeam();
setupForm();
setupWeek();
setupMotion();
