import { createBillingUI } from './billing-ui.js';
const $ = (selector, root = document) => root.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const paths = {
  grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  bucket:'M4 7h16l-2 13H6L4 7Z M4 7c0-2 16-2 16 0 M8 3h8 M8 11c2 2 6 2 8 0',
  files:'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z M14 2v6h6 M8 13h8 M8 17h5',
  upload:'M12 16V4 M7 9l5-5 5 5 M4 16v4h16v-4', download:'M12 3v12 M7 10l5 5 5-5 M4 17v4h16v-4',
  link:'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2 M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
  activity:'M3 12h4l3-8 4 16 3-8h4',
  settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1Z',
  trash:'M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7',
  search:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M15 15l6 6',
  moon:'M20 14A9 9 0 0 1 10 4a9 9 0 1 0 10 10Z',
  sun:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1 1 M18 18l1 1 M5 19l1-1 M18 6l1-1',
  chevron:'m9 5 7 7-7 7', plus:'M12 4v16 M4 12h16', close:'m6 6 12 12 M6 18 18 6',
  check:'m5 12 4 4L19 6', shield:'m12 2 9 4v6c0 6-9 10-9 10S3 18 3 12V6Z m-4 10 3 3 5-6',
  lock:'M6 10h12v11H6z M8 10V6a4 4 0 0 1 8 0v4 M12 14v3',
  clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l3 2',
  more:'M5 12h.01 M12 12h.01 M19 12h.01',
  logout:'M9 3H4v18h5 M14 7l5 5-5 5 M8 12h11',
  server:'M3 3h18v7H3z M3 14h18v7H3z M6 6h.01 M6 17h.01 M15 6h3 M15 17h3',
  image:'M3 3h18v18H3z M3 17l6-6 4 4 3-3 5 5 M16 7h.01',
  video:'M3 5h13v14H3z m13 5 5-3v10l-5-3',
  archive:'M4 3h16v18H4z M10 3v4h4v4h-4v4h4v4',
  restore:'M3 10a9 9 0 1 1 1 8 M3 4v6h6 M12 7v5l4 2',
  copy:'M9 8h12v13H9z M5 16H3V3h12v2',
  info:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 11v6 M12 7h.01',
  key:'M9 15a6 6 0 1 1 0-12 6 6 0 0 1 0 12 M13 13l8 8 M17 17l3-3 M6 8h.01',
  eye:'M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  pause:'M8 4v16 M16 4v16', play:'m7 4 13 8-13 8Z', menu:'M4 6h16 M4 12h16 M4 18h16',
  alert:'m12 3 10 18H2Z M12 9v5 M12 17h.01', refresh:'M20 7a9 9 0 0 0-15-2L3 8 M3 3v5h5 M4 17a9 9 0 0 0 15 2l2-3 M21 21v-5h-5'
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name] || paths.files}"/></svg>`;
const fmt = value => new Intl.NumberFormat('uz-UZ').format(value || 0);
function bytes(n) { n = Number(n) || 0; if (!n) return '0 B'; const unit = Math.min(4, Math.floor(Math.log(n) / Math.log(1024))); return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: unit ? 1 : 0 }).format(n / 1024 ** unit)} ${['B','KB','MB','GB','TB'][unit]}`; }
const date = n => { const d = new Date(n), pad = value => String(value).padStart(2,'0'); return `${pad(d.getDate())}.${pad(d.getMonth()+1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const relative = n => { const m = Math.floor((Date.now() - n) / 60000); return m < 1 ? 'Hozirgina' : m < 60 ? `${m} daqiqa oldin` : m < 1440 ? `${Math.floor(m / 60)} soat oldin` : `${Math.floor(m / 1440)} kun oldin`; };
function kind(key, mime = '') { return mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : /\.pdf$/i.test(key) ? 'pdf' : /\.(zip|rar|7z|gz)$/i.test(key) ? 'archive' : ''; }
const fileIcon = (key, mime) => { const k = kind(key, mime); return `<span class="file-icon ${k}">${icon(k === 'pdf' ? 'files' : k || 'files')}</span>`; };
const labels = { 'account.create':'Administrator yaratildi', 'account.register':'Hisob yaratildi', 'billing.created':'Tarif arizasi yaratildi', 'billing.submit':'To‘lov tekshiruvga yuborildi', 'billing.approve':'To‘lov tasdiqlandi', 'billing.reject':'To‘lov rad etildi', 'billing.cancel':'Ariza bekor qilindi', 'account.login':'Tizimga kirildi', 'account.password':'Parol yangilandi', 'bucket.create':'Bucket yaratildi', 'bucket.delete':'Bucket o‘chirildi', 'object.upload':'Fayl yuklandi', 'object.trash':'Savatchaga o‘tkazildi', 'object.restore':'Fayl tiklandi', 'object.purge':'Fayl butunlay o‘chirildi', 'version.restore':'Versiya tiklandi', 'share.create':'Havola yaratildi', 'share.revoke':'Havola bekor qilindi', 'key.create':'API kaliti yaratildi', 'key.revoke':'API kaliti bekor qilindi' };
const state = { user:null, csrf:'', buckets:[], stats:null, tasks:[], running:0, page:'overview', query:new URLSearchParams(), renderId:0, objectRequest:0, objectPage:1, activityPage:1, theme:localStorage.getItem('orbit-theme') || 'light' };
document.documentElement.dataset.theme = state.theme;
const modal = $('#modal'), drawer = $('#drawer');
let modalResolve;
function toast(message, error = false) {
  const el = document.createElement('div'); el.className = `toast${error ? ' error' : ''}`; el.innerHTML = `${icon(error ? 'alert' : 'check')}<span>${esc(message)}</span>`;
  $('#toast-stack').append(el); setTimeout(() => el.remove(), 5500);
}
async function api(url, options = {}) {
  const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), options.timeout || 30000);
  const relay = () => controller.abort(); options.signal?.addEventListener('abort', relay, { once:true });
  if (options.signal?.aborted) controller.abort();
  const headers = { ...options.headers };
  if (state.csrf) headers['X-CSRF-Token'] = state.csrf;
  let body = options.body;
  if (body && !(body instanceof Blob) && !(body instanceof ArrayBuffer)) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(body); }
  try {
    const response = await fetch(url, { method:options.method || 'GET', credentials:'same-origin', headers, body, signal:controller.signal });
    const result = await response.json().catch(() => ({ error:'Server javobini o‘qib bo‘lmadi.' }));
    if (!response.ok) { const error = new Error(result.error || 'So‘rov bajarilmadi.'); error.status = response.status; error.code = result.code; throw error; }
    return result;
  } catch (error) {
    if (error.name === 'AbortError') throw Object.assign(new Error('So‘rov to‘xtadi yoki vaqt tugadi. Qayta urining.'), { code:'ABORTED' });
    if (error instanceof TypeError) throw new Error('Server bilan aloqa yo‘q. Server va tarmoqni tekshiring.');
    throw error;
  } finally { clearTimeout(timeout); options.signal?.removeEventListener('abort', relay); }
}
function btn(label, action, style = '', extra = '') { return `<button class="btn ${style}" data-action="${action}" ${extra}>${label}</button>`; }
function ib(name, title, action, extra = '') { return `<button class="icon-btn${action.includes('purge') ? ' danger' : ''}" title="${title}" aria-label="${title}" data-action="${action}" ${extra}>${icon(name)}</button>`; }
function empty(title, description, symbol = 'files', action = '', compact = false) { return `<div class="empty${compact ? ' compact' : ''}"><div class="empty-icon">${icon(symbol)}</div><h3>${title}</h3><p>${description}</p>${action}</div>`; }
function head(title, description, actions = '') { return `<div class="page-head"><div><h1>${title}</h1><p>${description}</p></div><div class="actions">${actions}</div></div>`; }
function showModal(title, body, footer = '', onsubmit) {
  if (modal.open) modal.close();
  modal.innerHTML = `<div class="modal-head"><h2>${title}</h2>${ib('close','Yopish','close-modal')}</div><form id="modal-form"><div class="modal-body">${body}<div id="modal-error" class="form-error hidden" role="alert"></div></div>${footer ? `<div class="modal-foot">${footer}</div>` : ''}</form>`;
  $('#modal-form').onsubmit = async event => { event.preventDefault(); if (!onsubmit) return; const button = event.submitter; if (button) button.disabled = true; $('#modal-error').classList.add('hidden'); try { await onsubmit(new FormData(event.target)); } catch (error) { $('#modal-error').textContent = error.message; $('#modal-error').classList.remove('hidden'); } finally { if (button?.isConnected) button.disabled = false; } };
  modal.showModal();
}
modal.addEventListener('close', () => { if (modalResolve) { modalResolve(false); modalResolve = null; } });
const cancelButton = () => btn('Bekor qilish', 'close-modal', '', 'type="button"');
function confirmAction(title, description, label = 'Tasdiqlash', danger = false) {
  return new Promise(resolve => {
    showModal(title, `<p>${description}</p>`, `${cancelButton()}<button class="btn ${danger ? 'danger' : 'primary'}" type="submit">${label}</button>`, () => { modalResolve = null; modal.close(); resolve(true); }); modalResolve = resolve;
  });
}
function navigate(page, params = {}) { const qs = new URLSearchParams(Object.entries(params).filter(([,v]) => v !== '' && v !== undefined)); const hash = `#/${page}${qs.size ? '?' + qs : ''}`; if (location.hash === hash) renderPage(); else location.hash = hash; }

