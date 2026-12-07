const tick = document.getElementById('tick');
if (tick) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let feedback;
  const observer = new MutationObserver(() => {
    if (reducedMotion.matches) return;
    feedback?.cancel();
    feedback = tick.animate([{ opacity: .5 }, { opacity: 1 }], { duration: 280, easing: 'ease-out' });
  });
  observer.observe(tick, { childList: true, characterData: true, subtree: true });
}
