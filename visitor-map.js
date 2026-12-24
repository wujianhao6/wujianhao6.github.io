// Visitor Map for wujianhao6.github.io. All coordinates are continent-level anchors.
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const root = document.documentElement;
  const globe = byId('globe');
  const ctx = globe.getContext('2d');
  const spin = byId('spin');
  const tooltip = byId('globe-tip');
  const count = byId('visit-count');
  const list = byId('visit-list');
  const regions = [
    {key:'asia', en:'Asia', zh:'亚洲', lat:35, lon:104},
    {key:'africa', en:'Africa', zh:'非洲', lat:6, lon:21},
    {key:'europe', en:'Europe', zh:'欧洲', lat:51, lon:14},
    {key:'north_america', en:'North America', zh:'北美洲', lat:41, lon:-100},
    {key:'south_america', en:'South America', zh:'南美洲', lat:-13, lon:-55},
    {key:'oceania', en:'Oceania', zh:'大洋洲', lat:-25, lon:135},
    {key:'other', en:'Unknown', zh:'未知'}
  ];
  const localize = (en, zh) => root.lang === 'zh-CN' ? zh : en;
  const number = n => n.toLocaleString(root.lang);
  const storage = {
    get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }
  };

  // Resolve the timezone locally. Do not send city names, timezone strings or user IDs.
  function continent(zone) {
    const [area, city] = zone.split('/');
    if (area === 'America') {
      const south = 'Argentina Buenos_Aires Catamarca Cordoba Jujuy Mendoza Rosario La_Paz Noronha Belem Fortaleza Recife Araguaina Maceio Bahia Sao_Paulo Campo_Grande Cuiaba Santarem Porto_Velho Boa_Vista Manaus Eirunepe Rio_Branco Santiago Punta_Arenas Coyhaique Bogota Guayaquil Cayenne Guyana Lima Asuncion Paramaribo Montevideo Caracas';
      return south.split(' ').includes(city) ? 'south_america' : 'north_america';
    }
    if (area === 'Indian') return /^(Maldives|Chagos|Cocos|Christmas)$/.test(city) ? 'asia' : 'africa';
    if (area === 'Atlantic') {
      if (/^(Canary|Cape_Verde|St_Helena|Madeira)$/.test(city)) return 'africa';
      if (city === 'Bermuda') return 'north_america';
      if (city === 'Stanley') return 'south_america';
      return 'europe';
    }
    if (zone === 'Pacific/Galapagos' || zone === 'Pacific/Easter') return 'south_america';
    if (area === 'Pacific' || area === 'Australia') return 'oceania';
    if (area === 'Asia' || area === 'Europe' || area === 'Africa') return area.toLowerCase();
    return 'other';
  }
  const host = location.hostname === 'wujianhao6.github.io';
  const optedOut = navigator.doNotTrack === '1' || navigator.globalPrivacyControl;
  const api = 'https://countapi.mileshilliard.com/api/v1/';
  const interval = 30 * 60 * 1000;
  async function counter(action, key) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8500);
    try {
      const name = 'wujianhao6_github_io_' + key;
      const response = await fetch(api + action + '/' + name, {
        credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store', signal:controller.signal
      });
      if (!response.ok) throw Error('Counter unavailable');
      const json = await response.json();
      const value = Number(json.value);
      if (json.key !== name || !Number.isSafeInteger(value) || value < 0) throw Error('Invalid count');
      return value;
    } finally { clearTimeout(timer); }
  }
  let visit;
  function registerVisit() {
    if (!host || optedOut || visit || document.hidden) return;
    const last = storage.get('jw-map-last');
    if (last && Date.now() - last >= 0 && Date.now() - last < interval) return;
    const key = continent(Intl.DateTimeFormat().resolvedOptions().timeZone || '');
    const now = Date.now();
    storage.set('jw-map-last', now);
    visit = {key, now, result:counter('hit', key).catch(() => {
      if (storage.get('jw-map-last') === now) storage.set('jw-map-last', null);
      return null;
    })};
  }

  let status = 'loading';
  let lastRead = 0;
  function applyCounts(values, state) {
    regions.forEach((r, i) => { r.visits = values[i]; });
    status = state;
    updateText();
    draw();
  }
  async function loadStats() {
    // Only read all continents when the map is near the viewport.
    if (lastRead && Date.now() - lastRead < 60000) return;
    lastRead = Date.now();
    const cached = storage.get('jw-map-data-v1');
    if (cached && Array.isArray(cached.values) && cached.values.length === regions.length &&
        cached.values.every(v => Number.isSafeInteger(v) && v >= 0)) {
      applyCounts(cached.values, 'saved');
      if (cached.time >= (visit?.now || 0) && Date.now() - cached.time < 60000) {
        applyCounts(cached.values, 'ready');
        return;
      }
    }
    try {
      const values = await Promise.all(regions.map(async r => {
        if (visit?.key === r.key && Date.now() - visit.now < 60000) {
          const value = await visit.result;
          if (value !== null) return value;
        }
        return counter('get', r.key);
      }));
      storage.set('jw-map-data-v1', {values, time:Date.now()});
      applyCounts(values, 'ready');
    } catch {
      if (status !== 'saved') status = 'unavailable';
      updateText();
    }
  }

  const rad = Math.PI / 180;
  const size = 340, mid = size / 2, radius = 142;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let auto = !motion.matches, visible = false, hover = false;
  let longitude = 103, latitude = 24, drag, focus, frame, previous = 0;
  const vector = (lat, lon) => {
    const c = Math.cos(lat * rad);
    return [c * Math.sin(lon * rad), Math.sin(lat * rad), c * Math.cos(lon * rad)];
  };
  const dots = [];
  // Natural Earth, public domain, ne_110m_land. Each row encodes a latitude,
  // number of evenly spaced samples and the [start, end) land intervals.
  const land = [
    [-89.366,3,0,3],
    [-88.099,9,0,9],
    [-86.831,16,0,16],
    [-85.563,22,0,22],
    [-84.296,28,0,1,2,27],
    [-83.028,34,3,11,12,33],
    [-81.761,41,3,13,16,39],
    [-80.493,47,4,14,15,18,20,44],
    [-79.225,53,4,15,19,20,21,50],
    [-77.958,59,4,17,24,56],
    [-76.69,65,6,19,27,62],
    [-75.423,71,7,23,32,68],
    [-74.155,78,13,14,17,26,36,75],
    [-72.887,84,18,19,26,28,39,82],
    [-71.62,90,26,30,42,62,63,88],
    [-70.352,95,29,31,49,50,52,53,55,65,67,90],
    [-69.085,101,31,33,62,70,72,94],
    [-67.817,107,33,34,67,73,78,97],
    [-66.549,113,72,74,88,90,91,93,97,99],
    [-65.282,119,38,39],
    [-64.014,124,41,42],
    [-55.141,162,49,52],
    [-53.873,167,49,50,51,52],
    [-52.606,172,51,53],
    [-51.338,177,52,55],
    [-50.07,182,53,56],
    [-48.803,187,54,59],
    [-47.535,192,56,61],
    [-46.268,196,57,61,189,191],
    [-45.0,201,59,64,194,196],
    [-43.732,205,61,65,199,201],
    [-42.465,210,63,68,190,191,205,206],
    [-41.197,214,63,68,193,195,209,212],
    [-39.93,218,64,71,215,216],
    [-38.662,222,66,75,199,200,201,202,219,221],
    [-37.394,226,67,77,201,207],
    [-36.127,229,68,78,203,210,225,226],
    [-34.859,233,70,79,192,193,204,214,228,229],
    [-33.592,237,71,83,131,136,194,200,207,218],
    [-32.324,240,72,85,132,139,197,204,209,222],
    [-31.056,243,73,87,134,142,199,225],
    [-29.789,246,74,89,135,144,202,228],
    [-28.521,250,75,91,136,147,205,232],
    [-27.254,252,76,92,137,149,206,233],
    [-25.986,255,77,93,138,151,208,236],
    [-24.718,258,78,95,139,154,160,163,210,238],
    [-23.451,261,79,98,141,156,162,165,213,240],
    [-22.183,263,80,101,142,157,163,167,215,241,253,254],
    [-20.915,265,81,102,142,158,165,168,218,242],
    [-19.648,267,81,104,143,159,166,170,223,243],
    [-18.38,270,82,105,144,162,168,172,227,245],
    [-17.113,271,81,106,144,164,169,173,229,240,242,245],
    [-15.845,273,80,107,145,167,171,174,231,240,244,247],
    [-14.577,275,79,108,147,169,174,176,233,235,236,241,246,248],
    [-13.31,276,79,108,148,169,175,176,238,242,247,248],
    [-12.042,278,79,110,150,170,241,243,244,245,249,250],
    [-10.775,279,79,111,150,171],
    [-9.507,280,79,112,150,171,236,237,254,256,264,266],
    [-8.239,281,79,113,151,171,227,231,232,233,248,249,250,252,255,256],
    [-6.972,282,78,114,151,172,224,229,250,256],
    [-5.704,283,78,114,151,172,224,225,250,257,258,261],
    [-4.437,283,78,112,150,173,222,225,237,238,248,256],
    [-3.169,284,79,111,150,174,222,226,230,234,236,239,243,245,247,254],
    [-1.901,284,78,107,149,175,222,225,229,234,236,238,246,248,250,252],
    [-0.634,284,78,104,149,175,221,224,228,235,236,237,246,247],
    [0.634,284,79,102,149,176,220,223,228,235,237,240],
    [1.901,284,80,102,150,178,220,222,223,224,228,229,230,235],
    [3.169,284,81,102,150,179,219,221,222,224,231,235],
    [4.437,283,81,101,135,136,146,147,148,179,217,219,221,223,231,235],
    [5.704,283,81,99,134,142,145,180,220,222,232,235],
    [6.972,282,80,95,132,180,204,205,219,220,238,239],
    [8.239,281,76,78,79,94,130,180,203,204,218,219,236,239],
    [9.507,280,74,76,78,79,81,84,85,93,129,179,199,201,202,203,222,223,235,236],
    [10.775,279,73,75,81,87,128,173,175,179,198,201,216,217,220,223,234,236],
    [12.042,278,72,74,83,84,126,172,197,201,215,216,218,223,235,236],
    [13.31,276,70,74,125,170,171,173,195,200,213,222,230,231,232,233],
    [14.577,275,67,74,124,169,170,175,194,199,212,221,229,230],
    [15.845,273,63,64,65,69,71,72,124,166,169,176,192,197,208,209,211,219,227,229],
    [17.113,271,60,69,123,165,167,177,191,197,207,216,226,228],
    [18.38,270,57,64,65,69,76,77,79,82,83,84,85,86,123,163,166,177,190,198,206,215],
    [19.648,267,18,19,55,62,66,69,79,81,121,161,164,176,188,197,203,212,214,216],
    [20.915,265,55,61,66,69,75,77,120,160,162,176,184,185,186,197,200,211,213,214],
    [22.183,263,54,60,70,71,72,75,119,158,160,175,182,198,199,214],
    [23.451,261,53,60,119,156,158,173,180,215,218,219],
    [24.718,258,49,50,52,59,118,154,156,166,168,170,177,214],
    [25.986,255,48,49,50,59,70,71,117,152,153,163,168,212],
    [27.254,252,46,47,49,58,68,70,117,149,151,161,163,210],
    [28.521,250,47,58,68,69,117,159,160,210],
    [29.789,246,44,45,46,62,66,68,116,156,157,206],
    [31.056,243,43,44,45,67,115,133,135,204],
    [32.324,240,42,66,114,130,134,135,143,201,207,208],
    [33.592,237,41,67,113,126,142,198,204,205,206,207],
    [34.859,233,38,67,112,123,137,138,140,194,198,199,202,207],
    [36.127,229,37,66,115,121,137,191,195,197,201,204],
    [37.394,226,36,65,107,112,121,123,126,128,130,144,147,190,192,194,200,201],
    [38.662,222,35,65,105,111,124,125,127,141,144,184,188,190,197,198],
    [39.93,218,34,64,104,109,114,115,118,119,121,123,125,139,141,181,183,186,194,195],
    [41.197,214,33,64,102,108,115,117,119,125,126,129,131,136,139,184,190,191],
    [42.465,210,32,64,100,107,110,113,116,121,129,133,136,181,187,189],
    [43.732,205,32,63,102,107,108,110,111,119,125,130,132,180,183,185],
    [45.0,201,31,63,64,66,100,107,109,117,119,120,121,127,129,177],
    [46.268,196,30,64,97,115,116,117,119,125,127,173],
    [47.535,192,31,61,66,68,94,170],
    [48.803,187,28,29,30,60,63,66,91,92,93,166,167,168],
    [50.07,182,26,57,92,162,163,164],
    [51.338,177,26,60,87,89,90,159],
    [52.606,172,25,47,48,59,82,83,84,87,88,154,161,162],
    [53.873,167,23,45,47,57,79,81,82,83,87,147,148,149,156,158],
    [55.141,162,7,8,22,44,46,54,79,80,86,87,90,142,151,154],
    [56.408,157,9,10,21,40,45,52,76,77,82,83,84,86,88,139,146,150],
    [57.676,152,9,10,11,12,19,37,43,50,81,83,85,135,142,145],
    [58.944,147,7,11,17,35,42,45,47,48,76,77,78,81,83,131,135,136,139,140],
    [60.211,141,5,12,14,33,40,43,53,54,73,78,79,80,82,131,134,136],
    [61.479,136,5,33,39,41,49,52,70,74,76,127,128,129,130,133],
    [62.746,130,5,32,40,42,47,50,67,71,73,130],
    [64.014,124,7,31,32,34,37,40,44,48,54,56,65,69,70,123],
    [65.282,119,1,2,4,32,34,37,38,39,42,46,52,55,63,67,68,71,73,119],
    [66.549,113,0,3,6,30,33,37,40,46,61,67,68,69,70,113],
    [67.817,107,0,1,4,19,21,23,24,27,28,29,32,34,38,44,58,66,68,75,76,107],
    [69.085,101,4,17,18,20,21,22,23,28,29,32,36,43,55,61,68,69,70,101],
    [70.352,95,5,8,18,21,22,23,24,29,33,41,54,56,65,90],
    [71.62,90,14,19,20,26,31,39,58,59,62,77,80,83],
    [72.887,84,13,14,18,19,21,24,29,37,54,55,58,59,61,72],
    [74.155,78,12,14,27,34,51,52,58,63],
    [75.423,71,12,15,17,20,24,32,47,48,53,58,63,65],
    [76.69,65,15,18,20,29,44,45,51,53],
    [77.958,59,13,14,15,17,18,26,32,33],
    [79.225,53,13,15,17,24,28,29,40,42],
    [80.493,47,11,12,13,14,15,21,26,27,35,36],
    [81.761,41,10,19],
    [83.028,34,9,11,13,15]
  ];
  for (const [lat, steps, ...ranges] of land) {
    for (let i = 0; i < ranges.length; i += 2) {
      for (let j = ranges[i]; j < ranges[i+1]; j++) dots.push(vector(lat, 360*(j+0.5)/steps - 180));
    }
  }
  for (const r of regions) if (r.lat !== undefined) r.point = vector(r.lat, r.lon);

  const grid = [];
  for (let lat = -60; lat <= 60; lat += 30) {
    grid.push(Array.from({length:181}, (_, i) => vector(lat, i*2)));
  }
  for (let lon = 0; lon < 360; lon += 30) {
    grid.push(Array.from({length:91}, (_, i) => vector(i*2-90, lon)));
  }
  function circle(x, y, r, fill) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2*Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function draw() {
    if (!ctx) return;
    const dark = root.dataset.theme === 'dark';
    const cosA = Math.cos(longitude * rad), sinA = Math.sin(longitude * rad);
    const cosB = Math.cos(latitude * rad), sinB = Math.sin(latitude * rad);
    let x, y, z;
    function project(p) {
      const front = cosA*p[2] + sinA*p[0];
      z = cosB*front + sinB*p[1];
      x = mid + radius*(cosA*p[0] - sinA*p[2]);
      y = mid - radius*(cosB*p[1] - sinB*front);
    }
    ctx.setTransform(globe.width / size, 0, 0, globe.height / size, 0, 0);
    ctx.clearRect(0, 0, size, size);
    const glow = ctx.createRadialGradient(mid, mid, radius-3, mid, mid, mid);
    glow.addColorStop(0, dark ? '#9877ff46' : '#866ad838');
    glow.addColorStop(1, '#977cdf00');
    circle(mid, mid, mid, glow);
    const ocean = ctx.createRadialGradient(124, 97, 6, mid, mid, radius);
    ocean.addColorStop(0, dark ? '#423c63' : '#fefeff');
    ocean.addColorStop(.74, dark ? '#282944' : '#e8ebfc');
    ocean.addColorStop(.96, dark ? '#1e1c35' : '#d3d2f3');
    ocean.addColorStop(1, dark ? '#4d4070' : '#e4e1fc');
    circle(mid, mid, radius, ocean);
    ctx.lineWidth = .75;
    ctx.strokeStyle = dark ? '#d4caff44' : '#8c78c341';
    ctx.stroke();

    ctx.beginPath();
    for (const line of grid) {
      let pen = false;
      for (const p of line) {
        project(p);
        if (z > 0) {
          if (pen) ctx.lineTo(x,y);
          else ctx.moveTo(x,y);
        }
        pen = z > 0;
      }
    }
    ctx.lineWidth = .55;
    ctx.strokeStyle = dark ? '#d2ceff26' : '#8370be30';
    ctx.stroke();

    const landColor = ctx.createLinearGradient(68, 60, 246, 265);
    landColor.addColorStop(0, dark ? '#b1c1ff' : '#7368bd');
    landColor.addColorStop(.65, dark ? '#d0b5ff' : '#8c65ba');
    landColor.addColorStop(1, dark ? '#9989eb' : '#675ba9');
    ctx.beginPath();
    for (const p of dots) {
      project(p);
      if (z <= 0) continue;
      const r = .31 + .89*z;
      ctx.moveTo(x+r, y);
      ctx.arc(x, y, r, 0, 2*Math.PI);
    }
    ctx.fillStyle = landColor;
    ctx.fill();

    for (const r of regions) {
      r.screen = null;
      if (!r.visits || !r.point) continue;
      project(r.point);
      if (z <= .04) continue;
      r.screen = {x,y};
      const dot = Math.min(6, 3.8 + Math.log10(r.visits)*.65);
      circle(x, y, dot+6, dark ? '#fba69944' : '#e45a7144');
      circle(x, y, dot+1.7, '#fff');
      circle(x, y, dot, dark ? '#fd947d' : '#d84565');
    }
    tooltip.hidden = !focus?.screen;
    if (!tooltip.hidden) {
      tooltip.textContent = localize(focus.en, focus.zh) + ' · ' + number(focus.visits);
      tooltip.style.left = Math.min(73, Math.max(27, focus.screen.x*100/size)) + '%';
      tooltip.style.top = (focus.screen.y-13)*100/size + '%';
    }
  }

  function updateText() {
    globe.setAttribute('aria-label', localize('Visitor globe. Use arrow keys to rotate.', '访客地球，使用方向键旋转'));
    spin.setAttribute('aria-label', localize('Auto-rotate globe', '自动旋转地球'));
    spin.title = auto ? localize('Pause', '暂停旋转') : localize('Rotate', '自动旋转');
    spin.setAttribute('aria-pressed', String(auto));
    if (status === 'loading') {
      count.textContent = localize('Visits by continent', '各洲访问量');
      return;
    }
    if (status === 'unavailable') {
      count.textContent = localize('Visit counts unavailable', '访问统计暂不可用');
      return;
    }
    const rows = regions.filter(r => r.visits > 0).sort((a,b) => b.visits - a.visits);
    const total = rows.reduce((sum, r) => sum+r.visits, 0);
    const n = rows.filter(r => r.point).length;
    const label = number(total) + (total === 1 ? ' visit' : ' visits');
    const places = n + (n === 1 ? ' continent' : ' continents');
    count.textContent = localize(label + ' · ' + places, number(total) + ' 次访问 · ' + n + ' 个大洲')
      + (status === 'saved' ? localize(' (cached)', '（缓存）') : '');
    list.replaceChildren();
    for (const r of rows) {
      const li = document.createElement('li');
      const row = document.createElement(r.point ? 'button' : 'div');
      const name = document.createElement('span'), value = document.createElement('span');
      name.textContent = localize(r.en, r.zh);
      value.textContent = number(r.visits);
      row.append(name, value);
      if (r.point) {
        row.type = 'button';
        row.addEventListener('click', () => {
          stop();
          longitude = r.lon;
          latitude = r.lat;
          focus = r;
          draw();
        });
      } else row.className = 'unmapped';
      li.append(row);
      list.append(li);
    }
  }
  function animate(now) {
    frame = null;
    if (!visible || document.hidden || !auto || drag || hover) return;
    if (!previous || now - previous >= 1000/30 - 1) {
      if (previous) longitude += Math.min(80, now - previous)*.003;
      previous = now;
      draw();
    }
    frame = requestAnimationFrame(animate);
  }
  function resume() {
    previous = 0;
    if (!frame && auto && visible && !document.hidden) frame = requestAnimationFrame(animate);
  }
  function stop() {
    if (!auto) return;
    auto = false;
    spin.title = localize('Rotate', '自动旋转');
    spin.setAttribute('aria-pressed','false');
  }
  spin.addEventListener('click', () => {
    if (auto) return stop();
    auto = true;
    focus = null;
    spin.setAttribute('aria-pressed','true');
    spin.title = localize('Pause', '暂停旋转');
    resume();
  });
  motion.addEventListener?.('change', () => { if (motion.matches) stop(); });
  function move(lon, lat) {
    stop();
    focus = null;
    longitude = lon;
    latitude = Math.max(-80, Math.min(80,lat));
    draw();
  }
  function marker(event) {
    const rect = globe.getBoundingClientRect();
    const x = (event.clientX - rect.left)*size/rect.width;
    const y = (event.clientY - rect.top)*size/rect.height;
    return regions.find(r => r.screen && Math.hypot(r.screen.x-x,r.screen.y-y) <= 15);
  }
  globe.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    drag = {id:event.pointerId, x:event.clientX, y:event.clientY, longitude, latitude, moved:false};
    globe.setPointerCapture(event.pointerId);
  });
  globe.addEventListener('pointermove', event => {
    if (drag?.id === event.pointerId) {
      const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
      if (!drag.moved && Math.hypot(dx,dy) < 4) return;
      drag.moved = true;
      const scale = 145/globe.clientWidth;
      move(drag.longitude - dx*scale, drag.latitude + dy*scale);
    } else if (event.pointerType === 'mouse') {
      const hit = marker(event);
      hover = !!hit;
      if (focus !== hit) {
        focus = hit;
        draw();
        if (!hover) resume();
      }
    }
  });
  function release(event) {
    if (event.pointerId !== drag?.id) return;
    if (!drag.moved && event.type === 'pointerup') {
      focus = marker(event);
      if (focus) stop();
      draw();
    }
    drag = null;
    hover = false;
    resume();
  }
  globe.addEventListener('pointerup', release);
  globe.addEventListener('pointercancel', release);
  globe.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'mouse') return;
    hover = false;
    focus = null;
    draw();
    resume();
  });
  globe.addEventListener('keydown', event => {
    const offsets = {ArrowLeft:[-15,0], ArrowRight:[15,0], ArrowUp:[0,12], ArrowDown:[0,-12]};
    if (!Object.hasOwn(offsets,event.key)) return;
    event.preventDefault();
    const [x,y] = offsets[event.key];
    move(longitude + x, latitude + y);
  });
  new MutationObserver(() => { updateText(); draw(); })
    .observe(root, {attributes:true, attributeFilter:['lang','data-theme']});
  function show(active) {
    visible = active;
    if (visible && !document.hidden) {
      draw();
      loadStats();
      resume();
    }
  }
  document.addEventListener('visibilitychange', () => {
    registerVisit();
    if (visible) show(true);
  });
  registerVisit();
  updateText();
  byId('visitor-card').hidden = false;
  if (!ctx) {
    globe.parentElement.hidden = spin.hidden = byId('globe-help').hidden = true;
    auto = false;
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => show(entries[0].isIntersecting), {rootMargin:'160px'})
      .observe(byId('visitor-card'));
  } else show(true);
})();
