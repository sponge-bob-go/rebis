/*
  Настройки сайта Rebis. Контакты и список работ меняются только здесь.
*/
window.PENUMBRA = {
  // Контакты. Пока href пустой, кнопка — заглушка: по нажатию пишет, что ссылка скоро появится.
  // Пример: { label: 'Telegram', href: 'https://t.me/имя' }, { label: 'Почта', href: 'mailto:адрес' }
  contacts: [
    { label: 'Telegram', href: '' },
    { label: 'Почта', href: '' }
  ],

  // Работы. featured: true — большая сцена с живым сайтом. Остальные — в общем индексе.
  // theme: 'dark' | 'light' — фон сцены. path — папка сайта внутри cases/.
  cases: [
    { slug: 'morpho', path: 'cases/morpho/', title: 'Morpho', field: 'Аналитика рынков', city: 'Онлайн-сервис',
      note: 'Сложный аналитический продукт нужно было объяснить за минуту. Сделали сайт-демонстрацию: живая долина сигналов, интерактивные примеры на демо-данных и спокойная типографика без шума.',
      featured: true, theme: 'dark', bg: '#0A100E' },
    { slug: 'versana', path: 'cases/versana/', title: 'Versana', field: 'Мебель на заказ', city: 'Нижний Новгород',
      note: 'Мебель на заказ должна выглядеть как продуманная вещь, а не как каталог. Собрали сайт вокруг сценариев жизни — кухня, гардероб, детская — и провели клиента от замера до монтажа.',
      featured: true, theme: 'light', bg: '#F4F4F2' },
    { slug: 'sds', path: 'cases/sds/', title: 'SDS', field: 'Студия танца', city: 'Владимир',
      note: 'Много направлений и плотное расписание, в которых легко запутаться. Педагоги стали коллекционными карточками, а расписание — понятной сеткой по дням, возрасту и стилю.',
      featured: true, theme: 'dark', bg: '#050505' },
    { slug: 'calypso-studio', path: 'cases/calypso-studio/', title: 'Calypso', field: 'Студия красоты', city: 'Санкт-Петербург',
      note: 'Атмосферу студии нужно было передать ещё до визита. Палитра покрытий, интерьер и услуги сложились в одну спокойную историю, которая заканчивается записью.',
      featured: true, theme: 'light', bg: '#EEF0EA' },
    { slug: 'tandem-site', path: 'cases/tandem-site/', title: 'ТандеМ', field: 'Студия красоты', city: 'Челябинск',
      note: 'Качество работы видно только крупным планом. Сделали тёмную витрину: макросъёмка, этапы дизайна шаг за шагом и быстрая онлайн-запись.',
      featured: true, theme: 'dark', bg: '#000000' },
    { slug: 'dom-drakonov', path: 'cases/dom-drakonov/', title: 'Дом Драконов', field: 'Танцевальная студия', city: 'Магнитогорск' },
    { slug: 'allgoritm', path: 'cases/allgoritm/', title: 'Allgoritm', field: 'Танцы и акробатика', city: 'Северодвинск' },
    { slug: 'potancuem', path: 'cases/potancuem/', title: 'Потанцуем!', field: 'Студия движения', city: 'Чебоксары' },
    { slug: 'dvizhenie-v-kaif', path: 'cases/dvizhenie-v-kaif/', title: 'Оздоровительный фитнес', field: 'Персональный тренер', city: 'Вологда' },
    { slug: 'la-zona', path: 'cases/la-zona/', title: 'La Zona', field: 'Студия танцев', city: 'Курск' },
    { slug: 'pereezd-site', path: 'cases/pereezd-site/', title: 'Переезд', field: 'Грузоперевозки', city: 'Сосновый Бор' }
  ]
};
