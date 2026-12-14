// Skrip pihak ketiga (penjejak pelawat, widget sembang) tidak dimuat dalam aliran LTI.
// Pelancaran LTI sentiasa memuat penuh satu halaman /lti/*. Tanda disimpan bagi tab itu
// supaya halaman destinasi (termasuk selepas muat semula) turut bersih.
declare global {
  interface Window { __kzLti?: boolean }
}

// Berjalan dalam <head> sebelum mana-mana skrip pihak ketiga.
export const SKRIP_TANDA_LTI = `
  (function () {
    var lti = location.pathname.indexOf('/lti/') === 0;
    try {
      if (lti) sessionStorage.setItem('kz-lti', '1');
      lti = lti || sessionStorage.getItem('kz-lti') === '1';
    } catch (e) {}
    window.__kzLti = lti;
    if (!lti) {
      var s = document.createElement('script');
      s.src = 'https://app.visitortracking.com/assets/js/tracer.js';
      s.async = true;
      document.head.appendChild(s);
    }
  })();
`;
