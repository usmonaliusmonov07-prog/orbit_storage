export function createBillingUI({ $, esc, icon, api, state, shell, renderPage, bytes, date, toast, showModal, modal, head, footer, navigate }) {
  let selectedPlan = sessionStorage.getItem('orbit-selected-plan') || 'free';
  let plans = [], adminTab = 'orders', adminPage = 1, adminStatus = 'all';
  const money = p => p.amount ? `${new Intl.NumberFormat('en-US').format(p.amount).replaceAll(',', ' ')} ${p.currency === 'UZS' ? 'so‘m' : '$'}` : 'Bepul';
  const capacity = p => p.gb === 1024 ? '1 TB' : `${p.gb} GB`;
  // Official destinations only. This does NOT create a payment or prefill recipient/amount.
  const paymentSites = `<div class="payment-site-links" aria-label="To‘lov xizmatlarini ochish">
    <a class="btn payment-site payme-site" href="https://m.paycom.uz/" target="_blank" rel="noopener noreferrer">Payme’ni ochish ↗</a>
    <a class="btn payment-site click-site" href="https://my.click.uz/" target="_blank" rel="noopener noreferrer">CLICK’ni ochish ↗</a>
  </div>`;
  const statusNames = { pending: 'To‘lov kutilmoqda', submitted: 'Tekshirilmoqda', approved: 'Tasdiqlangan', rejected: 'Rad etilgan', cancelled: 'Bekor qilingan', refunded: 'To‘lov qaytarilgan' };
  const status = o => `<span class="pill ${o.status === 'approved' ? 'green' : o.status === 'rejected' ? 'red' : ''}">${statusNames[o.status]}</span>`;
  const brand = `<a class="brand" href="/"><img src="/icon.svg" alt=""><span>Orbit <span>Storage</span></span></a>`;
  function planCards(action, current = '') {
    return `<div class="pricing-grid">${plans.map((p, i) => `<article class="price-card ${p.id === 'pro' ? 'featured' : ''}">
      <div class="price-top"><span class="plan-name">${esc(p.name)}</span>${p.id === 'pro' ? '<span class="pill">Qulay tanlov</span>' : ''}</div>
      <h3>${capacity(p)}<span>xotira</span></h3><div class="price-value">${money(p)}</div><p class="price-period">${p.amount ? 'har 30 kun uchun' : 'muddatsiz · kartasiz'}</p>
      <ul><li>${icon('check')}Shaxsiy fayl ombori</li><li>${icon('check')}Versiyalar va ulashish</li><li>${icon('check')}Yuklashni davom ettirish</li></ul>
      <button class="btn ${p.id === 'pro' ? 'primary' : ''}" data-billing="${action}" data-plan="${p.id}" ${action === 'order' && !p.amount ? 'disabled' : ''}>${action === 'choose' ? (p.amount ? 'Tarifni sotib olish' : 'Bepul boshlash') : p.id === current && p.amount ? '30 kunga uzaytirish' : !p.amount ? 'Asosiy bepul tarif' : 'Tarifni sotib olish'}</button>
    </article>`).join('')}</div>`;
  }
  async function ensurePlans() { if (!plans.length) plans = (await api('/api/plans')).plans; }
  async function entry(mode = 'plans', selected = selectedPlan) {
    if (mode === 'plans') { selectedPlan='free'; sessionStorage.removeItem('orbit-selected-plan'); }
    if (mode === 'register') { selectedPlan=selected; sessionStorage.setItem('orbit-selected-plan',selected); }
    state.user = null; state.csrf = ''; ++state.renderId;
    $('#app').innerHTML = '<div class="boot"><p>Tariflar yuklanmoqda…</p></div>';
    await ensurePlans();
    const nav = `<header class="pricing-nav">${brand}<div class="flex"><span class="small muted auth-nav-note">Fayllaringiz uchun o‘z joyingiz</span><button class="btn ${mode === 'login' ? '' : 'primary'}" data-billing="${mode === 'login' ? 'plans' : 'login'}">${mode === 'login' ? 'Tariflarni ko‘rish' : 'Kirish'}</button></div></header>`;
    if (mode === 'plans') {
      $('#app').innerHTML = `<main class="pricing-landing">${nav}<section class="pricing-hero"><div class="eyebrow">ORBIT STORAGE / TARIFLAR</div><h1>Kichikdan boshlang.<br><em>Ko‘proq joyga o‘ting.</em></h1><p>5 GB bepul xotiradan katta loyihalargacha.<br>Tarifni tanlang, hisob oching va fayllaringizni bir joyda saqlang.</p><div class="pricing-benefits"><span>${icon('shield')}Shaxsiy kirish</span><span>${icon('restore')}Fayl versiyalari</span><span>${icon('lock')}Avtomatik yechib olish yo‘q</span></div></section>
      ${planCards('choose')}<section class="pricing-explain"><div><strong>01 / Tanlang</strong><p>O‘zingizga yetarli xotira hajmini tanlang.</p></div><div><strong>02 / Hisob oching</strong><p>Ma’lumotlaringizni to‘ldiring. 5 GB darhol ochiladi.</p></div><div><strong>03 / Foydalaning</strong><p>Pullik tarif to‘lov tasdiqlangach avtomatik faollashadi.</p></div></section><div class="pricing-fineprint">Barcha tarif narxlari O‘zbekiston so‘mida. Pullik tariflar 30 kun amal qiladi. Barcha versiyalar va savatchadagi fayllar ham limitga kiradi.</div>${footer()}</main>`;
      return;
    }
    const signup = mode === 'register', plan = plans.find(p => p.id === selected) || plans[0];
    $('#app').innerHTML = `<main class="pricing-landing">${nav}<section class="enroll-layout"><aside class="enroll-aside"><div class="eyebrow">${signup ? 'TANLANGAN TARIF' : 'SHAXSIY KABINET'}</div><h1>${signup ? `${capacity(plan)}<br><em>${esc(plan.name)}</em>` : 'Yana xush<br><em>kelibsiz.</em>'}</h1><p>${signup ? `${money(plan)}${plan.amount ? ' / 30 kun' : ' · muddatsiz'}` : 'Fayllar, tarif va to‘lovlar — bir joyda.'}</p><div class="enroll-note">${icon('shield')}<p>${signup && plan.amount ? 'Hisobingiz 5 GB bepul xotira bilan ochiladi. Tanlangan pullik tarif to‘lov tasdiqlangan kundan boshlab 30 kun ishlaydi.' : 'Fayllaringiz shaxsiy hisobingizda saqlanadi. Ulashish havolalarini o‘zingiz boshqarasiz.'}</p></div><button class="btn" data-billing="plans">${signup ? 'Boshqa tarif tanlash' : 'Yangi hisob ochish'}</button></aside>
      <div class="enroll-card"><div class="eyebrow">${signup ? '2-QADAM / MA’LUMOTLARINGIZ' : 'HISOBGA KIRISH'}</div><h2>${signup ? 'Hisobingizni yarating' : 'Tizimga kirish'}</h2><p class="muted small">${signup ? 'Quyidagi maydonlarni to‘ldiring.' : 'Login va parolingizni kiriting.'}</p><form id="enroll-form" class="form">
      ${signup ? `<div class="field"><label for="full-name">Ism va familiya</label><input id="full-name" name="full_name" autocomplete="name" required maxlength="100" placeholder="Ism Familiya"></div><div class="enroll-fields"><div class="field"><label for="email">Email</label><input id="email" type="email" name="email" autocomplete="email" required maxlength="254" placeholder="siz@example.com"></div><div class="field"><label for="phone">Telefon raqami</label><input id="phone" type="tel" name="phone" autocomplete="tel" required maxlength="25" placeholder="+998 90 123 45 67"></div></div>` : ''}
      <div class="field"><label for="username">Login</label><input id="username" name="username" autocomplete="username" required minlength="3" maxlength="40" placeholder="usmonali"></div><div class="field"><label for="password">Parol</label><input id="password" name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" required minlength="${signup ? 10 : 1}" maxlength="128" placeholder="${signup ? 'Kamida 10 ta belgi' : 'Parolingiz'}"></div>
      ${signup ? `<div class="field"><label for="confirm-password">Parolni takrorlang</label><input id="confirm-password" name="confirm" type="password" autocomplete="new-password" required maxlength="128"></div><label class="check-line"><input type="checkbox" name="accept_terms" required><span>Tarif narxi va muddatini qabul qilaman. Obuna tugaganda limit 5 GB bo‘lishi, fayllarim o‘chirilmasligi, limitdan oshsam yangi yuklash to‘xtashini tushundim.</span></label>` : ''}
      <div class="form-error hidden" id="enroll-error" role="alert"></div><button class="btn primary" type="submit">${signup ? 'Ro‘yxatdan o‘tish' : 'Kirish'}</button></form><p class="small muted enroll-switch">${signup ? 'Hisobingiz bormi?' : 'Hali hisobingiz yo‘qmi?'} <button class="btn text" data-billing="${signup ? 'login' : 'plans'}">${signup ? 'Kirish' : 'Tarif tanlash'}</button></p></div></section>${footer()}</main>`;
    $('#enroll-form').onsubmit = async event => {
      event.preventDefault(); const button = event.submitter, form = new FormData(event.target); button.disabled = true;
      $('#enroll-error').classList.add('hidden');
      try {
        if (signup && form.get('password') !== form.get('confirm')) throw new Error('Parollar bir xil emas.');
        const body = Object.fromEntries(form); body.plan_id = plan.id; body.accept_terms = form.get('accept_terms') === 'on';
        const result = await api(signup ? '/api/register' : '/api/login', { method: 'POST', body });
        state.user = result.user; state.csrf = result.csrf; state.tasks = [];
        let next = '#/billing';
        if (selectedPlan !== 'free' && state.user.role !== 'admin') {
          try {
            const order = await api('/api/billing/orders',{method:'POST',body:{plan_id:selectedPlan}});
            next = '#/checkout?order=' + order.id;
          } catch(e) { toast(e.message,true); }
        }
        selectedPlan='free';sessionStorage.removeItem('orbit-selected-plan');shell();
        if (location.hash === next) await renderPage(); else location.hash = next;
      } catch (e) { $('#enroll-error').textContent = e.message; $('#enroll-error').classList.remove('hidden'); }
      finally { if (button.isConnected) button.disabled = false; }
    };
  }
  function orderRows(orders, admin = false) {
    return orders.map(o => `<tr><td><strong>${esc(o.plan_name)}</strong><div class="small muted">${bytes(o.quota_bytes)} · ${o.period_days} kun</div><details class="invoice-details"><summary>Ariza raqami</summary><span class="mono">${esc(o.id)}</span></details></td>${admin ? `<td><strong>${esc(o.full_name || o.username)}</strong><div class="small muted">${esc(o.username)} · ${esc(o.email)}</div><div class="small muted">${esc(o.phone)}</div></td>` : ''}<td><strong>${money(o)}</strong><div class="small muted">${date(o.created_at)}</div></td><td>${status(o)}${o.activated_until ? `<div class="small muted">${date(o.activated_until)} gacha</div>` : ''}${o.reference ? `<p class="small invoice-reference">${esc(o.reference)}</p>` : ''}${o.note ? `<p class="small invoice-reference">Izoh: ${esc(o.note)}</p>` : ''}</td><td><div class="invoice-actions">${admin ? `${o.status === 'submitted' ? `<button class="btn sm primary" data-billing="approve" data-id="${o.id}">Tekshirish</button>` : ''}${['pending','submitted'].includes(o.status) ? `<button class="btn sm danger" data-billing="reject" data-id="${o.id}">Rad etish</button>` : ''}` : `${o.status === 'pending' ? `<a class="btn sm primary" href="#/checkout?order=${o.id}">To‘lov qilish</a><button class="btn sm" data-billing="submit" data-id="${o.id}">To‘lov ma’lumoti</button>` : ''}${['pending','submitted'].includes(o.status) ? `<button class="btn sm" data-billing="cancel" data-id="${o.id}">Bekor qilish</button>` : ''}`}</div></td></tr>`).join('');
  }
  async function page(renderId) {
    const data = await api('/api/billing'); if (renderId !== state.renderId) return; plans = data.plans;
    $('#page').innerHTML = `${head('Tarif va to‘lovlar', 'Xotirangiz, obuna muddati va to‘lov arizalari.', '<button class="btn" data-action="refresh">Yangilash</button>')}
      <section class="billing-summary"><div><span class="eyebrow">JORIY TARIF</span><h2>${esc(data.plan.name)} <span>${bytes(data.plan.quota_bytes)}</span></h2><p>${data.plan.amount ? `${money(data.plan)} / 30 kun` : 'Faol · muddatsiz'}${data.expires_at && !data.expired ? ` · ${date(data.expires_at)} gacha` : ''}</p></div><div class="billing-meter"><strong>${bytes(data.used_bytes)} <span>/ ${bytes(data.plan.quota_bytes)}</span></strong><progress max="${data.plan.quota_bytes}" value="${Math.min(data.used_bytes, data.plan.quota_bytes)}"></progress><p>Yuklashlar uchun band: ${bytes(data.reserved_bytes)}</p></div></section>
      ${data.expired ? '<div class="billing-notice">Obuna muddati tugagan. Limit 5 GB ga qaytdi. Fayllaringiz saqlanadi; yangi yuklash uchun tarifni uzaytiring yoki joy bo‘shating.</div>' : ''}
      <section class="panel section-gap"><div class="panel-head"><h2>To‘lov tartibi</h2><span class="pill gray">Payme orqali to‘lov</span></div><div class="panel-body"><p class="payment-instructions">${esc(data.instructions || (data.payment?.ready ? 'Payme kassasi ulangan. To‘lov arizangizdagi tugmani bosing.' : '') || 'Administrator hali to‘lov rekvizitlarini kiritmagan. Hozir pul yubormang; tarif arizasini ochib qo‘yishingiz mumkin.')}</p><p class="small muted">Tarifni tanlang va “To‘lov qilish” tugmasini bosing. Payme tasdiqlaganidan keyin xotira avtomatik ochiladi. Sahifani ochishning o‘zi to‘lov hisoblanmaydi.</p>${data.instructions && !data.payment?.ready ? paymentSites : ""}</div></section>
      <section class="panel section-gap"><div class="panel-head"><h2>To‘lov arizalari</h2><span class="pill gray">Oxirgi 100 ta</span></div>${data.orders.length ? `<div class="table-wrap"><table><thead><tr><th>Tarif</th><th>Summa / sana</th><th>Holat</th><th>Amallar</th></tr></thead><tbody>${orderRows(data.orders)}</tbody></table></div>` : '<div class="panel-body"><p class="muted">Hali to‘lov arizalari yo‘q. Bepul tarifdan foydalanishingiz mumkin.</p></div>'}</section>
      ${state.user.role === 'admin' ? '<div class="billing-notice">Administrator xotirasi serverdagi QUOTA_GB sozlamasi orqali boshqariladi. Mijozlar tariflarini “Billing boshqaruvi” bo‘limida tasdiqlang.</div>' : `<div class="billing-section-title"><h2>O‘sishingizga mos joy</h2><p>Bir xil tarifni uzaytirish qolgan kunlaringizga 30 kun qo‘shadi. Kattaroq tarifga o‘tishda yangi 30 kun boshlanadi; eski tarifning qolgan kuni qayta hisoblanmaydi.</p></div>${planCards('order', data.plan.id)}`} ${footer()}`;
  }
  let adminOrders = [];
  async function admin(renderId) {
    if (state.user.role !== 'admin') throw new Error('Faqat administrator uchun.');
    const data = await api(`/api/admin/${adminTab}?page=${adminPage}&status=${adminStatus}`); if (renderId !== state.renderId) return;
    if (adminTab === 'orders') adminOrders = data.items;
    $('#page').innerHTML = `${head('Billing boshqaruvi','To‘lovlarni tekshiring va mijozlar tariflarini boshqaring.','<button class="btn" data-action="refresh">Yangilash</button>')}<div class="billing-toolbar"><div class="flex"><button class="btn ${adminTab === 'orders' ? 'primary' : ''}" data-billing="admin-orders">To‘lovlar</button><button class="btn ${adminTab === 'users' ? 'primary' : ''}" data-billing="admin-users">Foydalanuvchilar</button></div>${adminTab === 'orders' ? `<label class="flex small">Holat <select id="order-filter">${[['submitted','Tekshirilmoqda'],['pending','To‘lov kutilmoqda'],['approved','Tasdiqlangan'],['rejected','Rad etilgan'],['cancelled','Bekor qilingan'],['refunded','To‘lov qaytarilgan'],['all','Barchasi']].map(([v,n]) => `<option value="${v}" ${adminStatus === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}</div>
      ${adminTab === 'orders' && !data.instructions && !data.payment?.ready ? '<div class="billing-notice">To‘lov ko‘rsatmalari sozlanmagan. Serverdagi .env fayliga PAYMENT_INSTRUCTIONS qo‘shing va serverni qayta ishga tushiring. Mijozlar hozircha pul yuborishi so‘ralmaydi.</div>' : ''}
      <div class="payme-admin-status small muted">${data.payment ? (data.payment.ready ? (data.payment.test_mode ? "Payme: sinov rejimi" : "Payme: haqiqiy to‘lov rejimi") : "Payme: ulanmagan. PAYME_SOZLASH_UZ.md yo‘riqnomasini oching.") : ""}</div><section class="panel"><div class="panel-head"><h2>${adminTab === 'orders' ? 'To‘lov arizalari' : 'Ro‘yxatdan o‘tganlar'}</h2><span class="pill gray">${data.total} ta</span></div><div class="table-wrap"><table><thead><tr>${adminTab === 'orders' ? '<th>Tarif / ariza</th><th>Mijoz</th><th>Summa / sana</th><th>Holat</th><th>Amallar</th>' : '<th>Foydalanuvchi</th><th>Aloqa</th><th>Tarif</th><th>Band xotira</th><th>Ro‘yxatdan o‘tgan</th>'}</tr></thead><tbody>${adminTab === 'orders' ? orderRows(data.items, true) : data.items.map(u => `<tr><td><strong>${esc(u.full_name || u.username)}</strong><p class="small muted">${esc(u.username)} · ${u.role === 'admin' ? 'Admin' : 'Mijoz'}</p></td><td><p>${esc(u.email || '—')}</p><p class="small muted">${esc(u.phone || '—')}</p></td><td>${esc(u.plan.name)}<p class="small muted">${u.expires_at && !u.expired ? date(u.expires_at) + ' gacha' : 'Muddatsiz'}</p></td><td>${bytes(u.used_bytes)} / ${bytes(u.plan.quota_bytes)}</td><td>${date(u.created_at)}</td></tr>`).join('')}</tbody></table></div>${!data.items.length ? '<div class="panel-body"><p class="muted">Bu ro‘yxat hozircha bo‘sh.</p></div>' : ''}<div class="pagination"><span>${adminPage}-sahifa</span><div class="flex"><button class="btn sm" data-billing="admin-prev" ${adminPage <= 1 ? 'disabled' : ''}>Oldingi</button><button class="btn sm" data-billing="admin-next" ${adminPage * 30 >= data.total ? 'disabled' : ''}>Keyingi</button></div></div></section>${footer()}`;
    if ($('#order-filter')) $('#order-filter').onchange = event => { adminStatus = event.target.value; adminPage = 1; renderPage(); };
  }
  const submitButton = label => `<button type="button" class="btn" data-action="close-modal">Yopish</button><button type="submit" class="btn primary">${label}</button>`;
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-billing]'); if (!button || button.disabled) return;
    const action = button.dataset.billing, id = button.dataset.id;
    button.disabled = true;
    try {
      if (['plans','login'].includes(action)) return await entry(action);
      if (action === 'choose') return await entry('register', button.dataset.plan);
      if (action === 'order') {
        const p = plans.find(x => x.id === button.dataset.plan);
        showModal('Tarifni sotib olish', `<div class="order-preview"><h3>${esc(p.name)} · ${capacity(p)}</h3><strong>${money(p)} / 30 kun</strong><p>Admin to‘lovni tasdiqlagach limit ochiladi. Yangilash uchun qolgan kunlar qayta hisoblanmaydi; ayni tarifni uzaytirishda 30 kun qo‘shiladi.</p></div>`, submitButton('Ariza yaratish'), async () => {
          const order = await api('/api/billing/orders', { method: 'POST', body: { plan_id: p.id } }); modal.close(); navigate('checkout',{order:order.id}); toast('Xarid uchun to‘lov arizasi yaratildi.'); await renderPage();
        }); return;
      }
      if (action === 'submit') {
        const data = await api('/api/billing');
        if (!data.instructions) throw new Error('Admin to‘lov ko‘rsatmalarini kiritishi kerak. Hozir pul yubormang.');
        showModal('To‘lov ma’lumotini yuborish', `<p class="payment-instructions">${esc(data.instructions)}</p><div class="field section-gap"><label for="payment-channel">Qaysi dastur orqali to‘ladingiz?</label><select id="payment-channel" name="channel" required><option value="">To‘lov usulini tanlang</option><option value="Payme">Payme (qo‘lda tekshiriladi)</option><option value="CLICK">CLICK (qo‘lda tekshiriladi)</option><option value="Bank">Bank / karta o‘tkazmasi</option></select></div><div class="field section-gap"><label for="payment-ref">Tranzaksiya raqami yoki to‘lov izohi</label><input id="payment-ref" name="reference" required maxlength="185" placeholder="Tranzaksiya raqami, sana, to‘lovchi"></div><p class="small muted section-gap">Quyidagi tugmalar Payme yoki CLICKning rasmiy sahifasini ochadi; karta va summa avtomatik yuborilmaydi. To‘lovni faqat ko‘rsatilgan rekvizitlarga o‘zingiz bajarib, keyin haqiqiy tranzaksiya raqamini yozing. PIN, CVV yoki SMS kodini kiritmang.</p>${paymentSites}`, submitButton('Tekshiruvga yuborish'), async form => { await api(`/api/billing/orders/${id}/submit`, { method: 'POST', body: { reference: `${form.get('channel')}: ${form.get('reference')}` } }); modal.close(); toast('To‘lov tekshiruvga yuborildi.'); await renderPage(); }); return;
      }
      if (action === 'cancel') {
        showModal('Arizani bekor qilish', '<p>Tarif o‘zgarmaydi. Agar pul yuborgan bo‘lsangiz, avval administrator bilan bog‘laning.</p>', submitButton('Arizani bekor qilish'), async () => { await api(`/api/billing/orders/${id}/cancel`, { method: 'POST', body: {} }); modal.close(); await renderPage(); }); return;
      }
      if (action === 'approve' || action === 'reject') {
        const o = adminOrders.find(x => x.id === id);
        showModal(action === 'approve' ? 'Haqiqiy tushumni tekshiring' : 'Arizani rad etish', `<div class="order-preview"><h3>${esc(o.full_name || o.username)} · ${esc(o.plan_name)}</h3><strong>${money(o)} / ${o.period_days} kun</strong><p>Tranzaksiya: ${esc(o.reference || 'Ko‘rsatilmagan')}</p></div>${action === 'approve' ? '<div class="field section-gap"><label for="verified-transaction">Bank yoki to‘lov tizimidagi tranzaksiya raqami</label><input id="verified-transaction" name="transaction_id" required maxlength="200" placeholder="Haqiqiy tushumning noyob raqami"></div><label class="check-line section-gap"><input type="checkbox" name="payment_verified" required><span>Ushbu summa kelib tushganini va bu tranzaksiya boshqa ariza uchun ishlatilmaganini tekshirdim.</span></label>' : ''}<div class="field section-gap"><label for="decision-note">${action === 'reject' ? 'Rad etish sababi' : 'Admin izohi (ixtiyoriy)'}</label><input id="decision-note" name="note" maxlength="500" ${action === 'reject' ? 'required' : ''}></div>`, submitButton(action === 'approve' ? 'Tasdiqlash va tarifni ochish' : 'Rad etish'), async form => { await api(`/api/admin/orders/${id}/${action}`, { method: 'POST', body: { note: form.get('note'), transaction_id: form.get('transaction_id'), payment_verified: form.get('payment_verified') === 'on' } }); modal.close(); toast(action === 'approve' ? 'To‘lov tasdiqlandi. Tarif faol.' : 'Ariza rad etildi.'); await renderPage(); }); return;
      }
      if (action.startsWith('admin-')) {
        if (action === 'admin-next') adminPage++; else if (action === 'admin-prev') adminPage--; else { adminTab = action === 'admin-users' ? 'users' : 'orders'; adminPage = 1; }
        await renderPage();
      }
    } catch (e) { toast(e.message, true); }
    finally { if (button.isConnected) button.disabled = false; }
  });

  let paymentPoll;
  async function checkout(renderId) {
    clearInterval(paymentPoll);
    const id = state.query.get('order');
    if (!id) throw new Error('To‘lov arizasi tanlanmagan.');
    const { order: o, payment: p } = await api('/api/billing/orders/' + encodeURIComponent(id));
    if (renderId !== state.renderId) return;
    const done = o.status === 'approved', closed = ['rejected','cancelled','refunded'].includes(o.status);
    $('#page').innerHTML = `${head('Tarif uchun to‘lov','To‘lovni Payme orqali yakunlang.')}<div class="checkout-layout"><section class="checkout-card"><div class="eyebrow">TO‘LOV OLUVCHI</div><h2>${esc(p.recipient_name)}</h2><div class="recipient-card-number">${esc(p.recipient_card)}</div><p class="small muted">Oluvchi rekvizitlari. Payme to‘lovi ulangan merchant kassasi orqali amalga oshiriladi.</p><div class="checkout-plan"><span>${esc(o.plan_name)} · ${bytes(o.quota_bytes)}</span><strong>${money(o)}</strong><small>30 kunlik xotira tarifi</small></div><div class="checkout-steps"><p>1. Ma’lumot va summani tekshiring</p><p>2. Payme oynasida to‘lovni tasdiqlang</p><p>3. Tasdiq kelgach tarif avtomatik ochiladi</p></div></section><section class="checkout-card"><div class="eyebrow">TO‘LOV MA’LUMOTLARI</div><h2>${done ? 'Tarifingiz faol' : closed ? 'Ariza yakunlangan' : 'To‘lovni yakunlash'}</h2><div class="checkout-status" role="status">${status(o)}</div>
      ${done ? `<p class="section-gap">${bytes(o.quota_bytes)} xotira ochildi. Amal qilish muddati: ${date(o.activated_until)}.</p><a href="#/objects" class="btn primary section-gap">Fayllarimga o‘tish</a>` : closed ? '<p class="section-gap">Yangi ariza uchun tariflar bo‘limiga qayting.</p>' : `<form id="checkout-form" class="form"><div class="field"><label for="payer-name">To‘lovchining ism-familiyasi</label><input id="payer-name" name="payer_name" autocomplete="name" maxlength="100" value="${esc(state.user.full_name || '')}" required></div><div class="field"><label for="checkout-amount">To‘lov summasi (so‘m)</label><input id="checkout-amount" name="amount" type="number" inputmode="numeric" min="1" step="1" required value="${o.amount}"><small>Tanlangan tarif narxi: ${money(o)}. Summa shu narxga teng bo‘lishi kerak.</small></div>${p.test_mode && p.ready ? '<div class="billing-notice">Payme sinov rejimi. Haqiqiy pul yechilmaydi.</div>' : ''}${!p.ready ? '<div class="billing-notice">Payme ulanishi tayyorlanmoqda. Hozir pul yubormang. Administrator kassa sozlamalarini yakunlashi kerak.</div>' : ''}<div id="checkout-error" class="form-error hidden" role="alert"></div><button class="btn primary payme-checkout-button" type="submit" ${!p.ready || o.status !== 'pending' ? 'disabled' : ''}>To‘lov qilish — Payme</button><p class="small muted">Karta paroli va SMS kodini faqat Payme sahifasida kiriting. Ushbu sayt ularni so‘ramaydi.</p></form>`}
      <a href="#/billing" class="btn text section-gap">Tarif va to‘lovlarga qaytish</a><div class="small muted section-gap">Ariza: <span class="mono">${esc(o.id)}</span></div></section></div>${footer()}`;
    if ($('#checkout-form')) $('#checkout-form').onsubmit = async event => {
      event.preventDefault(); const button=event.submitter, form=new FormData(event.target); button.disabled=true;
      $('#checkout-error').classList.add('hidden');
      try {
        const result = await api('/api/billing/orders/'+id+'/checkout',{method:'POST',body:{payer_name:form.get('payer_name'),amount:Number(form.get('amount'))}});
        const dest=new URL(result.url);
        if (dest.protocol!=='https:' || !['checkout.paycom.uz','test.paycom.uz'].includes(dest.hostname)) throw new Error('To‘lov manzili noto‘g‘ri.');
        window.location.assign(result.url);
      } catch(e) { $('#checkout-error').textContent=e.message; $('#checkout-error').classList.remove('hidden'); button.disabled=false; }
    };
    if (!done && !closed) paymentPoll=setInterval(async()=>{
      if(state.page!=='checkout' || state.renderId!==renderId) {clearInterval(paymentPoll);return;}
      try {const latest=await api('/api/billing/orders/'+id);if(latest.order.status!==o.status){clearInterval(paymentPoll);await renderPage();}}catch{clearInterval(paymentPoll);}
    },5000);
  }

  return { entry, page, admin, checkout };
}
