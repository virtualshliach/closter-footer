/* closter-footer: donate.js
   chabadcloster.org new Donate page (page 7766153, hidden, draft). Loaded by footer.js.

   A step-by-step donate form on one page:
     1. Gift: one-time or monthly, amount, what it's for, optional dedication
     2. Your details: name, email, phone, address, news opt-in, note
     3. Payment: card / Apple Pay / Google Pay / Link / bank (Stripe), PayPal, Venmo, or check / Zelle
     4. Review: everything on one screen, each part can be edited; the Give button is here
     5. Thank you

   No payment, no submission: the private Google Apps Script (CFG.API) confirms every payment with
   Stripe or PayPal. Only then is the gift sent to the central ChabadOne form "Online Submissions"
   (page 7766144) inside a hidden frame, and the script emails the donor a PDF tax receipt.
   If the payment is not finished, nothing is submitted and the donor is told so.
   A check / Zelle choice is submitted as a pledge, marked "Pledge - not paid yet", with no receipt.

   Never in this file: secret keys, donors' details. The Stripe publishable key and the PayPal
   Client ID are public and come from the script ('config').

   ?demo=1 (with ?preview=1): walks through every step without charging anything or submitting. */
(function () {
  'use strict';

  var VERSION = 'donate 2026-12-18a';
  var AID = '7766153';

  var CFG = {
    /* the Apps Script web app address: filled in once the script is deployed */
    API: '',
    PAYPAL_CLIENT_ID: 'BAAXpe7ZxjDl5F7HXbUB5Dm6SzL7a9H_aNeULS8rbl04O7HVh-EP_3s01_8Ba_cstg4uAOMzGHPoyS3V_E',
    /* the central ChabadOne form: page Online Submissions (hidden) */
    CO_PAGE: '/templates/articlecco_cdo/aid/7766144/jewish/Online-Submissions.htm',
    CO: { type: 'input_1', purpose: 'input_3', first: 'input_4', last: 'input_5', email: 'input_6', phone: 'input_7',
      address: 'input_8', amount: 'input_9', frequency: 'input_10', method: 'input_11', status: 'input_12',
      payid: 'input_13', dedication: 'input_14', details: 'input_15', page: 'input_16', submit: 'input_2' },
    AMOUNTS: [3600, 1800, 1080, 540, 360, 180],
    MONTHLY_AMOUNTS: [360, 180, 118, 72, 54, 36],
    /* same choices as the old donate form's "Apply Donation to" */
    FUNDS: ['General', 'Aliyah', 'Kiddush', 'High Holidays', 'Chanukah', 'Purim', 'Passover', 'Charity for those in Need'],
    FUND_LABEL: { 'General': 'Where it\u2019s needed most' },
    DEDS: [['honor', 'In honor of'], ['memory', 'In memory of'], ['refuah', 'For a refuah shleimah for'], ['other', 'Other dedication']],
    /* processing fees the donor can choose to cover: [percent, fixed $, cap $] */
    FEES: { card: [0.029, 0.30, 0], bank: [0.008, 0, 5], paypal: [0.0199, 0.49, 0], venmo: [0.0199, 0.49, 0] },
    MAX: 50000,
    CHECK: { address: 'Chabad of Closter, 1 Ruckman Road, Closter, NJ 07624', zelle: 'rabbi@chabadcloster.org' },
    BG: 'https://w2.chabad.org/media/images/1398/psOG13987472.jpg',
    LOGO: 'https://w2.chabad.org/media/images/1183/SGle11834834.jpg',
    STORE: 'cl-dn-'
  };

  /* ---------- where we are ---------- */
  var loc = window.location;
  var m = /\/aid\/(\d+)(?:[\/.]|$)/i.exec(loc.pathname) || /[?&]aid=(\d+)(?:&|$)/i.exec(loc.search) || /^\/(\d{5,})(?:\/|$)/.exec(loc.pathname);
  var aidNow = m ? m[1] : (window.Co && window.Co.ArticleId ? String(window.Co.ArticleId) : '');
  if (aidNow !== AID) return;
  if (loc.href.indexOf('ArticleCcoResponse') > -1) return;
  if (window.top !== window) return;
  if (window.__closterDonate) return;
  window.__closterDonate = true;

  var DEMO = /[?&]demo=1(?:&|$)/.test(loc.search) || /\/demo\/1(?:\/|$)/.test(loc.pathname);

  /* ---------- small helpers ---------- */
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function add(p) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) p.appendChild(arguments[i]); return p; }
  function money(n) {
    n = Math.round(Number(n || 0) * 100) / 100;
    var s = n % 1 ? n.toFixed(2) : String(n);
    return '$' + s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function cents(n) { return Math.round(Number(n || 0) * 100); }
  function log(t) { if (window.console && console.log) console.log('[closter-donate] ' + t); }
  function sset(k, v) { try { sessionStorage.setItem(CFG.STORE + k, JSON.stringify(v)); } catch (e) {} }
  function sget(k) { try { return JSON.parse(sessionStorage.getItem(CFG.STORE + k) || 'null'); } catch (e) { return null; } }
  function sdel(k) { try { sessionStorage.removeItem(CFG.STORE + k); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s); }
  function loadScript(src, attrs) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = src;
      if (attrs) for (var k in attrs) s.setAttribute(k, attrs[k]);
      s.onload = res; s.onerror = function () { rej(new Error('could not load ' + src)); };
      document.head.appendChild(s);
    });
  }
  function api(body) {
    if (!CFG.API) return Promise.reject(new Error('not-connected'));
    return fetch(CFG.API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow' })
      .then(function (r) { return r.json(); });
  }
  function fundLabel(f) { return CFG.FUND_LABEL[f] || f; }
  function dedLabel(k) { for (var i = 0; i < CFG.DEDS.length; i++) if (CFG.DEDS[i][0] === k) return CFG.DEDS[i][1]; return ''; }

  /* ---------- styles ---------- */
  function css() {
    var c = [
      '#cldn{--gold:#ffb400;--gold2:#f2a900;--ink:#26221d;--mute:#6b6459;--line:#e7e1d6;--soft:#faf7f1;--ok:#1f7a4d;--bad:#b3261e;',
      'font-family:Muli,"Nunito Sans",system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);position:relative;padding:48px 16px 64px;',
      'background:#2b2620 center/cover no-repeat;box-sizing:border-box;width:100%;clear:both}',
      '#cldn *{box-sizing:border-box}',
      '#cldn:before{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(28,24,19,.55),rgba(28,24,19,.72))}',
      '#cldn .card{position:relative;max-width:1040px;margin:0 auto;background:#fff;border-radius:22px;box-shadow:0 30px 80px rgba(0,0,0,.35);display:grid;grid-template-columns:38% 62%;overflow:hidden}',
      '#cldn .side{background:center/cover no-repeat;min-height:100%;position:relative}',
      '#cldn .side:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,0) 45%,rgba(0,0,0,.6))}',
      '#cldn .side p{position:absolute;left:28px;right:28px;bottom:26px;margin:0;color:#fff;font-size:17px;line-height:1.45;font-weight:600;z-index:1;text-shadow:0 1px 8px rgba(0,0,0,.4)}',
      '#cldn .main{padding:34px 40px 36px}',
      '#cldn h2{font-size:28px;line-height:1.2;margin:0 0 6px;font-weight:800;color:var(--ink);letter-spacing:-.01em}',
      '#cldn .lede{margin:0 0 22px;color:var(--mute);font-size:15px;line-height:1.55}',
      /* progress */
      '#cldn .prog{display:flex;gap:6px;margin:0 0 26px;padding:0;list-style:none}',
      '#cldn .prog li{flex:1;font-size:12px;font-weight:700;color:#a49c8f;text-transform:uppercase;letter-spacing:.06em}',
      '#cldn .prog li:before{content:"";display:block;height:5px;border-radius:5px;background:var(--line);margin-bottom:8px;transition:background .3s}',
      '#cldn .prog li.on{color:var(--ink)}#cldn .prog li.on:before,#cldn .prog li.done:before{background:var(--gold)}#cldn .prog li.done{color:var(--mute)}',
      '#cldn .step{display:none;animation:cldnIn .35s ease}#cldn .step.on{display:block}',
      '@keyframes cldnIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
      '#cldn h2,#cldn h3,#cldn h4{font-family:inherit;color:var(--ink)}#cldn h3{font-size:20px;margin:0 0 16px;font-weight:800;outline:none}',
      '#cldn .lbl{display:block;font-size:13px;font-weight:700;color:var(--ink);margin:18px 0 8px}',
      '#cldn .lbl small{font-weight:600;color:var(--mute)}',
      /* toggle */
      '#cldn .tog{display:inline-flex;background:var(--soft);border:1px solid var(--line);border-radius:999px;padding:4px;gap:4px}',
      '#cldn .tog button{border:0;background:transparent;border-radius:999px;padding:10px 22px;font:inherit;font-weight:700;font-size:15px;color:var(--mute);cursor:pointer}',
      '#cldn .tog button.on{background:#fff;color:var(--ink);box-shadow:0 2px 8px rgba(0,0,0,.08)}',
      '#cldn .hint{font-size:13px;color:var(--mute);margin:8px 0 0}',
      /* amounts */
      '#cldn .amts{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}',
      '#cldn .amts button{border:1.5px solid var(--line);background:#fff;border-radius:14px;padding:15px 8px;font:inherit;font-size:18px;font-weight:800;color:var(--ink);cursor:pointer;transition:all .15s}',
      '#cldn .amts button:hover{border-color:var(--gold)}',
      '#cldn .amts button.on{background:var(--gold);border-color:var(--gold);box-shadow:0 6px 16px rgba(255,180,0,.35)}',
      '#cldn .other{position:relative;margin-top:10px}',
      '#cldn .other span{position:absolute;left:16px;top:50%;transform:translateY(-50%);font-weight:800;color:var(--mute)}',
      '#cldn .other input{padding-left:32px!important;font-weight:700}',
      /* inputs */
      '#cldn input[type=text],#cldn input[type=email],#cldn input[type=tel],#cldn input[type=number],#cldn select,#cldn textarea{width:100%;border:1.5px solid var(--line);border-radius:12px;padding:13px 14px;font:inherit;font-size:16px;color:var(--ink);background:#fff;outline:none;transition:border-color .15s,box-shadow .15s;margin:0;height:auto;box-shadow:none}',
      '#cldn input:focus,#cldn select:focus,#cldn textarea:focus{border-color:var(--gold);box-shadow:0 0 0 4px rgba(255,180,0,.18)}',
      '#cldn .bad input,#cldn input.bad,#cldn select.bad{border-color:var(--bad)}',
      '#cldn textarea{min-height:84px;resize:vertical}',
      '#cldn .row{display:grid;grid-template-columns:1fr 1fr;gap:12px}',
      '#cldn .row3{display:grid;grid-template-columns:2fr 1fr 1fr;gap:12px}',
      '#cldn .f{margin-top:12px}#cldn .f label{display:block;font-size:13px;font-weight:700;margin:0 0 6px}',
      '#cldn .f label i{font-style:normal;color:var(--mute);font-weight:600}',
      '#cldn .err{color:var(--bad);font-size:13px;font-weight:600;margin:6px 0 0;min-height:0}',
      /* chips */
      '#cldn .chips{display:flex;flex-wrap:wrap;gap:8px}',
      '#cldn .chips button{border:1.5px solid var(--line);background:#fff;border-radius:999px;padding:9px 15px;font:inherit;font-size:14px;font-weight:700;color:var(--ink);cursor:pointer}',
      '#cldn .chips button.on{border-color:var(--ink);background:var(--ink);color:#fff}',
      '#cldn .check{display:flex;gap:10px;align-items:flex-start;margin-top:18px;font-size:15px;cursor:pointer;line-height:1.4}',
      '#cldn .check input{width:20px;height:20px;margin:1px 0 0;accent-color:#d89a00;flex:none}',
      '#cldn .box{background:var(--soft);border:1px solid var(--line);border-radius:14px;padding:16px;margin-top:12px}',
      /* buttons */
      '#cldn .nav{display:flex;gap:12px;align-items:center;margin-top:28px}',
      '#cldn .btn{border:0;border-radius:14px;background:var(--gold);color:#1d1a15;font:inherit;font-weight:800;font-size:17px;padding:16px 26px;cursor:pointer;flex:1;transition:transform .1s,background .15s;box-shadow:0 8px 20px rgba(255,180,0,.35)}',
      '#cldn .btn:hover{background:var(--gold2)}#cldn .btn:active{transform:scale(.99)}',
      '#cldn .btn[disabled]{opacity:.55;cursor:default;box-shadow:none}',
      '#cldn .back{border:0;background:none;font:inherit;font-weight:700;color:var(--mute);cursor:pointer;padding:12px 6px}',
      '#cldn .link{border:0;background:none;font:inherit;font-size:13px;font-weight:700;color:#9a6c00;cursor:pointer;padding:0;text-decoration:underline}',
      /* payment methods */
      '#cldn .pms{display:grid;grid-template-columns:1fr 1fr;gap:10px}',
      '#cldn .pm{border:1.5px solid var(--line);border-radius:14px;padding:14px;background:#fff;text-align:left;font:inherit;cursor:pointer;display:flex;flex-direction:column;gap:3px;min-height:74px}',
      '#cldn .pm b{font-size:15px}#cldn .pm span{font-size:12.5px;color:var(--mute);line-height:1.35}',
      '#cldn .pm.on{border-color:var(--gold);box-shadow:0 0 0 3px rgba(255,180,0,.25);background:#fffcf3}',
      '#cldn .pm[disabled]{opacity:.45;cursor:default}',
      '#cldn .stripe{margin-top:16px;min-height:60px}',
      /* review */
      '#cldn .rv{border:1px solid var(--line);border-radius:16px;overflow:hidden}',
      '#cldn .rv section{padding:14px 16px;border-top:1px solid var(--line);display:flex;gap:12px;justify-content:space-between;align-items:flex-start}',
      '#cldn .rv section:first-child{border-top:0}',
      '#cldn .rv h4{margin:0 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--mute);font-weight:800}',
      '#cldn .rv p{margin:0;font-size:15px;line-height:1.5}',
      '#cldn .total{display:flex;justify-content:space-between;align-items:baseline;background:var(--soft);padding:16px;font-weight:800;font-size:18px}',
      '#cldn .total small{display:block;font-size:12.5px;color:var(--mute);font-weight:600}',
      '#cldn .pp{margin-top:16px;min-height:50px}',
      '#cldn .alert{border-radius:14px;padding:14px 16px;margin-top:16px;font-size:14.5px;line-height:1.5}',
      '#cldn .alert.bad{background:#fdecea;color:#7a1712;border:1px solid #f5c2bd}',
      '#cldn .alert.info{background:#fff8e6;border:1px solid #f6dc9a;color:#5c4400}',
      '#cldn .alert b{display:block;margin-bottom:2px}',
      '#cldn .secure{display:flex;align-items:center;gap:6px;justify-content:center;font-size:12.5px;color:var(--mute);margin-top:14px}',
      '#cldn .thanks{text-align:center;padding:10px 0}',
      '#cldn .thanks .big{width:66px;height:66px;border-radius:50%;background:var(--gold);display:flex;align-items:center;justify-content:center;margin:0 auto 14px;font-size:32px}',
      '#cldn .spin{display:inline-block;width:18px;height:18px;border:3px solid rgba(0,0,0,.15);border-top-color:#1d1a15;border-radius:50%;animation:cldnSp .8s linear infinite;vertical-align:-3px;margin-right:8px}',
      '@keyframes cldnSp{to{transform:rotate(360deg)}}',
      '#cldn .demo{position:absolute;top:12px;right:16px;background:#1d1a15;color:#ffb400;font-size:11px;font-weight:800;padding:4px 10px;border-radius:99px;letter-spacing:.08em;z-index:2}',
      /* phones */
      '@media (max-width:820px){#cldn{padding:0 0 40px;background:#f4f0e8!important}#cldn:before{display:none}',
      '#cldn .card{grid-template-columns:1fr;border-radius:0;box-shadow:none}',
      '#cldn .side{min-height:170px}#cldn .side p{font-size:15px;left:20px;right:20px;bottom:16px}',
      '#cldn .main{padding:24px 18px 28px}#cldn h2{font-size:24px}',
      '#cldn .prog li{font-size:0}#cldn .prog li.on{font-size:11px}',
      '#cldn .amts button{font-size:17px;padding:14px 4px}',
      '#cldn .row,#cldn .row3{grid-template-columns:1fr}#cldn .pms{grid-template-columns:1fr}',
      '#cldn .nav{position:sticky;bottom:0;background:#fff;padding:12px 0 6px;margin-top:20px}}',
      /* the page around it */
      'body.cldn-on .article-header,body.cldn-on .co_body.article-body>p:first-child{display:none!important}',
      'body.cldn-on #co_content_container{width:100%!important;max-width:none!important;padding:0!important}'
    ].join('\n');
    var s = el('style');
    s.id = 'cldn-css';
    s.textContent = c;
    document.head.appendChild(s);
  }

  /* ---------- state ---------- */
  var st = {
    step: 1, monthly: false, amount: 0, fund: 'General', ded: false, dedType: 'honor', dedName: '', dedMsg: '',
    first: '', last: '', email: '', phone: '', line1: '', city: '', state: '', zip: '', country: 'United States', optin: false, note: '',
    method: '', feeOn: false, sub: '', token: null, cfg: null, busy: false, attempt: ''
  };
  var UI = {};

  function fee() {
    if (!st.feeOn || !st.amount) return 0;
    var k = st.method === 'stripe' ? (st.token && st.token.type === 'us_bank_account' ? 'bank' : 'card') : st.method;
    var f = CFG.FEES[k];
    if (!f) return 0;
    var v = (st.amount + f[1]) / (1 - f[0]) - st.amount;
    if (f[2] && v > f[2]) v = f[2];
    return Math.round(v * 100) / 100;
  }
  function total() { return Math.round((st.amount + fee()) * 100) / 100; }
  function dedText() {
    if (!st.ded || !st.dedName) return '';
    return st.dedType === 'other' ? st.dedName : dedLabel(st.dedType) + ' ' + st.dedName;
  }
  function methodText() {
    if (st.method === 'stripe') {
      var t = st.token;
      if (!t) return 'Card or bank';
      if (t.type === 'us_bank_account') return 'Bank account' + (t.last4 ? ' \u2022\u2022\u2022\u2022 ' + t.last4 : '');
      if (t.wallet) return t.wallet + (t.last4 ? ' (\u2022\u2022\u2022\u2022 ' + t.last4 + ')' : '');
      if (t.type === 'card') return (t.brand ? t.brand.charAt(0).toUpperCase() + t.brand.slice(1) : 'Card') + (t.last4 ? ' \u2022\u2022\u2022\u2022 ' + t.last4 : '');
      if (t.type === 'link') return 'Link';
      return t.type ? t.type.replace(/_/g, ' ') : 'Card';
    }
    return { paypal: 'PayPal', venmo: 'Venmo', check: 'Check or Zelle' }[st.method] || '';
  }
  function gift() {
    return {
      monthly: st.monthly, amount: st.amount, fee: fee(), total: total(), fund: st.fund,
      dedication: dedText(), dedMsg: st.ded ? st.dedMsg : '',
      first: st.first.trim(), last: st.last.trim(), email: st.email.trim(), phone: st.phone.trim(),
      address: { line1: st.line1.trim(), city: st.city.trim(), state: st.state.trim(), zip: st.zip.trim(), country: st.country },
      optin: st.optin, note: st.note.trim(), method: st.method, methodText: methodText(), attempt: st.attempt,
      page: loc.pathname
    };
  }

  /* ---------- build ---------- */
  function build() {
    var host = document.querySelector('article.content') || document.getElementById('co_content_container');
    if (!host) { log('no place for the form'); return; }
    css();
    document.body.className += ' cldn-on';
    var root = el('div'); root.id = 'cldn';
    root.style.backgroundImage = 'url(' + CFG.BG + ')';
    var card = el('div', 'card');
    var side = el('div', 'side'); side.style.backgroundImage = 'url(' + CFG.BG + ')';
    add(side, el('p', null, 'Your gift spreads the light and joy of Judaism throughout our community.'));
    var main = el('div', 'main');
    if (DEMO) add(root, el('div', 'demo', 'DEMO \u00b7 NOTHING IS CHARGED'));
    add(main, el('h2', null, 'Please donate to Chabad today!'),
      el('p', 'lede', 'Your donation will allow us to continue spreading the light and joy of Judaism throughout our community. Thank you for partnering with us.'));
    var prog = el('ol', 'prog');
    ['Gift', 'Details', 'Payment', 'Review'].forEach(function (t) { add(prog, el('li', null, t)); });
    UI.prog = prog;
    add(main, prog);
    UI.steps = [null, stepGift(), stepDetails(), stepPayment(), stepReview(), stepThanks()];
    for (var i = 1; i < UI.steps.length; i++) add(main, UI.steps[i]);
    add(card, side, main);
    add(root, card);
    UI.root = root; UI.main = main;
    /* full width: go up from the article to the first box as wide as the window, and put the form just before it */
    var anchor = host, vw = document.documentElement.clientWidth || window.innerWidth;
    while (anchor.parentElement && anchor.parentElement !== document.body && anchor.parentElement.getBoundingClientRect().width < vw - 2) anchor = anchor.parentElement;
    anchor.parentNode.insertBefore(root, anchor);
    host.style.display = 'none';
    go(1, true);
    if (CFG.API) api({ action: 'config' }).then(function (r) { st.cfg = r && r.ok ? r : null; }, function () {});
    resumeRedirect();
  }

  function go(n, quiet) {
    st.step = n;
    for (var i = 1; i < UI.steps.length; i++) UI.steps[i].className = 'step' + (i === n ? ' on' : '');
    var lis = UI.prog.children;
    for (var j = 0; j < lis.length; j++) lis[j].className = j + 1 === n ? 'on' : j + 1 < n ? 'done' : '';
    UI.prog.style.display = n === 5 ? 'none' : '';
    if (n === 3) enterPayment();
    if (n === 4) enterReview();
    if (!quiet) {
      var top = UI.root.getBoundingClientRect().top + window.pageYOffset - 10;
      if (window.pageYOffset > top || window.innerWidth < 820) window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      var h = UI.steps[n].querySelector('h3'); if (h) { h.tabIndex = -1; try { h.focus({ preventScroll: true }); } catch (e) {} }
    }
  }
  function navRow(backTo, label, onNext) {
    var nav = el('div', 'nav');
    if (backTo) { var b = el('button', 'back', '\u2190 Back'); b.type = 'button'; b.onclick = function () { go(backTo); }; add(nav, b); }
    var n = el('button', 'btn', label); n.type = 'button'; n.onclick = onNext;
    add(nav, n);
    return { nav: nav, next: n };
  }
  function field(label, type, key, opt) {
    opt = opt || {};
    var w = el('div', 'f');
    var l = el('label'); l.textContent = label; if (opt.optional) add(l, el('i', null, ' (optional)'));
    var id = 'cldn-' + key; l.htmlFor = id;
    var i = el(type === 'textarea' ? 'textarea' : 'input');
    if (type !== 'textarea') i.type = type;
    i.id = id; i.value = st[key] || '';
    if (opt.ac) i.autocomplete = opt.ac;
    if (opt.max) i.maxLength = opt.max;
    if (opt.mode) i.inputMode = opt.mode;
    i.oninput = function () { st[key] = i.value; w.className = 'f'; };
    var e = el('p', 'err');
    add(w, l, i, e);
    w.input = i; w.errEl = e;
    return w;
  }

  /* ---- step 1: gift ---- */
  function stepGift() {
    var s = el('div', 'step');
    add(s, el('h3', null, 'Your gift'));
    var tog = el('div', 'tog'); tog.setAttribute('role', 'group');
    var bO = el('button', 'on', 'One-time'), bM = el('button', null, 'Monthly');
    bO.type = bM.type = 'button';
    add(tog, bO, bM);
    var hint = el('p', 'hint', 'A monthly gift helps us plan for the future. You can stop it any time.');
    hint.style.display = 'none';
    add(s, tog, hint);
    add(s, el('span', 'lbl', 'Choose an amount'));
    var amts = el('div', 'amts');
    var other = el('div', 'other'), oi = el('input');
    oi.type = 'text'; oi.inputMode = 'decimal'; oi.placeholder = 'Other amount'; oi.setAttribute('aria-label', 'Other amount');
    add(other, el('span', null, '$'), oi);
    var yearly = el('p', 'hint');
    function drawAmts() {
      amts.innerHTML = '';
      (st.monthly ? CFG.MONTHLY_AMOUNTS : CFG.AMOUNTS).forEach(function (a) {
        var b = el('button', st.amount === a && !oi.value ? 'on' : '', money(a) + (st.monthly ? '' : ''));
        b.type = 'button';
        if (st.monthly) add(b, el('small', null, '/mo')).lastChild.style.cssText = 'font-size:12px;font-weight:700;color:inherit;opacity:.7';
        b.onclick = function () { st.amount = a; oi.value = ''; drawAmts(); amtErr.textContent = ''; };
        add(amts, b);
      });
      yearly.textContent = st.monthly && st.amount > 0 ? money(st.amount) + ' a month = ' + money(st.amount * 12) + ' a year of impact' : '';
    }
    oi.oninput = function () {
      var v = parseFloat(oi.value.replace(/[^0-9.]/g, ''));
      st.amount = v > 0 ? Math.round(v * 100) / 100 : 0;
      drawAmts(); amtErr.textContent = '';
    };
    function setMonthly(on) {
      st.monthly = on;
      bO.className = on ? '' : 'on'; bM.className = on ? 'on' : '';
      hint.style.display = on ? '' : 'none';
      if (!oi.value) st.amount = 0;
      drawAmts();
    }
    bO.onclick = function () { setMonthly(false); };
    bM.onclick = function () { setMonthly(true); };
    drawAmts();
    var amtErr = el('p', 'err');
    add(s, amts, other, yearly, amtErr);

    add(s, el('span', 'lbl', 'Apply my gift to'));
    var chips = el('div', 'chips');
    CFG.FUNDS.forEach(function (f) {
      var b = el('button', f === st.fund ? 'on' : '', fundLabel(f)); b.type = 'button';
      b.onclick = function () { st.fund = f; [].forEach.call(chips.children, function (c) { c.className = c === b ? 'on' : ''; }); };
      add(chips, b);
    });
    add(s, chips);

    var dl = el('label', 'check'), dc = el('input'); dc.type = 'checkbox';
    add(dl, dc, el('span', null, 'Dedicate this gift (in honor, in memory, or another dedication)'));
    var dbox = el('div', 'box'); dbox.style.display = 'none';
    var dchips = el('div', 'chips');
    var nameF = field('Name', 'text', 'dedName', { max: 120 });
    function dedPick(k) {
      st.dedType = k;
      [].forEach.call(dchips.children, function (c) { c.className = c.getAttribute('data-k') === k ? 'on' : ''; });
      nameF.firstChild.firstChild.nodeValue = k === 'other' ? 'Dedication' : dedLabel(k) + '\u2026';
      nameF.input.placeholder = k === 'other' ? 'e.g. In celebration of our anniversary' : 'Name';
    }
    CFG.DEDS.forEach(function (d) {
      var b = el('button', null, d[1]); b.type = 'button'; b.setAttribute('data-k', d[0]);
      b.onclick = function () { dedPick(d[0]); };
      add(dchips, b);
    });
    add(dbox, dchips, nameF, field('A message to go with it', 'textarea', 'dedMsg', { optional: true, max: 300 }));
    dedPick('honor');
    dc.onchange = function () { st.ded = dc.checked; dbox.style.display = dc.checked ? '' : 'none'; };
    add(s, dl, dbox);

    var nr = navRow(0, 'Continue', function () {
      if (!(st.amount >= 1)) { amtErr.textContent = 'Please choose or enter an amount.'; return; }
      if (st.amount > CFG.MAX) { amtErr.textContent = 'For gifts over ' + money(CFG.MAX) + ', please call us at 201-937-6562.'; return; }
      if (st.ded && !st.dedName.trim()) { nameF.className = 'f bad'; nameF.errEl.textContent = 'Please enter the name or dedication.'; nameF.input.focus(); return; }
      go(2);
    });
    add(s, nr.nav);
    return s;
  }

  /* ---- step 2: details ---- */
  function stepDetails() {
    var s = el('div', 'step');
    add(s, el('h3', null, 'Your details'));
    var F = {
      first: field('First name', 'text', 'first', { ac: 'given-name', max: 60 }),
      last: field('Last name', 'text', 'last', { ac: 'family-name', max: 60 }),
      email: field('Email', 'email', 'email', { ac: 'email', max: 120 }),
      phone: field('Phone', 'tel', 'phone', { ac: 'tel', optional: true, max: 30 }),
      line1: field('Street address', 'text', 'line1', { ac: 'address-line1', max: 120 }),
      city: field('City', 'text', 'city', { ac: 'address-level2', max: 60 }),
      state: field('State', 'text', 'state', { ac: 'address-level1', max: 40 }),
      zip: field('ZIP', 'text', 'zip', { ac: 'postal-code', max: 12 })
    };
    add(s, add(el('div', 'row'), F.first, F.last), add(el('div', 'row'), F.email, F.phone), F.line1,
      add(el('div', 'row3'), F.city, F.state, F.zip));
    var cw = el('div', 'f'), cl = el('label', null, 'Country'), cs = el('select');
    cs.id = 'cldn-country'; cl.htmlFor = cs.id; cs.autocomplete = 'country-name';
    ['United States', 'Canada', 'Israel', 'United Kingdom', 'Other'].forEach(function (c) { var o = el('option', null, c); o.value = c; add(cs, o); });
    cs.onchange = function () { st.country = cs.value; };
    add(s, add(cw, cl, cs));
    var ol = el('label', 'check'), oc = el('input'); oc.type = 'checkbox';
    oc.onchange = function () { st.optin = oc.checked; };
    add(ol, oc, el('span', null, 'Send me news and updates from Chabad of Closter by email'));
    add(s, ol, field('Add a note', 'textarea', 'note', { optional: true, max: 400 }));
    var nr = navRow(1, 'Continue to payment', function () {
      var bad = null;
      function need(k, msg, ok) {
        var v = (st[k] || '').trim();
        if (!v || (ok && !ok(v))) { F[k].className = 'f bad'; F[k].errEl.textContent = msg; if (!bad) bad = F[k]; }
        else { F[k].className = 'f'; F[k].errEl.textContent = ''; }
      }
      need('first', 'Please enter your first name.');
      need('last', 'Please enter your last name.');
      need('email', 'Please enter a valid email. Your receipt goes here.', function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); });
      need('line1', 'Please enter your street address (it goes on your tax receipt).');
      need('city', 'Please enter your city.');
      if (st.country === 'United States') { need('state', 'State?'); need('zip', 'ZIP?', function (v) { return /^\d{5}(-?\d{4})?$/.test(v); }); }
      if (bad) { bad.input.focus(); return; }
      go(3);
    });
    add(s, nr.nav);
    return s;
  }

  /* ---- step 3: payment ---- */
  var stripe = null, elements = null, payEl = null, stripeMode = '';
  function stepPayment() {
    var s = el('div', 'step');
    add(s, el('h3', null, 'How would you like to give?'));
    var pms = el('div', 'pms');
    var opts = [
      ['stripe', 'Card or bank', 'Credit or debit card, Apple Pay, Google Pay, Link or a US bank account'],
      ['paypal', 'PayPal', 'Pay with your PayPal account'],
      ['venmo', 'Venmo', 'Pay with the Venmo app (one-time gifts)'],
      ['check', 'Check or Zelle', 'Send it yourself; we\u2019ll record your pledge']
    ];
    UI.pm = {};
    opts.forEach(function (o) {
      var b = el('button', 'pm'); b.type = 'button';
      add(b, el('b', null, o[1]), el('span', null, o[2]));
      b.onclick = function () { if (!b.disabled) pick(o[0]); };
      UI.pm[o[0]] = b;
      add(pms, b);
    });
    add(s, pms);
    UI.stripeBox = el('div', 'stripe'); UI.stripeBox.style.display = 'none';
    UI.payNote = el('div');
    UI.payErr = el('p', 'err');
    add(s, UI.stripeBox, UI.payNote, UI.payErr);
    var fl = el('label', 'check'), fc = el('input'); fc.type = 'checkbox';
    UI.feeTxt = el('span');
    fc.onchange = function () { st.feeOn = fc.checked; };
    add(fl, fc, UI.feeTxt);
    UI.feeRow = fl;
    add(s, fl);
    var nr = navRow(2, 'Review my gift', payNext);
    UI.payNext = nr.next;
    add(s, nr.nav);
    add(s, add(el('p', 'secure'), el('span', null, '\uD83D\uDD12'), el('span', null, 'Payments are processed securely by Stripe and PayPal. We never see your card number.')));
    return s;
  }
  function pick(k) {
    st.method = k; st.token = null;
    for (var x in UI.pm) UI.pm[x].className = 'pm' + (x === k ? ' on' : '');
    UI.payErr.textContent = '';
    UI.stripeBox.style.display = k === 'stripe' ? '' : 'none';
    UI.payNote.innerHTML = '';
    if (k === 'stripe') mountStripe();
    if (k === 'venmo') add(UI.payNote, info('Venmo', 'On the next screen, tap the Venmo button. Venmo opens on your phone, then brings you back here.'));
    if (k === 'paypal') add(UI.payNote, info('PayPal', 'On the next screen, the PayPal button opens a secure PayPal window, then brings you back here.'));
    if (k === 'check') add(UI.payNote, info('Check or Zelle', 'Checks: ' + CFG.CHECK.address + '. Zelle: ' + CFG.CHECK.zelle + '. We\u2019ll record your pledge now and send your tax receipt once it arrives.'));
    feeLabel();
  }
  function info(t, msg) { var d = el('div', 'alert info'); add(d, el('b', null, t), el('span', null, msg)); return d; }
  function feeLabel() {
    var on = st.method && st.method !== 'check';
    UI.feeRow.style.display = on ? '' : 'none';
    if (!on) { st.feeOn = false; UI.feeRow.firstChild.checked = false; return; }
    var was = st.feeOn; st.feeOn = true; var f = fee(); st.feeOn = was;
    UI.feeTxt.textContent = 'Add ' + money(f) + (st.monthly ? ' a month' : '') + ' to cover processing fees, so 100% of my gift goes to Chabad';
  }
  function enterPayment() {
    var v = UI.pm.venmo, c = UI.pm.check;
    v.disabled = c.disabled = st.monthly;
    v.lastChild.textContent = st.monthly ? 'Venmo can\u2019t do monthly gifts. Choose one-time to use Venmo.' : 'Pay with the Venmo app (one-time gifts)';
    c.lastChild.textContent = st.monthly ? 'For one-time gifts' : 'Send it yourself; we\u2019ll record your pledge';
    if (st.monthly && (st.method === 'venmo' || st.method === 'check')) st.method = '';
    if (!st.method) pick('stripe');
    else if (st.method === 'stripe') mountStripe();
    for (var x in UI.pm) UI.pm[x].className = 'pm' + (x === st.method ? ' on' : '');
    feeLabel();
  }
  function stripeReady() {
    if (stripe) return Promise.resolve(stripe);
    if (DEMO) return Promise.resolve(null);
    var pk = st.cfg && st.cfg.stripePk;
    if (!pk) return Promise.reject(new Error('not-connected'));
    var p = window.Stripe ? Promise.resolve() : loadScript('https://js.stripe.com/v3/');
    return p.then(function () { stripe = window.Stripe(pk); return stripe; });
  }
  function mountStripe() {
    var mode = st.monthly ? 'subscription' : 'payment';
    var amt = cents(total() || st.amount);
    if (DEMO) {
      UI.stripeBox.innerHTML = '';
      add(UI.stripeBox, info('Demo', 'Stripe\u2019s secure card, Apple Pay, Google Pay, Link and bank box appears here.'));
      return;
    }
    stripeReady().then(function (s) {
      if (elements && stripeMode === mode) { elements.update({ amount: amt }); return; }
      UI.stripeBox.innerHTML = '';
      var opts = { mode: mode, amount: amt, currency: 'usd',
        appearance: { theme: 'stripe', variables: { colorPrimary: '#d89a00', borderRadius: '12px', fontFamily: 'Muli, system-ui, sans-serif', fontSizeBase: '16px' } },
        fonts: [{ cssSrc: 'https://fonts.googleapis.com/css?family=Muli:400,700' }] };
      if (mode === 'subscription') opts.paymentMethodTypes = ['card', 'link', 'us_bank_account'];
      else if (st.cfg && st.cfg.pmc) opts.paymentMethodConfiguration = st.cfg.pmc;
      elements = s.elements(opts);
      stripeMode = mode;
      payEl = elements.create('payment', {
        layout: { type: 'tabs' },
        defaultValues: { billingDetails: { name: (st.first + ' ' + st.last).trim(), email: st.email, phone: st.phone,
          address: { line1: st.line1, city: st.city, state: st.state, postal_code: st.zip, country: countryCode() } } },
        fields: { billingDetails: { address: 'never' } }
      });
      payEl.mount(UI.stripeBox);
      payEl.on('change', function () { UI.payErr.textContent = ''; });
    }, function () {
      UI.stripeBox.innerHTML = '';
      add(UI.stripeBox, notConnected());
    });
  }
  function notConnected() {
    var d = el('div', 'alert bad');
    add(d, el('b', null, 'Online payments aren\u2019t connected yet'), el('span', null, 'This page is still being set up. Please use our current donate page or call 201-937-6562.'));
    return d;
  }
  function countryCode() { return { 'United States': 'US', 'Canada': 'CA', 'Israel': 'IL', 'United Kingdom': 'GB' }[st.country] || 'US'; }
  function billing() {
    return { name: (st.first + ' ' + st.last).trim(), email: st.email.trim(), phone: st.phone.trim() || null,
      address: { line1: st.line1.trim(), line2: null, city: st.city.trim(), state: st.state.trim(), postal_code: st.zip.trim(), country: countryCode() } };
  }
  function payNext() {
    if (!st.method) { UI.payErr.textContent = 'Please choose how you\u2019d like to give.'; return; }
    if (st.method !== 'stripe') { go(4); return; }
    if (DEMO) { st.token = { id: 'demo', type: 'card', brand: 'visa', last4: '4242' }; go(4); return; }
    if (!elements) { UI.payErr.textContent = 'The payment box hasn\u2019t loaded. Please wait a moment or choose another way to give.'; return; }
    busy(UI.payNext, true, 'Checking\u2026');
    elements.update({ amount: cents(total() || st.amount) });
    elements.submit().then(function (r) {
      if (r.error) throw r.error;
      return stripe.createConfirmationToken({ elements: elements, params: { payment_method_data: { billing_details: billing() }, return_url: returnUrl() } });
    }).then(function (r) {
      if (r.error) throw r.error;
      var t = r.confirmationToken, pv = t.payment_method_preview || {};
      st.token = { id: t.id, type: pv.type, brand: pv.card && pv.card.brand, last4: (pv.card && pv.card.last4) || (pv.us_bank_account && pv.us_bank_account.last4),
        wallet: pv.card && pv.card.wallet && pv.card.wallet.type ? { apple_pay: 'Apple Pay', google_pay: 'Google Pay', link: 'Link' }[pv.card.wallet.type] || '' : '' };
      busy(UI.payNext, false);
      go(4);
    }).catch(function (e) {
      busy(UI.payNext, false);
      UI.payErr.textContent = (e && e.message) || 'Please check your payment details.';
    });
  }
  function busy(b, on, txt) {
    st.busy = on;
    if (!b) return;
    if (on) { b.setAttribute('data-t', b.textContent); b.disabled = true; b.innerHTML = ''; add(b, el('span', 'spin'), document.createTextNode(txt || 'Working\u2026')); }
    else { b.disabled = false; if (b.getAttribute('data-t')) b.textContent = b.getAttribute('data-t'); }
  }
  function returnUrl() {
    var q = loc.search.replace(/^\?/, '').split('&').filter(function (p) {
      return p && !/^(payment_intent|payment_intent_client_secret|redirect_status|setup_intent|setup_intent_client_secret|dn_return)=/.test(p);
    });
    q.push('dn_return=1');
    return loc.origin + loc.pathname + '?' + q.join('&');
  }

  /* ---- step 4: review ---- */
  function stepReview() {
    var s = el('div', 'step');
    add(s, el('h3', null, 'Review your gift'));
    UI.rv = el('div', 'rv');
    UI.giveArea = el('div', 'pp');
    UI.giveMsg = el('div');
    add(s, UI.rv, UI.giveMsg, UI.giveArea);
    var nav = el('div', 'nav'), b = el('button', 'back', '\u2190 Back'); b.type = 'button';
    b.onclick = function () { if (!st.busy) go(3); };
    add(nav, b);
    UI.reviewNav = nav;
    add(s, nav);
    add(s, add(el('p', 'secure'), el('span', null, '\uD83D\uDD12'), el('span', null, 'Your tax receipt will be emailed to you as soon as your payment goes through.')));
    return s;
  }
  function rvSection(title, lines, stepNo) {
    var sec = el('section'), d = el('div');
    add(d, el('h4', null, title));
    lines.filter(Boolean).forEach(function (t) { add(d, el('p', null, t)); });
    var e = el('button', 'link', 'Edit'); e.type = 'button';
    e.onclick = function () { if (!st.busy) go(stepNo); };
    add(sec, d, e);
    return sec;
  }
  function enterReview() {
    st.attempt = st.attempt || ('w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
    var rv = UI.rv; rv.innerHTML = '';
    UI.giveMsg.innerHTML = '';
    add(rv, rvSection('Gift', [money(st.amount) + (st.monthly ? ' every month, starting today' : ' one-time gift'), 'For: ' + fundLabel(st.fund),
      dedText() ? dedText() + (st.ded && st.dedMsg ? ' \u2014 \u201c' + st.dedMsg + '\u201d' : '') : ''], 1));
    var a = [st.line1, [st.city, st.state].filter(Boolean).join(', ') + ' ' + st.zip, st.country !== 'United States' ? st.country : ''].filter(function (x) { return x && x.trim(); }).join(', ');
    add(rv, rvSection('Your details', [(st.first + ' ' + st.last).trim(), st.email + (st.phone ? ' \u00b7 ' + st.phone : ''), a,
      st.optin ? 'Yes, send me news and updates' : '', st.note ? 'Note: ' + st.note : ''], 2));
    add(rv, rvSection('Payment', [methodText(), st.method === 'check' ? 'Checks: ' + CFG.CHECK.address + ' \u00b7 Zelle: ' + CFG.CHECK.zelle : ''], 3));
    var t = el('div', 'total'), tl = el('div');
    add(tl, document.createTextNode(st.method === 'check' ? 'Pledge' : st.monthly ? 'Monthly total' : 'Total today'));
    if (fee()) add(tl, el('small', null, money(st.amount) + ' gift + ' + money(fee()) + ' processing fees'));
    add(t, tl, el('span', null, money(total()) + (st.monthly ? '/mo' : '')));
    add(rv, t);
    drawGive();
  }

  /* ---- the Give button for each method ---- */
  function drawGive() {
    var area = UI.giveArea; area.innerHTML = '';
    if (st.method === 'stripe' || st.method === 'check' || DEMO) {
      var label = st.method === 'check' ? 'Submit my pledge' : 'Give ' + money(total()) + (st.monthly ? ' monthly' : '');
      var b = el('button', 'btn', label); b.type = 'button'; b.style.width = '100%';
      b.onclick = function () { if (!st.busy) (DEMO ? demoGive : st.method === 'check' ? givePledge : giveStripe)(b); };
      add(area, b);
      return;
    }
    renderPayPal(area);
  }
  function fail(title, msg) {
    UI.giveMsg.innerHTML = '';
    var d = el('div', 'alert bad');
    add(d, el('b', null, title || 'Your transaction isn\u2019t finished'), el('span', null, msg || 'You haven\u2019t been charged and nothing was submitted. Please try again, or choose another way to give.'));
    add(UI.giveMsg, d);
    UI.giveMsg.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function demoGive(b) {
    busy(b, true, 'Processing\u2026');
    setTimeout(function () { busy(b, false); done({ id: 'demo', status: st.method === 'check' ? 'pledge' : 'paid' }, true); }, 1200);
  }

  /* Stripe: the script creates and confirms the payment with the token from step 3 */
  function giveStripe(b) {
    if (!st.token || !st.token.id) { go(3); return; }
    busy(b, true, 'Processing your gift\u2026');
    UI.giveMsg.innerHTML = '';
    sset('pending', { gift: gift(), at: Date.now() });
    api({ action: 'stripePay', gift: gift(), token: st.token.id, returnUrl: returnUrl() }).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || 'The payment could not be completed.');
      if (r.status === 'requires_action' && r.clientSecret) {
        return stripe.handleNextAction({ clientSecret: r.clientSecret }).then(function (x) {
          if (x.error) throw x.error;
          return api({ action: 'stripeCheck', id: r.id, attempt: st.attempt });
        });
      }
      return r;
    }).then(function (r) {
      busy(b, false);
      if (r && r.ok && (r.status === 'paid' || r.status === 'processing')) done(r);
      else { st.token = null; fail(null, r && r.error ? r.error + ' You haven\u2019t been charged and nothing was submitted.' : null); b.textContent = 'Back to payment'; b.onclick = function () { go(3); }; }
    }).catch(function (e) {
      busy(b, false);
      st.token = null;
      fail(null, ((e && e.message && e.message !== 'not-connected') ? e.message + ' ' : '') + 'You haven\u2019t been charged and nothing was submitted. Please re-enter your payment details and try again.');
      b.textContent = 'Back to payment'; b.onclick = function () { go(3); };
    });
  }

  /* PayPal and Venmo: PayPal's own buttons; the script creates the order and captures it */
  var ppLoad = {};
  function paypalSdk(sub) {
    var ns = sub ? 'clPaypalSub' : 'clPaypal';
    if (window[ns]) return Promise.resolve(window[ns]);
    if (ppLoad[ns]) return ppLoad[ns];
    var q = 'client-id=' + encodeURIComponent(CFG.PAYPAL_CLIENT_ID) + '&currency=USD&components=buttons,funding-eligibility' +
      (sub ? '&vault=true&intent=subscription&disable-funding=paylater,card,venmo' : '&intent=capture&enable-funding=venmo&disable-funding=paylater,card');
    ppLoad[ns] = loadScript('https://www.paypal.com/sdk/js?' + q, { 'data-namespace': ns }).then(function () { return window[ns]; });
    return ppLoad[ns];
  }
  function renderPayPal(area) {
    if (!CFG.API) { add(area, notConnected()); return; }
    var venmo = st.method === 'venmo';
    var holder = el('div'); add(area, holder);
    add(holder, add(el('p', 'hint'), el('span', 'spin'), document.createTextNode('Loading ' + (venmo ? 'Venmo' : 'PayPal') + '\u2026')));
    paypalSdk(st.monthly).then(function (pp) {
      holder.innerHTML = '';
      var src = venmo ? pp.FUNDING.VENMO : pp.FUNDING.PAYPAL;
      var opts = {
        fundingSource: src,
        style: { layout: 'vertical', shape: 'rect', height: 50, label: st.monthly ? 'subscribe' : 'donate', color: venmo ? 'blue' : 'gold' },
        onClick: function () { UI.giveMsg.innerHTML = ''; sset('pending', { gift: gift(), at: Date.now() }); },
        onCancel: function () { fail('Your transaction isn\u2019t finished', 'You closed the ' + (venmo ? 'Venmo' : 'PayPal') + ' window before paying. You haven\u2019t been charged and nothing was submitted. Tap the button to try again.'); },
        onError: function (e) { log('paypal error ' + e); fail(null, 'Something went wrong with ' + (venmo ? 'Venmo' : 'PayPal') + '. You haven\u2019t been charged and nothing was submitted. Please try again or choose another way to give.'); }
      };
      if (st.monthly) {
        opts.createSubscription = function () {
          return api({ action: 'paypalSub', gift: gift() }).then(function (r) { if (!r || !r.ok) throw new Error(r && r.error); return r.id; });
        };
        opts.onApprove = function (data) { return finishPayPal({ action: 'paypalSubApproved', id: data.subscriptionID, gift: gift() }); };
      } else {
        opts.createOrder = function () {
          return api({ action: 'paypalOrder', gift: gift() }).then(function (r) { if (!r || !r.ok) throw new Error(r && r.error); return r.id; });
        };
        opts.onApprove = function (data) { return finishPayPal({ action: 'paypalCapture', id: data.orderID, gift: gift() }); };
      }
      var btn = pp.Buttons(opts);
      if (!btn.isEligible()) {
        add(holder, info(venmo ? 'Venmo isn\u2019t available here' : 'PayPal isn\u2019t available here',
          venmo ? 'Venmo works on a phone with the Venmo app (Safari on iPhone, Chrome on Android). Please open this page on your phone, or go back and choose PayPal or a card.' : 'Please go back and choose another way to give.'));
        return;
      }
      btn.render(holder);
    }, function () { holder.innerHTML = ''; add(holder, notConnected()); });
  }
  function finishPayPal(req) {
    UI.giveMsg.innerHTML = '';
    var wait = el('div', 'alert info'); add(wait, add(el('b'), el('span', 'spin'), document.createTextNode('Confirming your payment\u2026')));
    add(UI.giveMsg, wait);
    st.busy = true;
    return api(req).then(function (r) {
      st.busy = false;
      if (r && r.ok && (r.status === 'paid' || r.status === 'active' || r.status === 'processing')) done(r);
      else fail(null, ((r && r.error) ? r.error + ' ' : '') + 'Your payment did not go through, so nothing was submitted. Please try again.');
    }, function () {
      st.busy = false;
      fail('We couldn\u2019t confirm your payment yet', 'If ' + (st.method === 'venmo' ? 'Venmo' : 'PayPal') + ' shows it as paid, there\u2019s nothing more to do: our office will see it and email your receipt. Otherwise, please try again.');
    });
  }
  function givePledge(b) {
    busy(b, true, 'Submitting\u2026');
    api({ action: 'pledge', gift: gift() }).then(function (r) {
      busy(b, false);
      if (r && r.ok) done(r); else fail('Your pledge wasn\u2019t submitted', 'Please try again, or call 201-937-6562.');
    }, function () { busy(b, false); fail('Your pledge wasn\u2019t submitted', 'Please try again, or call 201-937-6562.'); });
  }

  /* ---------- after a confirmed payment ---------- */
  function done(r, demo) {
    var g = gift();
    sdel('pending');
    var status = r.status === 'pledge' ? 'Pledge - not paid yet' : r.status === 'processing' ? 'Processing (bank, 4-5 business days)' : r.status === 'active' ? 'Paid - monthly started' : 'Paid';
    showThanks(g, r);
    if (!demo) sendToChabadOne(g, r.id, status).then(function (ok) { api({ action: 'submitted', id: r.id, ok: ok }).catch(function () {}); });
  }
  function stepThanks() { var s = el('div', 'step'); UI.thanks = s; return s; }
  function showThanks(g, r) {
    var s = UI.thanks; s.innerHTML = '';
    var t = el('div', 'thanks');
    var pledge = r.status === 'pledge';
    add(t, el('div', 'big', pledge ? '\u270D' : '\u2764'),
      el('h3', null, 'Thank you, ' + g.first + '!'),
      el('p', 'lede', pledge ? 'Your pledge of ' + money(g.total) + ' has been recorded. Please send your check to ' + CFG.CHECK.address + ', or Zelle to ' + CFG.CHECK.zelle + '. Your tax receipt will be emailed once it arrives.'
        : r.status === 'processing' ? 'Your gift of ' + money(g.total) + ' from your bank account is on its way. Bank payments take 4-5 business days; we\u2019ll email your receipt to ' + g.email + ' as soon as it clears.'
        : (g.monthly ? 'Your monthly gift of ' + money(g.total) + ' is set up.' : 'Your gift of ' + money(g.total) + ' has been received.') + ' Your tax receipt is on its way to ' + g.email + '.'));
    if (g.dedication) add(t, el('p', 'hint', g.dedication));
    var home = el('a', 'btn', 'Back to the home page'); home.href = '/'; home.style.cssText = 'display:inline-block;text-decoration:none;max-width:320px;margin-top:10px';
    add(t, home);
    add(s, t);
    go(5);
  }

  /* ---------- the central ChabadOne form, in a hidden frame ---------- */
  function setField(doc, id, val) {
    var f = doc.getElementById(id);
    if (!f) return false;
    f.value = val;
    ['input', 'change', 'keyup', 'blur'].forEach(function (t) {
      var ev; try { ev = new Event(t, { bubbles: true }); } catch (e) { ev = doc.createEvent('Event'); ev.initEvent(t, true, true); }
      f.dispatchEvent(ev);
    });
    return true;
  }
  function coValues(g, id, status) {
    var a = g.address;
    return {
      type: 'Donation', purpose: fundLabel(g.fund) + (g.fund === 'General' ? '' : ''),
      first: g.first, last: g.last, email: g.email, phone: g.phone,
      address: [a.line1, a.city, [a.state, a.zip].filter(Boolean).join(' '), a.country].filter(Boolean).join(', '),
      amount: g.total.toFixed(2), frequency: g.monthly ? 'Monthly' : 'One-time', method: g.methodText, status: status, payid: id || '',
      dedication: g.dedication + (g.dedMsg ? '. Message: ' + g.dedMsg : ''),
      details: [g.fee ? 'Gift ' + g.amount.toFixed(2) + ' + fees covered ' + g.fee.toFixed(2) : '', g.note ? 'Note: ' + g.note : '',
        g.optin ? 'Wants news and updates by email' : ''].filter(Boolean).join('. '),
      page: 'Donate (new) ' + g.page
    };
  }
  function sendToChabadOne(g, id, status) {
    var key = 'co-' + id;
    if (sget(key)) return Promise.resolve(true);
    var vals = coValues(g, id, status);
    return new Promise(function (resolve) {
      var fr = document.createElement('iframe'), finished = false, submitted = false;
      fr.title = 'ChabadOne'; fr.setAttribute('aria-hidden', 'true'); fr.tabIndex = -1;
      fr.setAttribute('style', 'position:absolute;left:-10000px;top:0;width:900px;height:900px;border:0;visibility:hidden');
      function end(ok, why) {
        if (finished) return; finished = true;
        if (ok) { sset(key, 1); log('ChabadOne entry saved for ' + id); } else log('ChabadOne entry not saved for ' + id + ': ' + why);
        setTimeout(function () { if (fr.parentNode) fr.parentNode.removeChild(fr); }, 1500);
        resolve(ok);
      }
      fr.onload = function () {
        var w, d;
        try { w = fr.contentWindow; d = fr.contentDocument; } catch (e) { return end(false, 'frame blocked'); }
        if (/ArticleCcoResponse/i.test(w.location.href)) return end(true);
        if (submitted) return;
        var tries = 0;
        (function fill() {
          var btn = d.getElementById(CFG.CO.submit);
          if (!btn || !d.getElementById(CFG.CO.first)) { if (++tries > 40) return end(false, 'form not found'); return setTimeout(fill, 250); }
          for (var k in vals) setField(d, CFG.CO[k], vals[k]);
          submitted = true;
          btn.click();
          var t0 = Date.now(), form = btn.form;
          (function watch() {
            if (finished) return;
            var e = d.querySelector('.form-error-message, .form-line-error, .form-error-js');
            if (e && e.offsetParent) return end(false, 'ChabadOne said: ' + (e.textContent || '').trim().slice(0, 120));
            if (form && !d.documentElement.contains(form)) return end(true);
            if (/thank you|has been (received|submitted)/i.test((d.body && d.body.innerText || '').slice(0, 4000)) && (!form || !form.offsetParent)) return end(true);
            if (Date.now() - t0 > 45000) return end(false, 'no answer from ChabadOne');
            setTimeout(watch, 400);
          })();
        })();
      };
      fr.src = CFG.CO_PAGE + '#cf-sync';
      document.body.appendChild(fr);
    });
  }

  /* ---------- back from a bank or wallet page (Stripe redirect) ---------- */
  function resumeRedirect() {
    var q = loc.search;
    var pi = /[?&]payment_intent=(pi_[A-Za-z0-9]+)/.exec(q);
    if (!pi) return;
    var saved = sget('pending');
    if (saved && saved.gift) {
      var g = saved.gift;
      st.monthly = g.monthly; st.amount = g.amount; st.fund = g.fund; st.first = g.first; st.last = g.last; st.email = g.email; st.phone = g.phone;
      st.line1 = g.address.line1; st.city = g.address.city; st.state = g.address.state; st.zip = g.address.zip; st.country = g.address.country;
      st.note = g.note; st.optin = g.optin; st.method = 'stripe'; st.attempt = g.attempt;
      if (g.dedication) { st.ded = true; st.dedType = 'other'; st.dedName = g.dedication; st.dedMsg = g.dedMsg; }
      st.feeOn = g.fee > 0;
    }
    go(4, true);
    UI.giveArea.innerHTML = '';
    var wait = el('div', 'alert info'); add(wait, add(el('b'), el('span', 'spin'), document.createTextNode('Confirming your payment\u2026')));
    add(UI.giveMsg, wait);
    api({ action: 'stripeCheck', id: pi[1], attempt: st.attempt }).then(function (r) {
      if (r && r.ok && (r.status === 'paid' || r.status === 'processing')) done(r);
      else { fail(); var b = el('button', 'btn', 'Back to payment'); b.type = 'button'; b.onclick = function () { go(3); }; add(UI.giveArea, b); }
    }, function () { fail('We couldn\u2019t confirm your payment yet', 'If your bank shows it as paid, there\u2019s nothing more to do: our office will see it and email your receipt.'); });
  }

  /* ---------- start ---------- */
  function boot() {
    if (document.getElementById('cldn')) return;
    build();
    log(VERSION + ' ready' + (DEMO ? ' (demo)' : ''));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
