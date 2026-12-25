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
  qa('[data-stepik]').forEach(a => {
    const url = new URL(a.href);
    const utm = {utm_source:'levinadev_site',utm_medium:'referral',utm_campaign:'course_catalog'};
    for (const k of keys) if (typeof incoming[k] === 'string' && incoming[k]) utm[k] = incoming[k];
    Object.entries(utm).forEach(([k,v]) => url.searchParams.set(k,v));
    a.href = url.toString();
    a.addEventListener('click', () => goal('stepik_click', {course_id:a.dataset.stepik}));
  });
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
})();
