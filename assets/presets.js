/* Brand Checker presets. No tool is pre-filled with any company. A preset (?preset=make, set by /make/) only keeps
   the person on that home page while they move between tools. Loaded at the end of each tool page. */
(function () {
  var PRESETS = { make: { home: '/make/' } };

  var presetName = new URLSearchParams(location.search).get('preset');
  var preset = presetName && PRESETS[presetName];
  if (!preset) return;

  // Keep the preset when moving between pages, and send "Back to tools" to the
  // preset's own home rather than the neutral root.
  document.querySelectorAll('a[href^="/"]').forEach(function (a) {
    try {
      var u = new URL(a.getAttribute('href'), location.origin);
      if (u.pathname === '/' && preset.home) { u.pathname = preset.home; }
      else if (!u.searchParams.has('preset')) { u.searchParams.set('preset', presetName); }
      a.setAttribute('href', u.pathname + u.search + u.hash);
    } catch (e) {}
  });
})();
