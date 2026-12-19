(function () {
  try {
    var t = localStorage.getItem('mm_theme');
    if (t === 'dark' || t === 'amoled' || t === 'sepia' || t === 'light') {
      document.documentElement.dataset.theme = t;
      var mc = { dark: '#09090b', amoled: '#000000', sepia: '#1a1510', light: '#f4f5f8' }[t];
      var m = document.querySelector('meta[name="theme-color"]');
      if (m && mc) m.setAttribute('content', mc);
    }
  } catch (e) {}
})();
