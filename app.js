(function () {
  'use strict';
  let T = null, allItems = []; // the trip, once unlocked
  const $ = id => document.getElementById(id);
  const MIN = 60000, DAY = 86400000, IST = 5.5 * 3600000; // India has one fixed offset, no clock changes

  /* ---------- Time, always in India ---------- */
  const at = (date, time) => Date.parse(date + 'T' + time + ':00+05:30');
  const testTime = (() => {
    const v = new URLSearchParams(location.search).get('now');
    const ms = v && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v) ? Date.parse(v + ':00+05:30') : NaN;
    return isNaN(ms) ? null : ms;
  })();
  const shift = testTime === null ? 0 : testTime - Date.now();
  const clock = () => Date.now() + shift;
  const istDate = ms => new Date(ms + IST).toISOString().slice(0, 10);
  const istClock = ms => new Date(ms + IST).toISOString().slice(11, 16);
  const stopMs = (day, stop) => at(day.date, stop.at);

  // The trip day at this moment. A day can run past midnight (its "until").
  function dayAt(now) {
    return T.days.find(d => d.until && now >= at(d.date, '00:00') && now < Date.parse(d.until + ':00+05:30'))
      || T.days.find(d => d.date === istDate(now)) || null;
  }

  function countdown(ms) {
    const m = Math.max(0, Math.ceil(ms / MIN)), h = Math.floor(m / 60), r = m % 60;
    if (!m) return 'now';
    return 'in ' + [h ? h + ' h' : '', r ? r + ' min' : ''].filter(Boolean).join(' ');
  }

  /* ---------- Saved on this phone ---------- */
  const KEY = 'vizag-trip:saved';
  const blank = () => ({ done: {}, skipped: {}, ticks: {}, notes: '', hintOff: false });
  let saved = load();
  function load() {
    const s = blank();
    try {
      const v = JSON.parse(localStorage.getItem(KEY)) || {};
      ['done', 'skipped', 'ticks'].forEach(k => { if (v[k] && typeof v[k] === 'object') s[k] = v[k]; });
      if (typeof v.notes === 'string') s.notes = v.notes;
      s.hintOff = v.hintOff === true;
    } catch (e) { /* storage blocked or damaged: start blank */ }
    return s;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(saved)); return true; }
    catch (e) { toast('This could not be saved on your phone.'); return false; }
  }
  const isTicked = i => i.id in saved.ticks ? !!saved.ticks[i.id] : i.ticked;

  /* ---------- Building blocks ---------- */
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = s => esc(s).replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a class="txt" href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  const mapUrl = dest => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(dest);
  const tel = n => 'tel:' + n.replace(/\s/g, '');
  const phoneFor = place => place === 'hotel' ? T.hotel.phone : T.eat.items.find(r => r.place === place).phone;
  const svg = (body, cls) => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  const icon = name => svg(T.icons[name] || '', 'line');
  const chip = name => `<span class="ico" aria-hidden="true">${icon(name)}</span>`;
  const WAVE = 'M0 12c30 0 30-9 60-9s30 9 60 9 30-9 60-9 30 9 60 9 30-9 60-9 30 9 60 9 30-9 60-9 30 9 60 9v40H0z';
  const waves = '<svg class="sea" viewBox="0 0 480 52" preserveAspectRatio="none"><path d="' + WAVE + '"/></svg>';
  // Decoration only: a big faint picture and two drifting waves.
  const art = (name, sun) => `<span class="art" aria-hidden="true">${sun ? '<i class="sun"></i>' : ''}${name ? icon(name) : ''}${waves}${waves}</span>`;
  const GO = svg('<path d="M20 4 4 11l7 2 2 7z"/>', 'mini-ico'), RING = svg('<path d="M6 3h3l2 5-2.500 1.500a11 11 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3z"/>', 'mini-ico');
  const navBtn = place => `<a class="btn fill" href="${esc(mapUrl(T.places[place].dest))}" target="_blank" rel="noopener noreferrer"><span>${GO}Navigate</span><small>${esc(T.places[place].label)}</small></a>`;
  const callBtn = (number, label) => `<a class="btn" href="${tel(number)}"><span>${RING}Call</span><small>${esc(label)}</small></a>`;
  function buttons(stop) {
    const b = stop.go.map(navBtn).concat(stop.call.map(p => callBtn(phoneFor(p), T.places[p].label)));
    return b.length ? `<div class="go">${b.join('')}</div>` : '';
  }
  const words = s => `<p class="what">${md(s.title)}</p>${s.note ? `<p class="note">${md(s.note)}</p>` : ''}`;
  const warning = d => d.warning ? `<p class="warn">⚠️ ${md(d.warning)}</p>` : '';
  const checkRow = i => `<li class="check${isTicked(i) ? ' ticked' : ''}" data-act="tick" data-id="${i.id}"><button role="checkbox" aria-checked="${isTicked(i)}" aria-labelledby="t-${i.id}" data-key="${i.id}"><i>${isTicked(i) ? '✓' : ''}</i></button><span id="t-${i.id}">${md(i.text)}</span></li>`;

  // Redraw only when something changed, and keep the keyboard focus where it was.
  const drawn = {};
  function draw(id, html) {
    if (drawn[id] === html) return;
    const el = $(id), key = el.contains(document.activeElement) && document.activeElement.dataset.key;
    drawn[id] = html;
    el.innerHTML = html;
    if (key) { const again = el.querySelector(`[data-key="${key}"]`); if (again) again.focus({ preventScroll: true }); }
  }

  /* ---------- Today ---------- */
  const tickedHere = new Set(); // keeps a just-ticked item on screen, in case of a slip
  function celebrate(d) {
    const c = d.celebrate;
    return `<h2>${esc(c.title)}</h2><p>${md(c.intro)}</p>` + c.options.map(o => `<article class="card ticket">
      <h3>${md(o.name)}</h3><p>${esc(o.where)}</p><p>${esc(o.goodFor)}</p>
      <i class="perf" aria-hidden="true"></i>
      <p class="pair"><strong>${esc(o.time)}</strong><span>tickets from <b class="price">${esc(o.price)}</b></span></p>
      <div class="go">${navBtn(o.place)}</div></article>`).join('') + `<p>${md(c.note)}</p>`;
  }
  function smallStop(d, s, now) {
    const past = stopMs(d, s) <= now, tag = saved.skipped[s.id] ? 'Skipped' : saved.done[s.id] ? '✓ Done' : '';
    return `<article class="stop${past ? ' past' : ''}${saved.skipped[s.id] ? ' skipped' : ''}"><div class="head">${chip(s.icon)}<span class="time">${esc(s.time)}</span>${tag ? `<span class="tag">${tag}</span>` : ''}</div>${words(s)}${past || saved.skipped[s.id] ? '' : buttons(s)}</article>`;
  }
  function preview(d) {
    return `<article class="card next"><div class="banner day-${d.id}">${art(d.icon)}<div class="head"><span class="pill">Next day</span><strong>${esc(d.name)}</strong></div>
      <p>First departure</p><p class="time">${esc(d.firstDeparture)}</p>
      <p class="what">${esc(d.title)}</p></div><p>${md(d.intro)}</p>${warning(d)}
      <dl class="mini">${d.stops.filter(s => !saved.skipped[s.id]).map(s => `<dt>${esc(s.time)}</dt><dd>${md(s.title)}</dd>`).join('')}</dl></article>`;
  }
  function today(now) {
    if (now < at(T.start, '00:00')) {
      const n = Math.round((at(T.start, '00:00') - at(istDate(now), '00:00')) / DAY);
      const left = T.lists[0].items.filter(i => !isTicked(i) || tickedHere.has(i.id));
      return ['Before the trip', `<article class="card hero">${art('', true)}<p class="big">${n} ${n === 1 ? 'day' : 'days'}</p><p class="what">${esc(T.startText)}</p></article>
        <h2>${esc(T.beforeTitle)}</h2>` + (left.length ? `<ul class="checks">${left.map(checkRow).join('')}</ul>` : '<p>Everything on this list is ticked.</p>')];
    }
    const d = dayAt(now);
    if (!d) return ['Trip finished', `<article class="card hero">${art('')}<p class="big">Trip finished</p><p>The full plan is still here.</p><div class="go"><button class="btn fill" data-act="tab" data-tab="plan">See the full plan</button></div></article>`];

    const live = d.stops.filter(s => !saved.skipped[s.id]);
    const cur = live.filter(s => stopMs(d, s) <= now).pop();
    const next = live.find(s => stopMs(d, s) > now);
    const after = T.days[T.days.indexOf(d) + 1];
    let h = warning(d);
    if (!cur && d.firstDeparture !== d.stops[0].time) h += `<p><strong>First departure: ${esc(d.firstDeparture)}</strong></p>`;
    if (cur) h += `<article class="card now">${art(cur.icon)}<div class="head"><span class="pill n">Now</span><span class="time">${esc(cur.time)}</span>${saved.done[cur.id] ? '<span class="tag">✓ Done</span>' : ''}</div>${words(cur)}${buttons(cur)}</article>`;
    if (next) h += `<article class="card next"><div class="head"><span class="pill">Next</span><span class="time">${esc(next.time)}</span>${next.noClock ? '' : `<span class="count">${countdown(stopMs(d, next) - now)}</span>`}</div><p class="what">${md(next.title)}</p>${buttons(next)}${next.note ? `<p class="note">${md(next.note)}</p>` : ''}</article>`;
    else if (after) h += preview(after);
    if (d.note) h += `<p>${md(d.note)}</p>`;
    const rest = d.stops.filter(s => s !== cur && s !== next);
    const later = rest.filter(s => stopMs(d, s) > now), past = rest.filter(s => stopMs(d, s) <= now);
    if (later.length) h += '<h2>Later today</h2>' + later.map(s => smallStop(d, s, now)).join('');
    if (d.celebrate) h += celebrate(d);
    if (past.length) h += '<h2>Earlier today</h2>' + past.map(s => smallStop(d, s, now)).join('');
    return [d.name, h];
  }

  /* ---------- Plan ---------- */
  let planDay = null;
  function plan(now) {
    const live = dayAt(now), d = T.days.find(x => x.id === planDay) || live || T.days[0];
    const cur = live === d ? d.stops.filter(s => !saved.skipped[s.id] && stopMs(d, s) <= now).pop() : null;
    return `<div class="days" role="group" aria-label="Choose a day">${T.days.map(x => { const [w, n] = x.name.split(' '); return `<button data-act="day" data-day="${x.id}" data-key="day-${x.id}" aria-label="${esc(x.name)}" aria-pressed="${x === d}" class="day-${x.id}${x === live ? ' istoday' : ''}">${w}<br>${n}</button>`; }).join('')}</div>
      <div class="banner day-${d.id}">${art(d.icon)}<h2><small>${esc(d.name)}:</small> ${esc(d.title)}</h2>
      <dl class="glance"><dt>Morning</dt><dd>${esc(d.glance.morning)}</dd><dt>Afternoon</dt><dd>${esc(d.glance.afternoon)}</dd><dt>Evening</dt><dd>${esc(d.glance.evening)}</dd></dl></div>
      <p>${md(d.intro)}</p>${warning(d)}${d.note ? `<p>${md(d.note)}</p>` : ''}
      ${d.stops.map(s => {
        const done = !!saved.done[s.id], skip = !!saved.skipped[s.id];
        return `<article class="stop${skip ? ' skipped' : ''}${s === cur ? ' current' : ''}"><div class="head">${chip(s.icon)}<span class="time">${esc(s.time)}</span>${s === cur ? '<span class="tag n">Now</span>' : ''}</div>${words(s)}${buttons(s)}
          <div class="go"><button class="btn${done ? ' on' : ''}" data-act="done" data-id="${s.id}" data-key="done-${s.id}" aria-pressed="${done}">${done ? '✓ Done' : 'Mark done'}</button><button class="btn${skip ? ' on' : ''}" data-act="skip" data-id="${s.id}" data-key="skip-${s.id}" aria-pressed="${skip}">${skip ? 'Skipped' : 'Skip'}</button></div></article>`;
      }).join('')}${d.celebrate ? celebrate(d) : ''}`;
  }

  /* ---------- Eat ---------- */
  let area = 'All';
  function eat(now) {
    const t = istClock(now);
    return `<p>${md(T.eat.tip)}</p>
      <div class="filter" role="group" aria-label="Filter by area">${['All', ...new Set(T.eat.items.map(r => r.filter))].map(a => `<button data-act="area" data-area="${a}" data-key="area-${a}" aria-pressed="${a === area}">${a}</button>`).join('')}</div>
      ${T.eat.items.filter(r => area === 'All' || r.filter === area).map(r => {
        const open = r.open.some(([a, b]) => t >= a && t < b);
        return `<article class="card"><div class="head eat">${chip(r.icon)}<h3>${esc(r.name)}</h3><span class="status ${open ? 'open' : 'closed'}">${open ? 'Open now' : 'Closed'}</span></div>
          <p class="muted">${esc(r.area)}</p><p>${esc(r.goFor)}</p><p><strong>${esc(r.hours)}</strong></p>
          <div class="go">${navBtn(r.place)}${callBtn(r.phone, r.phone)}</div></article>`;
      }).join('')}<p>${md(T.eat.note)}</p>`;
  }

  /* ---------- Lists ---------- */
  function drawLists() {
    draw('lists', T.lists.map(l => `<h2>${esc(l.title)}</h2><ul class="checks">${l.items.map(checkRow).join('')}</ul>`).join('')
      + '<h2><label for="notes">My notes</label></h2><p class="muted">Saved on this phone only.</p><textarea id="notes" data-key="notes" placeholder="Party booking details, reminders"></textarea>');
    if ($('notes').value !== saved.notes) $('notes').value = saved.notes;
  }

  /* ---------- Info ---------- */
  let restoring = false;
  function info() {
    const I = T.info;
    return `<article class="card"><h3>${esc(T.hotel.name)}</h3><p>${esc(T.hotel.phone)}</p><div class="go">${navBtn('hotel')}${callBtn(T.hotel.phone, 'Hotel')}</div></article>
      <article class="card sos"><h3>Emergency</h3><div class="go"><a class="btn fill" href="tel:${T.emergency}">Call ${T.emergency}</a></div></article>
      <h2>Ticket prices</h2><p>${md(I.ticketsIntro)}</p>
      <div class="card rows">${I.tickets.map(t => `<div><p class="pair"><span>${esc(t.name)}</span><b>${esc(t.price)}</b></p><p class="muted">${md(t.note)}</p></div>`).join('')}</div>
      <h2>Drive times</h2><p>${md(I.drivesIntro)}</p>
      <div class="card rows">${I.drives.map(t => `<div class="pair"><span>${esc(t.place)}</span><b>${esc(t.time)}</b></div>`).join('')}</div>
      <h2>Driving tips</h2><div class="card"><ul class="bul">${I.drivingTips.map(t => `<li>${md(t)}</li>`).join('')}</ul></div>
      <h2>If plans change</h2><div class="card rows">${I.changes.map(c => `<div><p class="what">${esc(c.when)}</p><p>${md(c.do)}</p></div>`).join('')}</div>
      <h2>Vanjangi</h2><p class="card"><strong>${esc(I.vanjangi.title)}</strong><span>${md(I.vanjangi.text)}</span></p>
      <h2>About this plan</h2>${I.about.map(p => `<p>${md(p)}</p>`).join('')}
      <h2>Backup</h2><p>Copies your notes and ticks as plain text. Paste it somewhere safe, such as a message to yourself.</p>
      <div class="go"><button class="btn fill" data-act="copy" data-key="copy">Copy my notes and ticks</button><button class="btn" data-act="restore-open" data-key="restore" aria-expanded="${restoring}">Restore</button></div>
      <div id="backup" ${restoring ? '' : 'hidden'}><p><label for="backup-text">Paste your saved text here. It replaces the notes and ticks now on this phone.</label></p><textarea id="backup-text"></textarea><div class="go"><button class="btn fill" data-act="restore">Replace my notes and ticks</button></div></div>
      <p class="muted">Version ${esc(T.version)}<br>${esc(T.checked)}</p>`;
  }
  const FIRST = 'Vizag Guide backup';
  function backupText() {
    const on = o => Object.keys(o).filter(k => o[k]).join(' ');
    return [FIRST, 'done: ' + on(saved.done), 'skipped: ' + on(saved.skipped),
      'ticked: ' + allItems.filter(isTicked).map(i => i.id).join(' '),
      'unticked: ' + allItems.filter(i => !isTicked(i)).map(i => i.id).join(' '), 'notes:', saved.notes].join('\n');
  }
  function readBackup(text) {
    text = text.replace(/\r\n?/g, '\n').replace(/^\s+/, '');
    const m = text.match(/^Vizag (?:Guide|Trip) backup *\ndone:(.*)\nskipped:(.*)\nticked:(.*)\nunticked:(.*)\nnotes: *(?:\n([\s\S]*))?$/);
    if (!m) return null;
    const s = Object.assign(blank(), { notes: m[5] || '', hintOff: saved.hintOff });
    const stops = new Set(T.days.flatMap(d => d.stops.map(x => x.id))), items = new Set(allItems.map(i => i.id));
    const each = (line, known, put) => line.trim().split(/\s+/).filter(i => known.has(i)).forEach(put);
    each(m[1], stops, i => { s.done[i] = true; });
    each(m[2], stops, i => { s.skipped[i] = true; });
    each(m[3], items, i => { s.ticks[i] = true; });
    each(m[4], items, i => { s.ticks[i] = false; });
    return s;
  }
  async function copyBackup() {
    const text = backupText();
    try { await navigator.clipboard.writeText(text); toast('Copied. Now paste it somewhere safe.'); }
    catch (e) {
      restoring = true; render();
      const box = $('backup-text'); box.value = text; box.focus(); box.select();
      toast('Select all the text in the box and copy it.');
    }
  }

  /* ---------- Telugu phrase cards ---------- */
  let group = 'basics', ask = 'go', query = '';
  const TE = () => T.telugu, cards = {}; // what each card on screen shows
  const pcard = (id, en, te, say, extra) => { cards[id] = { en, te, say }; return `<article class="card phrase${extra || ''}"><button data-act="big" data-id="${id}" data-key="p-${id}"><span class="en">${esc(en)}</span><span class="te" lang="te">${esc(te)}</span><span class="say">${esc(say)}</span></button><button class="hear" data-act="hear" data-id="${id}" data-key="h-${id}" aria-label="Hear it: ${esc(en)}">${icon('speak')}</button></article>`; };
  function placeCard(p) {
    const a = TE().ask.find(x => x.id === ask), join = (x, y, z) => [x, y, z].filter(Boolean).join(' ');
    return pcard('to-' + p.id, `${a.en} ${p.en.replace(/^Our hotel/, 'our hotel')}`, join(a.before, p.te, a.after), join(a.sayBefore, p.say, a.sayAfter));
  }
  // Rupees in Telugu words, 1 to 99,999: [Telugu, spelling].
  function rupees(n) {
    const t = TE(), P = t.parts, out = [], put = w => out.push(w), small = (x, joined) => {
      if (x === 1 && joined) return put(P.one);
      if (x < 20) return put([t.ones[x], t.onesSay[x]]);
      put([t.tens[Math.floor(x / 10) - 2], t.tensSay[Math.floor(x / 10) - 2]]); if (x % 10) small(x % 10, joined);
    };
    if (n === 1) put(P.rupee);
    else {
      const th = Math.floor(n / 1000), h = Math.floor(n % 1000 / 100), r = n % 100;
      if (th === 1) put(P.thousand); else if (th) { small(th, true); put(P.thousands); }
      if (h === 1) put(r ? P.hundredAnd : P.hundred); else if (h) { small(h); put(P.hundreds); }
      if (r) small(r, true);
      put(P.rupees);
    }
    put(P.give); return [0, 1].map(k => out.map(w => w[k]).join(' '));
  }
  function priceCard() {
    const n = Number($('price').value.replace(/[,\s]/g, '')), ok = Number.isInteger(n) && n > 0 && n < 100000, [te, say] = ok ? rupees(n) : [];
    $('price-card').innerHTML = ok ? pcard('price', TE().priceEnglish + n.toLocaleString('en-IN'), te, say) : $('price').value.trim() ? '<p class="muted">Enter a whole number from 1 to 99,999.</p>' : '';
  }
  function phraseList() {
    const t = TE(), q = query.trim().toLowerCase(), G = t.groups.find(g => g.id === group), hit = p => q.split(/\s+/).every(w => (p.en + ' ' + p.say).toLowerCase().includes(w));
    if (q) {
      const l = t.groups.flatMap(g => g.items).filter(hit), pl = t.places.filter(hit);
      return l.length + pl.length ? `<h2>Results</h2>${l.map(p => pcard(p.id, p.en, p.te, p.say)).join('')}${pl.map(placeCard).join('')}` : '<p>Nothing found. Try one simple word, such as “water” or “bill”.</p>';
    }
    let h = `<h2>${esc(G.name)}</h2>` + (group === 'help' ? `<div class="go sos"><a class="btn fill" href="tel:${T.emergency}">Call ${T.emergency}</a></div>` : '');
    if (group === 'taxi') h += `<div class="filter" role="group" aria-label="What to ask">${t.ask.map(a => `<button data-act="ask" data-ask="${a.id}" data-key="ask-${a.id}" aria-pressed="${a.id === ask}">${esc(a.en)}…</button>`).join('')}</div>${placeCard(t.places[0])}<details class="card"><summary data-key="more-places">All ${t.places.length} places</summary>${t.places.slice(1).map(placeCard).join('')}</details><h2>On the way</h2>`;
    h += G.items.map(p => pcard(p.id, p.en, p.te, p.say)).join('');
    if (group === 'shopping') {
      h = `<h2>${esc(G.name)}</h2><div class="card"><label for="price"><strong>${esc(t.priceLabel)}</strong></label><input id="price" inputmode="numeric" autocomplete="off" placeholder="250" data-key="price"><div id="price-card"></div></div>` + h.replace(/^<h2>.*?<\/h2>/, '')
        + `<h2>${esc(t.numbersTitle)}</h2><div class="nums">${[...t.ones.map((w, i) => [i, w, t.onesSay[i]]), ...t.tens.map((w, i) => [(i + 2) * 10, w, t.tensSay[i]]), [100, ...t.parts.hundred], [1000, ...t.parts.thousand]].map(([n, te, say]) => { cards['n' + n] = { en: n.toLocaleString('en-IN'), te, say }; return `<button class="card" data-act="big" data-id="n${n}" data-key="n${n}"><b>${n.toLocaleString('en-IN')}</b><span lang="te">${te}</span><small>${say}</small></button>`; }).join('')}</div>`;
    }
    return h;
  }
  function telugu() {
    if (!drawn.telugu) {
      draw('telugu', `<div class="find"><label for="find" class="muted">Tap a card to show it full screen, or the speaker to hear it.</label><input id="find" type="search" placeholder="Search in English" autocomplete="off" autocapitalize="none" enterkeyhint="search"></div>
        <div class="groups" role="group" aria-label="Choose a topic">${TE().groups.map(g => `<button data-act="group" data-group="${g.id}">${icon({ driving: 'car', food: 'fork', shopping: 'bag', sights: 'temple', hotel: 'bed' }[g.id] || g.id)}<span>${esc(g.name)}</span></button>`).join('')}</div><div id="phrases" class="stack"></div>`);
    }
    document.querySelectorAll('.groups button').forEach(b => b.setAttribute('aria-pressed', !query.trim() && b.dataset.group === group));
    draw('phrases', phraseList());
  }
  // The phone's own Telugu voice, so it needs no connection.
  function speak(text) {
    const s = window.speechSynthesis; if (!s) return toast('This phone cannot speak. Show the card instead.');
    const all = s.getVoices(), v = all.find(x => /^te\b/i.test(x.lang)); if (all.length && !v) return toast('This phone has no Telugu voice. Show the card instead.');
    s.cancel(); const u = new SpeechSynthesisUtterance(text.replace(':', ',')); u.lang = 'te-IN'; if (v) u.voice = v; u.rate = .85;
    u.onerror = e => { if (!/cancel|interrupt/.test(e.error)) toast('The phone could not say it. Show the card instead.'); }; s.speak(u);
  }
  if (window.speechSynthesis) speechSynthesis.getVoices(); // asks the phone to load its voices early
  function showBig(id) {
    const c = cards[id], d = $('big');
    d.innerHTML = `<p class="en">${esc(c.en)}</p><div class="box"><p id="big-text" class="te" lang="te" tabindex="-1" autofocus>${esc(c.te)}</p></div><p class="say">${esc(c.say)}</p><div class="go"><button class="btn fill" data-act="hear" data-id="${id}"><span>Hear it</span></button><button class="btn" data-act="turn" aria-pressed="false"><span>Turn round</span></button><button class="btn" data-act="close-big"><span>Close</span></button></div>`;
    d.classList.remove('turned'); if (!d.open) d.showModal(); fit();
  }
  // As large as fits, so it can be read at arm's length.
  function fit() { const t = $('big-text'), b = t && t.parentElement; if (!b) return; let n = 84; do { t.style.fontSize = n + 'px'; n -= 3; } while (n > 24 && (t.scrollHeight > b.clientHeight || t.scrollWidth > b.clientWidth)); }
  window.addEventListener('resize', fit);

  /* ---------- Screen ---------- */
  let tab = 'today';
  const TABS = ['today', 'plan', 'eat', 'lists', 'telugu', 'info'], TITLES = { plan: 'Plan', eat: 'Where to eat', lists: 'Lists', telugu: 'Say it in Telugu', info: 'Info' };
  function render() {
    const now = clock();
    let title = TITLES[tab];
    if (tab === 'today') { const [t, html] = today(now); title = t; draw('today', html); }
    if (tab === 'plan') draw('plan', plan(now));
    if (tab === 'eat') draw('eat', eat(now));
    if (tab === 'lists') drawLists();
    if (tab === 'telugu') telugu();
    if (tab === 'info') draw('info', info());
    $('title').textContent = title;
    $('offline').hidden = navigator.onLine !== false;
    if (testTime !== null) { $('testing').hidden = false; $('testing').textContent = 'Test ' + istDate(now).slice(8) + '/' + istDate(now).slice(5, 7) + ' ' + istClock(now); }
  }
  function show(name) {
    tab = name; tickedHere.clear();
    TABS.forEach(t => { $(t).hidden = t !== name; });
    document.querySelectorAll('.tabs button').forEach(b => { if (b.dataset.tab === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    render(); window.scrollTo(0, 0);
    document.querySelector('.tabs').style.setProperty('--at', TABS.indexOf(name));
    arrive(name);
  }
  // Cards glide in when a tab or day opens, never on the regular refresh.
  let arriveTimer;
  function arrive(name) {
    clearTimeout(arriveTimer);
    document.querySelectorAll('.arrive').forEach(e => e.classList.remove('arrive'));
    void $(name).offsetWidth; $(name).classList.add('arrive');
    arriveTimer = setTimeout(() => $(name).classList.remove('arrive'), 900);
  }
  let toastTimer;
  function toast(text) {
    $('toast').textContent = text; $('toast').classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 4000);
  }
  const flip = (a, b, id) => { if (saved[a][id]) delete saved[a][id]; else { saved[a][id] = true; delete saved[b][id]; } save(); render(); };

  const acts = {
    tab: d => show(d.tab),
    day: d => { planDay = d.day; render(); window.scrollTo(0, 0); arrive('plan'); },
    area: d => { area = d.area; render(); },
    group: d => { group = d.group; query = $('find').value = ''; render(); const y = $('phrases').getBoundingClientRect().top; if (y > innerHeight * .6 || y < 0) $('phrases').scrollIntoView(); },
    ask: d => { const open = !!document.querySelector('#phrases details[open]'); ask = d.ask; render(); const m = document.querySelector('#phrases details'); if (m) m.open = open; },
    big: d => showBig(d.id), hear: d => speak(cards[d.id].te), 'close-big': () => $('big').close(),
    turn: (d, el) => { el.setAttribute('aria-pressed', $('big').classList.toggle('turned')); },
    done: d => flip('done', 'skipped', d.id),
    skip: d => flip('skipped', 'done', d.id),
    tick: d => { saved.ticks[d.id] = !isTicked(allItems.find(i => i.id === d.id)); if (tab === 'today') tickedHere.add(d.id); save(); render(); },
    copy: copyBackup,
    'restore-open': () => { restoring = !restoring; render(); if (restoring) $('backup-text').focus(); },
    restore: () => {
      const s = readBackup($('backup-text').value);
      if (!s) return toast('That text is not a complete backup. Nothing was changed.');
      saved = s; if (!save()) return;
      restoring = false; render(); toast('Your notes and ticks are restored.');
    },
    'hide-hint': () => { saved.hintOff = true; save(); $('hint').hidden = true; },
    update: () => { if (waiting) { updating = true; waiting.postMessage('update-now'); } }
  };
  document.addEventListener('click', e => {
    if (e.target.closest('a')) return;
    const el = e.target.closest('[data-act]');
    if (el) acts[el.dataset.act](el.dataset, el);
  });
  document.addEventListener('input', e => { if (e.target.id === 'find') { query = e.target.value; render(); } if (e.target.id === 'price') priceCard(); if (e.target.id === 'notes') { saved.notes = e.target.value; save(); } });

  /* ---------- Staying current ---------- */
  let waiting = null, updating = false, registration = null;
  const refresh = () => { if (T && !document.hidden) render(); };
  setInterval(refresh, 10000);
  ['focus', 'pageshow', 'online', 'offline'].forEach(n => window.addEventListener(n, refresh));
  window.addEventListener('storage', e => { if (e.key === KEY) { saved = load(); refresh(); } });
  document.addEventListener('visibilitychange', () => {
    refresh();
    if (!document.hidden && registration) registration.update().catch(() => {});
  });

  $('hint').hidden = saved.hintOff || !('standalone' in navigator) || navigator.standalone || matchMedia('(display-mode: standalone)').matches;

  /* ---------- Login: the trip is encrypted, and the password makes the key ---------- */
  const PASS = 'vizag-trip:key', L = window.LOCKED;
  const tidy = p => p.toLowerCase().replace(/[^a-z0-9]/g, ''); // must match lock.mjs
  const bytes = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
  async function makeKey(password) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(tidy(password)), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(L.salt), iterations: L.rounds }, base, 256);
    return btoa(String.fromCharCode(...new Uint8Array(bits)));
  }
  async function unlock(key) { // null when the key is wrong
    try {
      const k = await crypto.subtle.importKey('raw', bytes(key), 'AES-GCM', false, ['decrypt']);
      return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(L.iv) }, k, bytes(L.data))));
    } catch (e) { return null; }
  }
  function open(trip) {
    T = trip; allItems = T.lists.flatMap(l => l.items);
    $('login').hidden = true; document.querySelector('.tabs').hidden = false;
    show('today');
  }
  $('login-show').addEventListener('click', () => {
    const on = $('password').type === 'password';
    $('password').type = on ? 'text' : 'password';
    $('login-show').textContent = on ? 'Hide password' : 'Show password'; $('login-show').setAttribute('aria-pressed', on);
  });
  $('login').addEventListener('submit', async e => {
    e.preventDefault();
    const go = $('login-go'); if (go.disabled) return;
    go.disabled = true; go.textContent = 'Opening…'; $('login-error').textContent = '';
    try {
      const key = await makeKey($('password').value), trip = await unlock(key);
      if (!trip) { $('login-error').textContent = 'That password is not right. Try again.'; return; }
      $('password').value = ''; open(trip);
      try { localStorage.setItem(PASS, key); } catch (e) { toast('Your phone could not remember this login.'); }
    } catch (e) { $('login-error').textContent = 'This browser cannot open the plan.'; }
    finally { go.disabled = false; go.textContent = 'Log in'; }
  });
  (async () => {
    let key = null;
    try { key = localStorage.getItem(PASS); } catch (e) { /* storage blocked: ask */ }
    const trip = key && await unlock(key);
    if (trip) open(trip); else $('login').hidden = false;
  })();

  if ('serviceWorker' in navigator) {
    const ready = w => { waiting = w; $('update').hidden = false; };
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) location.reload(); });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      registration = reg;
      if (reg.waiting && navigator.serviceWorker.controller) ready(reg.waiting);
      const follow = w => { if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ready(w); }); };
      follow(reg.installing);
      reg.addEventListener('updatefound', () => follow(reg.installing));
    }).catch(() => {});
  }
})();
