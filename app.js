(async () => {
const C = window.CONFIG;
const LIVE = !!(C.SUPABASE_URL && C.SUPABASE_ANON_KEY);
const GENRES = ['한식','중식','일식','양식','분식','아시안','브런치','기타','카페'];
const MODES = [['walk','걸어서'],['car','차로']];
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { alert('브라우저 저장 공간이 부족해요.'); } }
};
const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });

/* ---------- 저장소 ---------- */
const SAMPLE = [
  ['(예시) 국밥집 A','한식','순대국','1만원',.0022,-.0031,'용이'],
  ['(예시) 중식당 B','중식','짬뽕','1만원대',-.0012,.0049,'용이'],
  ['(예시) 돈카츠 C','일식','등심카츠','1만3천원',-.0036,.0012,'불편'],
  ['(예시) 파스타 D','양식','런치세트','1만8천원',.0071,.0083,'용이'],
  ['(예시) 분식 E','분식','김밥·라면','8천원',-.0024,-.0019,null],
  ['(예시) 쌈밥집 F','한식','제육쌈밥','1만4천원',.0085,-.0094,'용이'],
  ['(예시) 카페 G','카페','아메리카노','5천원',.0019,.0024,'불편']
].map((r, i) => ({ id: i + 1, name: r[0], genre: r[1], menu: r[2], price: r[3], lat: C.OFFICE.lat + r[4], lng: C.OFFICE.lng + r[5], parking: r[6], my_rating: [4,5,4,3,null,5,null][i], address: '' }));

let sb = null;
if (LIVE) {
  await load('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2');
  sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
}
const must = r => { if (r.error) throw new Error(r.error.message); return r.data; };
const db = LIVE ? {
  places: async () => must(await sb.from('places').select('*').order('name')),
  reviews: async () => must(await sb.from('reviews').select('*').order('created_at', { ascending: false })),
  addPlace: async (code, p) => must(await sb.rpc('add_place', { code, p })),
  updatePlace: async (code, id, p) => must(await sb.rpc('update_place', { code, place_id: id, p })),
  deletePlace: async (code, id) => must(await sb.rpc('delete_place', { code, place_id: id })),
  stats: async code => must(await sb.rpc('get_stats', { code, days: 30 })),
  suggestions: async () => must(await sb.from('suggestions').select('*').order('created_at', { ascending: false })),
  addSuggestion: async r => must(await sb.rpc('add_suggestion', { r })),
  updateSuggestion: async (code, id, r) => must(await sb.rpc('update_suggestion', { code, suggestion_id: id, r })),
  deleteSuggestion: async (code, id) => must(await sb.rpc('delete_suggestion', { code, suggestion_id: id })),
  updateReview: async (code, id, r) => must(await sb.rpc('update_review', { code, review_id: id, r })),
  deleteReview: async (code, id) => must(await sb.rpc('delete_review', { code, review_id: id })),
  addReview: async (code, r, files) => {
    const paths = [];
    for (const blob of files) {
      const path = must(await sb.rpc('create_upload_ticket', { code }));
      must(await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' }));
      paths.push(path);
    }
    must(await sb.rpc('add_review', { code, r: { ...r, photos: paths } }));
  },
  url: path => sb.storage.from('photos').getPublicUrl(path).data.publicUrl,
  search: async (code, query) => must(await sb.functions.invoke('search-place', { body: { code, query } })).items
} : {
  places: async () => {
    const gone = store.get('gone', []), edits = store.get('edits', {});
    return SAMPLE.concat(store.get('places', [])).filter(p => !gone.includes(p.id)).map(p => ({ ...p, ...edits[p.id] }));
  },
  updatePlace: async (code, id, p) => store.set('edits', { ...store.get('edits', {}), [id]: p }),
  deletePlace: async (code, id) => store.set('gone', [...store.get('gone', []), id]),
  reviews: async () => store.get('reviews', []),
  addPlace: async (code, p) => store.set('places', [...store.get('places', []), { ...p, id: Date.now() }]),
  addReview: async (code, r, files) => {
    const photos = await Promise.all(files.map(b => new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); })));
    store.set('reviews', [{ ...r, id: Date.now(), photos, created_at: new Date().toISOString() }, ...store.get('reviews', [])]);
  },
  url: p => p,
  stats: async () => { throw new Error('예시 모드에서는 통계가 없어요'); },
  suggestions: async () => store.get('suggestions', []),
  addSuggestion: async r => store.set('suggestions', [{ ...r, id: Date.now(), created_at: new Date().toISOString() }, ...store.get('suggestions', [])]),
  updateSuggestion: async (code, id, r) => store.set('suggestions', store.get('suggestions', []).map(x => x.id === id ? { ...x, ...r } : x)),
  deleteSuggestion: async (code, id) => store.set('suggestions', store.get('suggestions', []).filter(x => x.id !== id)),
  updateReview: async (code, id, r) => store.set('reviews', store.get('reviews', []).map(x => x.id === id ? { ...x, ...r } : x)),
  deleteReview: async (code, id) => store.set('reviews', store.get('reviews', []).filter(r => r.id !== id)),
  search: null
};

