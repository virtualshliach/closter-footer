/* Run before every push: node tools/test.js (nothing to install) */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let fails = 0;
function ok(name, pass) { console.log((pass ? 'ok   ' : 'FAIL ') + name); if (!pass) fails++; }

/* a tiny pretend browser: enough for the two loaders */
function run(code, url, co) {
  const u = new URL(url), added = [], timers = [];
  const parent = { appendChild(e) { e.parentNode = parent; added.push(e); }, removeChild(e) { added.splice(added.indexOf(e), 1); e.parentNode = null; } };
  const document = {
    head: parent, body: parent, documentElement: parent,
    getElementById: id => added.find(e => e.id === id) || null,
    createElement: tag => ({ tag, kids: [], appendChild(k) { this.kids.push(k); } }),
    createTextNode: t => t
  };
  const window = { location: { pathname: u.pathname, search: u.search, href: u.href }, console: { log() {}, error() {} }, Co: co };
  const ctx = { window, document, console: window.console, setTimeout: f => timers.push(f), Date, Math };
  vm.runInNewContext(code, ctx);
  return { added, timers, again: () => vm.runInNewContext(code, ctx) };
}
const grab = (src, name) => vm.runInNewContext('(' + new RegExp('var ' + name + ' = ([\\[{][\\s\\S]*?[\\]}]);').exec(src)[1] + ')');
const F = read('footer.js'), H = read('header.js');
const S = 'https://www.chabadcloster.org';

/* the real files as they are now */
const PAGES = grab(F, 'PAGES'), EVERY = grab(F, 'EVERY'), COVERS = grab(H, 'COVERS');
const NAME = /^[a-z0-9][a-z0-9-]*\.js$/;
ok('V looks like 2026-12-17a', /var V = '\d{4}-\d\d-\d\d[a-z]+'/.test(F));
ok('every listed file exists', EVERY.concat(Object.values(PAGES).map(p => p.file)).every(f => NAME.test(f) && fs.existsSync(path.join(ROOT, f))));
ok('header.js and footer.js agree on covers', Object.keys(PAGES).every(a => !PAGES[a].cover || PAGES[a].draft ||
  (COVERS[a] && COVERS[a].cover === PAGES[a].cover && COVERS[a].coverId === PAGES[a].coverId)) &&
  Object.keys(COVERS).every(a => PAGES[a] && PAGES[a].cover && !PAGES[a].draft));
ok('header.js and footer.js agree on PATHS', JSON.stringify(grab(F, 'PATHS')) === JSON.stringify(grab(H, 'PATHS')));
ok('a page that is not listed loads nothing extra', run(F, S + '/4970020').added.length === EVERY.length && run(H, S + '/4970020').added.length === 0);

/* the same loaders with sample pages */
const F2 = F.replace(/var PAGES = \{[\s\S]*?\};/, "var PAGES = {'1111111':{file:'a.js',cover:'#fff',coverId:'c1'},'2222222':{file:'b.js',draft:true},'3333333':{file:'../x.js'}};")
  .replace(/var EVERY = \[\];/, "var EVERY = [];").replace('var PATHS = {};', "var PATHS = {'/donation':'1111111'};");
const H2 = H.replace(/var COVERS = \{[\s\S]*?\};/, "var COVERS = {'1111111':{cover:'#fff',coverId:'c1'}};").replace('var PATHS = {};', "var PATHS = {'/donation':'1111111'};");
const n = (url, co) => run(F2, S + url, co).added.filter(e => e.src).map(e => e.src.split('/').pop().split('?')[0]).join();
const art = id => '/templates/articlecco_cdo/aid/' + id + '/jewish/Page.htm';
ok('page found by article address', n(art('1111111')) === 'a.js');
ok('page found by short number', n('/1111111') === 'a.js');
ok('page found by short name', n('/donation') === 'a.js');
ok('page found by ChabadOne page id', n('/x', { ArticleId: 1111111 }) === 'a.js');
ok('longer number is not a match', n('/11111112') === '');
ok('draft is hidden from visitors', n(art('2222222')) === '');
ok('draft shows with ?preview=1', n(art('2222222') + '?preview=1') === 'b.js');
ok('draft shows with /preview/1', n('/templates/articlecco_cdo/aid/2222222/preview/1') === 'b.js');
ok('not on the thank-you page', n('/templates/ArticleCcoResponse/aid/1111111') === '');
ok('files outside this repository are refused', n(art('3333333')) === '');
const twice = run(F2, S + '/1111111'); twice.again();
ok('running twice loads once', twice.added.length === 1);
ok('only loads from closter-footer', twice.added[0].src.startsWith('https://virtualshliach.github.io/closter-footer/'));
const cov = run(H2, S + '/1111111');
ok('cover goes up', cov.added.length === 1 && cov.added[0].id === 'c1');
cov.timers.forEach(f => f());
ok('cover always comes off', cov.added.length === 0);

/* the two lines for ChabadOne */
ok('header line', read('header-line.html').trim() === '<script src="https://virtualshliach.github.io/closter-footer/header.js"></script>');
const fl = read('footer-line.html').trim();
ok('footer line is one line and loads footer.js', !fl.includes('\n') && /closter-footer\/footer\.js\?t=\d+$/.test(run(fl.replace(/^<script>|<\/script>$/g, ''), S + '/').added[0].src));

/* nothing secret */
const all = fs.readdirSync(ROOT).filter(f => /\.(js|html|md)$/.test(f)).map(read).join('\n');
ok('no secret keys', !/sk_(live|test)_[A-Za-z0-9]|rk_live_[A-Za-z0-9]|ghp_[A-Za-z0-9]{20}|BEGIN [A-Z ]*PRIVATE KEY/.test(all));

console.log(fails ? '\n' + fails + ' FAILED' : '\nAll passed');
process.exit(fails ? 1 : 0);
