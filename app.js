'use strict';
(() => {
  const $ = id => document.getElementById(id);
  if (typeof KM_DATA === 'undefined') {
    $('status').textContent = 'Не удалось загрузить справочник. Обновите страницу или проверьте наличие файла data.js.';
    $('calculate').disabled = true;
    return;
  }
  const data = KM_DATA;
  const normalize = value => String(value).trim().toLocaleLowerCase('ru-RU').replace(/ё/g, 'е').replace(/\s+/g, ' ');
  const cityLabel = city => `${city.name}${city.region ? ' · ' + city.region : ''}`;
  const option = (value, label) => new Option(label, value);
  let revision = 0;
  let active = null;
  let cooldownUntil = 0;
  let cooldownTimer;
  const validPoint = point => point && Number.isFinite(point.lat) && Number.isFinite(point.lon) && Math.abs(point.lat) <= 90 && Math.abs(point.lon) <= 180;
  for (const origin of data.origins) $('origin').add(option(origin.id, `${origin.name} — ${origin.address}`));
  const initial = data.pilots.find(p => data.origins.some(o => o.id === p.origin && /рязан/i.test(o.name)) && data.cities.some(c => c.id === p.city && /вышний волоч/i.test(c.name))) || data.pilots[0];
  if (initial) $('origin').value = initial.origin;
  function renderCities(selected) {
    const query = normalize($('search').value);
    const matches = data.cities.filter(city => normalize(cityLabel(city)).includes(query));
    $('city').replaceChildren(...matches.map(city => option(city.id, cityLabel(city))));
    const exact = matches.filter(city => normalize(city.name) === query || normalize(cityLabel(city)) === query);
    if (matches.length === 1) $('city').value = matches[0].id;
    else if (query && exact.length === 1) $('city').value = exact[0].id;
    else if (query && exact.length > 1) $('city').selectedIndex = -1;
    else if (matches.some(city => city.id === selected)) $('city').value = selected;
    else $('city').selectedIndex = -1;
    $('search-info').textContent = matches.length ? `Найдено: ${matches.length}. Выберите город и регион в списке ниже.` : 'Город не найден. Измените поиск или задайте свои координаты.';
  }
  function customPoint(kind) {
    if (!$(`custom-${kind}`).checked) return null;
    const read = suffix => {
      const raw = $(`${kind}-${suffix}`).value.trim().replace(',', '.');
      return /^[-+]?\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN;
    };
    return { id: `custom-${kind}`, name: kind === 'origin' ? 'Своя точка отправления' : 'Своя точка назначения', lat: read('lat'), lon: read('lon') };
  }
  function selection() {
    const origin = customPoint('origin') || data.origins.find(o => o.id === $('origin').value);
    const city = customPoint('city') || data.cities.find(c => c.id === $('city').value);
    const pilot = !($('custom-origin').checked || $('custom-city').checked) && origin && city && data.pilots.find(p => p.origin === origin.id && p.city === city.id);
    return { origin, city, pilot };
  }
  function mapUrl(origin, city) {
    const url = new URL('https://yandex.ru/maps/');
    if (validPoint(origin) && validPoint(city)) url.searchParams.set('rtext', `${origin.lat},${origin.lon}~${city.lat},${city.lon}`);
    else url.searchParams.set('rtext', `${origin.address || origin.name}~${cityLabel(city)}`);
    url.searchParams.set('rtt', 'auto');
    return url.href;
  }
  function showDistance(km) {
    $('km').textContent = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(km);
    $('unit').hidden = false;
  }
  function note(text) {
    if (!text) return;
    const p = document.createElement('p');
    p.textContent = text;
    $('notes').append(p);
  }
  function refresh() {
    revision++;
    active?.abort();
    active = null;
    $('result').setAttribute('aria-busy', 'false');
    $('calculate').disabled = Date.now() < cooldownUntil;
    $('calculate').firstChild.textContent = 'Рассчитать километраж ';
    const { origin, city, pilot } = selection();
    $('origin').disabled = $('custom-origin').checked;
    $('city').disabled = $('custom-city').checked;
    $('search').disabled = $('custom-city').checked;
    for (const kind of ['origin', 'city']) for (const axis of ['lat', 'lon']) $(`${kind}-${axis}`).disabled = !$(`custom-${kind}`).checked;
    $('origin-info').textContent = origin?.address || (origin ? `Координаты: ${origin.lat}, ${origin.lon}` : 'Выберите склад.');
    $('city-info').textContent = city ? (city.region || 'Свои координаты') : 'Выберите город в списке. Совпадение названий не заменяет выбор региона.';
    $('km').textContent = '—';
    $('unit').hidden = true;
    $('notes').replaceChildren();
    $('route-name').textContent = `${origin?.name || 'Откуда'} → ${city ? cityLabel(city) : 'Куда'}`;
    $('maps').hidden = !origin || !city || (origin?.id === 'custom-origin' && !validPoint(origin)) || (city?.id === 'custom-city' && !validPoint(city));
    if (!$('maps').hidden) $('maps').href = mapUrl(origin, city);
    note(origin?.note);
    if (city && city.id !== 'custom-city') note('Точка назначения — центр города. Подъезд к конкретному адресу в расстояние не включён.');
    if (pilot) {
      showDistance(pilot.km);
      $('status').textContent = 'Сохранённый проверенный маршрут. Доступен без обращения к сервису.';
      note(pilot.note);
    } else if (!origin || !city) $('status').textContent = 'Выберите обе точки направления.';
    else if (!validPoint(origin) || !validPoint(city)) $('status').textContent = 'Координаты одной из точек неизвестны или некорректны. Укажите свои координаты, чтобы рассчитать именно это направление.';
    else $('status').textContent = Date.now() < cooldownUntil ? 'Сервис ограничил частоту запросов. Повторите расчёт через минуту.' : 'Направление выбрано. Нажмите «Рассчитать километраж».';
  }
  $('search').addEventListener('input', () => { renderCities($('city').value); refresh(); });
  for (const id of ['origin', 'city', 'custom-origin', 'custom-city']) $(id).addEventListener('change', refresh);
  for (const id of ['origin-lat', 'origin-lon', 'city-lat', 'city-lon']) $(id).addEventListener('input', refresh);
  $('route-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (active || Date.now() < cooldownUntil) return;
    const { origin, city, pilot } = selection();
    if (pilot || !validPoint(origin) || !validPoint(city)) { refresh(); return; }
    const requestRevision = revision;
    const controller = new AbortController();
    active = controller;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 25000);
    $('calculate').disabled = true;
    $('calculate').firstChild.textContent = 'Строим грузовой маршрут… ';
    $('result').setAttribute('aria-busy', 'true');
    $('km').textContent = '—';
    $('unit').hidden = true;
    $('status').textContent = 'Сервис ищет путь для грузовика. Это может занять до 25 секунд.';
    try {
      const response = await fetch('https://valhalla1.openstreetmap.de/route', {
        method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'X-Client-Id': 'demonewgenij-maker.github.io/km' },
        body: JSON.stringify({ locations: [{ lat: origin.lat, lon: origin.lon }, { lat: city.lat, lon: city.lon }], costing: 'truck', costing_options: { truck: { shortest: true, weight: 38, length: 16.5, width: 2.55, height: 4, axle_load: 10, use_ferry: 0 } }, units: 'kilometers', language: 'ru-RU', directions_type: 'none' })
      });
      if (revision !== requestRevision) return;
      if (response.status === 429) {
        cooldownUntil = Date.now() + 60000;
        clearTimeout(cooldownTimer);
        cooldownTimer = setTimeout(refresh, 60050);
        throw new Error('Сервис ограничил частоту запросов (429). Повторный расчёт будет доступен через минуту.');
      }
      const body = await response.json();
      if (revision !== requestRevision) return;
      if (body.error_code === 154 || /exceed.*(distance|limit)|distance.*exceed/i.test(body.error || '')) throw new Error('Направление превышает лимит длины маршрута публичного сервиса. Откройте это же направление на картах. Километраж не рассчитан.');
      if (body.error_code === 170 || body.error_code === 171 || body.error_code === 442 || /no (path|route)|disconnected/i.test(body.error || '')) throw new Error('Сервис не нашёл доступную дорогу между этими точками для заданного грузовика. Проверьте точки и направление на картах.');
      if (!response.ok || body.error) throw new Error(`Сервис не смог рассчитать маршрут${body.error_code ? ' (код ' + body.error_code + ')' : ''}. Попробуйте позже или откройте это направление на картах.`);
      if (body.trip?.summary?.has_ferry === true || body.trip?.legs?.some(leg => leg.summary?.has_ferry === true)) throw new Error('Сервис включил паром в маршрут. Такой результат не подходит для выбранного грузовика. Километраж не подтверждён.');
      const ferryFree = body.trip?.summary?.has_ferry === false || (Array.isArray(body.trip?.legs) && body.trip.legs.length > 0 && body.trip.legs.every(leg => leg.summary?.has_ferry === false));
      if (!ferryFree) throw new Error('Сервис не подтвердил отсутствие паромов на всём маршруте. Километраж не показан. Откройте направление на картах.');
      if (body.warnings?.length || body.trip?.warnings?.length) throw new Error('Сервис вернул предупреждение о параметрах расчёта. Соблюдение всех ограничений не подтверждено. Километраж не показан. Откройте направление на картах.');
      const km = body.trip?.summary?.length;
      if (body.trip?.status !== 0 || body.trip?.units !== 'kilometers' || !Number.isFinite(km) || km < 0) throw new Error('Сервис вернул неполный результат. Километраж не подтверждён. Попробуйте позже.');
      showDistance(km);
      $('status').textContent = 'Рассчитано Valhalla по дорожной сети OpenStreetMap. Кратчайший доступный путь для указанного грузовика.';
    } catch (error) {
      if (revision !== requestRevision) return;
      $('status').textContent = timedOut ? 'Сервис не ответил за 25 секунд. Попробуйте ещё раз или откройте это направление на картах.' : error.name === 'TypeError' ? 'Нет связи с сервисом маршрутов. Проверьте интернет или попробуйте позже. Сохранённые направления и выбор точек доступны.' : error.message;
    } finally {
      clearTimeout(timer);
      if (revision === requestRevision) {
        active = null;
        $('calculate').disabled = Date.now() < cooldownUntil;
        $('calculate').firstChild.textContent = 'Рассчитать километраж ';
        $('result').setAttribute('aria-busy', 'false');
      }
    }
  });
  renderCities(initial?.city);
  refresh();
})();
