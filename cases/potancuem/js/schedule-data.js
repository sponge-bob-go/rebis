/*
  Расписание для детей — единственный источник для афиши, подборщика, формы и таблицы <noscript>.
  Источник: пост студии «Наше расписание для детей на новый творческий сезон» (14 августа 2026).
  Адреса групп в расписании не указаны — на сайте «адрес уточните при записи».
  После правки: node tools/build-noscript.mjs (обновит таблицу для режима без JS).
*/
window.SCHEDULE = {
  source: 'Расписание по данным студии на сезон (пост от 14 августа). Уточняйте у администратора.',
  groups: [
    {
      id: 'kids-5-6',
      title: 'Дети 5–6 лет',
      ageFrom: 5,
      ageTo: 6,
      tone: 'lilac',
      teacher: 'Альпидовская Ульяна Борисовна',
      slots: [
        { day: 'tue', start: '18:00', end: '19:00' },
        { day: 'wed', start: '18:00', end: '19:00' },
        { day: 'thu', start: '18:00', end: '19:00' }
      ]
    },
    {
      id: 'kids-7-8',
      title: 'Дети 7–8 лет',
      ageFrom: 7,
      ageTo: 8,
      tone: 'blush',
      teacher: 'Альпидовская Татьяна Николаевна',
      slots: [
        { day: 'tue', start: '16:30', end: '18:00' },
        { day: 'wed', start: '16:30', end: '18:00' },
        { day: 'thu', start: '16:30', end: '18:00' }
      ]
    },
    {
      id: 'kids-9-13',
      title: 'Дети 9–13 лет',
      ageFrom: 9,
      ageTo: 13,
      tone: 'magenta',
      teacher: 'Альпидовская Татьяна Николаевна',
      slots: [
        { day: 'tue', start: '15:00', end: '16:30' },
        { day: 'wed', start: '15:00', end: '16:30' },
        { day: 'thu', start: '15:00', end: '16:30' }
      ]
    },
    {
      id: 'kids-14-16',
      title: 'Дети 14–16 лет',
      ageFrom: 14,
      ageTo: 16,
      tone: 'velvet',
      teacher: 'Огородникова Юлия Валерьевна',
      slots: [
        { day: 'mon', start: '19:00', end: '20:00' },
        { day: 'tue', start: '19:00', end: '20:00' },
        { day: 'thu', start: '19:00', end: '20:00' }
      ]
    },
    {
      id: 'mixed',
      title: 'Смешанная группа',
      ageFrom: null, // возраст в плитке расписания не указан
      ageTo: null,
      tone: 'gold',
      teacher: 'Самойлова Карина Алексеевна',
      slots: [
        { day: 'mon', start: '17:00', end: '18:00' },
        { day: 'fri', start: '17:30', end: '18:30' }
      ]
    }
  ]
};