function authScreen(initialized) {
  if (!initialized) return setupScreen(false);
  return commerce.entry().catch(e => { toast(e.message, true); setupScreen(true); });
}
function setupScreen(initialized) {
  state.user = null;
  $('#app').innerHTML = `<main class="auth"><section class="auth-story"><a class="brand" href="/"><img src="/icon.svg" alt=""><span>Orbit <span>Storage</span></span></a><div><div class="eyebrow">Sizning shaxsiy obyekt omboringiz</div><h1>Fayllaringiz uchun joy.<br><em>Xotirjam ishlash<br>uchun imkon.</em></h1><p>Hujjatlar, rasmlar va loyihalarni bir joyda saqlang. Har bir fayl ustidan nazorat o‘zingizda.</p><div class="auth-features"><div class="flex">${icon('shield')}Yopiq bucketlar va boshqariladigan kirish</div><div class="flex">${icon('restore')}Yuklashni davom ettirish va fayl versiyalari</div><div class="flex">${icon('server')}Fayllar o‘z serveringizda saqlanadi</div></div><div class="orbit-art" aria-hidden="true"><div></div><div></div><div></div>${icon('bucket')}</div></div><div class="auth-footer"><span>Orbit Storage · 3.0</span><span>S3 uslubidagi saqlash</span></div></section><section class="auth-form-wrap"><div class="auth-card"><div class="auth-badge">${icon(initialized ? 'lock' : 'server')}${initialized ? 'Boshqaruv paneli' : 'Birinchi sozlash'}</div><h2>${initialized ? 'Yana xush kelibsiz' : 'O‘z omboringizni yarating'}</h2><p>${initialized ? 'Fayllaringizni boshqarish uchun hisobingizga kiring.' : 'Administrator hisobini yarating. Keyingi safar shu login va parol bilan kirasiz.'}</p><form id="auth-form" class="form"><div class="field"><label for="username">Login</label><input id="username" name="username" autocomplete="username" placeholder="Masalan, usmonali" required minlength="3" maxlength="40" pattern="[a-zA-Z0-9_.\\-]{3,40}"></div><div class="field"><label for="password">Parol</label><div class="password-wrap"><input id="password" name="password" type="password" autocomplete="${initialized ? 'current-password' : 'new-password'}" placeholder="${initialized ? 'Parolingizni kiriting' : 'Kamida 10 ta belgi'}" required minlength="${initialized ? 1 : 10}" maxlength="128">${ib('eye','Parolni ko‘rsatish','password-toggle','type="button"')}</div>${initialized ? '' : '<small>O‘zingiz biladigan kuchli parol tanlang va saqlab qo‘ying.</small>'}</div>${initialized ? '' : '<div class="field"><label for="confirm-password">Parolni takrorlang</label><input id="confirm-password" name="confirm" type="password" autocomplete="new-password" placeholder="Parolni yana bir marta kiriting" required></div>'}<div id="auth-error" class="form-error hidden" role="alert"></div><button class="btn primary" type="submit">${initialized ? 'Tizimga kirish' : 'Hisob yaratish'}</button></form><div class="auth-note">${icon('shield')}<span>${initialized ? 'Hisobingiz faqat ushbu serverga tegishli.' : 'Standart parol yo‘q. Administratorni faqat server kompyuterida yaratish mumkin.'}</span></div></div></section></main>`;
  $('#auth-form').onsubmit = async event => {
    event.preventDefault(); const form = new FormData(event.target), button = event.submitter;
    $('#auth-error').classList.add('hidden'); button.disabled = true;
    try {
      if (!initialized && form.get('password') !== form.get('confirm')) throw new Error('Parollar bir xil emas.');
      const result = await api(initialized ? '/api/login' : '/api/setup', { method:'POST', body:{ username:form.get('username'), password:form.get('password') } });
      state.user = result.user; state.csrf = result.csrf; shell(); await renderPage();
    } catch (error) { $('#auth-error').textContent = error.message; $('#auth-error').classList.remove('hidden'); }
    finally { button.disabled = false; }
  };
}
function shell() {
  $('#app').innerHTML = `<div class="layout"><aside class="sidebar" id="sidebar"><a href="#/overview" class="brand"><img src="/icon.svg" alt=""><span>Orbit <span>Storage</span></span></a><p class="nav-label">ISH MAYDONI</p><nav class="nav" aria-label="Asosiy navigatsiya">${[['overview','grid','Umumiy ko‘rinish'],['buckets','bucket','Bucketlar'],['objects','files','Barcha obyektlar'],['uploads','upload','Yuklashlar'],['shares','link','Ulashilgan havolalar']].map(([id,i,label]) => `<a href="#/${id}" class="nav-link" data-nav="${id}">${icon(i)}${label}${id === 'uploads' ? '<span class="count" id="upload-count">0</span>' : ''}</a>`).join('')}</nav><div class="nav-divider"></div><p class="nav-label">BOSHQARUV</p><nav class="nav" aria-label="Boshqaruv">${[['billing','server','Tarif va to‘lovlar'],...(state.user.role === 'admin' ? [['admin-billing','shield','Billing boshqaruvi']] : []),['activity','activity','Faoliyat tarixi'],['trash','trash','Savatcha'],['settings','settings','Sozlamalar']].map(([id,i,label]) => `<a href="#/${id}" class="nav-link" data-nav="${id}">${icon(i)}${label}</a>`).join('')}</nav><div class="sidebar-bottom"><div class="storage-mini"><div class="flex between"><span class="label">Saqlash maydoni</span>${icon('server')}</div><progress id="sidebar-progress" max="100" value="0"></progress><div class="small" id="sidebar-usage">Hisoblanmoqda…</div></div><div class="sidebar-profile"><div class="avatar">${esc(state.user.username.slice(0,2).toUpperCase())}</div><div class="grow"><div class="name truncate">${esc(state.user.username)}</div><div class="small">${state.user.role === 'admin' ? 'Administrator' : 'Shaxsiy hisob'}</div></div>${ib('logout','Tizimdan chiqish','logout')}</div></div></aside><main class="main"><header class="topbar"><div class="flex">${ib('menu','Menyuni ochish','menu').replace('class="icon-btn"','class="icon-btn mobile-menu"')}<div class="breadcrumb"><span class="prefix">Ish maydoni</span>${icon('chevron')}<strong id="breadcrumb">Umumiy ko‘rinish</strong></div></div><div class="top-tools"><form id="global-search" class="global-search">${icon('search')}<input aria-label="Barcha fayllardan qidirish" placeholder="Faylni qidirish…"><kbd>/</kbd></form><span class="connection" id="connection">Server faol</span><span class="tool-separator"></span>${ib(state.theme === 'dark' ? 'sun':'moon','Rang rejimini almashtirish','theme')}<div class="avatar">${esc(state.user.username.slice(0,1).toUpperCase())}</div></div></header><div id="page" class="content"></div></main><button id="upload-float" class="upload-float hidden" data-action="go-uploads"></button></div>`;
  $('#global-search').onsubmit = event => { event.preventDefault(); navigate('objects', { q:$('#global-search input').value.trim() }); };
}
function updateSidebar(stats) {
  if (!stats || !$('#sidebar-usage')) return; state.stats = stats;
  $('#sidebar-usage').textContent = `${bytes(stats.used_bytes)} / ${bytes(stats.quota_bytes)} ishlatilgan`;
  $('#sidebar-progress').value = Math.min(100, stats.used_bytes / stats.quota_bytes * 100);
}
function footer() { return '<footer class="footer"><span>Orbit Storage · Sizning fayllaringiz, sizning serveringiz.</span><span>Mahalliy obyekt saqlash tizimi</span></footer>'; }
async function renderPage() {
  if (!state.user) return;
  const id = ++state.renderId; drawer.close(); $('#sidebar')?.classList.remove('open');
  const route = new URL(location.hash.slice(1) || '/billing', location.origin);
  state.page = route.pathname.slice(1); state.query = route.searchParams;
  if (!['overview','buckets','objects','uploads','shares','activity','trash','settings','billing','admin-billing','checkout'].includes(state.page)) state.page = 'overview';
  state.objectPage = 1; state.activityPage = 1;
  document.querySelectorAll('[data-nav]').forEach(el => { el.classList.toggle('active', el.dataset.nav === state.page); if (el.dataset.nav === state.page) el.setAttribute('aria-current','page'); else el.removeAttribute('aria-current'); });
  $('#breadcrumb').textContent = {overview:'Umumiy ko‘rinish',buckets:'Bucketlar',objects:'Obyektlar',uploads:'Yuklashlar',shares:'Ulashilgan havolalar',activity:'Faoliyat tarixi',trash:'Savatcha',settings:'Sozlamalar',billing:'Tarif va to‘lovlar','admin-billing':'Billing boshqaruvi',checkout:'To‘lov'}[state.page];
  $('#page').innerHTML = '<div class="skeleton" aria-label="Yuklanmoqda"></div>';
  try {
    const [buckets, stats] = await Promise.all([api('/api/buckets'), api('/api/stats')]);
    if (id !== state.renderId) return; state.buckets = buckets.items; updateSidebar(stats);
    if (state.page === 'overview') overview(stats);
    else if (state.page === 'buckets') bucketsPage();
    else if (state.page === 'objects' || state.page === 'trash') await objectsPage();
    else if (state.page === 'uploads') await uploadsPage(id);
    else if (state.page === 'shares') await sharesPage(id);
    else if (state.page === 'activity') await activityPage();
    else if (state.page === 'settings') await settingsPage(id);
    else if (state.page === 'billing') await commerce.page(id);
    else if (state.page === 'checkout') await commerce.checkout(id);
    else if (state.page === 'admin-billing') await commerce.admin(id);
    paintQueue();
    document.querySelectorAll('[data-height]').forEach(el => el.style.height = el.dataset.height + 'px');
    document.querySelectorAll('[data-percent]').forEach(el => el.style.setProperty('--percent', el.dataset.percent + '%'));
  } catch (error) {
    if (id !== state.renderId) return;
    if (error.status === 401) { state.tasks.forEach(t => {t.pause = true;}); authScreen(true); return; }
    $('#page').innerHTML = empty('Sahifa yuklanmadi', esc(error.message), 'alert', btn('Qayta urinish','refresh','primary'));
  }
}
function statCard(title, value, symbol, foot, color = '') { return `<section class="stat-card"><div class="stat-top"><span>${title}</span><span class="stat-icon ${color}">${icon(symbol)}</span></div><div class="value">${value}</div><div class="stat-foot">${foot}</div></section>`; }
function fileRows(items, compact = false, trash = false) {
  return items.map(o => `<tr><td><div class="file-cell">${fileIcon(o.key,o.mime)}<div class="grow"><button class="file-name" data-action="detail" data-id="${o.id}" title="${esc(o.key)}">${esc(o.key.split('/').pop())}</button><div class="file-sub">${esc(compact ? o.bucket_name : o.key.includes('/') ? o.key.slice(0,o.key.lastIndexOf('/')) : o.mime)}</div></div></div></td>${compact ? '' : `<td><a class="pill gray" href="#/objects?bucket=${o.bucket_id}">${esc(o.bucket_name)}</a></td>`}<td class="muted">${bytes(o.size)}</td><td class="muted ${compact ? '' : 'optional-col'}">${compact ? esc(relative(o.updated_at)) : esc(date(o.updated_at))}</td>${compact ? '' : `<td><span class="pill gray">v${o.version_number}</span></td>`}<td><div class="table-actions">${trash ? `${ib('restore','Tiklash','restore',`data-id="${o.id}"`)}${ib('trash','Butunlay o‘chirish','purge',`data-id="${o.id}"`)}` : `<a class="icon-btn" href="/api/objects/${o.id}/download" title="Yuklab olish" aria-label="Yuklab olish">${icon('download')}</a>${ib('link','Havola yaratish','share',`data-id="${o.id}"`)}${compact ? '' : ib('trash','Savatchaga o‘tkazish','trash',`data-id="${o.id}"`)}`}</div></td></tr>`).join('');
}
function activityRows(items, compact = true) { return items.map(item => `<div class="activity-item"><span class="activity-icon">${icon(item.action.startsWith('bucket') ? 'bucket' : item.action.startsWith('share') ? 'link' : item.action.includes('trash') || item.action.includes('purge') ? 'trash' : item.action.startsWith('account') ? 'shield' : 'upload')}</span><div class="grow"><p>${esc(labels[item.action] || item.action)}${compact ? '' : ` <span class="pill gray">${esc(item.action)}</span>`}</p><p class="muted truncate" title="${esc(item.target)}">${esc(item.target)}</p><small>${esc(compact ? relative(item.created_at) : date(item.created_at))}${item.detail ? ` · ${esc(item.detail)}` : ''}</small></div></div>`).join(''); }
function overview(stats) {
  const percent = Math.min(100, stats.used_bytes / stats.quota_bytes * 100);
  const daily = Array.from({ length:7 }, (_, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() - 6 + i); const key = d.toISOString().slice(0,10); return { day:['Yak','Du','Se','Chor','Pay','Ju','Sha'][d.getUTCDay()], count:stats.daily.find(x=>x.day === key)?.count || 0 }; });
  const max = Math.max(1, ...daily.map(x=>x.count));
  $('#page').innerHTML = `${head('Umumiy ko‘rinish','Fayllaringiz, saqlash maydoni va so‘nggi faoliyat — bir joyda.',`${btn(`${icon('plus')}Bucket yaratish`,'new-bucket')}${btn(`${icon('upload')}Fayl yuklash`,'upload','primary')}`)}<div class="summary-grid">${statCard('Saqlangan ma’lumot',bytes(stats.used_bytes),'server',`${bytes(stats.quota_bytes)} limitdan ${percent.toFixed(1)}%`)}${statCard('Jami obyektlar',fmt(stats.objects),'files',`${fmt(stats.versions)} ta saqlangan versiya`,'teal')}${statCard('Bucketlar',fmt(stats.buckets),'bucket','<span class="green">Barchasi yopiq</span>','purple')}${statCard('Faol havolalar',fmt(stats.shares),'link','Muddati cheklangan ulashish','orange')}</div><div class="dashboard-grid"><div><section class="panel"><div class="panel-head"><div><h2>Sizning bucketlaringiz</h2><p>Fayllarni loyihalar bo‘yicha tartiblang</p></div><a class="btn text" href="#/buckets">Barchasi</a></div><div class="panel-body">${state.buckets.length ? `<div class="bucket-mini-grid">${state.buckets.slice(0,3).map(b => `<button class="bucket-mini" data-action="open-bucket" data-id="${b.id}"><span class="bucket-symbol">${icon('bucket')}</span><h3>${esc(b.name)}</h3><div class="meta"><span>${fmt(b.object_count)} obyekt</span><span>${bytes(b.size)}</span></div><span class="pill gray">${icon('lock')}Yopiq</span></button>`).join('')}</div>` : empty('Birinchi bucketingizni yarating','Bucket — fayllarni bir guruhda saqlash uchun joy. Masalan: hujjatlar yoki loyihalar.','bucket',btn(`${icon('plus')}Bucket yaratish`,'new-bucket','primary'),true)}</div></section><section class="panel section-gap"><div class="panel-head"><div><h2>So‘nggi obyektlar</h2><p>Yaqinda qo‘shilgan yoki yangilangan fayllar</p></div><a class="btn text" href="#/objects">Barchasi</a></div>${stats.recent.length ? `<div class="table-wrap dashboard-table"><table class="file-table"><thead><tr><th>Fayl nomi</th><th>Hajmi</th><th>Yangilangan</th><th aria-label="Amallar"></th></tr></thead><tbody>${fileRows(stats.recent,true)}</tbody></table></div>` : empty('Hali fayllar yo‘q','Bucketingizni tanlang va birinchi faylingizni yuklang.','upload',btn('Fayl yuklash','upload','primary'),true)}</section><section class="panel section-gap"><div class="panel-head"><div><h2>Yuklash faolligi</h2><p>Oxirgi 7 kun · yuklangan fayl versiyalari · UTC</p></div><span class="pill gray">${fmt(daily.reduce((s,x)=>s+x.count,0))} ta</span></div><div class="panel-body"><div class="bars">${daily.map(x => `<div class="bar-col" title="${esc(x.day)}: ${x.count} fayl"><div class="bar-fill" data-height="${Math.max(3,x.count/max*70)}"></div><span>${esc(x.day)}</span></div>`).join('')}</div></div></section></div><div class="dashboard-side"><section class="panel"><div class="panel-head"><h2>Saqlash maydoni</h2>${icon('server')}</div><div class="panel-body"><div class="storage-chart" data-percent="${percent}"><div class="inner"><strong>${bytes(stats.used_bytes)}</strong><small>${bytes(stats.quota_bytes)} dan foydalanilgan</small></div></div><div class="storage-legend"><div class="legend-row"><span class="name"><i class="swatch"></i>Joriy fayllar</span><strong>${bytes(stats.current_bytes)}</strong></div><div class="legend-row"><span class="name"><i class="swatch light"></i>Versiyalar va savatcha</span><strong>${bytes(stats.used_bytes-stats.current_bytes)}</strong></div><div class="legend-row"><span class="name"><i class="swatch gray"></i>Qolgan limit</span><strong>${bytes(Math.max(0,stats.quota_bytes-stats.used_bytes))}</strong></div></div><div class="hint storage-hint">${icon('shield')}<span>Fayllar sukut bo‘yicha yopiq. Kirishni ulashish havolasi orqali boshqarasiz.</span></div></div></section><section class="panel section-gap"><div class="panel-head"><h2>So‘nggi faoliyat</h2><a class="btn text" href="#/activity">Barchasi</a></div><div class="panel-body"><div class="activity-list">${activityRows(stats.activity.slice(0,4)) || '<p class="small muted">Hali faoliyat yo‘q.</p>'}</div></div></section></div></div>${footer()}`;
}
function bucketsPage() {
  $('#page').innerHTML = `${head('Bucketlar',`${fmt(state.buckets.length)} ta bucket · barcha bucketlar yopiq`,btn(`${icon('plus')}Bucket yaratish`,'new-bucket','primary'))}${state.buckets.length ? `<div class="buckets-grid">${state.buckets.map(b=>`<section class="bucket-card"><div class="flex between"><span class="bucket-symbol">${icon('bucket')}</span><div class="flex"><span class="pill green">${icon('lock')}Yopiq</span>${ib('trash','Bo‘sh bucketni o‘chirish','delete-bucket',`data-id="${b.id}"`)}</div></div><h2>${esc(b.name)}</h2><p>${esc(b.description || 'Fayllar va loyihalar uchun saqlash maydoni.')}</p><div class="bucket-stats"><div><small>Obyektlar</small><strong>${fmt(b.object_count)}</strong></div><div><small>Joriy hajm</small><strong>${bytes(b.size)}</strong></div><div><small>Versiyalash</small><strong>Yoqilgan</strong></div></div><div class="flex between"><span class="small muted">${new Date(b.created_at).toLocaleDateString('uz-UZ')}</span>${btn('Ochish','open-bucket','sm',`data-id="${b.id}"`)}</div></section>`).join('')}</div>` : `<section class="panel">${empty('Fayllaringiz uchun joy oching','Har bir loyiha yoki fayl turi uchun alohida bucket yarating.','bucket',btn('Birinchi bucketni yaratish','new-bucket','primary'))}</section>`}${footer()}`;
}
async function objectsPage() {
  const trash = state.page === 'trash', bucket = state.buckets.find(x=>x.id === state.query.get('bucket'));
  $('#page').innerHTML = `${head(trash ? 'Savatcha' : bucket ? esc(bucket.name) : 'Barcha obyektlar',trash ? 'Faylni tiklang yoki diskdan butunlay o‘chiring.' : bucket ? 'Yopiq bucket · versiyalash yoqilgan' : 'Barcha bucketlardagi fayllarni toping va boshqaring.',trash ? '' : btn(`${icon('upload')}Fayl yuklash`,'upload','primary'))}<section class="panel"><div class="toolbar"><div class="search-box">${icon('search')}<input class="control" id="file-search" placeholder="Fayl nomi yoki yo‘lini qidiring…" aria-label="Fayllardan qidirish" value="${esc(state.query.get('q') || '')}"></div><select id="bucket-filter" class="control" aria-label="Bucket bo‘yicha filtrlash"><option value="">Barcha bucketlar</option>${state.buckets.map(b=>`<option value="${b.id}"${bucket?.id===b.id?' selected':''}>${esc(b.name)}</option>`).join('')}</select><select id="file-sort" class="control" aria-label="Fayllarni saralash"><option value="newest">Eng yangi</option><option value="oldest">Eng eski</option><option value="name">Nomi bo‘yicha</option><option value="largest">Hajmi bo‘yicha</option></select></div><div id="file-results"></div></section>${footer()}`;
  let timer;
  $('#file-search').addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>{state.objectPage=1;loadFiles().catch(e=>toast(e.message,true));},250);});
  for (const id of ['bucket-filter','file-sort']) $('#'+id).onchange=()=>{state.objectPage=1;loadFiles().catch(e=>toast(e.message,true));};
  await loadFiles();
}
async function loadFiles() {
  if (!$('#file-results')) return;
  const request = ++state.objectRequest, trash = state.page==='trash';
  const qs = new URLSearchParams({q:$('#file-search').value,bucket:$('#bucket-filter').value,sort:$('#file-sort').value,page:state.objectPage,trash:trash?'1':'0'});
  const result = await api('/api/objects?'+qs);
  if (request !== state.objectRequest || !$('#file-results')) return;
  $('#file-results').innerHTML = result.items.length ? `<div class="table-wrap"><table class="file-table"><thead><tr><th>Fayl nomi</th><th>Bucket</th><th>Hajmi</th><th class="optional-col">Yangilangan</th><th>Versiya</th><th aria-label="Amallar"></th></tr></thead><tbody>${fileRows(result.items,false,trash)}</tbody></table></div><div class="pagination"><span>${fmt(result.total)} ta fayl · ${result.page} / ${result.pages} sahifa</span><div class="flex">${btn('Oldingi','files-prev','sm',result.page<=1?'disabled':'')}${btn('Keyingi','files-next','sm',result.page>=result.pages?'disabled':'')}</div></div>` : empty(trash?'Savatcha bo‘sh':'Fayllar topilmadi',trash?'O‘chirilgan fayllar bu yerda saqlanadi.':'Qidiruvni o‘zgartiring yoki ushbu bucketga fayl yuklang.',trash?'trash':'search',trash?'':btn('Fayl yuklash','upload','primary'));
}
function newBucket() {
  showModal('Yangi bucket',`<div class="form"><div class="field"><label for="bucket-name">Bucket nomi</label><input id="bucket-name" name="name" placeholder="Masalan, mening-loyihalarim" minlength="3" maxlength="63" pattern="[a-z0-9][a-z0-9\\-]{1,61}[a-z0-9]" required autofocus><small>3–63 ta kichik lotin harfi, raqam yoki chiziq.</small></div><div class="field"><label for="bucket-description">Izoh <span class="muted">(ixtiyoriy)</span></label><input id="bucket-description" name="description" placeholder="Bu yerda nimalar saqlanadi?" maxlength="250"></div><div class="hint">${icon('lock')}Bucket yopiq yaratiladi. Fayllarning oldingi versiyalari saqlanadi.</div></div>`,`${cancelButton()}<button class="btn primary" type="submit">Bucket yaratish</button>`,async form=>{const result=await api('/api/buckets',{method:'POST',body:Object.fromEntries(form)});modal.close();toast('Bucket yaratildi.');navigate('objects',{bucket:result.id});});
}
async function detail(id) {
  const o = await api(`/api/objects/${id}`);
  drawer.innerHTML = `<div class="modal-head"><h2>Fayl ma’lumotlari</h2>${ib('close','Yopish','close-drawer')}</div><div class="detail-hero">${fileIcon(o.key,o.mime)}<div class="grow"><h3>${esc(o.key.split('/').pop())}</h3><p class="small muted">${esc(o.bucket_name)} · ${bytes(o.size)}</p></div></div><div class="detail-actions">${o.deleted_at ? `${btn(`${icon('restore')}Tiklash`,'restore','primary',`data-id="${o.id}"`)}${btn('Butunlay o‘chirish','purge','danger',`data-id="${o.id}"`)}` : `<a class="btn primary" href="/api/objects/${o.id}/download">${icon('download')}Yuklab olish</a>${btn(`${icon('link')}Ulashish`,'share','',`data-id="${o.id}"`)}${ib('trash','Savatchaga o‘tkazish','trash',`data-id="${o.id}"`)}`}</div>${!o.deleted_at && /^image\/(png|jpeg|webp|gif|avif)$/.test(o.mime) ? `<div class="detail-section"><img class="preview-img" src="/api/objects/${o.id}/download?inline=1" alt="Fayl tasviri"></div>`:''}<div class="detail-section"><h3>Obyekt haqida</h3>${[['Kalit (key)',o.key],['Bucket',o.bucket_name],['Hajmi',bytes(o.size)],['Turi',o.mime],['Yangilangan',date(o.updated_at)],['Joriy versiya',`v${o.version_number}`],['Holati',o.deleted_at?'Savatchada':'Yopiq']].map(([k,v])=>`<div class="setting-row"><span>${k}</span><strong>${esc(v)}</strong></div>`).join('')}<div class="flex between section-gap"><span class="small">SHA-256 tekshiruv qiymati</span>${ib('copy','SHA-256 nusxalash','copy',`data-value="${o.sha256}"`)}</div><div class="checksum mono">${o.sha256}</div></div><div class="detail-section"><h3>Versiyalar <span class="pill gray">${o.versions.length}</span></h3>${o.versions.map(v=>`<div class="version-row"><span class="activity-icon">${icon('clock')}</span><div class="grow"><strong>Versiya ${v.number}</strong> ${v.id===o.latest_version?'<span class="pill green">Joriy</span>':''}<p>${bytes(v.size)} · ${esc(date(v.created_at))}</p></div>${!o.deleted_at?`<a class="icon-btn" href="/api/objects/${o.id}/download?version=${v.id}" aria-label="Versiyani yuklab olish" title="Versiyani yuklab olish">${icon('download')}</a>`:''}${v.id!==o.latest_version?ib('restore','Ushbu versiyani tiklash','restore-version',`data-id="${o.id}" data-version="${v.id}"`):''}</div>`).join('')}</div>`;
  if (!drawer.open) drawer.showModal();
}
function shareDialog(id) {
  showModal('Faylni havola bilan ulashish',`<div class="form"><p class="small muted">Havolaga ega bo‘lgan odam faylning joriy versiyasini login qilmasdan yuklab olishi mumkin.</p><div class="field"><label for="share-hours">Havola qancha vaqt ishlasin?</label><select name="hours" id="share-hours"><option value="1">1 soat</option><option value="24">24 soat</option><option value="168">7 kun</option></select></div></div>`,`${cancelButton()}<button class="btn primary" type="submit">Havola yaratish</button>`,async form=>{const result=await api(`/api/objects/${id}/share`,{method:'POST',body:{hours:Number(form.get('hours'))}});const link=location.origin+result.path;showModal('Havola tayyor',`<p>${esc(date(result.expires_at))} gacha amal qiladi. Istalgan vaqtda “Ulashilgan havolalar” sahifasida bekor qilishingiz mumkin.</p><div class="secret-box">${esc(link)}</div>`,`${btn('Yopish','close-modal','','type="button"')}${btn(`${icon('copy')}Nusxalash`,'copy','primary',`type="button" data-value="${esc(link)}"`)}`);});
}
async function sharesPage(renderId) {
  const result = await api('/api/shares'); if(renderId!==state.renderId)return;
  $('#page').innerHTML = `${head('Ulashilgan havolalar','Fayllarga vaqtinchalik kirishni boshqaring. Havola yaratilgan versiyaga bog‘lanadi.',btn(`${icon('refresh')}Yangilash`,'refresh'))}<section class="panel">${result.items.length?`<div class="table-wrap"><table><thead><tr><th>Fayl</th><th>Holati</th><th>Tugash vaqti</th><th>So‘rovlar</th><th></th></tr></thead><tbody>${result.items.map(s=>`<tr><td><div class="file-name">${esc(s.key)}</div><div class="file-sub">${esc(s.bucket_name)} · v${s.version_number}</div></td><td><span class="pill ${s.expires_at>Date.now()?'green':'gray'}">${s.expires_at>Date.now()?'Faol':'Muddati tugagan'}</span></td><td class="muted">${esc(date(s.expires_at))}</td><td>${fmt(s.downloads)}</td><td>${btn('Bekor qilish','revoke-share','sm',`data-id="${s.id}"`)}</td></tr>`).join('')}</tbody></table></div>`:empty('Hali havolalar yo‘q','Fayl yonidagi havola belgisini bosing va ulashish muddatini tanlang.','link',`<a class="btn primary" href="#/objects">Fayllarni ochish</a>`)}</section><div class="hint section-gap">${icon('info')}Havolaning o‘zi faqat yaratilganda ko‘rsatiladi. Yuklab olish so‘rovlari soniga takroriy yoki bo‘lakli so‘rovlar ham kirishi mumkin.</div>${footer()}`;
}
async function activityPage() {
  $('#page').innerHTML=`${head('Faoliyat tarixi','Yuklash, o‘chirish, kirish va ulashish amallari.',btn(`${icon('refresh')}Yangilash`,'refresh'))}<section class="panel"><div id="activity-results"></div></section>${footer()}`; await loadActivity();
}
async function loadActivity() {
  const page=state.activityPage,result=await api(`/api/activity?page=${page}`);if(!$('#activity-results')||page!==state.activityPage)return;
  $('#activity-results').innerHTML=`<div class="panel-body section-gap"><div class="activity-list">${activityRows(result.items,false)||'<p class="muted">Hali faoliyat yo‘q.</p>'}</div></div><div class="pagination"><span>${fmt(result.total)} ta yozuv · ${page}-sahifa</span><div class="flex">${btn('Oldingi','activity-prev','sm',page<=1?'disabled':'')}${btn('Keyingi','activity-next','sm',page*30>=result.total?'disabled':'')}</div></div>`;
}
async function settingsPage(renderId) {
  const [system, keys] = await Promise.all([api('/api/system'),api('/api/keys')]);if(renderId!==state.renderId)return;
  $('#page').innerHTML=`${head('Sozlamalar','Server holati, hisob xavfsizligi va dasturiy kirish.',btn(`${icon('refresh')}Yangilash`,'refresh'))}<div class="settings-grid"><div class="stack"><section class="panel"><div class="panel-head"><h2>Server holati</h2><span class="pill green">Faol</span></div><div class="panel-body"><div class="status-block">${icon('server')}<div><strong>Orbit Storage ${system.version}</strong><p>${Math.floor(system.uptime/3600)} soat ${Math.floor(system.uptime%3600/60)} daqiqadan beri faol</p></div></div>${[['Node.js',system.node],['Xotira (RSS)',bytes(system.memory_bytes)],['Diskdagi bo‘sh joy',bytes(system.disk_free)],['Saqlash limiti',bytes(system.quota_bytes)],['Bitta fayl limiti',bytes(system.max_file_bytes)],['Yuklash bo‘lagi',bytes(system.chunk_bytes)],['Faol birlashtirishlar',system.active_workers],['HTTP so‘rovlar',fmt(system.requests)],['Server xatolari (5xx)',fmt(system.errors)],['So‘nggi 200 so‘rov · p95',`${system.p95_ms} ms`],['Ma’lumotlar papkasi',system.storage_path]].map(([k,v])=>`<div class="setting-row"><span>${k}</span><strong>${esc(v)}</strong></div>`).join('')}</div></section><section class="panel"><div class="panel-head"><h2>Zaxira nusxa</h2>${icon('shield')}</div><div class="panel-body"><p class="small muted">Serverni Ctrl+C bilan to‘xtating, so‘ng VS Code terminalida quyidagini bajaring. Nusxa “backups” papkasiga yoziladi.</p><pre class="api-example">npm run backup</pre><p class="small muted section-gap">Boshqa diskka saqlash va tiklash tartibi README_UZ.md ichida berilgan.</p></div></section></div><div class="stack"><section class="panel"><div class="panel-head"><h2>Hisob xavfsizligi</h2>${icon('lock')}</div><div class="panel-body"><form id="password-form" class="form"><div class="field"><label for="current-password">Joriy parol</label><input type="password" id="current-password" name="current" autocomplete="current-password" required maxlength="128"></div><div class="field"><label for="new-password">Yangi parol</label><input type="password" id="new-password" name="password" autocomplete="new-password" required minlength="10" maxlength="128" placeholder="Kamida 10 ta belgi"></div><div class="field"><label for="repeat-password">Yangi parolni takrorlang</label><input type="password" id="repeat-password" name="confirm" autocomplete="new-password" required></div><button class="btn primary" type="submit">Parolni yangilash</button></form></div></section><section class="panel"><div class="panel-head"><h2>API kalitlari</h2>${btn(`${icon('plus')}Yaratish`,'new-key','sm')}</div><div class="panel-body">${keys.items.map(k=>`<div class="key-row"><span class="activity-icon">${icon('key')}</span><div class="grow"><strong>${esc(k.label)}</strong> <span class="pill gray">${k.scope==='read'?'O‘qish':'O‘qish / yozish'}</span><p class="mono">${esc(k.prefix)}…</p><p>${k.last_used?'Oxirgi: '+esc(date(k.last_used)):'Hali ishlatilmagan'}</p></div>${ib('trash','Kalitni bekor qilish','revoke-key',`data-id="${k.id}"`)}</div>`).join('')||'<p class="small muted">API kalitlari hali yaratilmagan.</p>'}<pre class="api-example">GET /api/buckets\nAuthorization: Bearer orb_…</pre><div class="hint section-gap">${icon('info')}Bu loyiha REST API taqdim etadi. AWS SDK / SigV4 protokoli qo‘llanmaydi.</div></div></section></div></div>${footer()}`;
  if(state.user.role !== 'admin') { const column=$('.settings-grid > .stack'); column.innerHTML=`<section class="panel account-system"><div class="panel-head"><h2>Hisob ma’lumotlari</h2></div><div class="panel-body">${[['Login',state.user.username],['Saqlash limiti',bytes(system.quota_bytes)],['Bitta fayl limiti',bytes(system.max_file_bytes)],['Yuklash bo‘lagi',bytes(system.chunk_bytes)]].map(([k,v])=>`<div class="setting-row"><span>${k}</span><strong>${esc(v)}</strong></div>`).join('')}<a class="btn primary section-gap" href="#/billing">Tarif va to‘lovlar</a></div></section>`; }
  $('#password-form').onsubmit=async event=>{event.preventDefault();const button=event.submitter,form=new FormData(event.target);button.disabled=true;try{if(form.get('password')!==form.get('confirm'))throw new Error('Yangi parollar mos emas.');const result=await api('/api/password',{method:'POST',body:{current:form.get('current'),password:form.get('password')}});state.csrf=result.csrf;event.target.reset();toast('Parol yangilandi. Boshqa sessiyalar yopildi.');}catch(e){toast(e.message,true);}finally{button.disabled=false;}};
}
function newKey() {
  showModal('API kaliti yaratish',`<div class="form"><div class="field"><label for="key-label">Kalit nomi</label><input id="key-label" name="label" placeholder="Masalan, Python loyiha" required maxlength="50"></div><div class="field"><label for="key-scope">Ruxsat</label><select id="key-scope" name="scope"><option value="read">Faqat o‘qish va yuklab olish</option><option value="write">O‘qish, yuklash va o‘chirish</option></select></div></div>`,`${cancelButton()}<button class="btn primary" type="submit">Yaratish</button>`,async form=>{const result=await api('/api/keys',{method:'POST',body:Object.fromEntries(form)});showModal('API kalitini saqlab oling',`<p>Kalit faqat hozir to‘liq ko‘rsatiladi. Uni parol kabi sir saqlang.</p><div class="secret-box">${esc(result.token)}</div>`,`${btn('Yopish','close-key','','type="button"')}${btn(`${icon('copy')}Nusxalash`,'copy','primary',`type="button" data-value="${result.token}"`)}`);});
}

