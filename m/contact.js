/*
  Rebis, мобильная версия — контакты. Кнопки берутся из js/config.js (contacts).
  Пока ссылки нет, кнопка честно говорит, что она появится (как на компьютере).
*/
(() => {
  'use strict';
  const C = window.PENUMBRA || { contacts: [] };
  const acts = document.querySelector('.ct-actions');
  if (acts) {
    const ok = C.contacts.filter((c) => c.href);
    acts.innerHTML = (ok.length ? ok : C.contacts).map((c, i) => `<a class="ct-btn${i === 0 ? ' main' : ''}" href="${c.href || '#contact'}"${c.href ? ' target="_blank" rel="noopener"' : ' data-todo'}><span>${c.label}</span><i aria-hidden="true">↗</i></a>`).join('');
    acts.querySelectorAll('[data-todo]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      if (a.dataset.busy) return;
      const s = a.querySelector('span'), t = s.textContent; a.dataset.busy = 1;
      s.textContent = 'Ссылка появится совсем скоро';
      setTimeout(() => { s.textContent = t; delete a.dataset.busy; }, 2200);
    }));
  }
  // появление слов заголовка
  const h = document.querySelector('.ct-h');
  if (h) new IntersectionObserver(([e], o) => { if (e.isIntersecting) { h.classList.add('is-in'); o.disconnect(); } }, { threshold: 0.4 }).observe(h);
  const word = document.querySelector('.ct-cover');
  if (word) new IntersectionObserver(([e], o) => { if (e.isIntersecting) { word.classList.add('is-in'); o.disconnect(); } }, { threshold: 0.3 }).observe(word);
})();
