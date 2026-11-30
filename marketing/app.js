(() => {
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  const toggle = document.getElementById('theme-toggle');
  const update = mode => {
    root.dataset.theme = mode;
    toggle.setAttribute('aria-pressed', String(mode === 'dark'));
    document.querySelector('meta[name="theme-color"]').content = mode === 'dark' ? '#000000' : '#f6f2e5';
    document.querySelectorAll('img[data-dark]').forEach(img => {
      img.dataset.light ??= img.getAttribute('src');
      img.setAttribute('src', mode === 'dark' ? img.dataset.dark : img.dataset.light);
    });
  };
  update(root.dataset.theme);
  toggle.hidden = false;
  let forced = false;
  try { forced = ['light', 'dark'].includes(localStorage.getItem('fairbill-theme')); } catch {}
  toggle.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    forced = true;
    try { localStorage.setItem('fairbill-theme', next); } catch {}
    update(next);
  });
  scheme.addEventListener?.('change', event => {
    if (!forced) update(event.matches ? 'dark' : 'light');
  });

  const cities = {
    hyderabad: ['Rajiv Aarogyasri', 'Nizam’s Institute of Medical Sciences', 'https://rajivaarogyasri.telangana.gov.in/ASRI2.0/portal/faq.html'],
    bengaluru: ['Ayushman Bharat–Arogya Karnataka', 'Kidwai Memorial Institute of Oncology', 'https://bengaluruurban.nic.in/en/healthdept/ayushman-bharth-arogya-karnataka/'],
    mumbai: ['MJPJAY and PM-JAY', 'Tata Memorial Hospital, Parel', 'https://healthmocp.maharashtra.gov.in/Hospital%20Manual%20Volume%20II%2009012025.pdf'],
    chennai: ['CMCHIS', 'Rajiv Gandhi Government General Hospital', 'https://cmchistn.com/enrollment/eligibility-check'],
    'new-delhi': ['Delhi Arogya Kosh', 'AIIMS New Delhi, R.P. Centre', 'https://dgehs.delhi.gov.in/dghs/delhi-arogya-kosh'],
  };
  const choices = [...document.querySelectorAll('[data-city]')];
  choices.forEach(button => button.addEventListener('click', () => {
    const [name, campus, url] = cities[button.dataset.city];
    choices.forEach(choice => choice.setAttribute('aria-pressed', String(choice === button)));
    document.getElementById('city-scheme').textContent = name;
    document.getElementById('city-hospital').textContent = `Hospital guide includes ${campus}.`;
    document.getElementById('city-source').setAttribute('href', url);
  }));
})();

(() => {
  const byId = id => document.getElementById(id);
  const add = byId('addOrder'), reset = byId('resetExample');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pace = 'cubic-bezier(.2,.68,.22,1)';
  const transient = new WeakMap();
  function pulse(element, frames, duration) {
    transient.get(element)?.cancel();
    if (reduced.matches || !element.animate) return;
    transient.set(element, element.animate(frames, {duration, easing: pace}));
  }
  reduced.addEventListener?.('change', event => {
    if (event.matches) document.getAnimations?.().forEach(animation => animation.cancel());
  });
  function update(added, moveFocus) {
    byId('revision').textContent = added ? 'Revision 2' : 'Revision 1';
    const active = byId(added ? 'stageOrder' : 'stageBill');
    const inactive = byId(added ? 'stageBill' : 'stageOrder');
    if (active && inactive) {
      inactive.removeAttribute('aria-current');
      active.setAttribute('aria-current', 'step');
      byId('stageBill').classList.toggle('stage-complete', added);
      byId('stageBillState').textContent = added ? 'Completed' : 'Current step';
      byId('stageOrderState').textContent = added ? 'Current step' : 'Not added yet';
      pulse(active, [{opacity:.68,transform:'translateY(3px)'},{opacity:1,transform:'none'}], 210);
    }
    byId('conditional').textContent = added ? '₹12,800' : '₹11,900';
    byId('duplicateIcon').textContent = added ? '✓' : '?';
    byId('duplicateIcon').classList.toggle('resolved', added);
    byId('duplicateFinding').classList.toggle('resolved-row', added);
    byId('duplicateSource').textContent = added ? 'Second lab order explains the repeated charge' : 'Invoice · page 1, lines 4–5';
    byId('auditSourceOrders').textContent = added
      ? 'Two separate lab orders support both panels'
      : 'One order on file for the two billed panels';
    byId('duplicateStatus').textContent = added ? 'Withdrawn' : '₹900 question';
    byId('duplicateStatus').classList.toggle('resolved', added);
    byId('auditNote').textContent = added
      ? 'The new order explains the second charge. The separate ₹500 quantity question stays open.'
      : 'The conditional total shows what would change if billing accepts both questions.';
    byId('announcement').textContent = added
      ? 'Revision 2. Duplicate question withdrawn. The quantity question remains. Conditional total: 12,800 rupees.'
      : 'Example reset to revision 1.';
    add.hidden = added;
    reset.hidden = !added;
    if (moveFocus) (added ? reset : add).focus({preventScroll: true});
    pulse(byId('conditional'), [{opacity:.68,transform:'translateY(6px)'},{opacity:1,transform:'none'}], 240);
    pulse(byId('duplicateIcon'), [{transform:'scale(.82)'},{transform:'scale(1)'}], 220);
  }
  add.addEventListener('click', () => update(true, true));
  reset.addEventListener('click', () => update(false, true));
  add.hidden = false;
})();
