/* Apply the cached theme before the first paint, so the startup screen does
   not flash light when the app is configured for dark mode. */
(function () {
  try {
    var saved = localStorage.getItem('tabularium.theme');
    var dark = saved === 'dark' ||
      (!saved && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.setAttribute('data-theme', 'dark');
  } catch (err) { /* ignore */ }
})();
