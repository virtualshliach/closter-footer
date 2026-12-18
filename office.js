/* closter-footer: office.js
   chabadcloster.org "Office - Online Gifts" (page 7766240, hidden, draft). Loaded by footer.js.

   The office's page for website gifts (Sigal):
     - Daily imports: one Chabad Suite import file per day of payments received, a Download button,
       and "Mark imported" so everyone sees which days are done.
     - All gifts: every website gift in the last 120 days, with a search box, and a link to the Google Sheet.

   Password protected. The password lives only in the private Google Apps Script (Script property
   OFFICE_PASSWORD); this page shows nothing until the script accepts it. Nothing about donors is in this file. */
(function () {
  'use strict';

  var VERSION = 'office 2026-12-18a';
  var AID = '7766240';
  var CFG = {
    /* the same Apps Script web app as donate.js: filled in once it is deployed */
    API: '',
    STORE: 'cl-office-'
  };

  var loc = window.location;
  var m = /\/aid\/(\d+)(?:[\/.]|$)/i.exec(loc.pathname) || /[?&]aid=(\d+)(?:&|$)/i.exec(loc.search) || /^\/(\d{5,})(?:\/|$)/.exec(loc.pathname);
  var aidNow = m ? m[1] : (window.Co && window.Co.ArticleId ? String(window.Co.ArticleId) : '');
  if (aidNow !== AID || window.top !== window || window.__closterOffice) return;
  window.__closterOffice = true;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function add(p) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) p.appendChild(arguments[i]); return p; }
  function money(n) { return '$' + Number(n || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function sget(k, local) { try { return (local ? localStorage : sessionStorage).getItem(CFG.STORE + k) || ''; } catch (e) { return ''; } }
  function sset(k, v, local) { try { (local ? localStorage : sessionStorage).setItem(CFG.STORE + k, v); } catch (e) {} }
  function sdel(k) { try { sessionStorage.removeItem(CFG.STORE + k); } catch (e) {} }
  function api(body) {
    if (!CFG.API) return Promise.reject(new Error('The office page isn\u2019t connected to the payment script yet.'));
    body.pw = sget('pw');
    return fetch(CFG.API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow' })
      .then(function (r) { return r.json(); }).then(function (r) { if (!r || !r.ok) throw new Error((r && r.error) || 'Something went wrong.'); return r; });
  }
  function dayName(d) {
    var p = d.split('-'), dt = new Date(+p[0], +p[1] - 1, +p[2]);
    return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  }

  function css() {
    var c = [
      '#clof{font-family:Muli,system-ui,-apple-system,"Segoe UI",sans-serif;color:#26221d;max-width:1100px;margin:24px auto 60px;padding:0 16px;box-sizing:border-box}',
      '#clof *{box-sizing:border-box}',
      '#clof h2{font:800 26px/1.2 inherit;margin:0 0 4px;color:#26221d}#clof h3{font:800 18px/1.3 inherit;margin:28px 0 10px;color:#26221d}',
      '#clof .sub{color:#6b6459;margin:0 0 16px;font-size:14px}',
      '#clof .card{background:#fff;border:1px solid #e7e1d6;border-radius:16px;padding:20px;box-shadow:0 6px 24px rgba(0,0,0,.05)}',
      '#clof .login{max-width:380px;margin:40px auto}',
      '#clof input{width:100%;border:1.5px solid #e7e1d6;border-radius:12px;padding:12px 14px;font:inherit;font-size:16px;margin:6px 0 12px;outline:none}',
      '#clof input:focus{border-color:#ffb400;box-shadow:0 0 0 4px rgba(255,180,0,.18)}',
      '#clof label{font-size:13px;font-weight:700}',
      '#clof .btn{border:0;border-radius:12px;background:#ffb400;color:#1d1a15;font:inherit;font-weight:800;font-size:15px;padding:11px 18px;cursor:pointer;white-space:nowrap}',
      '#clof .btn.ghost{background:#fff;border:1.5px solid #e7e1d6}#clof .btn.small{padding:7px 12px;font-size:13.5px}#clof .btn[disabled]{opacity:.5}',
      '#clof .bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between;margin-bottom:6px}',
      '#clof .err{color:#b3261e;font-weight:700;font-size:14px;min-height:18px}',
      '#clof table{width:100%;border-collapse:collapse;font-size:14px}',
      '#clof th{text-align:left;font-size:11.5px;text-transform:uppercase;letter-spacing:.05em;color:#6b6459;padding:8px;border-bottom:1.5px solid #e7e1d6}',
      '#clof td{padding:9px 8px;border-bottom:1px solid #f1ece3;vertical-align:top}',
      '#clof tr.done td{color:#8b857b}#clof .pill{display:inline-block;padding:3px 10px;border-radius:99px;font-size:12px;font-weight:800}',
      '#clof .pill.ok{background:#e4f4ea;color:#1f7a4d}#clof .pill.todo{background:#fff3d6;color:#8a5a00}#clof .pill.bad{background:#fdecea;color:#7a1712}',
      '#clof .acts{display:flex;gap:6px;flex-wrap:wrap}',
      '#clof .scroll{overflow:auto;max-height:520px}',
      '#clof ol{margin:6px 0 0 18px;padding:0;font-size:14px;line-height:1.6}',
      '@media (max-width:700px){#clof table.gifts th:nth-child(n+6),#clof table.gifts td:nth-child(n+6){display:none}}',
      'body.clof-on .article-header,body.clof-on .page-tools-sidebar{display:none!important}'
    ].join('\n');
    var s = el('style'); s.textContent = c; document.head.appendChild(s);
  }

  var root;
  function boot() {
    if (document.getElementById('clof')) return;
    var host = document.querySelector('article.content .co_body.article-body') || document.querySelector('article.content') || document.getElementById('co_content_container');
    if (!host) return;
    css();
    document.body.className += ' clof-on';
    root = el('div'); root.id = 'clof';
    host.innerHTML = '';
    host.appendChild(root);
    try { var mr = document.createElement('meta'); mr.name = 'robots'; mr.content = 'noindex,nofollow'; document.head.appendChild(mr); } catch (e) {}
    if (sget('pw')) load(); else login();
    if (window.console) console.log('[closter-office] ' + VERSION + ' ready');
  }

  function login(msg) {
    root.innerHTML = '';
    var c = el('div', 'card login');
    var pw = el('input'); pw.type = 'password'; pw.autocomplete = 'current-password'; pw.id = 'clof-pw';
    var nm = el('input'); nm.type = 'text'; nm.id = 'clof-name'; nm.value = sget('name', true); nm.placeholder = 'e.g. Sigal';
    var err = el('p', 'err', msg || '');
    var b = el('button', 'btn', 'Open'); b.type = 'button'; b.style.width = '100%';
    var l1 = el('label', null, 'Password'); l1.htmlFor = pw.id;
    var l2 = el('label', null, 'Your name (shows who marked a day as imported)'); l2.htmlFor = nm.id;
    function go() {
      if (!pw.value) { err.textContent = 'Please enter the password.'; return; }
      sset('pw', pw.value); sset('name', nm.value.trim(), true);
      b.disabled = true; b.textContent = 'Opening\u2026';
      load();
    }
    b.onclick = go;
    pw.onkeydown = nm.onkeydown = function (e) { if (e.key === 'Enter') go(); };
    add(c, el('h2', null, 'Online gifts'), el('p', 'sub', 'Chabad of Closter office'), l1, pw, l2, nm, err, b);
    add(root, c);
    pw.focus();
  }

  function load() {
    api({ action: 'officeList' }).then(draw, function (e) {
      sdel('pw');
      login(e.message);
    });
  }

  function draw(r) {
    root.innerHTML = '';
    var bar = el('div', 'bar'), left = el('div'), right = el('div', 'acts');
    add(left, el('h2', null, 'Online gifts'), el('p', 'sub', 'Gifts from the website donate page. Import each day into Chabad Suite, then mark it imported.'));
    var sheet = el('a', 'btn ghost', 'Open the Google Sheet'); sheet.href = r.sheetUrl; sheet.target = '_blank'; sheet.rel = 'noopener'; sheet.style.textDecoration = 'none';
    var ref = el('button', 'btn ghost', 'Refresh'); ref.type = 'button'; ref.onclick = load;
    var out = el('button', 'btn ghost', 'Sign out'); out.type = 'button'; out.onclick = function () { sdel('pw'); login(); };
    add(right, sheet, ref, out);
    add(bar, left, right);
    add(root, bar);

    /* daily imports */
    var todo = r.days.filter(function (d) { return d.imported < d.count; }).length;
    add(root, el('h3', null, 'Daily Chabad Suite imports' + (todo ? ' \u00b7 ' + todo + ' to do' : ' \u00b7 all done')));
    var c1 = el('div', 'card');
    if (!r.days.length) add(c1, el('p', 'sub', 'No payments yet.'));
    else {
      var t = el('table'), hd = el('tr');
      ['Day', 'Payments', 'Total', 'Status', ''].forEach(function (h) { add(hd, el('th', null, h)); });
      add(t, add(el('thead'), hd));
      var tb = el('tbody');
      r.days.forEach(function (d) {
        var done = d.imported >= d.count;
        var tr = el('tr', done ? 'done' : '');
        var st = el('span', 'pill ' + (done ? 'ok' : 'todo'), done ? 'Imported' + (d.by ? ' by ' + d.by : '') : d.imported ? d.imported + ' of ' + d.count + ' imported' : 'Not imported');
        var acts = el('div', 'acts');
        var dl = el('button', 'btn small' + (done ? ' ghost' : ''), 'Download file'); dl.type = 'button';
        dl.onclick = function () { download(d.day, dl); };
        var mk = el('button', 'btn small ghost', done ? 'Undo' : 'Mark imported'); mk.type = 'button';
        mk.onclick = function () {
          mk.disabled = true;
          api({ action: 'officeMark', day: d.day, done: !done, by: sget('name', true) || 'Office' }).then(load, function (e) { mk.disabled = false; alertMsg(e.message); });
        };
        add(acts, dl, mk);
        [dayName(d.day), String(d.count), money(d.total)].forEach(function (v) { add(tr, el('td', null, v)); });
        add(tr, add(el('td'), st), add(el('td'), acts));
        add(tb, tr);
      });
      add(t, tb); add(c1, add(el('div', 'scroll'), t));
    }
    var how = el('details'); how.style.marginTop = '14px';
    var sm = el('summary', null, 'How to import a day into Chabad Suite'); sm.style.cssText = 'cursor:pointer;font-weight:700;font-size:14px';
    var ol = el('ol');
    ['Download that day\u2019s file.', 'In Chabad Suite: Contributions \u203a Import Contributions, and choose the file.',
      'Match contacts by email. New donors are added as new contacts.', 'Check the preview, then import.',
      'Back here, press Mark imported.'].forEach(function (x) { add(ol, el('li', null, x)); });
    add(how, sm, ol); add(c1, how);
    add(root, c1);

    /* all gifts */
    add(root, el('h3', null, 'All website gifts (last 120 days)'));
    var c2 = el('div', 'card');
    var q = el('input'); q.type = 'search'; q.placeholder = 'Search name, email, fund, method\u2026'; q.style.marginTop = '0';
    var t2 = el('table', 'gifts'), h2 = el('tr');
    ['When', 'Name', 'Amount', 'For', 'Status', 'Method', 'Receipt', 'In Chabad One'].forEach(function (h) { add(h2, el('th', null, h)); });
    add(t2, add(el('thead'), h2));
    var tb2 = el('tbody');
    function fill() {
      var s = q.value.toLowerCase();
      tb2.innerHTML = '';
      r.gifts.filter(function (g) { return !s || [g.name, g.email, g.fund, g.method, g.status, g.dedication].join(' ').toLowerCase().indexOf(s) > -1; })
        .forEach(function (g) {
          var tr = el('tr');
          var who = el('td'); add(who, el('div', null, g.name)); var em = el('div', null, g.email); em.style.cssText = 'font-size:12px;color:#6b6459'; add(who, em);
          var st = el('span', 'pill ' + (/^Paid|Monthly started/.test(g.status) ? 'ok' : /Failed/.test(g.status) ? 'bad' : 'todo'), g.status);
          var forTd = el('td', null, g.fund); if (g.dedication) { var dd = el('div', null, g.dedication); dd.style.cssText = 'font-size:12px;color:#6b6459'; add(forTd, dd); }
          add(tr, el('td', null, g.date), who, el('td', null, money(g.total) + (g.frequency === 'Monthly' ? '/mo' : '')), forTd, add(el('td'), st),
            el('td', null, g.method), el('td', null, g.receipt), el('td', null, String(g.chabadOne)));
          add(tb2, tr);
        });
      if (!tb2.firstChild) { var e = el('tr'), td = el('td', null, 'Nothing found.'); td.colSpan = 8; add(tb2, add(e, td)); }
    }
    q.oninput = fill;
    fill();
    add(t2, tb2);
    add(c2, q, add(el('div', 'scroll'), t2));
    add(root, c2);
  }

  function download(day, b) {
    var t = b.textContent; b.disabled = true; b.textContent = 'Preparing\u2026';
    api({ action: 'officeFile', day: day }).then(function (r) {
      var blob = new Blob([r.csv], { type: 'text/csv;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = r.name;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.parentNode.removeChild(a); }, 1000);
      b.disabled = false; b.textContent = t;
    }, function (e) { b.disabled = false; b.textContent = t; alertMsg(e.message); });
  }
  function alertMsg(t) {
    var p = el('p', 'err', t);
    root.insertBefore(p, root.firstChild);
    setTimeout(function () { if (p.parentNode) p.parentNode.removeChild(p); }, 6000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
