(function () {
  var STORAGE_KEY = 'smart_meter_theme';
  var LIGHT_COLOR = '#F4F5F5';
  var DARK_COLOR = '#0B0E14';
  var stored = null;

  try {
    stored = window.localStorage.getItem(STORAGE_KEY);
  } catch (_err) {
    stored = null;
  }

  var preference =
    stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'light';

  var isDark =
    preference === 'dark' ||
    (preference === 'system' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  var resolved = isDark ? 'dark' : 'light';
  var root = document.documentElement;

  root.classList.remove('light', 'dark');
  root.classList.add(resolved);
  root.setAttribute('data-theme', resolved);
  root.setAttribute('data-theme-preference', preference);
  root.style.colorScheme = resolved;

  var themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', isDark ? DARK_COLOR : LIGHT_COLOR);
  }

  var colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  if (colorSchemeMeta) {
    colorSchemeMeta.setAttribute('content', resolved);
  }
})();
