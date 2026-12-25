// Applies the saved look before the first paint, so nothing flashes.
(function () {
  try {
    var p = JSON.parse(localStorage.getItem('op-theme') || '{}');
    var d = document.documentElement;
    var host = d.getAttribute('data-theme');
    var sys = host ? host === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    var dark = p.theme === 'dark' || ((!p.theme || p.theme === 'system') && sys);
    d.classList.toggle('dark', dark);
    var v = p.vars && p.vars[dark ? 1 : 0];
    for (var k in v || {}) d.style.setProperty(k, v[k]);
    if (p.density) d.dataset.density = p.density;
    if (p.fontScale) d.dataset.font = p.fontScale;
  } catch (e) { /* first visit, or storage blocked */ }
})();
