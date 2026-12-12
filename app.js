const $ = s => document.querySelector(s),
  pad = n => String(n).padStart(2, '0'),
  rnd = (a, b) => a + Math.random() * (b - a);
const K = 'sleepyhead.v1',
  DN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  B = document.body;
const dkey = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const D = () => ({
  def: 'Sleepyhead' + pad(Math.floor(Math.random() * 1000)).padStart(3, '0'),
  name: '',
  times: [{
    h: 6,
    m: 30,
    days: [0, 1, 2, 3, 4]
  }, {
    h: 8,
    m: 0,
    days: [5, 6]
  }],
  ih: 8,
  im: 0,
  lat: 15,
  g: null,
  ov: null,
  rm: null
});
let S;
try {
  S = {
    ...D(),
    ...JSON.parse(localStorage.getItem(K) || '{}')
  }
} catch (e) {
  S = D()
}
const save = () => {
  try {
    localStorage.setItem(K, JSON.stringify(S))
  } catch (e) { }
};
save();
/* ---------- Wake time logic ---------- */
function nextWake(now) {
  for (let i = 0; i < 8; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i),
      dow = (d.getDay() + 6) % 7;
    const t = S.times.find(t => t.days.includes(dow));
    if (!t) continue;
    let h = t.h,
      m = t.m;
    if (S.ov && S.ov.k === dkey(d)) {
      h = S.ov.h;
      m = S.ov.m
    }
    const w = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);
    if (w > now) return {
      w,
      k: dkey(d),
      h,
      m,
      sched: {
        h: t.h,
        m: t.m
      }
    };
  }
  return null;
}
// Greetings for the rest of the day follow the clock: morning 05:00–12:00, afternoon 12:00–18:00, evening 18:00–21:00, night 21:00–05:00.
const tod = hr => hr >= 21 || hr < 5 ? 'Good night, [name].' : hr < 12 ? 'Good morning, [name].' : hr < 18 ? 'Good afternoon, [name].' : 'Good evening, [name].';
// Close to bedtime (22:00–05:00 with a wake up time under 12 hours away) the greeting is one of these, picked once per "day".
// '*' stands for the time-of-day greeting above.
const LATE = ['Time to rest, [name].', 'Call it a night, [name].', 'It\'s getting late, [name].', 'Come on, sleepyhead.', 'Off you go, sleepyhead.', 'Go get cozy, [name].', 'Go get comfy, [name].',
  'Sleep tight, [name].', 'Rest well, [name].', 'Sweet dreams, [name].', '*', '*'];

function greet(hu) {
  const now = new Date(), hr = now.getHours(),
    day = dkey(new Date(now - 5 * 36e5)), // a "day" rolls over at 05:00, not midnight
    late = (hr >= 22 || hr < 5) && hu < 12;
  if (!S.g || S.g.d !== day || S.g.v !== 2) {
    S.g = { d: day, v: 2, t: LATE[Math.random() * LATE.length | 0] };
    save()
  }
  const pick = late && S.g.t !== '*' ? S.g.t : tod(hr),
    txt = pick.replace('[name]', S.name || S.def);
  if ($('#greet').textContent !== txt) $('#greet').textContent = txt;
}
/* ---------- Digits ---------- */
const slots = [];
['#hh', '#mm'].forEach(id => {
  for (let i = 0; i < 2; i++) {
    const s = document.createElement('span');
    s.className = 'd';
    $(id).append(s);
    slots.push(s)
  }
});