/* ---------- 사용 기록 (이름·위치 없이, 기기별 임의 번호만) ---------- */
const vid = (() => { let v = store.get('vid', ''); if (!v) { v = crypto.randomUUID?.() || String(Math.random()).slice(2) + Date.now(); store.set('vid', v); } return v; })();
const track = (kind, x = {}) => { if (LIVE) try { sb.rpc('log_event', { e: { kind, visitor: vid, ...x } }).then(() => {}, () => {}); } catch {} };

/* ---------- 상태 ---------- */
let places = [], reviews = [], mode = 'walk', genre = '전체', park = '전체', minStar = 0, query = '', lastPick = null;
let office = C.OFFICE;
const reviewsOf = id => reviews.filter(r => String(r.place_id) === String(id));
const walkMin = p => {
  const rad = d => d * Math.PI / 180;
  const a = Math.sin(rad(p.lat - office.lat) / 2) ** 2 + Math.cos(rad(office.lat)) * Math.cos(rad(p.lat)) * Math.sin(rad(p.lng - office.lng) / 2) ** 2;
  return Math.max(1, Math.round(12742000 * Math.asin(Math.sqrt(a)) * 1.3 / 70)); // 직선거리x1.3, 분당 70m
};
const stars = n => '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n));
const hasAt = p => p.lat != null && p.lng != null;
const fits = p => hasAt(p) && (mode === 'walk') === (walkMin(p) <= C.WALK_LIMIT_MIN);
const norm = s => String(s ?? '').replace(/\s+/g, '').toLowerCase();
// 검색 중에는 걸어서/차로·별점·장르 필터와 상관없이 전체에서 찾는다
const visible = () => query ? places.filter(p => norm(p.name).includes(query) || norm(p.menu).includes(query)) : places.filter(p => fits(p) && (mode !== 'car' || park === '전체' || p.parking === park) && (genre === '전체' || p.genre === genre) && (!minStar || (minStar < 0 ? !p.my_rating : p.my_rating >= minStar)));
const isWalk = p => hasAt(p) && walkMin(p) <= C.WALK_LIMIT_MIN;
const wayText = p => isWalk(p) ? `도보 약 ${walkMin(p)}분` : p.parking ? '주차 ' + p.parking : '주차 미확인';
const myStars = p => p.my_rating ? `맛 ${stars(p.my_rating)}` : `맛 ${stars(0)} 미방문`;

