(() => {
  'use strict';
  const q = (s, r = document) => r.querySelector(s);
  const qa = (s, r = document) => [...r.querySelectorAll(s)];
  const params = new URLSearchParams(location.search);
  const keys = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','yclid'];
  let incoming = {};
  try { incoming = JSON.parse(sessionStorage.getItem('kbm-campaign') || '{}') || {}; } catch {}
  if (keys.some(k => params.has(k))) {
    incoming = {};
    keys.forEach(k => { if (params.has(k)) incoming[k] = params.get(k); });
    try { sessionStorage.setItem('kbm-campaign', JSON.stringify(incoming)); } catch {}
  }
  const id = Number(window.SITE_CONFIG?.metrikaId || 0);
  function goal(name, data = {}) {
    if (id && typeof window.ym === 'function') window.ym(id, 'reachGoal', name, data);
  }
  if (id > 0) {
    (function(m,e,t,r,i){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};m[i].l=1*new Date();const k=e.createElement(t),a=e.getElementsByTagName(t)[0];k.async=1;k.src=r;a.parentNode.insertBefore(k,a)})(window,document,'script','https://mc.yandex.ru/metrika/tag.js','ym');
    window.ym(id,'init',{clickmap:true,trackLinks:true,accurateTrackBounce:true,webvisor:false});
  }

  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));

  function bindCourseLinks() {
    qa('[data-stepik]').forEach(a => {
      const url = new URL(a.href);
      const utm = {utm_source:'levinadev_site',utm_medium:'referral',utm_campaign:'course_catalog'};
      for (const k of keys) if (typeof incoming[k] === 'string' && incoming[k]) utm[k] = incoming[k];
      Object.entries(utm).forEach(([k,v]) => url.searchParams.set(k,v));
      a.href = url.toString();
      a.addEventListener('click', () => goal('stepik_click', {course_id:a.dataset.stepik}));
    });
  }

  function cardMarkup(c) {
    const free = Boolean(c.free);
    const categories = Array.isArray(c.categories) && c.categories.length ? c.categories.join(',') : 'other';
    const buttonClass = free ? 'button free-button' : 'button buy-button';
    const priceClass = free ? 'course-price free-price' : 'course-price';
    const buttonLabel = c.buttonLabel || (free ? 'Начать бесплатно' : 'Купить');
    let priceLabel = c.priceLabel || (free ? 'Бесплатно' : '');
    let oldPriceLabel = c.oldPriceLabel || '';
    let promoUntilLabel = c.promoUntilLabel || '';
    if (oldPriceLabel && c.promoEndsAt && Date.parse(c.promoEndsAt) <= Date.now()) {
      priceLabel = oldPriceLabel;
      oldPriceLabel = '';
      promoUntilLabel = '';
    }
    const priceMarkup = oldPriceLabel
      ? `<div class="price-block"><div class="price-values"><strong class="${priceClass}">${esc(priceLabel)}</strong><s class="old-price">${esc(oldPriceLabel)}</s></div>${promoUntilLabel ? `<span class="promo-until">${esc(promoUntilLabel)}</span>` : ''}</div>`
      : `<strong class="${priceClass}">${esc(priceLabel)}</strong>`;
    return `<article class="course" data-category="${esc(categories)}" data-free="${free}" id="course-${esc(c.id)}">
  <div class="course-top"><img class="course-cover" loading="lazy" decoding="async" src="${esc(c.cover || 'assets/favicon.png')}" alt="" width="68" height="68"><div class="course-heading"><span class="course-level">${esc(c.level || '')}</span><h3>${esc(c.title || '')}</h3></div></div>
  <p class="course-desc">${esc(c.description || '')}</p>
  <div class="course-footer">${priceMarkup}<a class="${buttonClass}" target="_blank" rel="noopener" href="${esc(c.url || '')}" data-stepik="${esc(c.id)}" aria-label="${esc(buttonLabel + ': ' + (c.title || ''))}">${esc(buttonLabel)}</a></div>
</article>`;
  }

  function initCatalog() {
    const filters = qa('.filter'), cards = qa('.course[data-category]');
    const search = q('#course-search'), empty = q('#empty'), count = q('#course-count');
    const more = q('#show-more'), moreRow = q('#more-row');
    const initialLimit = 6;
    let expanded = false;
    if (!cards.length || !search || !empty || !count) return;
    let category = filters.some(b => b.dataset.filter === params.get('category')) ? params.get('category') : 'all';
    const norm = s => s.toLowerCase().replace(/ё/g,'е').trim();
    function courseCount(n) {
      return n + (n % 100 >= 11 && n % 100 <= 14 ? ' курсов' : n % 10 === 1 ? ' курс' : n % 10 >= 2 && n % 10 <= 4 ? ' курса' : ' курсов');
    }
    function render() {
      const term = norm(search.value);
      let num = 0;
      for (const c of cards) {
        const match = (category === 'all' || (category === 'free' ? c.dataset.free === 'true' : c.dataset.category.split(',').includes(category))) && (!term || norm(c.textContent).includes(term));
        if (match) num++;
        c.hidden = !match || (!expanded && num > initialLimit);
      }
      empty.hidden = num !== 0;
      count.textContent = courseCount(num);
      if (more && moreRow) {
        moreRow.hidden = num <= initialLimit;
        more.textContent = expanded ? 'Свернуть список' : 'Показать все курсы (' + num + ')';
        more.setAttribute('aria-expanded', String(expanded));
      }
      filters.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filter === category)));
    }
    function choose(c) {
      category = c;
      expanded = false;
      search.value = '';
      render();
      goal('catalog_filter', {category:c});
    }
    filters.forEach(b => b.addEventListener('click', () => choose(b.dataset.filter)));
    qa('[data-select-filter]').forEach(a => a.addEventListener('click', () => choose(a.dataset.selectFilter)));
    search.addEventListener('input', () => { expanded = false; render(); });
    more?.addEventListener('click', () => {
      expanded = !expanded;
      render();
      if (expanded) goal('catalog_show_all', {category});
      else q('#courses')?.scrollIntoView({block:'start'});
    });
    q('#reset-filters')?.addEventListener('click', () => choose('all'));
    render();
  }

  async function loadCourses() {
    const list = q('#course-list');
    if (!list) return;
    const count = q('#course-count');
    try {
      const response = await fetch('assets/courses.json', {cache: 'no-store'});
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const data = await response.json();
      const courses = Array.isArray(data.courses) ? data.courses : [];
      list.querySelectorAll('.course').forEach(card => card.remove());
      if (courses.length) list.insertAdjacentHTML('afterbegin', courses.map(cardMarkup).join('\n'));
      bindCourseLinks();
      initCatalog();
    } catch (error) {
      console.error('Не удалось загрузить каталог курсов:', error);
      if (count) count.textContent = 'Курсы временно недоступны';
      const empty = q('#empty');
      if (empty) {
        empty.hidden = false;
        const title = q('h3', empty), text = q('p', empty);
        if (title) title.textContent = 'Не удалось загрузить курсы';
        if (text) text.textContent = 'Обновите страницу чуть позже.';
      }
    }
  }

  loadCourses();
})();
