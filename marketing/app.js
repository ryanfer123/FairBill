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
