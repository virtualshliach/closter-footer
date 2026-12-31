/* closter-footer: donate.js
   chabadcloster.org new Donate page (page 7766153, hidden, draft). Loaded by footer.js.

   A step-by-step donate form on one page:
     1. Gift: one-time or monthly, amount, what it's for, optional dedication
     2. Your details: name, email, phone, address, news opt-in, note
     3. Payment: card (with Link), Apple Pay, Google Pay, bank account (Stripe), PayPal, Venmo (PayPal)
     4. Review: everything on one screen, each part can be edited; the Give button is here
     5. Thank you

   No payment, no submission: the private Google Apps Script (CFG.API) confirms every payment with
   Stripe or PayPal. Only then is the gift sent to the central ChabadOne form "Online Submissions"
   (page 7766144) inside a hidden frame, and the script emails the donor a PDF tax receipt.
   If the payment is not finished, nothing is submitted and the donor is told so.

   Never in this file: secret keys, donors' details. The Stripe publishable key and the PayPal
   Client ID are public and come from the script ('config').

   ?demo=1 (with ?preview=1): walks through every step without charging anything or submitting. */
(function () {
  'use strict';

  var VERSION = 'donate 2026-12-31a';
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
    BG: 'https://w2.chabad.org/media/images/1398/psOG13987472.jpg',
    LOGO: 'https://w2.chabad.org/media/images/1183/SGle11834834.jpg',
    /* card brand marks (open-source payment-icons package) */
    CARD_ICONS: 'https://cdn.jsdelivr.net/npm/payment-icons@1.2.1/min/flat/',
    BRANDS: { visa: 'visa', mastercard: 'mastercard', amex: 'amex', discover: 'discover', diners: 'diners', jcb: 'jcb', unionpay: 'unionpay' },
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
  /* Fits the screen: on a computer the whole card fits the window (no scrolling); on a phone each step is one
     screen, with Back / Continue pinned at the bottom and the field being typed in kept above the keyboard. */
  function css() {
    var c = [
      '#cldn{--gold:#ffb400;--gold2:#f2a900;--ink:#26221d;--mute:#6b6459;--line:#e7e1d6;--soft:#faf7f1;--bad:#b3261e;--h:720px;',
      'font-family:Muli,"Nunito Sans",system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);position:relative;padding:16px;',
      'background:#2b2620 center/cover no-repeat;box-sizing:border-box;width:100%;clear:both}',
      '#cldn *{box-sizing:border-box}',
      '#cldn:before{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(28,24,19,.55),rgba(28,24,19,.72))}',
      '#cldn .card{position:relative;max-width:1040px;height:var(--h);margin:0 auto;background:#fff;border-radius:22px;box-shadow:0 30px 80px rgba(0,0,0,.35);display:grid;grid-template-columns:36% 64%;overflow:hidden}',
      '#cldn .side{background:center/cover no-repeat;position:relative}',
      '#cldn .side:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,0) 45%,rgba(0,0,0,.6))}',
      '#cldn .side p{position:absolute;left:26px;right:26px;bottom:24px;margin:0;color:#fff;font-size:17px;line-height:1.45;font-weight:600;z-index:1;text-shadow:0 1px 8px rgba(0,0,0,.4)}',
      '#cldn .main{display:flex;flex-direction:column;min-height:0;height:100%;padding:24px 34px 20px}',
      '#cldn h2,#cldn h3,#cldn h4{font-family:inherit;color:var(--ink)}',
      '#cldn h2{font-size:24px;line-height:1.2;margin:0 0 4px;font-weight:800;letter-spacing:-.01em}',
      '#cldn .lede{margin:0 0 10px;color:var(--mute);font-size:14px;line-height:1.5}',
      '#cldn .main.later .lede{display:none}',
      /* progress */
      '#cldn .prog{display:flex;gap:5px;margin:10px 0 14px;padding:0;list-style:none}',
      '#cldn .prog li{flex:1;font-size:11px;font-weight:700;color:#a49c8f;text-transform:uppercase;letter-spacing:.05em;white-space:nowrap}',
      '#cldn .prog li:before{content:"";display:block;height:5px;border-radius:5px;background:var(--line);margin-bottom:6px;transition:background .3s}',
      '#cldn .prog li.on{color:var(--ink)}#cldn .prog li.on:before,#cldn .prog li.done:before{background:var(--gold)}#cldn .prog li.done{color:var(--mute)}',
      '#cldn .count{display:none;font-size:12px;font-weight:800;color:var(--mute);text-transform:uppercase;letter-spacing:.06em;margin:0 0 6px}',
      /* each step: a body that fills the card, the buttons at the bottom */
      '#cldn .steps{flex:1;min-height:0;display:flex;flex-direction:column}',
      '#cldn .step{display:none;flex:1;min-height:0;flex-direction:column}#cldn .step.on{display:flex;animation:cldnIn .3s ease}',
      '#cldn .body{flex:1;min-height:0;overflow:auto;padding:2px 2px 8px;margin:0 -2px;scroll-padding:24px}',
      '@keyframes cldnIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}',
      '#cldn h3{font-size:19px;margin:0 0 12px;font-weight:800;outline:none}',
      '#cldn .lbl{display:block;font-size:13px;font-weight:700;color:var(--ink);margin:14px 0 7px}',
      /* toggle */
      '#cldn .tog{display:flex;background:var(--soft);border:1px solid var(--line);border-radius:999px;padding:4px;gap:4px;max-width:320px}',
      '#cldn .tog button{flex:1;border:0;background:transparent;border-radius:999px;padding:10px 18px;font:inherit;font-weight:700;font-size:15px;color:var(--mute);cursor:pointer}',
      '#cldn .tog button.on{background:#fff;color:var(--ink);box-shadow:0 2px 8px rgba(0,0,0,.08)}',
      '#cldn .hint{font-size:13px;color:var(--mute);margin:7px 0 0;line-height:1.45}',
      /* amounts */
      '#cldn .amts{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}',
      '#cldn .amts button{border:1.5px solid var(--line);background:#fff;border-radius:14px;padding:15px 6px;font:inherit;font-size:18px;font-weight:800;color:var(--ink);cursor:pointer;transition:all .15s}',
      '#cldn .amts button small{font-size:12px;font-weight:700;opacity:.65}',
      '#cldn .amts button:hover{border-color:var(--gold)}',
      '#cldn .amts button.on{background:var(--gold);border-color:var(--gold);box-shadow:0 6px 16px rgba(255,180,0,.35)}',
      '#cldn .other{position:relative;margin-top:10px}',
      '#cldn .other span{position:absolute;left:16px;top:50%;transform:translateY(-50%);font-weight:800;color:var(--mute)}',
      '#cldn .other input{padding-left:32px!important;font-weight:700}',
      /* inputs */
      '#cldn input[type=text],#cldn input[type=email],#cldn input[type=tel],#cldn select,#cldn textarea{width:100%;border:1.5px solid var(--line);border-radius:12px;padding:12px 14px;font:inherit;font-size:16px;color:var(--ink);background:#fff;outline:none;transition:border-color .15s,box-shadow .15s;margin:0;height:auto;box-shadow:none}',
      '#cldn input:focus,#cldn select:focus,#cldn textarea:focus{border-color:var(--gold);box-shadow:0 0 0 4px rgba(255,180,0,.18)}',
      '#cldn .bad input,#cldn input.bad{border-color:var(--bad)}',
      '#cldn textarea{min-height:64px;resize:vertical}',
      '#cldn .row{display:grid;grid-template-columns:1fr 1fr;gap:12px}',
      '#cldn .row3{display:grid;grid-template-columns:2fr 1fr 1fr;gap:12px}',
      '#cldn .f{margin-top:11px}#cldn .f label{display:block;font-size:13px;font-weight:700;margin:0 0 5px}',
      '#cldn .f label i{font-style:normal;color:var(--mute);font-weight:600}',
      '#cldn .err{color:var(--bad);font-size:13px;font-weight:600;margin:5px 0 0}#cldn .err:empty{display:none}',
      /* chips */
      '#cldn .chips{display:flex;flex-wrap:wrap;gap:8px}',
      '#cldn .chips button{border:1.5px solid var(--line);background:#fff;border-radius:999px;padding:9px 14px;font:inherit;font-size:14px;font-weight:700;color:var(--ink);cursor:pointer}',
      '#cldn .chips button.on{border-color:var(--ink);background:var(--ink);color:#fff}',
      '#cldn .check{display:flex;gap:10px;align-items:flex-start;margin-top:14px;font-size:15px;cursor:pointer;line-height:1.4}',
      '#cldn .check input{width:20px;height:20px;margin:1px 0 0;accent-color:#d89a00;flex:none}',
      '#cldn .box{background:var(--soft);border:1px solid var(--line);border-radius:14px;padding:12px 14px 14px;margin-top:10px}',
      '#cldn .box .f:first-of-type{margin-top:10px}',
      /* buttons */
      '#cldn .nav{display:flex;gap:12px;align-items:center;padding-top:12px;border-top:1px solid #f1ece3;background:#fff}',
      '#cldn .btn{border:0;border-radius:14px;background:var(--gold);color:#1d1a15;font:inherit;font-weight:800;font-size:17px;padding:15px 24px;cursor:pointer;flex:1;transition:transform .1s,background .15s;box-shadow:0 8px 20px rgba(255,180,0,.35)}',
      '#cldn .btn:hover{background:var(--gold2)}#cldn .btn:active{transform:scale(.99)}',
      '#cldn .btn[disabled]{opacity:.55;cursor:default;box-shadow:none}',
      '#cldn .back{border:0;background:none;font:inherit;font-weight:700;color:var(--mute);cursor:pointer;padding:12px 6px}',
      '#cldn .link{border:0;background:none;font:inherit;font-size:13px;font-weight:700;color:#9a6c00;cursor:pointer;padding:0;text-decoration:underline}',
      /* payment methods */
      '#cldn .pms{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}#cldn .apay{font:600 19px -apple-system,"SF Pro Display",system-ui,sans-serif;color:#000}',
      '#cldn .pm{border:1.5px solid var(--line);border-radius:14px;padding:11px 10px;background:#fff;text-align:center;font:inherit;cursor:pointer;display:flex;flex-direction:column;gap:2px;justify-content:center}',
      '#cldn .pm .mark{min-height:24px;display:flex;align-items:center;justify-content:center;font-size:20px;color:var(--mute);margin-bottom:2px;pointer-events:none}#cldn .pm .mark>*{max-width:100%}#cldn .pm b{font-size:14.5px}#cldn .pm span{font-size:11.5px;color:var(--mute);line-height:1.3}',
      '#cldn .pm.on{border-color:var(--gold);box-shadow:0 0 0 3px rgba(255,180,0,.25);background:#fffcf3}',
      '#cldn .pm[disabled]{opacity:.45;cursor:default}',
      '#cldn .stripe{margin-top:12px}',
      /* review */
      '#cldn .rv{border:1px solid var(--line);border-radius:16px;overflow:hidden}',
      '#cldn .rv section{padding:10px 14px;border-top:1px solid var(--line);display:flex;gap:12px;justify-content:space-between;align-items:flex-start}',
      '#cldn .rv section:first-child{border-top:0}',
      '#cldn .rv h4{margin:0 0 2px;font-size:11.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--mute);font-weight:800}',
      '#cldn .rv p{margin:0;font-size:14.5px;line-height:1.45}',
      '#cldn .total{display:flex;justify-content:space-between;align-items:baseline;background:var(--soft);padding:12px 14px;font-weight:800;font-size:18px}',
      '#cldn .total small{display:block;font-size:12.5px;color:var(--mute);font-weight:600}',
      '#cldn .pp{margin-top:12px}',
      '#cldn .alert{border-radius:14px;padding:12px 14px;margin-top:12px;font-size:14px;line-height:1.5}',
      '#cldn .alert.bad{background:#fdecea;color:#7a1712;border:1px solid #f5c2bd}',
      '#cldn .alert.info{background:#fff8e6;border:1px solid #f6dc9a;color:#5c4400}',
      '#cldn .alert b{display:block;margin-bottom:2px}',
      '#cldn .secure{display:flex;align-items:center;gap:6px;justify-content:center;font-size:12px;color:var(--mute);margin:10px 0 0}',
      '#cldn .thanks{text-align:center;padding:30px 0 10px;margin:auto 0}',
      '#cldn .thanks .big{width:66px;height:66px;border-radius:50%;background:var(--gold);display:flex;align-items:center;justify-content:center;margin:0 auto 14px;font-size:32px}',
      '#cldn .spin{display:inline-block;width:18px;height:18px;border:3px solid rgba(0,0,0,.15);border-top-color:#1d1a15;border-radius:50%;animation:cldnSp .8s linear infinite;vertical-align:-3px;margin-right:8px}',
      '@keyframes cldnSp{to{transform:rotate(360deg)}}',
      '#cldn .demo{position:absolute;top:-22px;right:12px;background:#1d1a15;color:#ffb400;font-size:11px;font-weight:800;padding:3px 10px;border-radius:99px;letter-spacing:.08em;z-index:3}',
      /* phones and small windows: one screen per step, no side photo */
      '@media (max-width:820px){#cldn{padding:0;background:#fff!important}#cldn:before{display:none}',
      '#cldn .card{grid-template-columns:1fr;border-radius:0;box-shadow:none}#cldn .side{display:none}',
      '#cldn .main{padding:16px 18px 12px}#cldn h2{font-size:21px}#cldn .main.later h2{display:none}',
      '#cldn .prog{margin:8px 0 10px}#cldn .prog li{font-size:0}#cldn .count{display:block}',
      '#cldn .amts{gap:8px}#cldn .amts button{font-size:17px;padding:13px 4px}',
      '#cldn .row3{grid-template-columns:1fr 1fr}#cldn .row3>:first-child{grid-column:1/-1}',
      '#cldn .pms{grid-template-columns:1fr 1fr}#cldn .pm{padding:11px 10px}',
      '#cldn .nav{padding:10px 0 max(6px,env(safe-area-inset-bottom))}#cldn .btn{padding:15px 18px}}',
      /* phones: every step fits one screen. Long steps show one part at a time (see dedSub and paySub) */
      '@media (max-width:820px){#cldn .count{position:relative}#cldn .count .demo{top:-1px;right:0;font-size:9.5px;padding:1px 8px;letter-spacing:.04em}#cldn .lede{font-size:13px}#cldn .thanks .lede{font-size:15px;display:block!important}',
      '#cldn .row3{grid-template-columns:1.7fr .8fr 1.1fr;gap:8px}#cldn .row3>:first-child{grid-column:auto}#cldn .row{gap:8px}',
      '#cldn .dedpick>.box,#cldn .dedsub>.chips,#cldn .dedsub>.check{display:none!important}',
      '#cldn .dedsub>.box{background:none;border:0;padding:0;margin:0}',
      '#cldn .paypick>.stripe,#cldn .paypick>.note,#cldn .paysub>.pms,#cldn .paysub>.check{display:none!important}',
      '#cldn .pm{padding:10px 8px}#cldn .pm span{display:none}#cldn .pm[disabled] span{display:block}#cldn .pm .mark span{display:inline}',
      '#cldn textarea{min-height:0;height:62px;resize:none}#cldn .rv .long{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
      '#cldn .rv p{overflow-wrap:anywhere}#cldn .check{font-size:14px;margin-top:12px}',
      /* shorter phones */
      '#cldn.short .main{padding:12px 16px 8px}#cldn.short .lede{display:none}#cldn.short h2{font-size:19px}#cldn.short h3{font-size:17px;margin-bottom:8px}',
      '#cldn.short .prog{margin:6px 0 6px}#cldn.short .count{margin-bottom:4px}#cldn.short .f{margin-top:7px}#cldn.short .f label{font-size:12px;margin-bottom:3px}',
      '#cldn.short input[type=text],#cldn.short input[type=email],#cldn.short input[type=tel],#cldn.short select{padding:8px 12px}#cldn.short .other input{padding-left:32px!important}',
      '#cldn.short textarea{height:44px;padding:8px 12px}#cldn.short .err{font-size:12px;margin-top:2px;line-height:1.25}#cldn.short .hint{margin-top:4px;font-size:12.5px}',
      '#cldn.short .tog button{padding:8px 16px}#cldn.short .amts button{padding:11px 4px}#cldn.short .check{margin-top:10px;line-height:1.3}',
      '#cldn.short .pm{padding:7px 8px}#cldn.short .secure{margin-top:6px;font-size:11px}#cldn.short .paypick>.secure{display:none}',
      '#cldn.short .rvbody>h3{position:absolute;opacity:0;pointer-events:none}#cldn.short .rv section{padding:4px 12px}#cldn.short .rv p{font-size:13.5px;line-height:1.35}#cldn.short .total{padding:5px 12px;font-size:16px}',
      '#cldn .nav .pp{flex:1;margin:0;min-width:0}#cldn.short .rvbody>.secure{display:none}#cldn.short .nav{padding-top:8px}#cldn.short .btn{padding:13px 16px}#cldn.short .thanks{padding:10px 0}}',
      /* the page around it */
      'body.cldn-on .article-header,body.cldn-on .page-tools-sidebar{display:none!important}',
      '@media (max-width:820px){body.cldn-on .master-content-wrapper{display:none!important}body.cldn-on #co_body_container{padding-top:0!important}',
      /* the site's bet-hey mark: up beside the menu button, clear of the form */
      'body.cldn-on .body_wrapper:before{display:none!important}#cldn-bh{display:block!important}}',
      'body.cldn-form [id^=gb-widget]{display:none!important}'
    ].join('\n');
    var s = el('style');
    s.id = 'cldn-css';
    s.textContent = c;
    document.head.appendChild(s);
  }

  /* steps */
  var S = { AMOUNT: 1, PURPOSE: 2, YOU: 3, ADDRESS: 4, PAY: 5, REVIEW: 6, THANKS: 7 };
  var LABELS = ['Amount', 'Purpose', 'Contact info', 'Address', 'Payment', 'Review'];

  /* ---------- state ---------- */
  var st = {
    step: 1, monthly: false, amount: 0, fund: 'General', ded: false, dedType: 'honor', dedName: '', dedMsg: '',
    first: '', last: '', email: '', phone: '', line1: '', city: '', state: '', zip: '', country: 'United States', optin: false, note: '',
    method: '', feeOn: false, sub: '', token: null, cfg: null, busy: false, attempt: ''
  };
  var UI = {};

  function fee() {
    if (!st.feeOn || !st.amount) return 0;
    var k = st.method === 'bank' ? 'bank' : isStripe(st.method) ? 'card' : st.method;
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
    if (isWallet(st.method)) return st.method === 'applepay' ? 'Apple Pay' : 'Google Pay';
    if (st.method === 'bank' && !st.token) return 'Bank account';
    if (isStripe(st.method)) {
      var t = st.token;
      if (!t) return 'Card';
      if (t.type === 'us_bank_account') return (t.bank || 'Bank account') + (t.last4 ? ' \u2022\u2022\u2022\u2022 ' + t.last4 : '');
      if (t.wallet) return t.wallet + (t.last4 ? ' (\u2022\u2022\u2022\u2022 ' + t.last4 + ')' : '');
      if (t.type === 'card') return (t.brand ? t.brand.charAt(0).toUpperCase() + t.brand.slice(1) : 'Card') + (t.last4 ? ' \u2022\u2022\u2022\u2022 ' + t.last4 : '');
      if (t.type === 'link') return 'Link';
      return t.type ? t.type.replace(/_/g, ' ') : 'Card';
    }
    return { paypal: 'PayPal', venmo: 'Venmo' }[st.method] || '';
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
    if (DEMO) { UI.demo = el('span', 'demo', 'DEMO \u00b7 NOTHING IS CHARGED'); add(root, UI.demo); }
    add(main, el('h2', null, 'Please donate to Chabad today!'),
      el('p', 'lede', 'Your donation will allow us to continue spreading the light and joy of Judaism throughout our community. Thank you for partnering with us.'));
    var prog = el('ol', 'prog');
    LABELS.forEach(function (t) { add(prog, el('li', null, t)); });
    UI.prog = prog; UI.count = el('p', 'count');
    add(main, prog, UI.count);
    var steps = el('div', 'steps');
    UI.steps = [null, stepAmount(), stepPurpose(), stepYou(), stepAddress(), stepPayment(), stepReview(), stepThanks()];
    for (var i = 1; i < UI.steps.length; i++) add(steps, UI.steps[i]);
    add(main, steps);
    add(card, side, main);
    add(root, card);
    UI.root = root; UI.main = main;
    var hd = document.getElementById('header');
    if (hd) {
      var bh = el('span', null, '\u05d1\u05f4\u05d4'); bh.id = 'cldn-bh'; bh.lang = 'he'; bh.dir = 'rtl';
      bh.style.cssText = 'display:none;position:absolute;top:17px;right:64px;font-size:13px;line-height:18px;color:#26221d;z-index:5';
      if (getComputedStyle(hd).position === 'static') hd.style.position = 'relative';
      add(hd, bh);
    }
    /* full width: go up from the article to the first box as wide as the window, and put the form just before it */
    var anchor = host, vw = document.documentElement.clientWidth || window.innerWidth;
    while (anchor.parentElement && anchor.parentElement !== document.body && (anchor.parentElement.getBoundingClientRect().width < vw - 2 ||
      /flex|grid/.test(getComputedStyle(anchor.parentElement).display))) anchor = anchor.parentElement;   /* side by side boxes would squeeze it */
    anchor.parentNode.insertBefore(root, anchor);
    host.style.display = 'none';
    fit();
    window.addEventListener('resize', fit);
    keyboardHelp();
    go(S.AMOUNT, true);
    if (CFG.API) api({ action: 'config' }).then(function (r) { st.cfg = r && r.ok ? r : null; }, function () {});
    resumeRedirect();
  }

  /* ---------- fitting the screen ---------- */
  var MIN_DESKTOP = 640;
  function phone() { return (document.documentElement.clientWidth || window.innerWidth) <= 820; }
  function fit() {
    var vh = window.innerHeight, top = UI.root.getBoundingClientRect().top + window.pageYOffset, h;
    if (phone()) {
      var left = vh - top;                     /* below the site header, if a whole step fits there */
      if (left >= 460) { h = left; UI.align = false; } else { h = vh; UI.align = true; }
    }
    else {
      var room = vh - top - 32;               /* the card below the site header, with nothing to scroll */
      if (room >= MIN_DESKTOP) { h = Math.min(room, 860); UI.align = false; }
      else { h = Math.min(vh - 32, 860); UI.align = true; }   /* short window: the page moves the card into full view */
    }
    UI.root.style.setProperty('--h', Math.max(h, 420) + 'px');
    UI.root.className = phone() && h < 640 ? 'short' : '';
    if (UI.wasPhone && !phone()) {           /* turned sideways or widened: the one-page layout again */
      UI.dedSub(false); UI.paySub(false);
      if (st.step === S.PAY && (st.method === 'card' || st.method === 'bank')) mountStripe();
    }
    if (UI.demo && UI.wasPhone !== phone()) placeDemo();
    UI.wasPhone = phone();
  }
  /* bring the whole card into view (only when the window is too short to show it under the site header) */
  function align(smooth) {
    if (!UI.align) return;
    var top = UI.root.getBoundingClientRect().top + window.pageYOffset;
    if (Math.abs(window.pageYOffset - top) < 4) return;
    window.scrollTo({ top: top, behavior: smooth ? 'smooth' : 'auto' });
  }
  /* phones: keep the field being typed in above the keyboard; Enter goes to the next field */
  function keyboardHelp() {
    var root = UI.root;
    root.addEventListener('focusin', function (e) {
      var t = e.target;
      align(false);
      if (!/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      setTimeout(function () { show(t); }, 280);
    });
    root.addEventListener('pointerdown', function () { align(true); }, { passive: true });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () {
      var a = document.activeElement;
      if (a && root.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) show(a);
    });
    root.addEventListener('keydown', function (e) {
      var t = e.target;
      if (e.key !== 'Enter' || t.tagName !== 'INPUT' || t.type === 'checkbox') return;
      e.preventDefault();
      var body = t.closest('.step'), list = [].slice.call(body.querySelectorAll('input[type=text],input[type=email],input[type=tel],select'))
        .filter(function (x) { return x.offsetParent; });
      var i = list.indexOf(t);
      if (i > -1 && i < list.length - 1) list[i + 1].focus();
      else { var n = body.querySelector('.nav .btn'); if (n) n.click(); }
    });
  }
  function show(t) {
    var body = t.closest('.body');
    if (!body) return;
    var vv = window.visualViewport, visible = vv ? vv.height : window.innerHeight;
    var r = t.getBoundingClientRect(), br = body.getBoundingClientRect();
    var bottomLimit = Math.min(br.bottom, (vv ? vv.offsetTop : 0) + visible) - 16;
    if (r.bottom > bottomLimit) body.scrollTop += r.bottom - bottomLimit + 8;
    else if (r.top < br.top + 8) body.scrollTop -= br.top + 8 - r.top;
  }

  function go(n, quiet) {
    st.step = n;
    for (var i = 1; i < UI.steps.length; i++) UI.steps[i].className = 'step' + (i === n ? ' on' : '');
    var lis = UI.prog.children;
    for (var j = 0; j < lis.length; j++) lis[j].className = j + 1 === n ? 'on' : j + 1 < n ? 'done' : '';
    UI.prog.style.display = n === S.THANKS ? 'none' : '';
    UI.count.textContent = n < S.THANKS ? 'Step ' + n + ' of ' + LABELS.length + ' \u00b7 ' + LABELS[n - 1] : '';
    if (UI.demo) placeDemo();
    UI.main.className = 'main' + (n > 1 ? ' later' : '');
    document.body.classList.toggle('cldn-form', n < S.THANKS);   /* the WhatsApp button would cover Continue */
    var b = UI.steps[n].querySelector('.body'); if (b) b.scrollTop = 0;
    if (n === S.PURPOSE) UI.dedSub(false);
    if (n === S.PAY) enterPayment();
    if (n === S.REVIEW) enterReview();
    if (!quiet) {
      align(true);
      var h = UI.steps[n].querySelector('h3'); if (h) { h.tabIndex = -1; try { h.focus({ preventScroll: true }); } catch (e) {} }
    }
  }
  function placeDemo() { (phone() && st.step < S.THANKS ? UI.count : UI.root).appendChild(UI.demo); UI.demo.textContent = phone() ? 'DEMO \u00b7 NO CHARGE' : 'DEMO \u00b7 NOTHING IS CHARGED'; }
  function mkStep(title) {
    var s = el('div', 'step'), b = el('div', 'body');
    if (title) add(b, el('h3', null, title));
    add(s, b);
    s.body = b;
    return s;
  }
  function navRow(backTo, label, onNext) {
    var nav = el('div', 'nav');
    if (backTo) { var b = el('button', 'back', '\u2190 Back'); b.type = 'button'; b.onclick = function () { if (st.busy) return; if (typeof backTo === 'function') backTo(); else go(backTo); }; add(nav, b); }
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
    if (type !== 'textarea') { i.type = type; i.setAttribute('enterkeyhint', opt.last ? 'done' : 'next'); }
    i.id = id; i.value = st[key] || '';
    if (opt.ac) i.autocomplete = opt.ac;
    if (opt.max) i.maxLength = opt.max;
    if (opt.mode) i.inputMode = opt.mode;
    if (opt.ph) i.placeholder = opt.ph;
    i.oninput = function () { st[key] = i.value; w.className = 'f'; e.textContent = ''; };
    var e = el('p', 'err');
    add(w, l, i, e);
    w.input = i; w.errEl = e;
    return w;
  }
  function need(F, k, msg, ok) {
    var v = (st[k] || '').trim();
    if (!v || (ok && !ok(v))) { F[k].className = 'f bad'; F[k].errEl.textContent = msg; return F[k]; }
    F[k].className = 'f'; F[k].errEl.textContent = ''; return null;
  }

  /* ---- step 1: amount ---- */
  function stepAmount() {
    var s = mkStep('How much would you like to give?'), b = s.body;
    var tog = el('div', 'tog'); tog.setAttribute('role', 'group'); tog.setAttribute('aria-label', 'How often');
    var bO = el('button', 'on', 'One-time'), bM = el('button', null, 'Monthly');
    bO.type = bM.type = 'button';
    add(tog, bO, bM);
    var hint = el('p', 'hint', 'A monthly gift helps us plan for the future. You can stop it any time.');
    hint.style.display = 'none';
    add(b, tog, hint);
    var amts = el('div', 'amts'); amts.style.marginTop = '14px';
    var other = el('div', 'other'), oi = el('input');
    oi.type = 'text'; oi.inputMode = 'decimal'; oi.placeholder = 'Other amount'; oi.setAttribute('aria-label', 'Other amount'); oi.setAttribute('enterkeyhint', 'next');
    add(other, el('span', null, '$'), oi);
    var yearly = el('p', 'hint'), amtErr = el('p', 'err');
    function drawAmts() {
      amts.innerHTML = '';
      (st.monthly ? CFG.MONTHLY_AMOUNTS : CFG.AMOUNTS).forEach(function (a) {
        var x = el('button', st.amount === a && !oi.value ? 'on' : '', money(a)); x.type = 'button';
        if (st.monthly) add(x, el('small', null, '/mo'));
        x.onclick = function () { st.amount = a; oi.value = ''; drawAmts(); amtErr.textContent = ''; };
        add(amts, x);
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
    add(b, amts, other, yearly, amtErr);
    add(s, navRow(0, 'Continue', function () {
      if (!(st.amount >= 1)) { amtErr.textContent = 'Please choose or enter an amount.'; return; }
      if (st.amount > CFG.MAX) { amtErr.textContent = 'For gifts over ' + money(CFG.MAX) + ', please call us at 201-937-6562.'; return; }
      go(S.PURPOSE);
    }).nav);
    return s;
  }

  /* ---- step 2: what it's for, dedication ---- */
  function stepPurpose() {
    var s = mkStep('What is your gift for?'), b = s.body;
    var chips = el('div', 'chips');
    CFG.FUNDS.forEach(function (f) {
      var x = el('button', f === st.fund ? 'on' : '', fundLabel(f)); x.type = 'button';
      x.onclick = function () { st.fund = f; [].forEach.call(chips.children, function (c) { c.className = c === x ? 'on' : ''; }); };
      add(chips, x);
    });
    add(b, chips);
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
      var x = el('button', null, d[1]); x.type = 'button'; x.setAttribute('data-k', d[0]);
      x.onclick = function () { dedPick(d[0]); nameF.input.focus(); };
      add(dchips, x);
    });
    add(dbox, dchips, nameF, field('A message to go with it', 'textarea', 'dedMsg', { optional: true, max: 300 }));
    dedPick('honor');
    dc.onchange = function () { st.ded = dc.checked; dbox.style.display = dc.checked ? '' : 'none'; };
    add(b, dl, dbox);
    /* phones: the dedication gets its own screen */
    var dedOpen = false;
    UI.dedSub = function (on) {
      dedOpen = on; b.className = 'body ' + (on ? 'dedsub' : 'dedpick'); b.scrollTop = 0;
      b.querySelector('h3').textContent = on ? 'Your dedication' : 'What is your gift for?';
    };
    UI.dedSub(false);
    add(s, navRow(function () { if (dedOpen) UI.dedSub(false); else go(S.AMOUNT); }, 'Continue', function () {
      if (phone() && st.ded && !dedOpen) { UI.dedSub(true); return; }
      if (st.ded && !st.dedName.trim()) { nameF.className = 'f bad'; nameF.errEl.textContent = 'Please enter the name or dedication.'; nameF.input.focus(); return; }
      go(S.YOU);
    }).nav);
    return s;
  }

  /* ---- step 3: about you ---- */
  function stepYou() {
    var s = mkStep('Your contact info'), b = s.body;
    var F = {
      first: field('First name', 'text', 'first', { ac: 'given-name', max: 60 }),
      last: field('Last name', 'text', 'last', { ac: 'family-name', max: 60 }),
      email: field('Email', 'email', 'email', { ac: 'email', max: 120, ph: 'Your receipt goes here' }),
      phone: field('Phone', 'tel', 'phone', { ac: 'tel', optional: true, max: 30, last: true })
    };
    add(b, add(el('div', 'row'), F.first, F.last), F.email, F.phone);
    var ol = el('label', 'check'), oc = el('input'); oc.type = 'checkbox';
    oc.onchange = function () { st.optin = oc.checked; };
    add(ol, oc, el('span', null, 'Send me news and updates from Chabad of Closter by email'));
    add(b, ol);
    add(s, navRow(S.PURPOSE, 'Continue', function () {
      var bad = need(F, 'first', 'Please enter your first name.');
      bad = need(F, 'last', 'Please enter your last name.') || bad;
      bad = need(F, 'email', 'Please enter a valid email. Your receipt goes here.', function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); }) || bad;
      var first = [F.first, F.last, F.email].filter(function (x) { return x.className === 'f bad'; })[0];
      if (bad) { first.input.focus(); return; }
      go(S.ADDRESS);
    }).nav);
    return s;
  }

  /* ---- step 4: address (for the tax receipt) ---- */
  function stepAddress() {
    var s = mkStep('Your address'), b = s.body;
    add(b, el('p', 'hint', 'It goes on your tax receipt.'));
    var F = {
      line1: field('Street address', 'text', 'line1', { ac: 'address-line1', max: 120 }),
      city: field('City', 'text', 'city', { ac: 'address-level2', max: 60 }),
      state: field('State', 'text', 'state', { ac: 'address-level1', max: 40 }),
      zip: field('ZIP', 'text', 'zip', { ac: 'postal-code', max: 12, mode: 'numeric', last: true })
    };
    add(b, F.line1, add(el('div', 'row3'), F.city, F.state, F.zip));
    var cw = el('div', 'f'), cl = el('label', null, 'Country'), cs = el('select');
    cs.id = 'cldn-country'; cl.htmlFor = cs.id; cs.autocomplete = 'country-name';
    ['United States', 'Canada', 'Israel', 'United Kingdom', 'Other'].forEach(function (c) { var o = el('option', null, c); o.value = c; add(cs, o); });
    cs.onchange = function () { st.country = cs.value; F.zip.input.inputMode = cs.value === 'United States' ? 'numeric' : 'text'; };
    add(b, add(cw, cl, cs));
    add(b, field('Add a note', 'textarea', 'note', { optional: true, max: 400 }));
    add(s, navRow(S.YOU, 'Continue to payment', function () {
      var list = [need(F, 'line1', 'Please enter your street address.'), need(F, 'city', 'Please enter your city.')];
      if (st.country === 'United States') { list.push(need(F, 'state', 'State?'), need(F, 'zip', 'ZIP?', function (v) { return /^\d{5}(-?\d{4})?$/.test(v); })); }
      var bad = list.filter(Boolean)[0];
      if (bad) { bad.input.focus(); return; }
      go(S.PAY);
    }).nav);
    return s;
  }

  /* ---- step 5: payment ----
     Six separate choices. Card, Apple Pay, Google Pay and bank account all go to Stripe; PayPal and Venmo go to PayPal.
     Apple Pay and Google Pay show only on a device that has them set up. */
  var stripe = null, elements = null, payEl = null, elKey = '', wallets = null;
  var METHODS = [
    ['card', 'Credit or debit card', 'Visa, Mastercard, Amex, Discover'],
    ['applepay', 'Apple Pay', 'On this device'],
    ['googlepay', 'Google Pay', 'On this device'],
    ['bank', 'Bank account (eCheck)', 'US checking or savings'],
    ['paypal', 'PayPal', 'Your PayPal account'],
    ['venmo', 'Venmo', 'One-time gifts']
  ];
  function isStripe(k) { return k === 'card' || k === 'applepay' || k === 'googlepay' || k === 'bank'; }
  function isWallet(k) { return k === 'applepay' || k === 'googlepay'; }
  function stepPayment() {
    var s = mkStep('How would you like to give?'), b = s.body;
    var pms = el('div', 'pms');
    UI.pm = {};
    METHODS.forEach(function (o) {
      var x = el('button', 'pm'); x.type = 'button';
      var mk = el('div', 'mark'); mk.setAttribute('aria-hidden', 'true');
      if (o[0] === 'card') ['visa', 'mastercard', 'amex', 'discover'].forEach(function (c) { add(mk, brandImg(c, 30)); });
      if (o[0] === 'applepay') { var ap = el('span', 'apay', '\uF8FF\u2009Pay'); add(mk, ap); }
      if (o[0] === 'googlepay') { var gi = el('img'); gi.src = 'https://www.gstatic.com/instantbuy/svg/light_gpay.svg'; gi.alt = ''; gi.style.height = '22px';
        gi.onerror = function () { mk.textContent = 'G Pay'; }; add(mk, gi); }
      if (o[0] === 'bank') mk.textContent = '\uD83C\uDFE6';
      add(x, mk, el('b', null, o[1]), el('span', null, o[2]));
      x.onclick = function () { if (!x.disabled) pick(o[0]); };
      x.mark = mk;
      if (isWallet(o[0])) x.style.display = 'none';   /* until we know this device has it */
      UI.pm[o[0]] = x;
      add(pms, x);
    });
    add(b, pms);
    UI.stripeBox = el('div', 'stripe'); UI.stripeBox.style.display = 'none';
    UI.payNote = el('div', 'note');
    UI.payErr = el('p', 'err');
    add(b, UI.stripeBox, UI.payNote, UI.payErr);
    var fl = el('label', 'check'), fc = el('input'); fc.type = 'checkbox';
    UI.feeTxt = el('span');
    fc.onchange = function () { st.feeOn = fc.checked; };
    add(fl, fc, UI.feeTxt);
    UI.feeRow = fl;
    add(b, fl);
    add(b, add(el('p', 'secure'), el('span', null, '\uD83D\uDD12'), el('span', null, 'Processed securely by Stripe and PayPal. We never see your card or bank details.')));
    var nr = navRow(function () { if (UI.payOpen) { UI.paySub(false); feeLabel(); } else go(S.ADDRESS); }, 'Review my gift', payNext);
    UI.payNext = nr.next;
    /* phones: the card or bank details get their own screen */
    UI.paySub = function (on) {
      UI.payOpen = on; b.className = 'body ' + (on ? 'paysub' : 'paypick'); b.scrollTop = 0; UI.payErr.textContent = '';
      b.querySelector('h3').textContent = !on ? 'How would you like to give?' : st.method === 'bank' ? 'Your bank account' : 'Your card';
      if (!st.busy) nr.next.textContent = phone() && !on && (st.method === 'card' || st.method === 'bank') ? 'Continue' : 'Review my gift';
      if (on) mountStripe();
    };
    UI.paySub(false);
    add(s, nr.nav);
    return s;
  }
  function pick(k) {
    st.method = k; st.token = null;
    for (var x in UI.pm) UI.pm[x].className = 'pm' + (x === k ? ' on' : '');
    UI.payErr.textContent = '';
    UI.payNote.innerHTML = '';
    var box = k === 'card' || k === 'bank';
    UI.stripeBox.style.display = box ? '' : 'none';
    if (box && !phone()) mountStripe();
    UI.paySub(false);
    if (k === 'bank') add(UI.payNote, info('Bank account', 'Sign in to your bank to connect it, or enter your routing and account numbers. Bank gifts take 4-5 business days to clear; your receipt is emailed when it does.'));
    if (isWallet(k)) add(UI.payNote, info(METHODS.filter(function (m) { return m[0] === k; })[0][1], 'On the next screen, tap the ' + (k === 'applepay' ? 'Apple Pay' : 'Google Pay') + ' button to give.'));
    if (k === 'venmo') add(UI.payNote, info('Venmo', 'On the next screen, tap the Venmo button. Venmo opens on your phone, then brings you back here.'));
    if (k === 'paypal') add(UI.payNote, info('PayPal', 'On the next screen, the PayPal button opens a secure PayPal window, then brings you back here.'));
    feeLabel();
  }
  function info(t, msg) { var d = el('div', 'alert info'); add(d, el('b', null, t), el('span', null, msg)); return d; }
  function feeLabel() {
    var on = !!st.method;
    UI.feeRow.style.display = on ? '' : 'none';
    if (!on) return;
    var was = st.feeOn; st.feeOn = true; var f = fee(); st.feeOn = was;
    UI.feeTxt.textContent = 'Add ' + money(f) + (st.monthly ? ' a month' : '') + ' to cover processing fees, so 100% of my gift goes to Chabad';
  }
  /* PayPal's own PayPal and Venmo marks; text only if they can't load */
  var marksDrawn = false;
  function drawMarks() {
    if (marksDrawn) return;
    marksDrawn = true;
    paypalSdk(false).then(function (pp) {
      if (!pp || !pp.Marks) return;
      [['paypal', pp.FUNDING.PAYPAL], ['venmo', pp.FUNDING.VENMO]].forEach(function (x) {
        try { var mk = pp.Marks({ fundingSource: x[1] }); if (mk.isEligible()) mk.render(UI.pm[x[0]].mark); } catch (e) {}
      });
    }, function () {});
  }
  function brandImg(b, w) {
    var i = el('img'); i.src = CFG.CARD_ICONS + CFG.BRANDS[b] + '.svg'; i.alt = ''; i.width = w || 30;
    i.style.cssText = 'height:auto;margin:0 2px;border-radius:3px;box-shadow:0 0 0 1px rgba(0,0,0,.06)';
    i.onerror = function () { if (i.parentNode) i.parentNode.removeChild(i); };
    return i;
  }
  /* does this device have Apple Pay or Google Pay ready? */
  function checkWallets() {
    if (wallets) return Promise.resolve(wallets);
    if (DEMO && !(st.cfg && st.cfg.stripePk)) {
      var apple = /iP(hone|ad|od)|Macintosh/.test(navigator.userAgent) && /Safari/.test(navigator.userAgent) && !/Chrome|CriOS|Android/.test(navigator.userAgent);
      wallets = { applePay: apple, googlePay: !apple };
      return Promise.resolve(wallets);
    }
    return stripeReady().then(function (s) {
      var pr = s.paymentRequest({ country: 'US', currency: 'usd', total: { label: 'Donation', amount: 100 } });
      return pr.canMakePayment();
    }).then(function (r) { wallets = { applePay: !!(r && r.applePay), googlePay: !!(r && r.googlePay) }; return wallets; },
      function () { wallets = { applePay: false, googlePay: false }; return wallets; });
  }
  function enterPayment() {
    drawMarks();
    var v = UI.pm.venmo;
    v.disabled = st.monthly;
    v.lastChild.textContent = st.monthly ? 'Not for monthly gifts' : 'One-time gifts';
    if (st.monthly && st.method === 'venmo') st.method = '';
    checkWallets().then(function (w) {
      UI.pm.applepay.style.display = w.applePay ? '' : 'none';
      UI.pm.googlepay.style.display = w.googlePay ? '' : 'none';
      if ((st.method === 'applepay' && !w.applePay) || (st.method === 'googlepay' && !w.googlePay)) pick('card');
    });
    if (!st.method) pick('card');
    else if (!phone() && (st.method === 'card' || st.method === 'bank')) mountStripe();
    UI.paySub(false);
    for (var x in UI.pm) UI.pm[x].className = 'pm' + (x === st.method ? ' on' : '');
    feeLabel();
  }
  function stripeReady() {
    if (stripe) return Promise.resolve(stripe);
    var pk = st.cfg && st.cfg.stripePk;
    if (!pk) return Promise.reject(new Error('not-connected'));
    var p = window.Stripe ? Promise.resolve() : loadScript('https://js.stripe.com/v3/');
    return p.then(function () { stripe = window.Stripe(pk); return stripe; });
  }
  function stripeTypes(k) { return k === 'bank' ? ['us_bank_account'] : k === 'card' ? ['card', 'link'] : ['card']; }
  function makeElements(k) {
    var mode = st.monthly ? 'subscription' : 'payment', key = mode + k;
    if (elements && elKey === key) { elements.update({ amount: cents(total() || st.amount) }); return elements; }
    elements = stripe.elements({ mode: mode, amount: cents(total() || st.amount), currency: 'usd', paymentMethodTypes: stripeTypes(k),
      appearance: { theme: 'stripe', variables: { colorPrimary: '#d89a00', borderRadius: '12px', fontFamily: 'Muli, system-ui, sans-serif', fontSizeBase: '16px' } },
      fonts: [{ cssSrc: 'https://fonts.googleapis.com/css?family=Muli:400,700' }] });
    elKey = key;
    return elements;
  }
  function mountStripe() {
    var k = st.method;
    if (DEMO && !(st.cfg && st.cfg.stripePk)) {
      UI.stripeBox.innerHTML = '';
      add(UI.stripeBox, info('Demo', k === 'bank' ? 'Stripe\u2019s secure bank box appears here (sign in to your bank, or routing and account numbers).' : 'Stripe\u2019s secure card box appears here. It shows the Visa, Mastercard, Amex or Discover symbol as the card number is typed.'));
      return;
    }
    stripeReady().then(function () {
      var key = (st.monthly ? 'subscription' : 'payment') + k;
      if (payEl && elKey === key && UI.stripeBox.childNodes.length) { elements.update({ amount: cents(total() || st.amount) }); return; }
      UI.stripeBox.innerHTML = '';
      makeElements(k);
      payEl = elements.create('payment', {
        layout: { type: 'tabs' },
        wallets: { applePay: 'never', googlePay: 'never' },
        defaultValues: { billingDetails: { name: (st.first + ' ' + st.last).trim(), email: st.email, phone: st.phone,
          address: { line1: st.line1, city: st.city, state: st.state, postal_code: st.zip, country: countryCode() } } },
        fields: { billingDetails: { address: 'never' } }
      });
      payEl.mount(UI.stripeBox);
      payEl.on('change', function () { UI.payErr.textContent = ''; });
    }, function () { UI.stripeBox.innerHTML = ''; add(UI.stripeBox, notConnected()); });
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
  function tokenInfo(t) {
    var pv = t.payment_method_preview || {};
    return { id: t.id, type: pv.type, brand: pv.card && pv.card.brand, last4: (pv.card && pv.card.last4) || (pv.us_bank_account && pv.us_bank_account.last4),
      bank: pv.us_bank_account && pv.us_bank_account.bank_name,
      wallet: pv.card && pv.card.wallet && pv.card.wallet.type ? { apple_pay: 'Apple Pay', google_pay: 'Google Pay', link: 'Link' }[pv.card.wallet.type] || '' : '' };
  }
  /* card and bank: check the details now and show them on the review */
  function payNext() {
    if (!st.method) { UI.payErr.textContent = 'Please choose how you\u2019d like to give.'; return; }
    if (st.method !== 'card' && st.method !== 'bank') { go(S.REVIEW); return; }
    if (phone() && !UI.payOpen) { UI.paySub(true); return; }
    if (DEMO && !(st.cfg && st.cfg.stripePk)) { st.token = st.method === 'bank' ? { id: 'demo', type: 'us_bank_account', last4: '6789', bank: 'Demo Bank' } : { id: 'demo', type: 'card', brand: 'visa', last4: '4242' }; go(S.REVIEW); return; }
    if (!elements || !payEl) { UI.payErr.textContent = 'The payment box hasn\u2019t loaded. Please wait a moment or choose another way to give.'; return; }
    busy(UI.payNext, true, 'Checking\u2026');
    elements.update({ amount: cents(total() || st.amount) });
    elements.submit().then(function (r) {
      if (r.error) throw r.error;
      return stripe.createConfirmationToken({ elements: elements, params: { payment_method_data: { billing_details: billing() }, return_url: returnUrl() } });
    }).then(function (r) {
      if (r.error) throw r.error;
      st.token = tokenInfo(r.confirmationToken);
      busy(UI.payNext, false);
      go(S.REVIEW);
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

  /* ---- step 6: review ---- */
  function stepReview() {
    var s = mkStep('Review your gift'), b = s.body;
    b.className = 'body rvbody';
    UI.rv = el('div', 'rv');
    UI.giveMsg = el('div');
    UI.giveArea = el('div', 'pp');
    add(b, UI.rv, UI.giveMsg, UI.giveArea);
    add(b, add(el('p', 'secure'), el('span', null, '\uD83D\uDD12'), el('span', null, 'Your tax receipt is emailed as soon as your payment goes through.')));
    var nav = el('div', 'nav'), bk = el('button', 'back', '\u2190 Back'); bk.type = 'button';
    bk.onclick = function () { if (!st.busy) go(S.PAY); };
    add(nav, bk);
    UI.reviewNav = nav;
    add(s, nav);
    return s;
  }
  function rvSection(title, lines, stepNo) {
    var sec = el('section'), d = el('div');
    add(d, el('h4', null, title));
    lines.filter(Boolean).forEach(function (t) { add(d, el('p', t.length > 60 ? 'long' : null, t)); });
    var e = el('button', 'link', 'Edit'); e.type = 'button';
    e.onclick = function () { if (!st.busy) go(stepNo); };
    add(sec, d, e);
    return sec;
  }
  function enterReview() {
    st.attempt = st.attempt || ('w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
    var rv = UI.rv; rv.innerHTML = '';
    UI.giveMsg.innerHTML = '';
    /* phones: the Give button sits at the bottom, next to Back, like Continue on the other steps */
    if (phone()) add(UI.reviewNav, UI.giveArea); else UI.giveMsg.parentNode.insertBefore(UI.giveArea, UI.giveMsg.nextSibling);
    var what = money(st.amount) + (st.monthly ? ' every month, starting today' : ' one-time gift');
    add(rv, rvSection('Gift', [phone() ? what + ' \u00b7 ' + fundLabel(st.fund) : what, phone() ? '' : 'For: ' + fundLabel(st.fund),
      dedText() ? dedText() + (st.ded && st.dedMsg ? ' \u2014 \u201c' + st.dedMsg + '\u201d' : '') : ''], S.AMOUNT));
    var a = [st.line1, [st.city, st.state].filter(Boolean).join(', ') + ' ' + st.zip, st.country !== 'United States' ? st.country : ''].filter(function (x) { return x && x.trim(); }).join(', ');
    add(rv, rvSection('Your details', [(st.first + ' ' + st.last).trim(), st.email + (st.phone ? ' \u00b7 ' + st.phone.replace(/-/g, '\u2011').replace(/ /g, '\u00a0') : ''), a,
      st.optin ? 'Yes, send me news and updates' : '', st.note ? 'Note: ' + st.note : ''], S.YOU));
    var pay = rvSection('Payment', [methodText(), st.method === 'bank' ? 'Bank gifts take 4-5 business days to clear.' : ''], S.PAY);
    var br = st.method === 'card' && st.token && st.token.brand;
    if (br && CFG.BRANDS[br]) { var pl = pay.querySelector('p'); pl.style.display = 'flex'; pl.style.alignItems = 'center'; pl.insertBefore(brandImg(br, 34), pl.firstChild); }
    add(rv, pay);
    var t = el('div', 'total'), tl = el('div');
    add(tl, document.createTextNode(st.monthly ? 'Monthly total' : 'Total today'));
    if (fee()) add(tl, el('small', null, money(st.amount) + ' gift + ' + money(fee()) + ' processing fees'));
    add(t, tl, el('span', null, money(total()) + (st.monthly ? '/mo' : '')));
    add(rv, t);
    drawGive();
  }

  /* ---- the Give button for each method ---- */
  function drawGive() {
    var area = UI.giveArea; area.innerHTML = '';
    var demo = DEMO && !(st.cfg && st.cfg.stripePk);
    if (st.method === 'card' || st.method === 'bank' || demo) {
      var label = (demo && isWallet(st.method) ? (st.method === 'applepay' ? 'Apple Pay' : 'Google Pay') + ' button \u00b7 ' : '') + 'Give ' + money(total()) + (st.monthly ? ' monthly' : '');
      var b = el('button', 'btn', label); b.type = 'button'; b.style.width = '100%';
      b.onclick = function () { if (!st.busy) (demo ? demoGive : giveStripe)(b); };
      add(area, b);
      return;
    }
    if (isWallet(st.method)) { renderWallet(area); return; }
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
    setTimeout(function () { busy(b, false); done({ id: 'demo', status: st.method === 'bank' ? 'processing' : 'paid' }, true); }, 1200);
  }

  /* Stripe: the script creates and confirms the payment with the token from step 3 */
  /* the script charges with the token, then confirms; a bank's or card's extra check (3-D Secure) opens here */
  function chargeStripe() {
    sset('pending', { gift: gift(), at: Date.now() });
    return api({ action: 'stripePay', gift: gift(), token: st.token.id, returnUrl: returnUrl() }).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || 'The payment could not be completed.');
      if (r.status === 'requires_action' && r.clientSecret) {
        return stripe.handleNextAction({ clientSecret: r.clientSecret }).then(function (x) {
          if (x.error) throw x.error;
          return api({ action: 'stripeCheck', id: r.id, attempt: st.attempt });
        });
      }
      return r;
    });
  }
  function giveStripe(b) {
    if (!st.token || !st.token.id) { go(S.PAY); return; }
    busy(b, true, 'Processing your gift\u2026');
    UI.giveMsg.innerHTML = '';
    chargeStripe().then(function (r) {
      busy(b, false);
      if (r && r.ok && (r.status === 'paid' || r.status === 'processing')) done(r);
      else { st.token = null; fail(null, r && r.error ? r.error + ' You haven\u2019t been charged and nothing was submitted.' : null); b.textContent = 'Back to payment'; b.onclick = function () { go(S.PAY); }; }
    }).catch(function (e) {
      busy(b, false);
      st.token = null;
      fail(null, ((e && e.message && e.message !== 'not-connected') ? e.message + ' ' : '') + 'You haven\u2019t been charged and nothing was submitted. Please re-enter your payment details and try again.');
      b.textContent = 'Back to payment'; b.onclick = function () { go(S.PAY); };
    });
  }

  /* Apple Pay and Google Pay: Stripe's own button for just that wallet. Tapping it opens the wallet; once the donor
     approves there, the script charges and confirms the payment, the same as a card. */
  function renderWallet(area) {
    var k = st.method;
    stripeReady().then(function () {
      var els = stripe.elements({ mode: st.monthly ? 'subscription' : 'payment', amount: cents(total()), currency: 'usd', paymentMethodTypes: ['card'],
        appearance: { variables: { borderRadius: '14px' } } });
      var ece = els.create('expressCheckout', {
        paymentMethods: { applePay: k === 'applepay' ? 'always' : 'never', googlePay: k === 'googlepay' ? 'always' : 'never', link: 'never', paypal: 'never', amazonPay: 'never', klarna: 'never' },
        buttonHeight: 52, buttonType: { applePay: 'donate', googlePay: 'donate' }, buttonTheme: { applePay: 'black', googlePay: 'black' }
      });
      ece.on('click', function (ev) { UI.giveMsg.innerHTML = ''; ev.resolve({ emailRequired: false }); });
      ece.on('cancel', function () { fail('Your transaction isn\u2019t finished', 'You closed ' + (k === 'applepay' ? 'Apple Pay' : 'Google Pay') + ' before paying. You haven\u2019t been charged and nothing was submitted.'); });
      ece.on('confirm', function (ev) {
        st.busy = true;
        stripe.createConfirmationToken({ elements: els, params: { payment_method_data: { billing_details: billing() }, return_url: returnUrl() } }).then(function (r) {
          if (r.error) throw r.error;
          st.token = tokenInfo(r.confirmationToken);
          return chargeStripe();
        }).then(function (r) {
          st.busy = false;
          if (r && r.ok && (r.status === 'paid' || r.status === 'processing')) done(r);
          else { ev.paymentFailed({ reason: 'fail' }); fail(null, r && r.error ? r.error + ' You haven\u2019t been charged and nothing was submitted.' : null); }
        }).catch(function (e) {
          st.busy = false;
          try { ev.paymentFailed({ reason: 'fail' }); } catch (x) {}
          fail(null, (e && e.message && e.message !== 'not-connected' ? e.message + ' ' : '') + 'You haven\u2019t been charged and nothing was submitted.');
        });
      });
      ece.on('ready', function (ev) {
        var a = ev.availablePaymentMethods || {};
        if (!(k === 'applepay' ? a.applePay : a.googlePay)) { area.innerHTML = ''; add(area, info((k === 'applepay' ? 'Apple Pay' : 'Google Pay') + ' isn\u2019t ready on this device', 'Please go back and choose another way to give.')); }
      });
      ece.mount(area);
    }, function () { add(area, notConnected()); });
  }

  /* PayPal and Venmo: PayPal's own buttons; the script creates the order and captures it */
  var ppLoad = {};
  function paypalSdk(sub) {
    var ns = sub ? 'clPaypalSub' : 'clPaypal';
    if (window[ns]) return Promise.resolve(window[ns]);
    if (ppLoad[ns]) return ppLoad[ns];
    var q = 'client-id=' + encodeURIComponent(CFG.PAYPAL_CLIENT_ID) + '&currency=USD&components=buttons,funding-eligibility,marks' +
      (sub ? '&vault=true&intent=subscription&disable-funding=paylater,card,venmo' : '&intent=capture&enable-funding=venmo&disable-funding=paylater');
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
  /* ---------- after a confirmed payment ---------- */
  function done(r, demo) {
    var g = gift();
    sdel('pending');
    var status = r.status === 'processing' ? 'Processing (bank, 4-5 business days)' : r.status === 'active' ? 'Paid - monthly started' : 'Paid';
    showThanks(g, r);
    if (!demo) sendToChabadOne(g, r.id, status).then(function (ok) { api({ action: 'submitted', id: r.id, ok: ok }).catch(function () {}); });
  }
  function stepThanks() { var s = mkStep(''); UI.thanks = s.body; return s; }
  function showThanks(g, r) {
    var s = UI.thanks; s.innerHTML = '';
    var t = el('div', 'thanks');
    add(t, el('div', 'big', '\u2764'),
      el('h3', null, 'Thank you, ' + g.first + '!'),
      el('p', 'lede', r.status === 'processing' ? 'Your gift of ' + money(g.total) + ' from your bank account is on its way. Bank payments take 4-5 business days; we\u2019ll email your receipt to ' + g.email + ' as soon as it clears.'
        : (g.monthly ? 'Your monthly gift of ' + money(g.total) + ' is set up.' : 'Your gift of ' + money(g.total) + ' has been received.') + ' Your tax receipt is on its way to ' + g.email + '.'));
    if (g.dedication) add(t, el('p', 'hint', g.dedication));
    var home = el('a', 'btn', 'Back to the home page'); home.href = '/'; home.style.cssText = 'display:inline-block;text-decoration:none;max-width:320px;margin-top:10px';
    add(t, home);
    add(s, t);
    go(S.THANKS);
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
      st.note = g.note; st.optin = g.optin; st.method = g.method || 'card'; st.attempt = g.attempt;
      if (g.dedication) { st.ded = true; st.dedType = 'other'; st.dedName = g.dedication; st.dedMsg = g.dedMsg; }
      st.feeOn = g.fee > 0;
    }
    go(S.REVIEW, true);
    UI.giveArea.innerHTML = '';
    var wait = el('div', 'alert info'); add(wait, add(el('b'), el('span', 'spin'), document.createTextNode('Confirming your payment\u2026')));
    add(UI.giveMsg, wait);
    api({ action: 'stripeCheck', id: pi[1], attempt: st.attempt }).then(function (r) {
      if (r && r.ok && (r.status === 'paid' || r.status === 'processing')) done(r);
      else { fail(); var b = el('button', 'btn', 'Back to payment'); b.type = 'button'; b.onclick = function () { go(S.PAY); }; add(UI.giveArea, b); }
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