function setDigit(slot, ch) {
  const cur = slot.lastElementChild;
  if (cur && cur.textContent === ch) return;
  const n = document.createElement('span');
  n.textContent = ch;
  slot.append(n);
  if (!cur) return;
  const e = 'cubic-bezier(.45,0,.2,1)';
  cur.animate([{
    transform: 'translateY(0) scale(1)',
    filter: 'blur(0)',
    opacity: 1
  }, {
    transform: 'translateY(-4%) scale(1)',
    filter: 'blur(0)',
    opacity: 1,
    offset: .2
  }, {
    transform: 'translateY(38%) scale(1.15)',
    filter: 'blur(14px)',
    opacity: 0
  }], {
    duration: 750,
    easing: e,
    fill: 'forwards'
  }).onfinish = () => cur.remove();
  n.animate([{
    transform: 'translateY(-38%) scale(1.15)',
    filter: 'blur(14px)',
    opacity: 0
  }, {
    transform: 'translateY(6%) scale(1)',
    filter: 'blur(.5px)',
    opacity: 1,
    offset: .72
  }, {
    transform: 'translateY(0) scale(1)',
    filter: 'blur(0)',
    opacity: 1
  }], {
    duration: 950,
    easing: e,
    fill: 'both'
  });
}
/* ---------- Tick ---------- */
let cur = null, lastSig = null; // lastSig: wake time and sleep settings as of the previous tick, to tell an edit from time passing

// Urgency is shown by the sky tint and the clock colour *flashing* between the urgency colour and the normal one (body.hot = urgency colour).
// The more sleep has been lost, the quicker and sharper the flashes, the longer the colour is held and the more often it
// double-flashes. Every hold time is jittered, so it never settles into a rhythm.
const lerp = (a, b, k) => a + (b - a) * k;
let fl = { lvl: 0, u: 0, t: 0 };

function flash() {
  const u = fl.u, toHot = !B.classList.contains('hot'),
    ms = Math.round(lerp(toHot ? 1500 : 2400, toHot ? 260 : 600, u) * rnd(.8, 1.25)); // fade time: slow and soft at first, sharp when urgent
  B.style.setProperty('--ft', ms + 'ms');
  B.classList.toggle('hot', toHot);
  const hold = toHot
    ? lerp(900, 1500, u) * rnd(.5, 1.6)
    : Math.random() < .55 * u ? rnd(0, 250) : lerp(5500, 700, u) * rnd(.5, 1.8); // a quick dip and straight back up = double flash
  fl.t = setTimeout(flash, ms + hold);
}

function mood(l, sev = 0) {
  ['m1', 'm2', 'm3'].forEach(c => B.classList.toggle(c, c === 'm' + l));
  fl.u = Math.min(1, sev / .8);
  if (l === fl.lvl) return;
  const was = fl.lvl;
  fl.lvl = l;
  clearTimeout(fl.t);
  if (!l || REDUCED) { // sufficient sleep, or reduced motion: no flashing, just a steady colour
    B.style.setProperty('--ft', '3000ms');
    B.classList.toggle('hot', !!l && REDUCED);
  } else if (!was) {
    B.classList.remove('hot');
    fl.t = setTimeout(flash, rnd(400, 1800));
  }
}
const R = [
  ['Time to wind down', 'Your ideal sleep window has begun. Good night, and sweet dreams.'],
  ['An hour has slipped by', 'That\'s an hour of recovery missed. Lights out soon?'],
  ['Sleep is getting scarce', 'You\'re making tomorrow harder than it needs to be.'],
  ['This is getting serious', 'Every minute awake is a minute less asleep. It\'s really time to go.'],
  ['Well, I\'ve tried', 'May whatever you\'re doing be worth more than a good night\'s sleep.']
];

