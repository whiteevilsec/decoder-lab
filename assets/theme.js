/*! Decoder Lab - applies the saved or system theme before the page is drawn, so there is no flash. PolyForm Noncommercial License 1.0.0 (see LICENSE). */
(function () {
  'use strict';
  var t = null;
  try { t = localStorage.getItem('decoder-lab-theme'); } catch (e) { /* storage unavailable */ }
  if (t !== 'light' && t !== 'dark') t = window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', t);
})();
