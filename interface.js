/* Presentation-only enhancements. No auth, checkout, Firebase or network changes. */
(() => {
  const track = document.querySelector('#sidebar-track');
  const prev = document.querySelector('#nav-prev');
  const next = document.querySelector('#nav-next');
  if (track && prev && next) {
    const mobile = window.matchMedia('(max-width: 860px)');
    const update = () => {
      prev.disabled = track.scrollLeft <= 2;
      next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
    };
    const slide = direction => track.scrollBy({
      left: direction * Math.max(100, track.clientWidth * .75),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    });
    prev.addEventListener('click', () => slide(-1));
    next.addEventListener('click', () => slide(1));
    track.addEventListener('scroll', update, {passive:true});
    new ResizeObserver(update).observe(track);
    mobile.addEventListener('change', update);
    const selectActive = () => {
      if (!mobile.matches) return;
      const current = track.querySelector('[data-page].active');
      if (!current || !track.clientWidth) return;
      const box = track.getBoundingClientRect(), item = current.getBoundingClientRect();
      if (item.left < box.left) track.scrollLeft -= box.left - item.left + 8;
      else if (item.right > box.right) track.scrollLeft += item.right - box.right + 8;
    };
    new MutationObserver(changes => {
      if (changes.some(change => change.target.matches('[data-page].active'))) selectActive();
    }).observe(track, {subtree:true, attributes:true, attributeFilter:['class']});
    update();
  }
  const logo = document.querySelector('#logo');
  if (logo) {
    const mark = document.querySelector('.brand .brand-mark');
    const update = () => { if (mark) mark.hidden = !logo.hidden && logo.complete && logo.naturalWidth > 0; };
    logo.addEventListener('load', update);
    logo.addEventListener('error', update);
    new MutationObserver(update).observe(logo, {attributes:true, attributeFilter:['hidden','src']});
    update();
  }
})();