function tick() {
  const now = new Date();
  if (S.ov && S.ov.k < dkey(now)) {
    S.ov = null;
    save()
  }
  const n = cur = nextWake(now),
    hu = n ? (n.w - now) / 36e5 : 99;
  greet(hu);
  if (!n || hu >= 12) {
    $('#clock').classList.add('gone');
    $('#msg').classList.remove('gone');
    if ($('#msg').dataset.s !== (n ? '1' : '0')) {
      $('#msg').dataset.s = n ? '1' : '0';
      $('#msg').textContent = n ? 'Come back when it\'s almost bedtime!' : 'Add a wake up time in Preferences.'
    }
    mood(0);
  } else {
    $('#msg').classList.add('gone');
    $('#clock').classList.remove('gone');
    const rem = Math.max(0, Math.ceil((n.w - now - S.lat * 6e4) / 6e4)),
      hh = pad(rem / 60 | 0),
      mm = pad(rem % 60),
      ideal = S.ih * 60 + S.im;
    [hh[0], hh[1], mm[0], mm[1]].forEach((c, i) => setDigit(slots[i], c));
    const sev = rem >= ideal ? 0 : (ideal - rem) / ideal;
    mood(sev === 0 ? 0 : sev < .2 ? 1 : sev < .5 ? 2 : 3, sev);
    // Bedtime reminder: once when the countdown reaches the ideal sleep time, then once every hour after that.
    // k = number of whole hours since that moment (-1 = not reached yet), worked out from the real time left, not the rounded display.
    const sig = [n.h, n.m, S.ih, S.im, S.lat].join(),
      over = ideal * 6e4 - Math.max(0, n.w - now - S.lat * 6e4),
      k = over < 0 ? -1 : Math.floor(over / 36e5);
    if (!S.rm || S.rm.k !== n.k) S.rm = { k: n.k, l: -1 }; // a new wake up day starts afresh
    else if (lastSig !== null && lastSig !== sig) { // wake time or sleep settings were edited: re-baseline, don't fire
      S.rm.l = k;
      save()
    }
    lastSig = sig;
    if (k > S.rm.l) {
      S.rm.l = k;
      save();
      const u = Math.min(k, 4);
      $('#ot').textContent = R[u][0];
      $('#op').textContent = R[u][1];
      $('#oq').textContent = hh + ':' + mm + ' of sleep left';
      $('#ov').style.setProperty('--u', u / 4);
      $('#ov').classList.add('show')
    }
  }
  if (B.classList.contains('pm')) syncUp();
}
$('#ob').onclick = () => $('#ov').classList.remove('show');
/* ---------- Preferences ---------- */
const HOURS = [...Array(24).keys()],
  MINS = [...Array(12).keys()].map(i => i * 5),
  MENU_MAX = 480, // tallest a dropdown menu may grow (px)
  PITCH = 66, // pill height (58) + gap (8): pills sit on this grid and glide between slots
  REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches,
  CH = '<svg class="ch" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const el = (t, c) => {
  const e = document.createElement(t);
  e.className = c || '';
  return e
};
let menu = null, mD = null, mPill = null, mI = -1, // open dropdown menu, its dropdown, owning pill, highlighted index
  stickyP = null, // touch: the pill that stays open until you tap elsewhere
  lastEdited = null, settleT, syncT;

function label(days) {
  const d = [...days].sort((a, b) => a - b),
    k = d.join();
  if (k === '0,1,2,3,4') return 'Weekdays';
  if (k === '5,6') return 'Weekend';
  if (d.length === 7) return 'Every day';
  const o = [];
  let i = 0;
  while (i < d.length) {
    let j = i;
    while (j + 1 < d.length && d[j + 1] === d[j] + 1) j++;
    if (j - i >= 2) o.push(DN[d[i]] + ' to ' + DN[d[j]]);
    else
      for (let x = i; x <= j; x++) o.push(DN[d[x]]);
    i = j + 1
  }
  return o.join(', ');
}

// Merges pills with equal times and sorts them. The pill that was just edited folds into the other one,
// and objects keep their identity so each pill element can animate to its new place (or away).
function norm(pref) {
  const m = new Map();
  S.times.forEach(t => {
    const k = t.h * 60 + t.m;
    m.set(k, (m.get(k) || []).concat(t))
  });
  const out = [];
  m.forEach(g => {
    const s = g.find(t => t !== pref) || g[0];
    s.days = [...new Set(g.flatMap(t => t.days))].sort((a, b) => a - b);
    out.push(s)
  });
  S.times = out.filter(t => t.days.length).sort((a, b) => a.h * 60 + a.m - (b.h * 60 + b.m));
}
const used = () => new Set(S.times.flatMap(t => t.days));
const addState = () => {
  $('#add').disabled = used().size >= 7
};