/* ---------- 지도 ---------- */
let map = null, markers = [];
async function initMap() {
  if (!C.NAVER_MAP_KEY) return;
  try {
    await load(`https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${encodeURIComponent(C.NAVER_MAP_KEY)}&submodules=geocoder`);
    // 주소 찾기(geocoder)는 지도 뒤에 따로 로드되므로 준비될 때까지 기다린다
    for (let i = 0; i < 100 && !window.naver?.maps?.Service?.geocode; i++) await new Promise(ok => setTimeout(ok, 100));
    map = new naver.maps.Map('map', { center: new naver.maps.LatLng(office.lat, office.lng), zoom: 15 });
    const hit = await geocode(C.OFFICE_ADDRESS);
    if (hit) { office = hit; map.setCenter(new naver.maps.LatLng(hit.lat, hit.lng)); }
    new naver.maps.Marker({ map, position: new naver.maps.LatLng(office.lat, office.lng), icon: { content: `<div class="office">${esc(C.OFFICE_NAME)}</div>` } });
  } catch (e) { console.warn('지도를 불러오지 못했어요', e); map = null; }
}
let geoError = ''; // 마지막으로 위치를 못 찾은 이유
const geocode = query => new Promise(ok => {
  const g = window.naver?.maps?.Service;
  if (!g?.geocode) { geoError = '주소 찾기 기능이 로드되지 않았어요'; return ok(null); }
  const t = setTimeout(() => { geoError = '네이버 응답이 없어요'; ok(null); }, 5000);
  g.geocode({ query }, (status, res) => {
    clearTimeout(t);
    const a = status === g.Status.OK && res.v2.addresses[0];
    if (!a) geoError = status === g.Status.OK ? '주소 검색 결과가 없어요' : `네이버 주소 찾기 오류 (코드 ${status}${res?.error?.message ? ', ' + res.error.message : ''})`;
    ok(a ? { lat: +a.y, lng: +a.x } : null);
  });
});
// 별 모양 핀: 식당은 노랑, 카페는 하늘색, 안의 숫자가 맛 별점
const pinStar = p => `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><polygon points="12,1.5 15,8.6 22.5,9.2 16.8,14.1 18.6,21.5 12,17.6 5.4,21.5 7.2,14.1 1.5,9.2 9,8.6" fill="${p.genre === '카페' ? '#8ec5ea' : '#f5c518'}" stroke="#1d3a30" stroke-width="1.2" stroke-linejoin="round"/><text x="12" y="13.6" text-anchor="middle" dominant-baseline="central" font-size="9.5" font-weight="700" fill="#1d3a30">${p.my_rating || 0}</text></svg>`;
// 같은 건물(좌표가 거의 같은 곳)의 별은 겹치지 않게 화면에서 촘촘히 펼쳐 모두 보이게 한다
function spread(list) {
  const groups = new Map();
  for (const p of list) { const k = p.lat.toFixed(4) + ',' + p.lng.toFixed(4); groups.set(k, [...(groups.get(k) || []), p]); }
  const at = new Map();
  for (const g of groups.values()) {
    const cols = Math.ceil(Math.sqrt(g.length)), rows = Math.ceil(g.length / cols);
    g.sort((a, b) => a.name.localeCompare(b.name, 'ko')).forEach((p, i) => at.set(p, g.length < 2 ? '' :
      `width:22px;height:22px;margin:${Math.round((Math.floor(i / cols) - (rows - 1) / 2) * 21)}px 0 0 ${Math.round((i % cols - (cols - 1) / 2) * 21)}px`));
  }
  return at;
}
function drawMap(all) {
  const list = all.filter(hasAt), tight = spread(list);
  if (map) {
    markers.forEach(m => m.setMap(null));
    markers = list.map(p => {
      const m = new naver.maps.Marker({ map, position: new naver.maps.LatLng(p.lat, p.lng), title: p.name, icon: { content: `<button class="pin" style="${tight.get(p)}" aria-label="${esc(p.name)}">${pinStar(p)}</button>` } });
      naver.maps.Event.addListener(m, 'click', () => openDetail(p));
      return m;
    });
    return;
  }
  // 지도 키가 없을 때: 회사를 가운데 둔 간이 약도
  const el = $('#map');
  const span = Math.max(.004, ...list.map(p => Math.max(Math.abs(p.lat - office.lat), Math.abs(p.lng - office.lng))));
  el.innerHTML = `<span class="office" style="left:50%;top:50%">${esc(C.OFFICE_NAME)}</span>`;
  list.forEach(p => {
    const b = document.createElement('button');
    b.className = 'pin';
    b.innerHTML = pinStar(p);
    b.setAttribute('aria-label', p.name);
    b.style.cssText += tight.get(p);
    b.style.left = 50 + (p.lng - office.lng) / span * 42 + '%';
    b.style.top = 50 - (p.lat - office.lat) / span * 40 + '%';
    b.onclick = () => openDetail(p);
    el.append(b);
  });
}