const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
const hex = buffer => [...new Uint8Array(buffer)].map(x=>x.toString(16).padStart(2,'0')).join('');
async function fingerprint(file) {
  const first = await file.slice(0,65536).arrayBuffer(), last = await file.slice(Math.max(0,file.size-65536)).arrayBuffer();
  const meta = new TextEncoder().encode(`${file.name}:${file.size}:${file.lastModified}:`), all = new Uint8Array(meta.length+first.byteLength+last.byteLength);
  all.set(meta);all.set(new Uint8Array(first),meta.length);all.set(new Uint8Array(last),meta.length+first.byteLength);
  return hex(await crypto.subtle.digest('SHA-256',all));
}
async function uploadDialog(initialFiles = []) {
  const result=await api('/api/buckets');state.buckets=result.items;
  if(!state.buckets.length){toast('Avval fayllar uchun bucket yarating.');newBucket();return;}
  let files=[...initialFiles];
  const bucketId=state.query.get('bucket')||$('#bucket-filter')?.value||state.buckets[0].id;
  showModal('Fayl yuklash',`<div class="form"><div class="field"><label for="upload-bucket">Bucket</label><select id="upload-bucket" name="bucket_id">${state.buckets.map(b=>`<option value="${b.id}"${b.id===bucketId?' selected':''}>${esc(b.name)}</option>`).join('')}</select></div><div class="field"><label for="upload-folder">Ichki papka <span class="muted">(ixtiyoriy)</span></label><input id="upload-folder" name="folder" placeholder="Masalan, loyihalar/2026" maxlength="400"><small>Bir xil nomdagi fayl yuklansa, yangi versiya saqlanadi.</small></div><label class="dropzone" id="dropzone" for="file-picker">${icon('upload')}<strong>Fayllarni shu yerga tashlang</strong><span>yoki tanlash uchun bosing</span><input id="file-picker" type="file" multiple class="hidden"></label><div id="picked-files" class="picked-files"></div><div class="hint">${icon('restore')}Aloqa uzilsa, shu fayl va papkani qayta tanlang. Yuklangan bo‘laklar tekshirilib, davom ettiriladi.</div></div>`,`${cancelButton()}<button class="btn primary" type="submit" id="upload-submit">Yuklashni boshlash</button>`,async form=>{
    if(!files.length)throw new Error('Kamida bitta fayl tanlang.');if(files.length>20)throw new Error('Bir safarda 20 tagacha fayl tanlang.');
    const folder=String(form.get('folder')).trim().replace(/\/+$/,'');
    if(folder&&(/^[\/]/.test(folder)||folder.includes('\\')||folder.split('/').some(x=>!x||x==='.'||x==='..')))throw new Error('Papka yo‘li noto‘g‘ri.');
    const bucket=form.get('bucket_id');
    const errors=[];
    for(const file of files){
      try{
        const key=folder?folder+'/'+file.name:file.name,fp=await fingerprint(file);
        const session=await api('/api/uploads',{method:'POST',body:{bucket_id:bucket,key,size:file.size,mime:file.type,fingerprint:fp}});
        let task=state.tasks.find(t=>t.id===session.id);
        if(task&&['uploading','finishing'].includes(task.status))continue;
        if(!task){task={id:session.id};state.tasks.push(task);}
        Object.assign(task,{file,key,bucket_id:bucket,bucket_name:state.buckets.find(b=>b.id===bucket)?.name||'',size:file.size,received:session.received,status:'queued',message:'Navbatda',pause:false});
      }catch(e){errors.push(`${file.name}: ${e.message}`);}
    }
    if(errors.length){pumpQueue();throw new Error(errors.join(' | '));}
    modal.close();navigate('uploads');pumpQueue();
  });
  const paint=()=>{$('#picked-files').innerHTML=files.map(f=>`<div><strong>${esc(f.name)}</strong><span>${bytes(f.size)}</span></div>`).join('');$('#upload-submit').disabled=!files.length;};
  $('#file-picker').onchange=event=>{files=[...event.target.files];paint();};
  $('#dropzone').ondragover=event=>{event.preventDefault();event.currentTarget.classList.add('drag');};
  $('#dropzone').ondragleave=event=>event.currentTarget.classList.remove('drag');
  $('#dropzone').ondrop=event=>{event.preventDefault();event.stopPropagation();event.currentTarget.classList.remove('drag');files=[...event.dataTransfer.files];paint();};paint();
}
async function retryCall(task, callback) {
  for(let attempt=0;;attempt++){
    if(task.pause)throw Object.assign(new Error('Yuklash to‘xtatildi.'),{paused:true});
    try{return await callback();}catch(error){
      if(task.pause)throw Object.assign(error,{paused:true});
      if(attempt>=3||([400,401,403,404,413,422,507].includes(error.status)))throw error;
      task.message=`Aloqa tiklanmoqda… (${attempt+1}/3)`;paintQueue();await delay(600*2**attempt);
    }
  }
}
async function runTask(task) {
  task.status='uploading';task.message='Fayl tekshirilmoqda…';task.started=Date.now();task.controller=new AbortController();paintQueue();
  try{
    let session=await retryCall(task,()=>api(`/api/uploads/${task.id}`));
    const initial=session.received;task.received=initial;
    if(session.state!=='complete'&&session.state!=='completing'){
      const parts=new Map(session.parts.map(p=>[p.number,p]));
      for(let n=0;n<Math.ceil(task.size/session.chunk_size);n++){
        if(task.pause)throw Object.assign(new Error('Yuklash to‘xtatildi.'),{paused:true});
        const chunk=task.file.slice(n*session.chunk_size,Math.min(task.size,(n+1)*session.chunk_size));
        const checksum=hex(await crypto.subtle.digest('SHA-256',await chunk.arrayBuffer()));
        const existing=parts.get(n);
        // Every skipped chunk is checked against the selected file, including middle chunks.
        if(existing&&existing.sha256===checksum)continue;
        if(existing)task.received-=existing.size;
        task.message='Yuklanmoqda…';paintQueue();
        await retryCall(task,()=>api(`/api/uploads/${task.id}/parts/${n}`,{method:'PUT',body:chunk,headers:{'Content-Type':'application/octet-stream','X-Chunk-SHA256':checksum},timeout:120000,signal:task.controller.signal}));
        task.received+=chunk.size;const elapsed=Math.max(1,(Date.now()-task.started)/1000);task.speed=Math.max(0,(task.received-initial)/elapsed);paintQueue();
      }
      if(task.pause)throw Object.assign(new Error('Yuklash to‘xtatildi.'),{paused:true});
      session=await retryCall(task,()=>api(`/api/uploads/${task.id}/complete`,{method:'POST'}));
    }
    task.status='finishing';task.message='Yaxlitlik tekshirilib, saqlanmoqda…';paintQueue();
    while(session.state==='completing') {await delay(650);session=await retryCall(task,()=>api(`/api/uploads/${task.id}`));}
    if(session.state!=='complete')throw new Error(session.error||'Fayl saqlanmadi. Qayta urinib ko‘ring.');
    task.status='done';task.message='Muvaffaqiyatli saqlandi';task.received=task.size;task.file=null;task.object_id=session.object_id;toast(`${task.key.split('/').pop()} saqlandi.`);
    api('/api/stats').then(updateSidebar).catch(()=>{});
  }catch(error){task.status=task.pause||error.paused?'paused':'error';task.message=task.status==='paused'?'To‘xtatilgan. Davom ettirish mumkin.':error.message;}
  finally{state.running--;task.controller=null;paintQueue();pumpQueue();}
}
function pumpQueue(){while(state.running<2){const task=state.tasks.find(t=>t.status==='queued'&&t.file&&!t.pause);if(!task)break;state.running++;task.status='uploading';runTask(task);}paintQueue();}
function paintQueue(){
  const active=state.tasks.filter(t=>t.status!=='done'),running=state.tasks.filter(t=>['uploading','finishing'].includes(t.status));
  if($('#upload-count'))$('#upload-count').textContent=active.length;
  if($('#upload-float')){$('#upload-float').classList.toggle('hidden',!running.length||state.page==='uploads');$('#upload-float').innerHTML=`${icon('upload')}<div><strong>${running.length} ta fayl yuklanmoqda</strong><span>Jarayonni ko‘rish</span></div>`;}
  if(!$('#upload-rows'))return;
  $('#upload-rows').innerHTML=state.tasks.length?`<div class="upload-list">${state.tasks.map(t=>{
    const percent=t.size?Math.min(100,t.received/t.size*100):t.status==='done'?100:0;
    const controls=t.status==='done'?`${ib('files','Faylni ochish','detail',`data-id="${t.object_id}"`)}${ib('close','Ro‘yxatdan yashirish','dismiss-upload',`data-id="${t.id}"`)}`:['uploading','queued'].includes(t.status)?ib('pause','Yuklashni to‘xtatib turish','pause-upload',`data-id="${t.id}"`):t.status==='finishing'?'<span class="pill">Saqlanmoqda</span>':`${t.file?ib('play','Davom ettirish','resume-upload',`data-id="${t.id}"`):btn('Faylni tanlash','reselect-upload','sm',`data-id="${t.id}"`)}${ib('trash','Yuklashni bekor qilish','cancel-upload',`data-id="${t.id}"`)}`;
    return `<div class="upload-row">${fileIcon(t.key,t.file?.type||'')}<div class="grow"><div class="flex between"><strong class="file-name" title="${esc(t.key)}">${esc(t.key)}</strong><span class="pill ${t.status==='done'?'green':t.status==='error'?'red':'gray'}">${Math.round(percent)}%</span></div><div class="file-sub">${esc(t.bucket_name||'')}</div><progress class="upload-progress" max="100" value="${percent}" aria-label="${esc(t.key)} yuklanishi"></progress><div class="upload-meta"><span>${bytes(t.received)} / ${bytes(t.size)}</span><span>${t.status==='uploading'&&t.speed?bytes(t.speed)+'/s':''}</span></div><div class="upload-status ${t.status==='error'?'error':''}">${esc(t.message)}</div></div><div class="table-actions">${controls}</div></div>`;
  }).join('')}</div>`:empty('Yuklash navbati bo‘sh','Fayllarni tanlang yoki sahifaga tashlang. Har bir yuklash jarayoni shu yerda ko‘rinadi.','upload',btn(`${icon('upload')}Fayl yuklash`,'upload','primary'));
}
async function uploadsPage(renderId){
  const result=await api('/api/uploads');if(renderId!==state.renderId)return;
  for(const row of result.items){if(state.tasks.some(t=>t.id===row.id))continue;state.tasks.push({...row,status:row.state==='completing'?'finishing':'paused',message:row.state==='completing'?'Saqlanmoqda. Yangilab tekshiring.':'Davom ettirish uchun xuddi shu faylni qayta tanlang.'});}
  // A completed background task can be refreshed after the browser was closed.
  for(const task of state.tasks.filter(t=>t.status==='finishing'&&!t.file&&!state.running)){
    const status=await api(`/api/uploads/${task.id}`).catch(()=>null);if(status?.state==='complete')Object.assign(task,{status:'done',object_id:status.object_id,received:task.size,message:'Muvaffaqiyatli saqlandi'});else if(status?.state==='uploading')Object.assign(task,{status:'paused',message:status.error||'Davom ettirish uchun faylni tanlang.'});
  }
  if(renderId!==state.renderId)return;
  $('#page').innerHTML=`${head('Yuklashlar','Bir vaqtda 2 ta fayl · 4 MB bo‘laklar · uzilgan joydan davom ettirish',`${btn(`${icon('refresh')}Yangilash`,'refresh')}${btn(`${icon('upload')}Fayl yuklash`,'upload','primary')}`)}<section class="panel"><div class="panel-head"><h2>Yuklash navbati</h2><span class="pill gray">Fayl limiti: ${bytes(result.max_file_bytes)}</span></div><div id="upload-rows"></div></section><div class="hint section-gap">${icon('info')}Sahifani yopsangiz, yangi bo‘laklar yuborilishi to‘xtaydi. 24 soat ichida shu fayl va ichki papkani qayta tanlang. Server qabul qilgan bo‘laklardan davom etadi.</div>${footer()}`;paintQueue();
}