function upLabel(w) {
  const n = new Date(),
    d = Math.round((new Date(w.getFullYear(), w.getMonth(), w.getDate()) - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5);
  return (d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : w.toLocaleDateString('en-ZA', {
    weekday: 'long',
    day: 'numeric',
    month: 'short'
  })) + (S.ov && S.ov.k === cur.k ? ' (edited)' : '');
}

// Cross-fades a label when its text changes
function swapText(e, txt) {
  e._t = txt;
  if (e._a || e.textContent === txt) return;
  if (REDUCED || !e.textContent) {
    e.textContent = txt;
    return
  }
  const out = e.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-3px)' }], { duration: 140, easing: 'ease-in', fill: 'forwards' });
  e._a = out;
  out.onfinish = () => {
    e.textContent = e._t;
    const inn = e.animate([{ opacity: 0, transform: 'translateY(3px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
    e._a = inn;
    inn.onfinish = () => {
      e._a = null;
      if (e.textContent !== e._t) swapText(e, e._t)
    };
    out.cancel();
  };
}

/* ---------- Custom dropdown ---------- */
function dd(opts, val, cb, name) {
  const b = el('button', 'dd'),
    v = el('span', 'v');
  b.type = 'button';
  b.setAttribute('aria-haspopup', 'listbox');
  b.setAttribute('aria-expanded', 'false');
  b.append(v);
  b.insertAdjacentHTML('beforeend', CH);
  const d = {
    el: b, opts, val, cb,
    set(x) {
      d.val = x;
      v.textContent = pad(x);
      if (name) b.setAttribute('aria-label', name + ': ' + pad(x))
    }
  };
  d.set(val);
  b.onclick = () => (menu && mD === d) ? closeMenu() : openMenu(d);
  b.addEventListener('keydown', e => {
    if (!menu && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      openMenu(d)
    }
  });
  b.addEventListener('keyup', e => { // stops Space from re-opening the menu it just picked from
    if (e.key === ' ' && d.ks) {
      e.preventDefault();
      d.ks = false
    }
  });
  return d;
}

function hl(i) {
  mI = Math.max(0, Math.min(mD.opts.length - 1, i));
  [...menu.children].forEach((c, j) => c.classList.toggle('hl', j === mI));
  const c = menu.children[mI];
  if (c.offsetTop < menu.scrollTop) menu.scrollTop = c.offsetTop - 6;
  else if (c.offsetTop + c.offsetHeight > menu.scrollTop + menu.clientHeight) menu.scrollTop = c.offsetTop + c.offsetHeight - menu.clientHeight + 6;
}

function openMenu(d) {
  closeMenu(true);
  const m = el('div', 'menu');
  m.setAttribute('role', 'listbox');
  d.opts.forEach((o, i) => {
    const c = el('div', 'mi' + (o === d.val ? ' sel' : ''));
    c.setAttribute('role', 'option');
    c.setAttribute('aria-selected', o === d.val);
    c.dataset.i = i;
    c.textContent = pad(o);
    m.append(c)
  });
  document.body.append(m);
  const r = d.el.getBoundingClientRect();
  m.style.minWidth = Math.max(r.width, 76) + 'px';
  // As tall as the list needs, limited by MENU_MAX and by the room above or below the button (never shorter than the old 232px)
  m.style.maxHeight = 'none';
  const room = Math.max(innerHeight - r.bottom - 16, r.top - 16);
  m.style.maxHeight = Math.max(232, Math.min(m.offsetHeight, MENU_MAX, room)) + 'px';
  const w = m.offsetWidth, h = m.offsetHeight;
  let top = r.bottom + 6, up = false;
  if (top + h > innerHeight - 10 && r.top - 6 - h > 10) {
    top = r.top - 6 - h;
    up = true
  }
  m.style.top = Math.max(10, Math.min(top, innerHeight - h - 10)) + 'px';
  m.style.left = Math.max(10, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 10)) + 'px';
  m.classList.toggle('up', up);
  menu = m; mD = d; mPill = d.el.closest('.pill');
  d.el.setAttribute('aria-expanded', 'true');
  hl(Math.max(0, d.opts.indexOf(d.val)));
  const c = m.children[mI];
  m.scrollTop = c.offsetTop - (m.clientHeight - c.offsetHeight) / 2; // selected value starts centred
  requestAnimationFrame(() => m.classList.add('show'));
  m.addEventListener('mousedown', e => e.preventDefault()); // keep focus on the button
  m.addEventListener('click', e => {
    const c = e.target.closest('.mi');
    if (c) pick(+c.dataset.i)
  });
  m.addEventListener('pointermove', e => {
    const c = e.target.closest('.mi');
    if (c && +c.dataset.i !== mI) hl(+c.dataset.i)
  });
}

function closeMenu(instant) {
  if (!menu) return;
  const m = menu;
  mD.el.setAttribute('aria-expanded', 'false');
  menu = mD = mPill = null;
  m.classList.remove('show');
  if (instant) m.remove();
  else {
    setTimeout(() => m.remove(), 260);
    afterMenu()
  }
}

function pick(i) {
  const d = mD, v = d.opts[i];
  closeMenu();
  if (v !== d.val) {
    d.set(v);
    d.cb(v)
  }
}
addEventListener('keydown', e => {
  if (!menu) return;
  const go = {
    ArrowDown: () => hl(mI + 1), ArrowUp: () => hl(mI - 1), Home: () => hl(0), End: () => hl(1e3),
    Enter: () => pick(mI), ' ': () => { mD.ks = true; pick(mI) }, Escape: () => closeMenu()
  }[e.key];
  if (go) {
    e.preventDefault();
    e.stopImmediatePropagation();
    go()
  } else if (e.key === 'Tab') closeMenu();
}, true);
addEventListener('pointerdown', e => {
  if (menu && !menu.contains(e.target) && !mD.el.contains(e.target)) closeMenu();
  if (stickyP && !stickyP.contains(e.target) && !(menu && menu.contains(e.target))) {
    stickyP = null;
    clearActive();
    scheduleSettle()
  }
}, true);
addEventListener('resize', () => closeMenu());
$('.panel').addEventListener('scroll', () => closeMenu());

/* ---------- Which pill is open ---------- */
// Exactly one pill shows its edit controls: the one under the pointer (or, while one of its menus is open, that one).
const pills = new Map();
const refreshAll = () => pills.forEach(P => P.refresh());
const anyActive = () => !!(menu || stickyP || document.querySelector('.pill.editing,.pill.kb'));

function activate(p) {
  clearTimeout(settleT);
  document.querySelectorAll('.pill.editing,.pill.kb').forEach(o => {
    if (o !== p) o.classList.remove('editing', 'kb')
  });
  p.classList.add('editing');
  refreshAll();
}

function clearActive() {
  document.querySelectorAll('.pill.editing').forEach(o => o.classList.remove('editing'));
  refreshAll();
}

function afterMenu() { // the menu closed: hand the open state to whatever pill is under the pointer now
  if (stickyP) return;
  const h = [...document.querySelectorAll('.panel .pill')].find(p => p.matches(':hover'));
  if (h) activate(h);
  else {
    clearActive();
    scheduleSettle()
  }
}

// Merging, sorting and removal wait until the pointer has left the pills, so nothing slides out from under the cursor mid-edit.
function finalize() {
  norm(lastEdited);
  lastEdited = null;
  save();
  sync();
  tick();
}

function scheduleSettle() {
  clearTimeout(settleT);
  settleT = setTimeout(() => {
    if (!anyActive()) finalize()
  }, 380)
}

/* ---------- Pills ---------- */
function mkPill(t, up) {
  const p = el('div', 'pill' + (up ? ' up' : '')),
    L = el('div', 'l'),
    R = el('div', 'r'),
    dl = el('div', 'dl'),
    dls = el('span', 'dls'),
    cn = el('span', 'cn');
  cn.textContent = ':';
  const changed = () => {
    if (up) {
      const sc = cur.sched;
      S.ov = (t.h === sc.h && t.m === sc.m) ? null : { k: cur.k, h: t.h, m: t.m }
    } else lastEdited = t;
    save();
    tick();
    if (!up) refreshAll();
  };
  const hh = dd(HOURS, t.h, v => { t.h = v; changed() }, 'Hour'),
    mm = dd(MINS, t.m, v => { t.m = v; changed() }, 'Minute');
  L.append(hh.el, cn, mm.el);
  dl.append(dls);
  R.append(dl);
  const P = { el: p, t, hh, mm, dls, refresh() { } };
  if (!up) {
    dls.textContent = label(t.days);
    const dots = el('span', 'dots'), bs = [];
    'MTWTFSS'.split('').forEach((c, i) => {
      const b = el('button');
      b.type = 'button';
      b.textContent = c;
      b.title = DN[i];
      b.setAttribute('aria-label', DN[i]);
      b.onclick = () => {
        if (t.days.includes(i)) t.days = t.days.filter(x => x !== i);
        else {
          S.times.forEach(o => {
            if (o !== t) o.days = o.days.filter(x => x !== i)
          });
          t.days.push(i)
        } // one time per day: this pill takes the day over
        lastEdited = t;
        const idx = S.times.indexOf(t);
        // a pill that has just lost its last day fades out now; those below this one also collapse now,
        // those above wait for the pointer to leave (collapsing them would shift this pill under the cursor)
        S.times = S.times.filter((o, j) => o.days.length || j <= idx);
        save();
        tick();
        sync();
      };
      bs.push(b);
      dots.append(b);
    });
    R.append(dots);
    P.refresh = () => {
      bs.forEach((b, i) => {
        const on = t.days.includes(i);
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on)
      });
      swapText(dls, label(t.days) || 'No days selected');
      p.classList.toggle('void', !t.days.length && !p.classList.contains('editing') && !p.classList.contains('kb'));
    };
  }
  p.append(L, R);
  // mouse / pen: open on enter, close on leave, instantly
  p.addEventListener('pointerenter', e => {
    if (e.pointerType !== 'touch' && !menu) activate(p)
  });
  p.addEventListener('pointerleave', e => {
    if (e.pointerType === 'touch' || mPill === p || stickyP === p) return;
    p.classList.remove('editing');
    refreshAll();
    if (!anyActive()) scheduleSettle();
  });
  // touch: the first tap opens the pill and stays open until you tap elsewhere
  p.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    if (!p.classList.contains('editing')) {
      p._sw = true;
      setTimeout(() => p._sw = false, 600)
    }
    stickyP = p;
    activate(p);
  });
  p.addEventListener('click', e => {
    if (p._sw) {
      p._sw = false;
      e.stopPropagation();
      e.preventDefault()
    }
  }, true);
  // keyboard: focus opens the pill
  p.addEventListener('focusin', e => {
    if (e.target.matches(':focus-visible')) {
      clearTimeout(settleT);
      p.classList.add('kb');
      refreshAll()
    }
  });
  p.addEventListener('focusout', e => {
    if (!p.contains(e.relatedTarget)) {
      p.classList.remove('kb');
      refreshAll();
      if (!anyActive()) scheduleSettle()
    }
  });
  return P;
}

