const root = document.documentElement;
const params = new URLSearchParams(location.search);
function setTheme(theme) {
  root.classList.toggle('dark', theme === 'dark');
  root.classList.toggle('light', theme === 'light');
  document.querySelectorAll('[data-theme]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.theme === theme)));
  document.querySelectorAll('a[href]').forEach(link => {
    const url = new URL(link.href);
    url.searchParams.set('theme', theme);
    if (params.has('no-blur')) url.searchParams.set('no-blur', '1');
    link.href = url.href;
  });
}
root.classList.toggle('no-blur', params.has('no-blur'));
setTheme(params.get('theme') || (root.classList.contains('dark') ? 'dark' : 'light'));
document.querySelectorAll('[data-theme]').forEach(button => button.addEventListener('click', () => setTheme(button.dataset.theme)));
document.getElementById('relay')?.addEventListener('click', () => {
  document.getElementById('notice').textContent = 'Preview request pending. Waiting for the meter to report.';
  document.getElementById('relay').disabled = true;
});
document.getElementById('enter')?.addEventListener('click', () => { location.href = document.querySelector('.brand').href; });