/* ---------- 화면 ---------- */
function render() {
  $('#modes').innerHTML = MODES.map(([k, t]) => `<button data-mode="${k}" class="${mode === k ? 'on' : ''}">${t}</button>`).join('');
  $('#chips').innerHTML = ['전체', ...GENRES].map(g => `<button data-genre="${g}" class="${genre === g ? 'on' : ''}">${g}</button>`).join('');
  $('#parks').hidden = mode !== 'car';
  $('#parks').innerHTML = [['전체','주차 전체'],['용이','주차 용이'],['불편','주차 불편']].map(([k, t]) => `<button data-park="${k}" class="${park === k ? 'on' : ''}">${t}</button>`).join('');
  const starX = $('#stars').scrollLeft;
  $('#stars').innerHTML = [[0,'별점 전체'],[5,'★5'],[4,'★4+'],[3,'★3+'],[2,'★2+'],[1,'★1+'],[-1,'★0<small>미방문</small>']].map(([k, t]) => `<button data-star="${k}" class="${minStar === k ? 'on' : ''}">${t}</button>`).join('');
  $('#stars').scrollLeft = starX;
  const list = visible();
  $('#list').innerHTML = list.map(p => {
    const photo = reviewsOf(p.id).flatMap(r => r.photos || [])[0];
    return `<button class="item" data-id="${esc(p.id)}">${photo ? `<img class="thumb" alt="" src="${esc(db.url(photo))}">` : '<span class="thumb"></span>'}
      <span class="grow"><b>${esc(p.name)}</b><small>${esc([p.genre, p.menu, p.price].filter(Boolean).join(' · '))}</small><small style="display:block">${[myStars(p), reviewsOf(p.id).length ? `후기 ${reviewsOf(p.id).length}` : ''].filter(Boolean).join(' · ')}</small></span><small>${wayText(p)}</small></button>`;
  }).join('') || (query ? '<p>검색 결과가 없어요. 상호명이나 대표 메뉴로 찾아보세요.</p>' : '<p>조건에 맞는 곳이 없어요.</p>');
  drawMap(list);
}