const upBox = $('#up'), sch = $('#sch'), upT = { h: 0, m: 0 },
  noneUp = el('p', 'none'), noneSch = el('p', 'none');
noneUp.textContent = 'Nothing scheduled.';
noneSch.textContent = 'No scheduled times yet.';
upBox.append(noneUp);
sch.append(noneSch);
const upP = mkPill(upT, 1);
upP.el.classList.add('void');
upBox.append(upP.el);

// Brings the scheduled pills in line with S.times: new ones fade in, removed ones fade out, the rest glide to their slot.
function sync() {
  for (const [t, P] of pills)
    if (!S.times.includes(t)) {
      pills.delete(t);
      P.el.classList.remove('editing', 'kb');
      P.el.classList.add('leave');
      P.el.inert = true;
      setTimeout(() => P.el.remove(), 650);
    }
  S.times.forEach((t, i) => {
    let P = pills.get(t);
    if (!P) {
      P = mkPill(t);
      pills.set(t, P);
      P.el.style.setProperty('--y', i * PITCH + 'px');
      P.el.classList.add('enter');
      sch.append(P.el);
      void P.el.offsetWidth;
      P.el.classList.remove('enter');
    }
    P.el.style.setProperty('--y', i * PITCH + 'px');
  });
  refreshAll();
  sch.style.height = Math.max(S.times.length, 1) * PITCH - 8 + 'px';
  noneSch.classList.toggle('show', !S.times.length);
  addState();
}

