/*
  Настройки сайта Rebis. Контакты и список работ меняются только здесь.
*/
window.PENUMBRA = {
  // Скорость. fpsCap — потолок частоты тяжёлых сцен (на экранах 120 Гц они рисуются через кадр);
  // idleFps — частота, когда страница стоит, а сцена только «дышит»; autoQuality — снижать разрешение
  // сцен, если машина не успевает (и возвращать, когда успевает); dynamicResolution — во время прокрутки
  // затмение считается в уменьшенном буфере, в покое — в полном. Для сравнения скриншотов: ?quality=1.
  // caseShots — пока страница листается, в окне кейса едет лёгкий снимок сайта, а живой сайт стоит.
  perf: { fpsCap: 60, idleFps: 30, autoQuality: true, dynamicResolution: true, caseShots: true },

  // Студия: часовой пояс и часы «на связи». Пока timezone пустой, часы студии в меню и в финале не показываются
  // (мы не выдумываем время). Пример: timezone: 'Europe/Moscow', online: [10, 4] — на связи с 10:00 до 04:00.
  studio: { timezone: '', online: [10, 4] },

  // Свечение портретов в «Студии» (js/studio.js). Любой эффект можно выключить: false.
  studioGlow: {
    caustics: true,      // вместо голубой дымки — спектральные нити каустики на бумаге вокруг силуэтов
    spectralRim: true,   // тонкий радужный кант по краю силуэта
    fineFoil: true,      // мелкая голографическая мозаика на тёмной одежде и более частые блёстки
    seamSheet: true      // из шва, пока портреты расходятся, выходит лист света с пылью
  },

  // Эффекты затмения (раздел «Как мы работаем», js/eclipse.js, js/process.js). Любой можно выключить: false.
  eclipse: {
    coronaFlow: true,        // корона медленно течёт наружу
    prominences: true,       // розово-красные петли протуберанцев у края Луны
    shadowFront: true,       // тень Луны приходит слева и уходит вправо, по фронту — тёплая полоса у горизонта
    shadowBands: true,       // теневые полосы перед полной фазой (2–4 % контраста)
    starsByMagnitude: true,  // звёзды проступают по яркости
    lensGhosts: true,        // блики объектива со спектральной каймой во время вспышек
    clockStars: true,        // в полной фазе звёзды складываются в «03:00»
    hush: true,              // тишина перед 03:00: меню и текст уходят, слоган встаёт в точку
    timecode: true,          // таймкод ночи в углу сцены
    blast: true,             // 03:00: радужная ударная волна и туманность до рассвета
    tilesInBlast: true       // во взрыве летят плитки наших сайтов
  },

  // Адрес, где лежат сайты кейсов (папка cases/). Пусто — рядом с главной, как сейчас.
  // Если указать другой домен (не поддомен того же сайта!), кейсы будут работать в отдельном процессе
  // браузера и перестанут нагружать главную. Как выложить — DEPLOY.md. Пример: 'https://am03-cases.github.io/'
  casesOrigin: '',

  // Контакты. Пока href пустой, кнопка — заглушка: по нажатию пишет, что ссылка скоро появится.
  // Пример: { label: 'Telegram', href: 'https://t.me/имя' }, { label: 'Почта', href: 'mailto:адрес' }
  contacts: [
    { label: 'Telegram', href: '' },
    { label: 'Почта', href: '' }
  ],

  // Инструменты основателей (секция «Студия», js/studio-tools.js).
  // Каждый инструмент — иконка в духе macOS: скруглённый «суперэллипсом» квадрат, знак внутри.
  // Чтобы добавить технологию: положите SVG знака в img/tools/ и допишите строку в tools.
  //   label — подпись при наведении, title — полное доступное название,
  //   bg — фон иконки, градиент сверху вниз; fg — перекрасить знак в один цвет (для чёрных знаков на тёмном);
  //   inset — доля иконки, которую занимает знак (по умолчанию .58, надписям — больше),
  //   slot — где иконка стоит рядом с портретом, в межзрачковых расстояниях от точки глаз
  //          (x наружу от шва отрицательный у Сергея и положительный у Богдана; y вниз),
  //   slotM — то же на телефоне (над головой), from — откуда она выходит из-за силуэта
  //          (на телефоне — из-за макушки, можно задать fromM),
  //   depth — глубина слоя (параллакс, тень), glow — цвет отсвета на портрете.
  founders: [
    { id: 'sergey', side: 'S', name: 'Сергей',
      // характер движения: Сергей парит мягче и медленнее, Богдан — собраннее и точнее
      float: { amp: 3.6, speed: 0.42 },
      tools: [
        { id: 'claude', label: 'Claude', title: 'Claude, Anthropic', src: 'img/tools/claude.svg',
          bg: ['#fbf7f0', '#ece4d6'], inset: 0.6, slot: [-1.9, -2.15], slotM: [0.9, -2.95], from: [-0.35, -0.75], depth: 1.2, glow: '#ff9a6b' },
        { id: 'figma', label: 'Figma', title: 'Figma', src: 'img/tools/figma.svg',
          bg: ['#2f2f2f', '#0c0c0c'], inset: 0.56, slot: [-3.55, 2.05], slotM: [0, -4.15], from: [-1.25, 2.3], depth: 0.92, glow: '#a07bff' },
        { id: 'gsap', label: 'GSAP', title: 'GSAP, анимация', src: 'img/tools/gsap.svg',
          bg: ['#1f2320', '#0b0c0c'], fg: '#0ae448', inset: 0.7, slot: [-2.6, 1.1], slotM: [-1, -2.95], from: [-1, 1.25], depth: 1.06, glow: '#3ff07a' },
        { id: 'threejs', label: 'Three.js', title: 'Three.js, 3D в браузере', src: 'img/tools/threejs.svg',
          bg: ['#ffffff', '#e9ebef'], fg: '#111111', inset: 0.54, slot: [2.1, -1.6], slotM: [1.8, -4.15], from: [0.75, -0.75], depth: 0.88, glow: '#d6dbe4' },
        { id: 'tailwind', label: 'Tailwind CSS', title: 'Tailwind CSS', src: 'img/tools/tailwind.svg',
          bg: ['#1e293b', '#0b1120'], inset: 0.64, slot: [-3.5, 3.95], slotM: [2.75, -2.95], from: [-1.6, 3], depth: 1.12, glow: '#38bdf8' },
        { id: 'webgl', label: 'WebGL', title: 'WebGL, шейдеры', src: 'img/tools/webgl.svg',
          bg: ['#ffffff', '#f1ecec'], inset: 0.74, slot: [2.15, 0.55], slotM: [3.6, -4.15], from: [0.85, 0.45], depth: 0.96, glow: '#ff6b6b' }
      ] },
    { id: 'bogdan', side: 'B', name: 'Богдан',
      float: { amp: 2.4, speed: 0.6 },
      tools: [
        { id: 'openai', label: 'ChatGPT', title: 'ChatGPT, OpenAI', src: 'img/tools/openai.svg',
          bg: ['#2b2b2b', '#050505'], fg: '#ffffff', inset: 0.6, slot: [1.85, -2.2], slotM: [-0.9, -2.95], from: [0.35, -0.8], depth: 1.18, glow: '#c9e8df' },
        { id: 'cursor', label: 'Cursor', title: 'Cursor', src: 'img/tools/cursor.svg',
          bg: ['#33322d', '#121210'], fg: '#ecebe6', inset: 0.52, slot: [3.7, -1.4], slotM: [0, -4.15], from: [0.5, 0.55], depth: 0.86, glow: '#d8d4c4' },
        { id: 'go', label: 'Go', title: 'Go, язык программирования', src: 'img/tools/go.svg',
          bg: ['#3fd0ef', '#00a3cc'], fg: '#ffffff', inset: 0.72, slot: [3.55, 2.15], slotM: [1, -2.95], from: [1.1, 2.4], depth: 1.02, glow: '#5fd7f2' },
        { id: 'github', label: 'GitHub', title: 'GitHub', src: 'img/tools/github.svg',
          bg: ['#ffffff', '#eceef1'], fg: '#1f2328', inset: 0.6, slot: [-2.1, -1.7], slotM: [-1.8, -4.15], from: [-0.75, -0.75], depth: 0.94, glow: '#c8ccd2' },
        { id: 'react', label: 'React', title: 'React', src: 'img/tools/react.svg',
          bg: ['#2c313c', '#14161b'], inset: 0.62, slot: [2.35, 1.1], slotM: [-2.75, -2.95], from: [0.95, 1.15], depth: 1.1, glow: '#61dafb' },
        { id: 'vite', label: 'Vite', title: 'Vite, сборка', src: 'img/tools/vite.svg',
          bg: ['#ffffff', '#efe9fb'], inset: 0.56, slot: [3.55, 3.95], slotM: [-3.6, -4.15], from: [1.5, 3], depth: 0.9, glow: '#b58cff' }
      ] }
  ],
  // Движение логотипов: длительности в секундах, пружины, параллакс.
  toolsMotion: {
    enter: 0.86, exit: 0.6, stagger: 0.085,      // появление, уход, шаг между логотипами
    scale0: 0.48, overshoot: 1.045, rot0: 16,     // стартовый масштаб, перелёт масштаба, стартовый поворот (±градусы)
    spring: { k: 160, c: 19 },                    // пружина положения: жёсткость и затухание
    parallax: 16, magnet: 0.2, magnetRadius: 1.5, // сдвиг слоя за курсором (px × глубина), притяжение и его радиус (в размерах логотипа)
    hoverScale: 1.12,                             // увеличение под курсором
    icon: 68, iconM: 40,                          // сторона иконки: на компьютере при портрете высотой 750 px и на телефоне шириной 390 px
    phoneCount: 3,                                // сколько иконок показывать на телефоне (первые по списку)
    glow: 0.32                                     // сила отсвета на портрете (0 — выключить)
  },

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
