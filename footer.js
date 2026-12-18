/* closter-footer: footer.js - chabadcloster.org (Chabad of Closter)
   Loaded from the ChabadOne custom FOOTER by the one line in footer-line.html.
   Never rename or move this file; the live site depends on its address.

   It decides, per page, which project file (if any) to load from this repository.
   To add a page: add an entry to PAGES. For the whole site: add a file to EVERY.
   Bump V whenever any file here changes, so browsers fetch the new copy. */
(function () {
  'use strict';
  if (window.__closterFooter) return;
  window.__closterFooter = true;

  var V = '2026-12-18b';

  /* files loaded on every page of the site, for example 'site.js' */
  var EVERY = [];

  /* page id -> project.
       file:       name of the file in this repository
       draft:      true = shows only to someone who opened the page with ?preview=1
       onResponse: true = also load on the form's thank-you page
       cover, coverId: hide the old page until the design is ready (same entry in header.js) */
  var PAGES = {
    /* '1234567': { file: 'project-name.js', draft: true } */
    /* new Donate page (hidden): step-by-step form, all payment methods */
    '7766153': { file: 'donate.js', draft: true },
    /* Office - Online Gifts (hidden, password): daily Chabad Suite import files */
    '7766240': { file: 'office.js', draft: true }
  };

  /* short addresses that show a page without its id, for example { '/donation': '1234567' } */
  var PATHS = {};

  var NAME = /^[a-z0-9][a-z0-9-]*\.js$/;
  var loc = window.location;
  var has = Object.prototype.hasOwnProperty;

  function findAid() {
    var m = /\/aid\/(\d+)(?:[\/.]|$)/i.exec(loc.pathname) ||
            /[?&]aid=(\d+)(?:&|$)/i.exec(loc.search) ||
            /^\/(\d{5,})(?:\/|$)/.exec(loc.pathname);
    if (m) return m[1];
    var path = loc.pathname.toLowerCase().replace(/\/+$/, '');
    if (has.call(PATHS, path)) return PATHS[path];
    if (window.Co && window.Co.ArticleId) return String(window.Co.ArticleId);
    return null;
  }

  /* ChabadOne can turn ?preview=1 into /preview/1 */
  var preview = /[?&]preview=1(?:&|$)/.test(loc.search) || /\/preview\/1(?:\/|$)/.test(loc.pathname);
  var isResponse = loc.href.indexOf('ArticleCcoResponse') > -1;

  /* Only ever load from this repository's own address. */
  var BASE = 'https://virtualshliach.github.io/closter-footer/';

  function uncover(id) {
    var c = id && document.getElementById(id);
    if (c && c.parentNode) c.parentNode.removeChild(c);
  }
  function load(file, coverId) {
    if (!NAME.test(file)) { uncover(coverId); return; }
    var s = document.createElement('script');
    s.src = BASE + file + '?v=' + V;
    s.onerror = function () {
      uncover(coverId);
      if (window.console) console.error('[closter-footer] could not load ' + file);
    };
    (document.head || document.documentElement).appendChild(s);
  }

  for (var i = 0; i < EVERY.length; i++) load(EVERY[i]);

  var aid = findAid();
  var page = aid && has.call(PAGES, aid) ? PAGES[aid] : null;
  if (page && (!page.draft || preview) && (!isResponse || page.onResponse)) load(page.file, page.coverId);

  if (window.console && console.log) console.log('[closter-footer] ' + V + ' ready');
})();