// The "Upcoming" pill follows the next wake-up time in place
function syncUp() {
  if (!cur) {
    upP.el.classList.add('void');
    noneUp.classList.add('show');
    return
  }
  upP.el.classList.remove('void');
  noneUp.classList.remove('show');
  upT.h = cur.h;
  upT.m = cur.m;
  upP.hh.set(cur.h);
  upP.mm.set(cur.m);
  swapText(upP.dls, upLabel(cur.w));
}
sync();
$('#add').onclick = () => {
  const d = [0, 1, 2, 3, 4, 5, 6].find(x => !used().has(x));
  if (d == null) return;
  let m = 420;
  while (S.times.some(t => t.h * 60 + t.m === m)) m += 5;
  S.times.push({
    h: m / 60 | 0,
    m: m % 60,
    days: [d]
  });
  finalize();
};

function openPrefs() {
  clearTimeout(syncT);
  $('#nick').value = S.name || S.def;
  sync();
  syncUp();
  $('#modal').classList.add('show');
  B.classList.add('pm')
}

function closePrefs() {
  closeMenu(true);
  stickyP = null;
  $('#modal').classList.remove('show');
  B.classList.remove('pm');
  clearTimeout(settleT);
  clearActive();
  document.querySelectorAll('.pill.kb').forEach(p => p.classList.remove('kb'));
  norm(lastEdited);
  lastEdited = null;
  save();
  tick();
  clearTimeout(syncT);
  syncT = setTimeout(sync, 650); // rearrange the pills once the panel has faded out
  poke()
}
$('#pb').onclick = openPrefs;
$('#close').onclick = closePrefs;
$('#modal').addEventListener('pointerdown', e => {
  if (e.target.id === 'modal') closePrefs()
});
addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('#modal').classList.contains('show')) closePrefs()
});
$('#nick').oninput = e => {
  S.name = e.target.value.trim();
  save();
  tick()
};
$('#nick').onblur = e => {
  if (!e.target.value.trim()) e.target.value = S.def
};
const mount = (id, arr, val, cb, name) => {
  const d = dd(arr, val, v => {
    cb(v);
    save();
    tick()
  }, name);
  $(id).replaceWith(d.el)
};
mount('#ih', [4, 5, 6, 7, 8, 9, 10, 11, 12], S.ih, v => S.ih = v, 'Ideal sleep hours');
mount('#im', MINS, S.im, v => S.im = v, 'Ideal sleep minutes');
mount('#lat', [5, 10, 15, 20, 25, 30, 40, 50, 60, 90, 120], S.lat, v => S.lat = v, 'Sleep latency in minutes');
/* ---------- Idle UI ---------- */
let it, blinkA = null;
const COLON = $('.col');

