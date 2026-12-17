/* closter-footer: header.js - chabadcloster.org (Chabad of Closter)
   Loaded from the ChabadOne custom HEADER by the one line in header-line.html.
   Never rename or move this file; the live site depends on its address.

   It runs before the page is drawn. On a page listed in COVERS it hides the old page
   until the custom design is ready, so visitors never see the old page flash first.
   The design file removes the cover by its id; after 8 seconds it comes off no matter what.
   Every live PAGES entry in footer.js that has a `cover` must be listed here too, with the
   same coverId and color, and PATHS must match. tools/test.js checks this. */
(function () {
  'use strict';
  var COVERS = {
    /* '1234567': { coverId: 'my-cover', cover: '#ffffff' } */
  };
  var PATHS = {};

  var loc = window.location;
  var has = Object.prototype.hasOwnProperty;
  var m = /\/aid\/(\d+)(?:[\/.]|$)/i.exec(loc.pathname) ||
          /[?&]aid=(\d+)(?:&|$)/i.exec(loc.search) ||
          /^\/(\d{5,})(?:\/|$)/.exec(loc.pathname);
  var path = loc.pathname.toLowerCase().replace(/\/+$/, '');
  var aid = m ? m[1] : (has.call(PATHS, path) ? PATHS[path] : null);
  var page = aid && has.call(COVERS, aid) ? COVERS[aid] : null;
  if (!page || document.getElementById(page.coverId)) return;
  if (loc.href.indexOf('ArticleCcoResponse') > -1 && !page.onResponse) return;

  var st = document.createElement('style');
  st.id = page.coverId;
  st.appendChild(document.createTextNode(
    'html{background:' + page.cover + ' !important}body{visibility:hidden !important}'));
  (document.head || document.documentElement).appendChild(st);
  setTimeout(function () { if (st.parentNode) st.parentNode.removeChild(st); }, 8000);
})();
