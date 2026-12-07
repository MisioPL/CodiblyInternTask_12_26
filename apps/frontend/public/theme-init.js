// Runs before the page is drawn, so the first picture already has the right colours (the React
// provider sets the theme only after the page has loaded, which showed a flash of the light one).
// It has to be a file of its own: the Content-Security-Policy allows no inline scripts.
// The key and the values are the same as in src/theme/ThemeContext.ts (a test checks it).
(function () {
  var theme = 'light';
  try {
    var stored = localStorage.getItem('ev-charging-theme');
    if (stored === 'light' || stored === 'dark') {
      theme = stored;
    } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      theme = 'dark';
    }
  } catch (error) {
    // No storage: follow the device.
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) theme = 'dark';
  }
  document.documentElement.dataset.theme = theme;
})();