// The colon rests at half opacity and only breathes while the pointer is idle; when it wakes it eases back to rest.
function blink(on) {
  if (REDUCED) return;
  if (on && !blinkA) blinkA = COLON.animate([{ opacity: .5 }, { opacity: .15, offset: .5 }, { opacity: .5 }], { duration: 5000, iterations: Infinity, easing: 'ease-in-out' });
  else if (!on && blinkA) {
    const o = getComputedStyle(COLON).opacity;
    blinkA.cancel();
    blinkA = null;
    COLON.animate([{ opacity: o }, { opacity: .5 }], { duration: 500, easing: 'ease-out' })
  }
}

let curT;
const idle = on => {
  B.classList.toggle('idle', on);
  blink(on);
  clearTimeout(curT);
  if (on) curT = setTimeout(() => B.classList.add('nocur'), 500);
  else B.classList.remove('nocur')
};

function poke() {
  idle(false);
  clearTimeout(it);
  it = setTimeout(() => idle(true), 3500)
}
/* ---------- Sky ---------- */
const cv = $('#sky'),
  g = cv.getContext('2d');
let W, H, stars = [],
  mx = .5,
  my = .5,
  sx = .5,
  sy = .5;
function size() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth;
  H = innerHeight;
  cv.width = W * dpr;
  cv.height = H * dpr;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  stars = [];
  const n = Math.round(W * H / 5200);
  for (let i = 0; i < n; i++) stars.push({
    x: rnd(0, W),
    y: rnd(0, H),
    r: Math.random() ** 3 * 1.1 + .35,
    a: rnd(.35, .95),
    s1: rnd(.5, 1.7),
    s2: rnd(.13, .47),
    p1: rnd(0, 9),
    p2: rnd(0, 9),
    z: rnd(.2, 1),
    c: ['235,240,255', '200,215,255', '255,240,220'][Math.random() * 3 | 0],
    g: Math.random() < .07
  });
}