document.addEventListener('click',async event=>{
  const target=event.target.closest('[data-action]');if(!target||target.disabled)return;const action=target.dataset.action,id=target.dataset.id;
  try{
    if(action==='close-modal'){modal.close();return;}if(action==='close-drawer'){drawer.close();return;}
    if(action==='password-toggle'){const input=$('#password');input.type=input.type==='password'?'text':'password';target.setAttribute('aria-label',input.type==='password'?'Parolni ko‘rsatish':'Parolni yashirish');return;}
    if(action==='menu'){$('#sidebar').classList.toggle('open');return;}
    if(action==='theme'){state.theme=state.theme==='light'?'dark':'light';document.documentElement.dataset.theme=state.theme;localStorage.setItem('orbit-theme',state.theme);target.innerHTML=icon(state.theme==='dark'?'sun':'moon');return;}
    if(action==='copy'){await navigator.clipboard.writeText(target.dataset.value);toast('Nusxalandi.');return;}
    if(action==='new-bucket'){newBucket();return;}if(action==='open-bucket'){navigate('objects',{bucket:id});return;}
    if(action==='upload'){await uploadDialog();return;}if(action==='go-uploads'){navigate('uploads');return;}
    if(action==='refresh'){await renderPage();return;}
    if(action==='logout'){if(state.running&&!await confirmAction('Tizimdan chiqish','Faol yuklashlar to‘xtatiladi. Keyin shu fayllarni tanlab davom ettirishingiz mumkin.','Chiqish'))return;state.tasks.forEach(t=>{t.pause=true;t.controller?.abort();});await api('/api/logout',{method:'POST'});state.tasks=[];state.csrf='';authScreen(true);return;}
    if(action==='detail'){await detail(id);return;}if(action==='share'){shareDialog(id);return;}
    if(action==='files-prev'||action==='files-next'){state.objectPage+=action==='files-next'?1:-1;await loadFiles();return;}
    if(action==='activity-prev'||action==='activity-next'){state.activityPage+=action==='activity-next'?1:-1;await loadActivity();return;}
    if(action==='new-key'){newKey();return;}if(action==='close-key'){modal.close();await renderPage();return;}
    if(action==='pause-upload'){const task=state.tasks.find(t=>t.id===id);task.pause=true;task.controller?.abort();if(task.status==='queued'){task.status='paused';task.message='To‘xtatilgan.';}paintQueue();return;}
    if(action==='resume-upload'){const task=state.tasks.find(t=>t.id===id);task.pause=false;task.status='queued';task.message='Navbatda';pumpQueue();return;}
    if(action==='dismiss-upload'){state.tasks=state.tasks.filter(t=>t.id!==id);paintQueue();return;}
    if(action==='reselect-upload'){
      const task=state.tasks.find(t=>t.id===id);await uploadDialog();$('#upload-bucket').value=task.bucket_id;$('#upload-folder').value=task.key.includes('/')?task.key.slice(0,task.key.lastIndexOf('/')):'';return;
    }
    if(action==='cancel-upload'){if(!await confirmAction('Yuklashni bekor qilish','Yuklangan vaqtinchalik bo‘laklar o‘chiriladi. Asl faylingiz o‘zgarmaydi.','Bekor qilish',true))return;await api(`/api/uploads/${id}`,{method:'DELETE'});state.tasks=state.tasks.filter(t=>t.id!==id);paintQueue();toast('Yuklash bekor qilindi.');return;}
    if(action==='trash'){if(!await confirmAction('Faylni savatchaga o‘tkazish','Faylni keyin tiklash mumkin. Ushbu faylning ulashish havolalari bekor qilinadi.','Savatchaga o‘tkazish',true))return;await api(`/api/objects/${id}`,{method:'DELETE'});drawer.close();toast('Fayl savatchaga o‘tkazildi.');await renderPage();return;}
    if(action==='restore'){await api(`/api/objects/${id}/restore`,{method:'POST'});drawer.close();toast('Fayl tiklandi.');await renderPage();return;}
    if(action==='purge'){if(!await confirmAction('Butunlay o‘chirish','Fayl va uning barcha versiyalari diskdan o‘chiriladi. Bu amalni qaytarib bo‘lmaydi.','Butunlay o‘chirish',true))return;await api(`/api/objects/${id}/purge`,{method:'DELETE'});drawer.close();toast('Fayl butunlay o‘chirildi.');await renderPage();return;}
    if(action==='restore-version'){if(!await confirmAction('Versiyani tiklash','Tanlangan versiya joriy bo‘ladi. Boshqa versiyalar ham saqlanib qoladi.','Tiklash'))return;await api(`/api/objects/${id}/versions`,{method:'POST',body:{version_id:target.dataset.version}});toast('Versiya tiklandi.');await detail(id);return;}
    if(action==='delete-bucket'){if(!await confirmAction('Bucketni o‘chirish','Faqat fayllar, savatcha va faol yuklashlari bo‘lmagan bucket o‘chiriladi.','O‘chirish',true))return;await api(`/api/buckets/${id}`,{method:'DELETE'});toast('Bucket o‘chirildi.');await renderPage();return;}
    if(action==='revoke-share'){if(!await confirmAction('Havolani bekor qilish','Bu havola orqali faylni boshqa yuklab olib bo‘lmaydi.','Bekor qilish',true))return;await api(`/api/shares/${id}`,{method:'DELETE'});toast('Havola bekor qilindi.');await renderPage();return;}
    if(action==='revoke-key'){if(!await confirmAction('API kalitini bekor qilish','Bu kalitdan foydalanadigan dasturlarning kirishi to‘xtaydi.','Bekor qilish',true))return;await api(`/api/keys/${id}`,{method:'DELETE'});toast('API kaliti bekor qilindi.');await renderPage();return;}
  }catch(error){toast(error.message,true);}
});
document.addEventListener('keydown',event=>{if(event.key==='/'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)&&!modal.open&&!drawer.open){event.preventDefault();$('#global-search input')?.focus();}if(event.key==='Escape')$('#sidebar')?.classList.remove('open');});
document.addEventListener('dragover',event=>{if(state.user&&event.dataTransfer.types.includes('Files'))event.preventDefault();});
document.addEventListener('drop',event=>{if(!state.user||!event.dataTransfer.files.length||modal.open)return;event.preventDefault();uploadDialog(event.dataTransfer.files).catch(e=>toast(e.message,true));});
window.addEventListener('hashchange',renderPage);
setInterval(async()=>{if(!state.user)return;const el=$('#connection');try{await api('/api/health',{timeout:5000});if(el){el.textContent='Server faol';el.classList.remove('offline');}}catch{if(el){el.textContent='Aloqa uzildi';el.classList.add('offline');}}},15000);
async function boot(){try{const result=await api('/api/session');if(result.user){state.user=result.user;state.csrf=result.csrf;shell();await renderPage();}else authScreen(result.initialized);}catch(error){$('#app').innerHTML=`<div class="boot"><img src="/icon.svg" width="52" height="52" alt=""><p>${esc(error.message)}</p><button class="btn primary" id="retry-boot">Qayta urinish</button></div>`;$('#retry-boot').onclick=boot;}}
const commerce = createBillingUI({ $, esc, icon, api, state, shell, renderPage, bytes, date, toast, showModal, modal, head, footer, navigate });
boot();
