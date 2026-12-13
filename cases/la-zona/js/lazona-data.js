'use strict';

const LAZONA = (() => {
  const days = [
    { id: 'mon', short: 'Пн', name: 'Понедельник' },
    { id: 'tue', short: 'Вт', name: 'Вторник' },
    { id: 'wed', short: 'Ср', name: 'Среда' },
    { id: 'thu', short: 'Чт', name: 'Четверг' },
    { id: 'fri', short: 'Пт', name: 'Пятница' },
  ];
  const styles = [
    { id: 'girly', name: 'Girly Choreo', coach: 'Аня' },
    { id: 'girly-hiphop', name: 'Girly Hip-Hop', coach: 'Дима' },
    { id: 'jazz', name: 'Jazz Funk', coach: 'Жига' },
    { id: 'femme', name: 'Femme Choreo', coach: 'Ариша' },
    { id: 'choreo', name: 'Choreo', coach: 'Диденочка' },
    { id: 'hiphop', name: 'Hip-Hop', coach: 'Маша' },
    { id: 'heels', name: 'High Heels', level: 'общий уровень', coach: 'Аня' },
  ];
  const slots = [
    ['mon', '18:00', 'girly'],
    ['mon', '19:00', 'femme'],
    ['mon', '20:00', 'hiphop'],
    ['tue', '18:00', 'girly-hiphop'],
    ['tue', '19:00', 'choreo'],
    ['tue', '20:00', 'heels'],
    ['wed', '18:00', 'jazz'],
    ['wed', '19:00', 'femme'],
    ['wed', '20:00', 'heels'],
    ['thu', '18:00', 'girly'],
    ['thu', '19:00', 'choreo'],
    ['thu', '20:00', 'hiphop'],
    ['fri', '18:00', 'girly-hiphop'],
    ['fri', '19:00', 'jazz'],
  ].map(([dayId, time, styleId]) => ({
    id: dayId + '-' + time.replace(':', ''),
    day: days.find(day => day.id === dayId),
    style: styles.find(style => style.id === styleId),
    time,
  }));
  const passGroups = [
    { id: 'single', name: 'Разовое занятие' },
    { id: 'regular', name: 'Абонементы' },
    { id: 'all', name: 'На все направления' },
  ];
  const passes = [
    { id: 'single', group: 'single', lessons: 1, price: 500 },
    { id: 'regular-4', group: 'regular', lessons: 4, price: 1800 },
    { id: 'regular-8', group: 'regular', lessons: 8, price: 2700 },
    { id: 'all-4', group: 'all', lessons: 4, price: 2300, qualifier: 'разные направления' },
    { id: 'all-8', group: 'all', lessons: 8, price: 3800, qualifier: 'на все направления' },
    { id: 'all-12', group: 'all', lessons: 12, price: 4500, qualifier: 'на все направления' },
    { id: 'all-16', group: 'all', lessons: 16, price: 5500, qualifier: 'на все направления' },
  ];
  function lessonLabel(count) {
    return count === 1 ? 'занятие' : count <= 4 ? 'занятия' : 'занятий';
  }
  function passLabel(pass) {
    if (pass.lessons === 1) return 'Разовое занятие';
    return pass.lessons + ' ' + lessonLabel(pass.lessons) + (pass.qualifier ? ' (' + pass.qualifier + ')' : '');
  }
  function styleLabel(style) {
    return style.name + (style.level ? ' (' + style.level + ')' : '');
  }
  return { days, styles, slots, passGroups, passes, lessonLabel, passLabel, styleLabel };
})();