function frame(ts) {
  const t = ts / 1000;
  sx += (mx - sx) * .05;
  sy += (my - sy) * .05;
  let q = g.createLinearGradient(0, 0, 0, H);
  q.addColorStop(0, '#03040c');
  q.addColorStop(1, '#0a0d27');
  g.fillStyle = q;
  g.fillRect(0, 0, W, H);
  q = g.createRadialGradient(W * .55, H * .55, 0, W * .55, H * .55, W * .6);
  q.addColorStop(0, 'rgba(80,70,170,.12)');
  q.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = q;
  g.fillRect(0, 0, W, H);
  for (const s of stars) {
    // two incommensurate sines keep the twinkle irregular rather than mechanical
    const k = .5 + .5 * (.62 * Math.sin(t * s.s1 + s.p1) + .38 * Math.sin(t * s.s2 * 2.3 + s.p2)),
      b = s.a * (.25 + .75 * k),
      x = s.x - (sx - .5) * s.z * 14,
      y = s.y - (sy - .5) * s.z * 9;
    if (s.g) {
      const q = g.createRadialGradient(x, y, 0, x, y, s.r * 7);
      q.addColorStop(0, `rgba(${s.c},${b * .4})`);
      q.addColorStop(1, `rgba(${s.c},0)`);
      g.fillStyle = q;
      g.fillRect(x - s.r * 7, y - s.r * 7, s.r * 14, s.r * 14)
    }
    g.fillStyle = `rgba(${s.c},${b})`;
    g.beginPath();
    g.arc(x, y, s.r * (.8 + .3 * k), 0, 7);
    g.fill();
  }
  requestAnimationFrame(frame);
}
addEventListener('pointermove', e => {
  mx = e.clientX / W;
  my = e.clientY / H;
  poke()
});
addEventListener('pointerdown', poke);
addEventListener('resize', size);
addEventListener('dblclick', e => {
  if (B.classList.contains('pm') || $('#ov').classList.contains('show')) return; // Preferences or the wake-up overlay is open
  if (e.target.closest('button, input, .tip')) return; // only the bare main screen
  const d = document;
  if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  else {
    const el = d.documentElement;
    (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el)?.catch?.(() => {});
  }
});
document.addEventListener('visibilitychange', tick);
size();
tick();
poke();
setInterval(tick, 1000);
requestAnimationFrame(frame);