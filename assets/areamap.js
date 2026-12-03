/* LoKo.i 지도: 글쓰기에서 '만날 지역'을 원으로 고르고, 글 보기에서 보여 줌.
 * - assets/config.js 의 GOOGLE_MAPS_KEY 가 있으면 구글 지도, 비어 있으면 OpenStreetMap(Leaflet, 키 필요 없음).
 * - 정확한 주소가 아니라 '동네 범위'만 고르게 함(숙소·집 위치를 올리지 않게).
 */
(function () {
  'use strict';
  var cfg = window.LOKOI_CONFIG || {};
  var BUSAN = { lat: 35.1370, lng: 129.0700 };
  // 부산 16개 구·군 (서버 Code.gs 의 DISTRICTS 와 같은 키)
  var D = {
    jung: ['중구', 'Jung-gu', '中區'], seo: ['서구', 'Seo-gu', '西區'], dong: ['동구', 'Dong-gu', '東區'], yeongdo: ['영도구', 'Yeongdo', '影島區'],
    busanjin: ['부산진구 (서면)', 'Busanjin (Seomyeon)', '釜山鎮區（西面）'], dongnae: ['동래구', 'Dongnae', '東萊區'], nam: ['남구', 'Nam-gu', '南區'], buk: ['북구', 'Buk-gu', '北區'],
    haeundae: ['해운대구', 'Haeundae', '海雲台區'], saha: ['사하구', 'Saha-gu', '沙下區'], geumjeong: ['금정구', 'Geumjeong', '金井區'], gangseo: ['강서구', 'Gangseo-gu', '江西區'],
    yeonje: ['연제구', 'Yeonje-gu', '蓮堤區'], suyeong: ['수영구 (광안리)', 'Suyeong (Gwangalli)', '水營區（廣安里）'], sasang: ['사상구', 'Sasang-gu', '沙上區'], gijang: ['기장군', 'Gijang', '機張郡']
  };
  // 빨리 고르기
  var SPOTS = [
    ['haeundae_beach', '해운대', 'Haeundae Beach', '海雲台海水浴場', 35.1587, 129.1604, 1500],
    ['gwangalli', '광안리', 'Gwangalli', '廣安里', 35.1532, 129.1187, 1200],
    ['seomyeon', '서면', 'Seomyeon', '西面', 35.1578, 129.0600, 1000],
    ['nampo', '남포·자갈치', 'Nampo · Jagalchi', '南浦・札嘎其', 35.0979, 129.0300, 1000],
    ['busan_station', '부산역·초량', 'Busan Station', '釜山站', 35.1150, 129.0410, 1000],
    ['gamcheon', '감천문화마을', 'Gamcheon Village', '甘川洞文化村', 35.0975, 129.0106, 800],
    ['yeongdo', '영도', 'Yeongdo', '影島', 35.0780, 129.0450, 2000],
    ['centum', '센텀시티', 'Centum City', 'Centum City', 35.1690, 129.1310, 1000],
    ['songjeong', '송정·기장', 'Songjeong · Gijang', '松亭・機張', 35.1880, 129.2050, 2500],
    ['dongnae', '동래·온천장', 'Dongnae', '東萊', 35.2050, 129.0800, 1500],
    ['pnu', '부산대', 'Pusan Nat’l Univ.', '釜山大學', 35.2310, 129.0840, 1000]
  ];
  var CENTERS = {
    jung: [35.1064, 129.0323], seo: [35.0815, 129.0195], dong: [35.1293, 129.0454], yeongdo: [35.0790, 129.0679], busanjin: [35.1600, 129.0560], dongnae: [35.2049, 129.0838],
    nam: [35.1300, 129.0900], buk: [35.1972, 128.9903], haeundae: [35.1650, 129.1650], saha: [35.0900, 128.9748], geumjeong: [35.2430, 129.0922], gangseo: [35.1450, 128.9050],
    yeonje: [35.1762, 129.0799], suyeong: [35.1500, 129.1150], sasang: [35.1526, 128.9910], gijang: [35.2446, 129.2224]
  };
  var BOX = { minLat: 34.85, maxLat: 35.45, minLng: 128.70, maxLng: 129.40 };
  function li(lang) { return lang === 'ko' ? 0 : lang === 'zh' ? 2 : 1; }
  function name(key, lang) { return D[key] ? D[key][li(lang)] : ''; }
  function nearest(lat, lng) {
    var best = '', d0 = Infinity;
    Object.keys(CENTERS).forEach(function (k) { var x = CENTERS[k][0] - lat, y = (CENTERS[k][1] - lng) * 0.82, d = x * x + y * y; if (d < d0) { d0 = d; best = k; } });
    return best;
  }
  function inBusan(lat, lng) { return lat >= BOX.minLat && lat <= BOX.maxLat && lng >= BOX.minLng && lng <= BOX.maxLng; }
  function zoomFor(r) { return r <= 600 ? 15 : r <= 1200 ? 14 : r <= 2500 ? 13 : r <= 5000 ? 12 : 11; }

  // 스크립트·스타일 한 번만 불러오기
  var loading = {};
  function loadScript(src) {
    if (!loading[src]) loading[src] = new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.async = true; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
    return loading[src];
  }
  function loadCss(href) { if (document.querySelector('link[href="' + href + '"]')) return; var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); }
  function useGoogle() { return !!cfg.GOOGLE_MAPS_KEY; }
  function loadGoogle(lang) {
    if (window.google && window.google.maps) return Promise.resolve();
    return new Promise(function (ok, no) {
      window.__lokoGm = ok;
      loadScript('https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(cfg.GOOGLE_MAPS_KEY) + '&callback=__lokoGm&region=KR&language=' + (lang === 'zh' ? 'zh-TW' : lang)).catch(no);
    });
  }
  var LV = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/';
  function loadLeaflet() { loadCss(LV + 'leaflet.min.css'); return window.L ? Promise.resolve() : loadScript(LV + 'leaflet.min.js'); }

  var BLUE = '#085CF0';
  // 지도 하나 만들기 → { setArea(v), onPick(fn) }
  function make(el, v, lang, interactive) {
    v = v && inBusan(v.lat, v.lng) ? v : null;
    var c0 = v || BUSAN, r0 = v ? v.radius : 0;
    if (useGoogle()) {
      return loadGoogle(lang).then(function () {
        var g = google.maps, map = new g.Map(el, { center: c0, zoom: v ? zoomFor(r0) : 11, disableDefaultUI: true, zoomControl: true, gestureHandling: interactive ? 'greedy' : 'cooperative', clickableIcons: false,
          restriction: { latLngBounds: { south: BOX.minLat, north: BOX.maxLat, west: BOX.minLng, east: BOX.maxLng }, strictBounds: false } });
        var circle = new g.Circle({ map: v ? map : null, center: c0, radius: r0 || 1000, strokeColor: BLUE, strokeWeight: 2, fillColor: BLUE, fillOpacity: 0.15, clickable: false, draggable: false });
        var cb = null;
        if (interactive) map.addListener('click', function (e) { if (cb) cb(e.latLng.lat(), e.latLng.lng()); });
        return {
          setArea: function (a, fit) { circle.setCenter({ lat: a.lat, lng: a.lng }); circle.setRadius(a.radius); circle.setMap(map); if (fit) { map.panTo({ lat: a.lat, lng: a.lng }); map.setZoom(zoomFor(a.radius)); } },
          onPick: function (fn) { cb = fn; }
        };
      });
    }
    return loadLeaflet().then(function () {
      var map = L.map(el, { center: [c0.lat, c0.lng], zoom: v ? zoomFor(r0) : 11, scrollWheelZoom: interactive, attributionControl: true, maxBounds: [[BOX.minLat - .2, BOX.minLng - .2], [BOX.maxLat + .2, BOX.maxLng + .2]] });
      // OSM 타일 서버는 어느 사이트인지(Referer) 없으면 403으로 막음 → 사이트 주소(경로 빼고)만 보냄
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, referrerPolicy: 'strict-origin-when-cross-origin', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
      var circle = null, dot = null, cb = null;
      function draw(a) {
        if (!circle) { circle = L.circle([a.lat, a.lng], { radius: a.radius, color: BLUE, weight: 2, fillOpacity: 0.15, interactive: false }).addTo(map); dot = L.circleMarker([a.lat, a.lng], { radius: 5, color: '#fff', weight: 2, fillColor: BLUE, fillOpacity: 1, interactive: false }).addTo(map); }
        else { circle.setLatLng([a.lat, a.lng]); circle.setRadius(a.radius); dot.setLatLng([a.lat, a.lng]); }
      }
      if (v) draw(v);
      if (interactive) map.on('click', function (e) { if (cb) cb(e.latlng.lat, e.latlng.lng); });
      setTimeout(function () { map.invalidateSize(); }, 50);
      return {
        setArea: function (a, fit) { draw(a); if (fit) map.setView([a.lat, a.lng], zoomFor(a.radius)); },
        onPick: function (fn) { cb = fn; }
      };
    });
  }

  window.LokoMap = {
    name: name, nearest: nearest, inBusan: inBusan, spots: function (lang) { return SPOTS.map(function (s) { return { key: s[0], label: s[1 + li(lang)], lat: s[4], lng: s[5], radius: s[6] }; }); },
    provider: function () { return useGoogle() ? 'google' : 'osm'; },
    // 글 보기: 원만 보여 줌
    view: function (el, v, lang) { return make(el, v, lang, false); },
    // 글쓰기: 지도를 누르면 그 자리로 원이 옮겨짐. onChange({lat,lng,radius,area})
    picker: function (el, v, lang, onChange) {
      var cur = v && inBusan(v.lat, v.lng) ? { lat: v.lat, lng: v.lng, radius: v.radius || 1500 } : null;
      return make(el, cur, lang, true).then(function (m) {
        function set(a, fit) { cur = { lat: a.lat, lng: a.lng, radius: a.radius || (cur && cur.radius) || 1500 }; m.setArea(cur, fit); onChange({ lat: cur.lat, lng: cur.lng, radius: cur.radius, area: nearest(cur.lat, cur.lng) }); }
        m.onPick(function (lat, lng) { if (inBusan(lat, lng)) set({ lat: lat, lng: lng }); });
        return { set: set, setRadius: function (r) { if (cur) set({ lat: cur.lat, lng: cur.lng, radius: r }); else cur = null; }, get: function () { return cur; } };
      });
    }
  };
})();
