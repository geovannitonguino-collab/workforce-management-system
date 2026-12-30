// Marks the page when this browser keeps a Trackly sign-in, so the static landing page stays hidden
// while the app loads. Separate file because the Content-Security-Policy blocks inline scripts.
try {
  for (var i = 0; i < localStorage.length; i++) {
    if (/^sb-.+-auth-token$/.test(localStorage.key(i) || '')) { document.documentElement.classList.add('signed-in'); break; }
  }
} catch (e) { /* storage blocked: nothing to hide */ }