/* ---------- 길 안내 ---------- */
// 네이버 지도 검색: 전체 주소를 붙이면 결과가 안 나올 수 있어 상호명 + 동(없으면 구)만 쓴다
const naverUrl = p => {
  const a = p.address || '';
  const area = a.match(/(?:^|\s)([가-힣]+\d*[동읍면리])(?=\s|$|\d)/)?.[1] || a.match(/[가-힣]+[구군]/)?.[0] || '';
  return 'https://map.naver.com/p/search/' + encodeURIComponent(`${p.name} ${area}`.trim());
};
function navigate(p) {
  const web = naverUrl(p);
  if (!hasAt(p) || !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return window.open(web, '_blank', 'noopener');
  const kind = isWalk(p) ? 'walk' : 'car';
  const t = setTimeout(() => { if (!document.hidden) location.href = web; }, 1800);
  document.addEventListener('visibilitychange', () => clearTimeout(t), { once: true });
  location.href = `nmap://route/${kind}?dlat=${p.lat}&dlng=${p.lng}&dname=${encodeURIComponent(p.name)}&appname=${encodeURIComponent(location.origin)}`;
}

/* ---------- 상세 ---------- */
function openDetail(p, rand = false) {
  track('open_place', { place_id: p.id });
  const d = $('#detail'), rs = reviewsOf(p.id);
  const shot = rs.flatMap(r => r.photos || [])[0];
  d.innerHTML = `${shot ? '<div class="hero" aria-hidden="true"></div>' : ''}${rand ? '<button class="next" data-act="again">마음에 안 들어요, 다른 곳 뽑기</button>' : ''}<h2 style="margin:0">${esc(p.name)}</h2>
    <p>${esc([p.genre, p.menu, p.price].filter(Boolean).join(' · '))}<br><b>${myStars(p)}</b><br>팀 후기 ${rs.length}개<br>${hasAt(p) ? wayText(p) : ''}<br><small>${esc(p.address)}</small></p>
    <div class="actions"><button class="main" data-act="nav">길 안내</button><button data-act="review">다녀왔어요</button></div>
    <button class="naver" data-act="info">네이버에서 사진·메뉴 보기</button>
    ${rs.map(r => `<div class="review"><b>${esc(r.author)}</b><span class="rv-btns"><button data-act="editreview" data-rid="${esc(r.id)}">수정</button><button class="del-review" data-act="delreview" data-rid="${esc(r.id)}">삭제</button></span><br>${esc(r.comment)}
      <div class="photos">${(r.photos || []).map(x => `<img alt="후기 사진" src="${esc(db.url(x))}">`).join('')}</div></div>`).join('') || '<p><small>아직 후기가 없어요.</small></p>'}
    <div class="actions"><button data-act="edit">수정</button><button data-act="delete">삭제</button></div>
    <button class="close" data-act="close">닫기</button>`;
  if (shot) $('.hero', d).style.backgroundImage = `url("${db.url(shot)}")`;
  d.onclick = e => {
    if (e.target.matches('.photos img')) { $('#zoom img').src = e.target.src; return $('#zoom').showModal(); }
    const act = e.target.dataset.act;
    if (act === 'close') d.close();
    if (act === 'nav') { track('nav', { place_id: p.id }); navigate(p); }
    if (act === 'again') { track('random'); const q = pickRandom(false); if (q) { openDetail(q, true); d.scrollTop = 0; } }
    if (act === 'info') track('naver', { place_id: p.id }), window.open(naverUrl(p), '_blank', 'noopener');
    if (act === 'review') { d.close(); openReview(p); }
    if (act === 'edit') { d.close(); openPlace(p); }
    if (act === 'delete') { d.close(); openDelete(p); }
    if (act === 'editreview') {
      const r = rs.find(x => String(x.id) === e.target.dataset.rid);
      d.close();
      const f = openForm('후기 수정', `
        <label for="author">이름</label><input id="author" name="author" type="text" required maxlength="20">
        <label for="comment">한줄평</label><input id="comment" name="comment" type="text" required maxlength="200">`,
        async (f, code) => db.updateReview(code, r.id, { author: f.elements.author.value.trim(), comment: f.elements.comment.value.trim() }));
      f.elements.author.value = r.author || ''; f.elements.comment.value = r.comment || '';
    }
    if (act === 'delreview') {
      const r = rs.find(x => String(x.id) === e.target.dataset.rid);
      d.close();
      openForm('후기 삭제', `<p>${esc(r.author)}: ${esc(r.comment)}<br>이 후기를 삭제할까요? 되돌릴 수 없어요.</p>`,
        async (f, code) => db.deleteReview(code, r.id), '삭제');
    }
  };
  if (!d.open) d.showModal();
}

/* ---------- 입력 ---------- */
const shrink = file => new Promise((ok, no) => {
  const img = new Image();
  img.onload = () => {
    const k = Math.min(1, 1280 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = img.width * k; c.height = img.height * k;
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(img.src);
    c.toBlob(b => b ? ok(b) : no(new Error('사진 변환 실패')), 'image/jpeg', .8); // 다시 그리면서 촬영 위치 정보도 제거됨
  };
  img.onerror = () => no(new Error('이 사진 형식은 열 수 없어요'));
  img.src = URL.createObjectURL(file);
});
const teamFields = () => LIVE ? `<label for="code">팀 암호</label><input id="code" name="code" type="password" required value="${esc(store.get('code', ''))}">` : '';
function openForm(title, body, submit, label = '저장', needCode = true, reopen = null) {
  const d = $('#form');
  d.innerHTML = `<form><h2 style="margin:0">${title}</h2>${body}${needCode ? teamFields() : ''}
    <div class="actions"><button type="button" data-act="close">취소</button><button class="main" data-act="save">${label}</button></div></form>`;
  const f = $('form', d);
  $('[data-act=close]', d).onclick = () => { d.close(); if (reopen) reopen(); };
  f.onsubmit = async e => {
    e.preventDefault();
    const btn = $('[data-act=save]', d); btn.disabled = true;
    try {
      const code = f.elements.code?.value || '';
      await submit(f, code);
      if (LIVE && needCode) store.set('code', code);
      d.close(); await refresh(); if (reopen) reopen();
    } catch (err) { alert(err.message); btn.disabled = false; }
  };
  d.showModal();
  return f;
}
function openReview(p) {
  openForm(esc(p.name), `
    <label for="author">이름</label><input id="author" name="author" type="text" required maxlength="20" value="${esc(store.get('author', ''))}">
    <label for="comment">한줄평</label><input id="comment" name="comment" type="text" required maxlength="200">
    <label for="photos">사진 (최대 3장, 얼굴·카드정보는 빼주세요)</label><input id="photos" name="photos" type="file" accept="image/*" multiple>`,
    async (f, code) => {
      const files = [...f.elements.photos.files];
      if (files.length > 3) throw new Error('사진은 3장까지예요.');
      const author = f.elements.author.value.trim();
      await db.addReview(code, { place_id: p.id, author, comment: f.elements.comment.value.trim() }, await Promise.all(files.map(shrink)));
      store.set('author', author);
    }, '저장', false);
}
function openDelete(p) {
  openForm(esc(p.name), `<p>이 가게를 삭제할까요?<br>후기도 함께 지워지고 되돌릴 수 없어요.</p>`,
    async (f, code) => db.deletePlace(code, p.id), '삭제');
}
function openPlace(old) {
  let picked = null;
  const f = openForm(old ? '가게 수정' : '가게 등록', `
    <label for="name">가게명</label><input id="name" name="name" type="text" required maxlength="60">
    ${db.search ? '<div class="actions"><button type="button" class="find-off" disabled>가게 찾기<small>넘 복잡해서 개발자가 잠시 미룸...언젠가 될수도</small></button></div>' : ''}
    <label for="address">주소</label><input id="address" name="address" type="text" required>
    <label for="genre">장르</label><select id="genre" name="genre">${GENRES.map(g => `<option>${g}</option>`).join('')}</select>
    <label for="menu">대표 메뉴</label><input id="menu" name="menu" type="text" placeholder="예: 피자, 파스타 (검색에 쓰여요)">
    <label for="price">가격대</label><input id="price" name="price" type="text">
    <label for="parking">주차</label><select id="parking" name="parking"><option value="">미확인</option><option>용이</option><option>불편</option></select>
    <label for="my_rating">맛 별점 (관리자 기준, 선택)</label><select id="my_rating" name="my_rating"><option value="">${stars(0)} 미방문</option>${[5,4,3,2,1].map(n => `<option value="${n}">${stars(n)}</option>`).join('')}</select>`,
    async (f, code) => {
      const v = k => f.elements[k].value.trim();
      const same = old && old.address === v('address') && hasAt(old); // 주소가 그대로면 위치도 그대로
      let at = same ? old : picked && picked.address === v('address') ? picked : await geocode(lot(v('address')));
      if (!at && !LIVE) at = { lat: office.lat + (Math.random() - .5) * .006, lng: office.lng + (Math.random() - .5) * .006 };
      if (!at && old && old.address === v('address')) at = { lat: null, lng: null };
      if (!at) throw new Error('주소의 위치를 찾지 못했어요. 도로명 주소를 확인해 주세요.');
      const data = { name: v('name'), address: v('address'), genre: v('genre'), menu: v('menu'), price: v('price'),
        lat: at.lat, lng: at.lng, parking: f.elements.parking.value || null, my_rating: Number(f.elements.my_rating.value) || null };
      if (old) await db.updatePlace(code, old.id, data); else await db.addPlace(code, data);
      found.clear();
    });
  if (old) for (const k of ['name', 'address', 'genre', 'menu', 'price', 'parking', 'my_rating']) f.elements[k].value = old[k] ?? '';
  const find = $('[data-act=find]', f);
  if (find) find.onclick = async () => {
    const box = $('#found', f);
    try {
      const items = await db.search(f.elements.code.value, f.elements.name.value);
      box.innerHTML = items.length ? '' : '<p>검색 결과가 없어요.</p>';
      items.forEach(it => {
        const b = document.createElement('button');
        b.type = 'button'; b.style.cssText = 'width:100%;margin-top:4px;text-align:left';
        b.textContent = `${it.name} · ${it.address}`;
        b.onclick = () => {
          picked = it;
          f.elements.name.value = it.name; f.elements.address.value = it.address;
          const c = it.category;
          f.elements.genre.value = /카페/.test(c) ? '카페' : GENRES.find(g => c.includes(g)) || (/분식/.test(c) ? '분식' : /아시아|베트남|태국/.test(c) ? '아시안' : '기타');
          box.innerHTML = '';
        };
        box.append(b);
      });
    } catch (err) { alert(err.message); }
  };
}

/* ---------- 건의함 ---------- */
async function openBoard() {
  const d = $('#board');
  track('board');
  let items = [], err = '';
  try { items = await db.suggestions(); } catch (e) { err = e.message; }
  const date = s => s ? new Date(s).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' }) : '';
  d.innerHTML = `<h2 style="margin:0">건의함</h2>
    <p><small>만들어 줬으면 하는 것, 바꿨으면 하는 것을 한 줄로 남겨주세요.</small></p>
    <button class="main wide" data-act="new">+ 건의하기</button>
    ${err ? `<p><small>불러오지 못했어요: ${esc(err)}</small></p>` : ''}
    <p style="text-align:right;margin:8px 0 0"><button class="tiny" data-act="stats">운영자 통계</button></p>
    ${items.map(s => `<div class="review"><b>${esc(s.author)}</b> <small>${date(s.created_at)}</small>
      <span class="rv-btns"><button data-act="edit" data-sid="${esc(s.id)}">수정</button><button class="del-review" data-act="del" data-sid="${esc(s.id)}">삭제</button></span><br>${esc(s.body)}</div>`).join('') || (err ? '' : '<p><small>아직 건의가 없어요.</small></p>')}
    <button class="close" data-act="close">닫기</button>`;
  d.onclick = e => {
    const act = e.target.dataset.act; if (!act) return;
    const s = items.find(x => String(x.id) === e.target.dataset.sid);
    if (act === 'close') return d.close();
    d.close();
    if (act === 'stats') return openStats();
    const fields = `<label for="author">이름</label><input id="author" name="author" type="text" required maxlength="20">
      <label for="body">건의 내용 (한 줄)</label><input id="body" name="body" type="text" required maxlength="200">`;
    if (act === 'new') {
      const f = openForm('건의하기', fields, async f => {
        const author = f.elements.author.value.trim();
        await db.addSuggestion({ author, body: f.elements.body.value.trim() });
        store.set('author', author);
      }, '등록', false, openBoard);
      f.elements.author.value = store.get('author', '');
    }
    if (act === 'edit') {
      const f = openForm('건의 수정', fields, async (f, code) => db.updateSuggestion(code, s.id,
        { author: f.elements.author.value.trim(), body: f.elements.body.value.trim() }), '저장', true, openBoard);
      f.elements.author.value = s.author; f.elements.body.value = s.body;
    }
    if (act === 'del') openForm('건의 삭제', `<p>${esc(s.author)}: ${esc(s.body)}<br>이 건의를 삭제할까요? 되돌릴 수 없어요.</p>`,
      async (f, code) => db.deleteSuggestion(code, s.id), '삭제', true, openBoard);
  };
  if (!d.open) d.showModal();
}
const KIND_NAMES = { visit: '앱 열기', open_place: '가게 열어보기', random: '랜덤 뽑기', search: '검색', nav: '길 안내', naver: '네이버 보기', board: '건의함 열기' };
function openStats() {
  let got = null;
  openForm('운영자 통계', '<p><small>팀 암호를 넣으면 최근 30일 사용량을 볼 수 있어요.</small></p>',
    async (f, code) => { got = await db.stats(code); }, '보기', true, () => { if (got) showStats(got); });
}
function showStats(s) {
  const d = $('#board'), daily = s.daily || [], max = Math.max(1, ...daily.map(x => x.visitors));
  const list = (rows, name, unit = '회') => rows.length ? rows.map(r => `<div class="srow"><span>${esc(name(r))}</span><b>${r.n}${unit}</b></div>`).join('') : '<p><small>아직 기록이 없어요.</small></p>';
  d.innerHTML = `<h2 style="margin:0">운영자 통계 <small>최근 ${s.days}일</small></h2>
    <div class="sgrid"><div><b>${s.visitors}</b><small>방문한 기기</small></div><div><b>${s.visits}</b><small>앱 열기</small></div><div><b>${(s.visits / s.days).toFixed(1)}</b><small>하루 평균</small></div></div>
    <h3>새로 등록된 것</h3>
    ${list([['가게', 'places'], ['후기', 'reviews'], ['후기 사진', 'photos'], ['건의', 'suggestions']].map(([t, k]) => ({ t, n: (s.added || {})[k] || 0 })), r => r.t, '개')}
    <h3>날짜별 방문 기기</h3>
    ${daily.slice(-14).map(x => `<div class="srow"><span>${esc(x.d.slice(5))}</span><i style="width:${Math.max(4, x.visitors / max * 42)}%"></i><b>${x.visitors}</b></div>`).join('') || '<p><small>아직 기록이 없어요.</small></p>'}
    <h3>기능별 사용</h3>${list(Object.entries(KIND_NAMES).map(([k, t]) => ({ t, n: (s.kinds || {})[k] || 0 })), r => r.t)}
    <h3>많이 열어본 가게</h3>${list(s.top_places || [], r => r.name)}
    <h3>찾았는데 없던 검색어</h3>${list(s.misses || [], r => r.term)}
    <button class="close" data-act="close">닫기</button>`;
  d.onclick = e => { if (e.target.dataset.act === 'close') d.close(); };
  if (!d.open) d.showModal();
}
$('#board-open').onclick = openBoard;

/* ---------- 시작 ---------- */
const found = new Map(); // 주소 → 좌표
// 지번·도로명 번호 뒤의 층수, 가게명 등은 떼고 위치를 찾는다
const lot = a => a.match(/^.*?[동읍면리로길]\s*\d+(-\d+)?/)?.[0] || a;
let fresh = []; // 이번에 주소로 새로 찾은 곳
async function refresh() {
  [places, reviews] = await Promise.all([db.places(), db.reviews()]);
  render(); // 버튼과 목록을 먼저 보여준다
  const todo = places.filter(p => !hasAt(p) && p.address);
  let done = 0;
  for (const p of todo) {
    if (!found.has(p.address)) found.set(p.address, await geocode(lot(p.address)));
    const at = found.get(p.address);
    if (at) { Object.assign(p, at); fresh.push(p); }
    $('#mode-badge').textContent = `위치 찾는 중 ${++done}/${todo.length}`;
    if (done % 20 === 0) render();
  }
  const missing = places.filter(p => !hasAt(p)).length;
  $('#mode-badge').textContent = !LIVE ? '예시 모드' : missing ? `위치 못 찾음 ${missing}곳 · ${geoError}` : '';
  if (todo.length) render();
}
const goHome = () => {
  mode = 'walk'; genre = '전체'; park = '전체'; minStar = 0; query = '';
  $('#search').value = ''; render(); $('#list').scrollTop = 0; window.scrollTo(0, 0);
};
$('#home').onclick = goHome;
$('#home').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goHome(); } };
let searchTimer = 0;
$('#search').oninput = e => {
  query = norm(e.target.value); render();
  clearTimeout(searchTimer);
  const raw = e.target.value.trim();
  if (raw) searchTimer = setTimeout(() => { track('search'); if (!visible().length) track('search_miss', { term: raw }); }, 1500);
};
$('#modes').onclick = e => { const k = e.target.dataset.mode; if (k) { mode = k; render(); } };
$('#parks').onclick = e => { const k = e.target.dataset.park; if (k) { park = k; render(); } };
$('#stars').onclick = e => { const k = e.target.closest('[data-star]')?.dataset.star; if (k) { minStar = Number(k); render(); } };
$('#chips').onclick = e => { const g = e.target.dataset.genre; if (g) { genre = g; render(); } };
$('#list').onclick = e => { const b = e.target.closest('[data-id]'); if (b) openDetail(places.find(p => String(p.id) === b.dataset.id)); };
$('#add').onclick = () => openPlace();
$('#zoom').onclick = () => $('#zoom').close();
// 랜덤 고르기: 이번 판에 이미 나온 곳은 빼고, 다 나오면 처음부터 다시
let seen = new Set();
function pickRandom(newRound) {
  if (newRound) seen = new Set();
  const today = Date.now();
  let pool = visible().filter(p => p.genre !== '카페');
  const fresh = pool.filter(p => !reviewsOf(p.id).some(r => today - new Date(r.created_at) < 3 * 864e5)); // 최근 3일 방문 제외
  if (fresh.length) pool = fresh;
  if (!pool.length) { alert('조건에 맞는 식당이 없어요.'); return null; }
  let rest = pool.filter(p => !seen.has(p.id));
  if (!rest.length) { seen = new Set([lastPick]); rest = pool.filter(p => !seen.has(p.id)); if (!rest.length) rest = pool; }
  const p = rest[Math.floor(Math.random() * rest.length)];
  seen.add(p.id); lastPick = p.id;
  return p;
}
$('#random').onclick = () => { track('random'); const p = pickRandom(true); if (p) openDetail(p, true); };
$('#mode-badge').textContent = LIVE ? '' : '예시 모드';
// 주소로 새로 찾은 위치는 팀 암호가 기억된 기기에서 조용히 저장해, 다음부터 빨리 열린다 (암호를 묻지 않는다)
async function saveCoords() {
  const code = store.get('code', '');
  if (!LIVE || !code) return;
  for (const p of fresh) {
    const { error } = await sb.rpc('set_location', { code, place_id: p.id, lat: p.lat, lng: p.lng });
    if (error) return console.warn('위치를 저장하지 못했어요', error.message);
  }
}
track('visit');
try { await initMap(); await refresh(); await saveCoords(); }
catch (e) { alert('데이터를 불러오지 못했어요: ' + e.message); }
})();
