// Griffin Academy: cookie / storage notice banner.
// Only strictly necessary storage is used, so the banner informs and records that it was seen.
(function () {
  var KEY = 'ga_cookie_notice';
  var YEAR = 365 * 24 * 3600 * 1000;
  try {
    var seen = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (seen && Date.now() - seen.at < YEAR) return;
  } catch (e) { /* storage blocked: show the banner each visit */ }

  function show() {
    var bar = document.createElement('section');
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Cookie notice');
    bar.className = 'ga-consent';
    bar.innerHTML =
      '<p><strong>Your privacy.</strong> Griffin Academy uses only strictly necessary browser storage to keep you signed in and remember your organization. ' +
      'We do not use advertising or analytics cookies. <a href="./legal.html#cookies">Read the Cookie Notice</a> and <a href="./legal.html#privacy">Privacy Policy</a>.</p>' +
      '<button type="button" class="ga-btn ga-btn-gold">Got it</button>';
    bar.querySelector('button').addEventListener('click', function () {
      try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), version: '2026-12-10', choice: 'necessary-only' })); } catch (e) {}
      bar.remove();
    });
    document.body.appendChild(bar);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show); else show();
})();
