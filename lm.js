/* Lazer Mania page code (after film-engine.js and site.js).
   Everything the business can change (prices, hours, deals, packages, links) is read from data/venue.json: one file,
   one owner. The page renders it here; tools/bake_page.py bakes the JSON-LD and the address lines from the same file.
   Parts: data render, open now (America/Toronto), today's deal, party price builder, group tabs, LilyPad sheets,
   invitation maker (canvas, PNG, share, .ics), contact and jobs forms (preview: saved on this device only, one
   submit() to swap for a back end), lazy map, phone menu and Book bar, the laser sight. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TZ = 'America/Toronto';
  const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const DAY_NAME = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  const num = (n) => (Math.round(n * 100) % 100 ? n.toFixed(2) : String(Math.round(n)));
  const money = (n) => '$' + (Math.round(n * 100) % 100 ? n.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Math.round(n).toLocaleString('en-CA'));
  const amt = (n, per) => `<span class="amt"><span class="cur">$</span>${num(n)}${per ? `<span class="per">${esc(per)}</span>` : ''}</span>`;
  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } } };
  const automated = navigator.webdriver && !/[?&]lilypad=1/.test(location.search);   // tests never load their live POS

  // ---------- time in Hamilton ----------
  const nowTO = () => {
    const parts = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: TZ, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).forEach((p) => { parts[p.type] = p.value; });
    const day = parts.weekday.slice(0, 3).toLowerCase();
    return { day, mins: (+parts.hour % 24) * 60 + (+parts.minute) };
  };
  const toMins = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
  const clock = (hm) => {
    const m = toMins(hm); if (m === 1440 || m === 0) return 'midnight'; if (m === 720) return 'noon';
    const h = Math.floor(m / 60) % 24, mm = m % 60, ap = h < 12 ? 'am' : 'pm', h12 = h % 12 || 12;
    return h12 + (mm ? ':' + String(mm).padStart(2, '0') : '') + ' ' + ap;
  };

  let V = null;   // the venue data

  const fillValues = () => {
    $$('[data-v]').forEach((el) => { const v = get(V, el.dataset.v); if (v != null) el.textContent = v; });
    $$('[data-tel]').forEach((a) => { a.href = 'tel:' + V.phone; });
    $$('[data-mail]').forEach((a) => { a.href = 'mailto:' + V.email; });
    $$('[data-social]').forEach((a) => { const u = V.social && V.social[a.dataset.social]; if (u) a.href = u; });
    $$('[data-frame-link]').forEach((a) => { const u = V.lilypad[a.dataset.frameLink]; if (u) a.href = u; });
    $$('[data-gift-link]').forEach((a) => { a.href = V.lilypad.gift_cards; });
    $$('[data-directions]').forEach((a) => { a.href = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(V.address.lat + ',' + V.address.lng); });
    $$('[data-year]').forEach((e) => { e.textContent = new Date().getFullYear(); });
    const ad = V.address;
    $$('[data-bake="address"]').forEach((e) => { e.innerHTML = `${esc(ad.street)}<br>${esc(ad.city)}, ${esc(ad.region)} ${esc(ad.postal)}`; });
  };

  // ---------- open now + today ----------
  const status = () => {
    const t = nowTO(), h = V.hours, today = h[t.day];
    const o = toMins(today[0]), c = toMins(today[1]);
    let open = false, line, short;
    if (t.mins >= o && t.mins < c) { open = true; line = `Open now, until ${clock(today[1])}`; short = `Open til ${clock(today[1])}`; }
    else if (t.mins < o) { line = `Closed, opens ${clock(today[0])}`; short = 'Closed'; }
    else { const nx = DAYS[(DAYS.indexOf(t.day) + 1) % 7]; line = `Closed, opens ${clock(h[nx][0])} tomorrow`; short = 'Closed'; }
    $$('[data-status-line]').forEach((e) => { e.classList.toggle('is-open', open); e.innerHTML = `<span class="dot" aria-hidden="true"></span>${esc(line)}`; });
    const pill = $('[data-open-pill]');
    if (pill) { pill.hidden = false; pill.classList.toggle('is-open', open); $('[data-open-short]', pill).textContent = short; pill.setAttribute('aria-label', line); }
    const th = $('[data-today-hours]'); if (th) th.textContent = `Today, ${DAY_NAME[t.day]}: ${clock(today[0])} to ${clock(today[1])}`;
    $$('.hours tr').forEach((tr) => tr.classList.toggle('today', tr.dataset.day === t.day));
    // today's deal. "Today" before 4 pm in Hamilton, "Tonight" after
    const part = t.mins < 16 * 60 ? 'Today' : 'Tonight';
    $$('[data-daypart]').forEach((e) => { e.textContent = part; });
    const deal = V.deals.find((d) => d.day === t.day);
    const tn = $('[data-today-name]'); if (tn) tn.textContent = deal ? deal.name : 'This week’s deals';
    $$('.deal').forEach((d) => {
      const on = d.dataset.day === t.day; d.classList.toggle('today', on);
      const chip = $('.chip', d); if (chip) { chip.hidden = !on; chip.textContent = part; }
    });
    const note = $('[data-today-note]');
    if (note) {
      if (deal) note.textContent = `${part} is ${deal.name}.`;
      else {
        const i = ORDER.indexOf(t.day); let next = null;
        for (let k = 1; k <= 7 && !next; k++) next = V.deals.find((d) => d.day === ORDER[(i + k) % 7]);
        note.textContent = `Today is ${DAY_NAME[t.day]}: regular game prices.` + (next ? ` Next deal: ${next.name}.` : '');
      }
    }
  };

  // ---------- render blocks ----------
  const R = {};
  R.stats = () => {
    const lt = V.laser_tag, age = (lt.min_age_note.match(/\d+/) || [''])[0];
    return [[lt.max_players, '', 'Players a game'], [lt.teams, '', 'Teams at once'], [lt.game_minutes, 'min', 'A game, start to score'], [age, '+', 'Ages, if the vest fits']]
      .map(([v, s, k]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}${s ? `<small>${esc(s)}</small>` : ''}</dd></div>`).join('');
  };
  R.games = () => V.laser_tag.games.map((g) => `<li><span class="what">${esc(g.label)}</span><span class="lead" aria-hidden="true"></span>${amt(g.price)}</li>`).join('')
    + V.deals.filter((d) => d.day === 'tue').map((d) => `<li><span class="what">${esc(d.name)}</span><span class="lead" aria-hidden="true"></span>${amt(dealPrice(d), '1 game')}</li>`).join('');
  R.membership = () => {
    const m = V.laser_tag.membership, wed = V.deals.find((d) => d.day === 'wed');
    return `<span class="tag">Membership</span><h4>Play for less, for life</h4>${amt(m.price, m.lifetime ? 'one time' : '')}`
      + `<ul>${m.perks.map((p) => `<li>${esc(p)}</li>`).join('')}${wed ? `<li>${esc(wed.name)}: ${esc(wed.line.replace(/ with your .*$/i, ''))}</li>` : ''}</ul>`
      + `<p class="fine">Sold in store.</p>`;
  };
  const dealPrice = (d) => { const m = d.line.match(/\$(\d+(?:\.\d+)?)/); return m ? +m[1] : null; };
  R.deals = () => V.deals.map((d) => {
    const p = dealPrice(d);
    return `<article class="deal" data-day="${esc(d.day)}" id="${esc(d.slug)}"><span class="chip" hidden>Tonight</span>`
      + `<span class="day" data-d="${esc(d.day)}" aria-hidden="true"></span><h3>${esc(d.name)}</h3><p>${esc(d.line)}</p>`
      + (d.note ? `<p class="note">${esc(d.note)}</p>` : '') + (p != null ? amt(p) : '') + '</article>';
  }).join('');
  R.includes = () => V.parties.includes_all.map((s) => `<li>${esc(s)}</li>`).join('');
  R.packages = () => {
    const P = V.parties;
    return P.packages.map((k) => {
      const price = k.pp != null ? amt(k.pp, 'per guest') : '<span class="amt">Call</span>';
      const min = k.pp != null ? `${money(k.min_total)} + tax minimum &middot; ${P.min_guests} guests or more` : `Up to ${k.max_guests} guests &middot; ${esc(k.when || '')}`;
      const list = k.extras.length ? k.extras.map((x) => `<li>${esc(x)}</li>`).join('') : '<li>Everything every package includes</li>';
      const act = k.book === 'online'
        ? `<button class="btn btn-red" type="button" data-pick-pkg="${esc(k.id)}">Price it &amp; book</button><p class="how">Book online</p>`
        : `<a class="btn btn-ghost" href="tel:${esc(V.phone)}">Call to book</a><p class="how">Booked by phone</p>`;
      return `<article class="pkg" data-pkg="${esc(k.id)}"><h3>${esc(k.name)}</h3>${price}<p class="min">${min}</p><ul>${list}</ul>${act}</article>`;
    }).join('');
  };
  R['builder-pkgs'] = () => V.parties.packages.map((k, i) => `<label><input type="radio" name="pkg" value="${esc(k.id)}"${i === 1 ? ' checked' : ''}><span>${esc(k.name)}</span></label>`).join('');
  R['group-rates'] = () => V.groups.rates.map((r) => `<li><span class="g">${esc(r.guests)} guests</span>${amt(r.pp, 'per person')}</li>`).join('');
  R.corporate = () => {
    const c = V.groups.corporate_mega, mega = V.parties.packages.find((k) => k.id === 'mega');
    return `<ul class="facts"><li><span class="k">Mega, Mon to Thu</span><span class="v">${money(c.mon_thu)}</span></li><li><span class="k">Mega, Fri to Sun</span><span class="v">${money(c.fri_sun)}</span></li>`
      + `<li><span class="k">Guests</span><span class="v">Up to ${c.max_guests}</span></li><li><span class="k">Deposit to confirm</span><span class="v">${money(c.deposit)}</span></li></ul>`
      + (mega ? `<ul class="inc">${mega.extras.map((x) => `<li>${esc(x)}</li>`).join('')}<li>A decorated party room for ${Math.floor(V.parties.room_minutes / 60)} h ${V.parties.room_minutes % 60} min</li></ul>` : '')
      + '<p class="fine">Plus tax. Non-refundable deposit.</p>';
  };
  R.lockins = () => {
    const l = V.lock_ins;
    return `<ul class="facts"><li><span class="k">When</span><span class="v">${esc(l.hours)}</span></li><li><span class="k">Per person</span><span class="v">${money(l.pp)}</span></li>`
      + `<li><span class="k">Minimum</span><span class="v">${l.min_players} players</span></li><li><span class="k">Deposit</span><span class="v">${money(l.deposit)}</span></li></ul>`
      + `<ul class="inc">${l.includes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p class="fine">Plus tax. The deposit is non-refundable and due when you book. Call to set a date.</p>`;
  };
  R['gift-values'] = () => V.lilypad.gift_card_values.map((v) => `<li>${money(v)}</li>`).join('');
  R.hours = () => {
    const rows = ORDER.map((d) => `<tr data-day="${d}"><th scope="row">${DAY_NAME[d]}</th><td>${clock(V.hours[d][0])} &ndash; ${clock(V.hours[d][1])}</td></tr>`).join('');
    return `<caption class="sr">Opening hours</caption><tbody>${rows}</tbody>`;
  };
  R.faq = () => {
    const lt = V.laser_tag, P = V.parties;
    const qa = [
      ['Can we just walk in and play?', `Yes, no booking needed. For groups of ${P.min_guests} or more, book ahead so you don’t wait at busy times.`],
      ['How long is a game?', `About ${lt.game_minutes} minutes, including the briefing, the game and the score announcements.`],
      ['How many people can play at once?', `Up to ${lt.max_players} players, in up to ${lt.teams} teams.`],
      ['Is there an age limit?', `${lt.min_age_note}. Children can’t be carried in the arena.`],
      ['Can I go into the arena if I’m not playing?', 'No. To keep everyone safe, only players go into the game arena.'],
      ['Is there a deposit for a party?', `Yes. A ${money(P.deposit)} deposit confirms your party. It’s non-refundable, but we’ll move your party to a later date at no extra charge.`],
      ['When should we arrive?', 'About 5 minutes before your booking.'],
      ['How many guests can I book online?', `Up to ${V.lilypad.online_party_max_guests}. For more, or for the Ultimate and Mega packages, call us at ${V.phone_display}.`],
      ['Can I exchange a prize from the redemption counter?', 'Prizes are final sale: no refunds or exchanges once they leave the building.'],
      ['Do you sell gift cards?', `Yes, e-gift cards from ${money(Math.min(...V.lilypad.gift_card_values))} to ${money(Math.max(...V.lilypad.gift_card_values))}, sent by email. <a href="#gift-cards">Buy one here</a>.`],
    ];
    return qa.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${a.includes('<a ') ? a : esc(a)}</p></details>`).join('');
  };
  const render = () => { $$('[data-render]').forEach((el) => { const f = R[el.dataset.render]; if (f) el.innerHTML = f(); }); };

  // ---------- party price builder ----------
  const builder = () => {
    const form = $('[data-builder]'); if (!form) return;
    const P = V.parties, ONLINE = V.lilypad.online_party_max_guests;
    const out = $('[data-readout]'), acts = $('[data-b-actions]'), gIn = form.guests, loot = form.loot;
    const saved = store.get('lm-builder', null);
    if (saved) { const r = form.querySelector(`input[name=pkg][value="${saved.pkg}"]`); if (r) r.checked = true; gIn.value = saved.guests; loot.checked = !!saved.loot; }
    $('[data-loot-price]').textContent = `(${money(P.loot_bag_pp)} each)`;
    $('[data-deposit-note]').textContent = `An estimate only: the price is set when you book. Tax shown at ${Math.round(V.tax_rate * 100)}% HST. A ${money(P.deposit)} non-refundable deposit confirms the party (reschedule free).`;
    const calc = () => {
      const k = P.packages.find((x) => x.id === form.pkg.value) || P.packages[0];
      const max = k.max_guests || Math.max(...P.packages.map((x) => x.max_guests || 0)) || 30;   // nothing published past Mega's 30
      let g = Math.round(+gIn.value || P.min_guests);
      g = Math.max(P.min_guests, Math.min(max, g));
      if (document.activeElement !== gIn) gIn.value = g;
      gIn.min = P.min_guests; gIn.max = max;
      const lootIncl = k.extras.some((x) => /loot/i.test(x));
      loot.disabled = lootIncl || k.pp == null; if (lootIncl) loot.checked = true;
      $('[data-guest-note]').textContent = `${P.min_guests} guest minimum` + (k.book === 'online' ? `. Online booking takes up to ${ONLINE}.` : `. Up to ${max}.`);
      $$('.pkg').forEach((c) => c.classList.toggle('pick', c.dataset.pkg === k.id));
      const state = { pkg: k.id, guests: g, loot: loot.checked && !lootIncl };
      store.set('lm-builder', state);
      if (k.pp == null) {
        out.innerHTML = `<p class="call-msg"><b>${esc(k.name)}</b> is priced on the phone. Up to ${k.max_guests} guests; ${esc(k.when || '')}.</p>`;
        acts.innerHTML = `<a class="btn btn-red" href="tel:${esc(V.phone)}">Call ${esc(V.phone_display)}</a>`;
        builder.summary = ''; return;
      }
      const base = Math.max(k.pp * g, k.min_total), minHit = k.pp * g < k.min_total;
      const lootC = state.loot ? P.loot_bag_pp * g : 0, sub = base + lootC, tax = sub * V.tax_rate, total = sub + tax;
      out.innerHTML = `<dl>`
        + `<div class="r"><dt>${esc(k.name)}, ${g} guests &times; ${money(k.pp)}${minHit ? ' (minimum applies)' : ''}</dt><dd>${money(base)}</dd></div>`
        + (lootIncl ? `<div class="r"><dt>Loot bags</dt><dd>Included</dd></div>` : state.loot ? `<div class="r"><dt>Loot bags, ${g} &times; ${money(P.loot_bag_pp)}</dt><dd>${money(lootC)}</dd></div>` : '')
        + `<div class="r"><dt>HST estimate</dt><dd>${money(tax)}</dd></div>`
        + `<div class="r total"><dt>Estimated total</dt><dd>${money(total)}</dd></div>`
        + `<div class="r"><dt>Deposit to book</dt><dd>${money(P.deposit)}</dd></div>`
        + `<div class="r"><dt>Balance on the day</dt><dd>${money(Math.max(0, total - P.deposit))}</dd></div></dl>`;
      const online = k.book === 'online' && g <= ONLINE;
      builder.summary = `Your estimate: ${k.name}, ${g} guests${state.loot ? ' with loot bags' : ''}, about ${money(total)} with tax. Pick ${k.name} in the first step below.`;
      acts.innerHTML = online
        ? `<button class="btn btn-red" type="button" data-open-sheet="book" data-from-builder>Book ${esc(k.name)} online</button><a class="btn btn-link" href="tel:${esc(V.phone)}">or call</a>`
        : `<a class="btn btn-red" href="tel:${esc(V.phone)}">Call to book</a><span class="fine" style="margin:0">${k.book === 'online' ? `Online booking takes up to ${ONLINE} guests.` : `${esc(k.name)} is booked by phone.`}</span>`;
    };
    form.addEventListener('input', calc); form.addEventListener('change', calc);
    gIn.addEventListener('blur', calc);
    $$('[data-step-guests]').forEach((b) => b.addEventListener('click', () => { gIn.value = (+gIn.value || 0) + (+b.dataset.stepGuests); gIn.blur(); calc(); }));
    form.addEventListener('submit', (e) => e.preventDefault());
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick-pkg]'); if (!b) return;
      const r = form.querySelector(`input[name=pkg][value="${b.dataset.pickPkg}"]`); if (r) { r.checked = true; calc(); }
      $('#price-builder').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    });
    calc();
  };

  // ---------- group tabs ----------
  const tabs = () => {
    const list = $('[data-tabs]'); if (!list) return;
    const ts = $$('[role=tab]', list);
    const pick = (t, focus) => {
      ts.forEach((x) => { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; $('#' + x.getAttribute('aria-controls')).hidden = !on; });
      if (focus) t.focus();
    };
    ts.forEach((t, i) => {
      t.addEventListener('click', () => pick(t));
      t.addEventListener('keydown', (e) => {
        const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (d) { e.preventDefault(); pick(ts[(i + d + ts.length) % ts.length], true); }
        if (e.key === 'Home') { e.preventDefault(); pick(ts[0], true); } if (e.key === 'End') { e.preventDefault(); pick(ts[ts.length - 1], true); }
      });
    });
    tabs.pick = (slug) => { const t = ts.find((x) => x.dataset.tab === slug); if (t) pick(t); return !!t; };
  };

  // ---------- dialogs ----------
  const openDialog = (d) => {
    if (!d || d.open) return;
    $$('dialog[open]').forEach((x) => x.close());
    d.showModal(); document.documentElement.classList.add('sheet-open');
    sight.hide();
  };
  const wireDialog = (d) => {
    d.addEventListener('close', () => { if (!$('dialog[open]')) document.documentElement.classList.remove('sheet-open'); });
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });      // click on the backdrop
    $$('[data-close]', d).forEach((b) => b.addEventListener('click', () => d.close()));
  };
  const sheets = () => {
    $$('dialog').forEach(wireDialog);
    const open = (kind, fromBuilder) => {
      const d = $(`[data-sheet="${kind}"]`); if (!d) return;
      const f = $('iframe[data-frame]', d), wait = $('[data-frame-wait]', d), url = V.lilypad[f.dataset.frame];
      const sum = $('[data-book-summary]', d); if (sum) sum.textContent = fromBuilder && builder.summary ? builder.summary : '';
      if (!f.getAttribute('src')) {
        if (automated) { wait.textContent = 'The booking system loads here (skipped in automated tests).'; f.setAttribute('src', 'about:blank'); }
        else { f.addEventListener('load', () => { wait.hidden = true; }, { once: true }); f.src = url; }
      }
      openDialog(d);
    };
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-open-sheet]'); if (b) { e.preventDefault(); open(b.dataset.openSheet, b.hasAttribute('data-from-builder')); return; }
      if (e.target.closest('[data-open-invite]')) { e.preventDefault(); openDialog($('#sheet-invite')); return; }
      if (e.target.closest('[data-open-jobs]')) { e.preventDefault(); openDialog($('#sheet-jobs')); return; }
      if (e.target.closest('[data-open-menu]')) { e.preventDefault(); openDialog($('#sheet-menu')); }
    });
    // menu links: close, then go
    $$('[data-menu-nav] a').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault(); $('#sheet-menu').close();
      const t = $(a.getAttribute('href'));
      requestAnimationFrame(() => { history.pushState(null, '', a.getAttribute('href')); if (t) t.scrollIntoView({ block: 'start' }); });
    }));
    sheets.open = open;
  };

  // old site slugs arrive as hashes (the small redirect pages): open the right thing
  const routeHash = () => {
    const h = decodeURIComponent(location.hash.slice(1)); if (!h) return;
    if (/^(party-booking|book-party|book)$/.test(h)) sheets.open('book');
    else if (/^(buy-e-gift-card|gift-card-store)$/.test(h)) sheets.open('gift');
    else if (h === 'invitation') openDialog($('#sheet-invite'));
    else if (h === 'apply') openDialog($('#sheet-jobs'));
    else if (tabs.pick && tabs.pick(h)) $('[data-tabs]').scrollIntoView({ block: 'start' });
  };

  // ---------- forms: preview saves on this device only. Swap submit() for the back end later. ----------
  const ENDPOINT = null;     // e.g. '/api/lead' once the owner's back end exists; the rest of the page stays as is
  const submit = async (kind, data) => {
    const row = { kind, at: new Date().toISOString(), page: location.href.split('#')[0], data };
    const box = store.get('lm-outbox', []); box.push(row); const saved = store.set('lm-outbox', box.slice(-50));
    if (!ENDPOINT) return { sent: false, saved };
    const r = await fetch(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(row) });
    return { sent: r.ok, saved };
  };
  window.LazerMania = { submit };
  const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  const validate = (form) => {
    let first = null;
    $$('.err', form).forEach((e) => e.remove());
    $$('input, select, textarea', form).forEach((f) => {
      f.removeAttribute('aria-invalid');
      let msg = '';
      const v = (f.value || '').trim();
      if (f.required && !v) msg = 'Please fill this in.';
      else if (f.type === 'email' && v && !emailOk(v)) msg = 'That email doesn’t look right.';
      else if (f.type === 'tel' && v && v.replace(/\D/g, '').length < 10) msg = 'Please add the full phone number with area code.';
      if (msg) {
        f.setAttribute('aria-invalid', 'true');
        const s = document.createElement('span'); s.className = 'err'; s.id = (f.name || 'f') + '-err-' + Math.random().toString(36).slice(2, 6); s.textContent = msg;
        f.setAttribute('aria-describedby', s.id); f.closest('label').appendChild(s);
        if (!first) first = f;
      } else f.removeAttribute('aria-describedby');
    });
    if (first) first.focus();
    return !first;
  };
  const forms = () => {
    $$('form[data-form]').forEach((form) => form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const st = $('[data-form-status]', form); st.classList.remove('ok');
      if (!validate(form)) { st.textContent = 'Check the highlighted fields.'; return; }
      const data = {};
      new FormData(form).forEach((v, k) => { data[k] = v instanceof File ? (v.name ? { file: v.name, size: v.size, type: v.type } : 'No file') : (String(v).trim() || 'Not given'); });
      try {
        const r = await submit(form.dataset.form, data);
        st.classList.add('ok');
        st.textContent = r.sent ? 'Sent. We’ll get back to you soon.'
          : `${r.saved ? 'Saved on this device only' : 'Checked, but this browser would not save it'}. This preview doesn’t send messages yet: call ${V ? V.phone_display : ''} or email ${V ? V.email : ''} and we’ll answer.`;
        if (r.saved || r.sent) form.reset();
      } catch (err) { st.textContent = `Something went wrong. Please call ${V ? V.phone_display : ''}.`; }
    }));
  };

  // ---------- invitation maker ----------
  let logoImg = null;
  const loadLogo = async () => {
    if (logoImg) return logoImg;
    const txt = await (await fetch('brand/sprite.svg')).text();
    const m = txt.match(/<symbol id="lm-logo" viewBox="([^"]+)">([\s\S]*?)<\/symbol>/);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${m[1]}">${m[2].replace(/currentColor/g, '#ffffff').replace(/var\(--lm-red, #D51820\)/g, '#D51820')}</svg>`;
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode(); logoImg = img; return img;
  };
  const inviteBg = (c, W, H, kind) => {
    c.fillStyle = '#07070b'; c.fillRect(0, 0, W, H);
    const glow = (x, y, r, col) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(7,7,11,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); };
    if (kind === 'beams') {
      glow(W * .5, H * 1.05, H * .8, 'rgba(92,24,170,.75)'); glow(W * .1, H * .1, W * .7, 'rgba(213,24,32,.25)');
      const beam = (x1, y1, x2, y2, col, w) => { c.save(); c.strokeStyle = col; c.lineWidth = w; c.shadowColor = col; c.shadowBlur = 28; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.lineWidth = w / 3; c.strokeStyle = '#fff'; c.stroke(); c.restore(); };
      beam(-40, H * .18, W + 40, H * .52, '#ff2a36', 7); beam(W * .15, H + 40, W * .95, -40, '#8a3bff', 5); beam(-40, H * .86, W + 40, H * .64, '#20e3ff', 4); beam(W * .7, -40, W * .3, H + 40, 'rgba(255,42,54,.6)', 3);
      for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(255,255,255,${Math.random() * .25})`; c.fillRect(Math.random() * W, Math.random() * H, 2, 2); }
    } else if (kind === 'maze') {
      glow(W * .5, H * .45, H * .7, 'rgba(46,125,255,.35)');
      c.save(); c.strokeStyle = '#2e7dff'; c.lineWidth = 3; c.shadowColor = '#2e7dff'; c.shadowBlur = 14;
      const bw = 108, bh = 54;
      for (let y = 0, r = 0; y < H; y += bh, r++) for (let x = (r % 2 ? -bw / 2 : 0); x < W; x += bw) {
        if (Math.random() < .08) { c.save(); c.fillStyle = 'rgba(213,24,32,.55)'; c.shadowColor = '#D51820'; c.fillRect(x + 6, y + 6, bw - 12, bh - 12); c.restore(); }
        c.strokeRect(x + 4, y + 4, bw - 8, bh - 8);
      }
      c.restore();
      const v = c.createLinearGradient(0, 0, 0, H); v.addColorStop(0, 'rgba(7,7,11,.78)'); v.addColorStop(.5, 'rgba(7,7,11,.82)'); v.addColorStop(1, 'rgba(7,7,11,.4)'); c.fillStyle = v; c.fillRect(0, 0, W, H);
    } else {
      glow(W * .5, H * .42, W * .75, 'rgba(110,30,180,.55)');
      c.save(); c.translate(W * .5, H * .42); c.strokeStyle = 'rgba(255,255,255,.2)'; c.lineWidth = 16; c.shadowColor = '#b06bff'; c.shadowBlur = 40;
      for (let a = 0; a < 3; a++) { c.save(); c.rotate(a * Math.PI / 3); c.beginPath(); c.ellipse(0, 0, W * .46, W * .16, 0, 0, Math.PI * 2); c.stroke(); c.restore(); }
      c.fillStyle = '#D51820'; c.shadowColor = '#D51820'; c.beginPath(); c.arc(0, 0, 40, 0, Math.PI * 2); c.fill(); c.restore();
      c.fillStyle = 'rgba(7,7,11,.45)'; c.fillRect(0, 0, W, H);
    }
  };
  const fitText = (c, text, maxW, size, min) => { let s = size; do { c.font = `800 ${s}px "Saira C"`; s -= 4; } while (c.measureText(text).width > maxW && s > min); return s + 4; };
  const wrap = (c, text, maxW) => { const words = text.split(/\s+/), lines = []; let l = ''; words.forEach((w) => { const t = l ? l + ' ' + w : w; if (c.measureText(t).width > maxW && l) { lines.push(l); l = w; } else l = t; }); if (l) lines.push(l); return lines; };
  const fmtDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }); };
  const fmtTime = (hm) => clock(hm);
  const drawInvite = async (cv, v) => {
    const c = cv.getContext('2d'), W = cv.width, H = cv.height, M = 84;
    try { await Promise.all([document.fonts.load('800 100px "Saira XC"'), document.fonts.load('800 50px "Saira C"'), document.fonts.load('600 24px "JetBrains Mono"')]); } catch (e) {}
    inviteBg(c, W, H, v.bg);
    // HUD corners
    c.strokeStyle = '#D51820'; c.lineWidth = 6; const k = 64;
    [[M - 30, M - 30, 1, 1], [W - M + 30, H - M + 30, -1, -1]].forEach(([x, y, sx, sy]) => { c.beginPath(); c.moveTo(x, y + k * sy); c.lineTo(x, y); c.lineTo(x + k * sx, y); c.stroke(); });
    const logo = await loadLogo().catch(() => null);
    if (logo) { const lw = W - M * 2 - 80; c.drawImage(logo, (W - lw) / 2, M + 10, lw, lw * 284 / 1616); }
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    c.fillStyle = '#ff4a50'; c.font = '600 30px "JetBrains Mono", monospace'; c.fillText("YOU'RE INVITED", W / 2, 400);
    c.fillStyle = '#fff'; const what = v.what.toUpperCase();
    let s = 150; c.font = `800 ${s}px "Saira XC"`; let lines = wrap(c, what, W - M * 2);
    while ((lines.length > 3 || lines.some((l) => c.measureText(l).width > W - M * 2)) && s > 70) { s -= 6; c.font = `800 ${s}px "Saira XC"`; lines = wrap(c, what, W - M * 2); }
    c.save(); c.shadowColor = 'rgba(213,24,32,.8)'; c.shadowBlur = 30;
    let y = 400 + 40 + s * .9; lines.forEach((l) => { c.fillText(l, W / 2, y); y += s * .92; }); c.restore();
    y += 30;
    c.fillStyle = '#D51820'; c.fillRect(W / 2 - 90, y - 20, 180, 4);
    y += 70; const ds = fitText(c, fmtDate(v.date).toUpperCase(), W - M * 2, 64, 40); c.fillStyle = '#fff'; c.font = `800 ${ds}px "Saira C"`; c.fillText(fmtDate(v.date).toUpperCase(), W / 2, y);
    y += 60; c.font = '600 30px "JetBrains Mono", monospace'; c.fillStyle = '#e9e6e1'; c.fillText(`CHECK-IN ${fmtTime(v.start).toUpperCase()}  ·  ENDS ${fmtTime(v.end).toUpperCase()}`, W / 2, y);
    const by = H - M - 150;
    c.fillStyle = '#ff4a50'; c.font = '600 26px "JetBrains Mono", monospace'; c.fillText('RSVP', W / 2, by);
    c.fillStyle = '#fff'; c.font = '800 58px "Saira C"'; c.fillText(`${v.rsvp.toUpperCase()}  ${v.phone}`, W / 2, by + 60, W - M * 2);
    c.fillStyle = '#c8c4be'; c.font = '600 24px "JetBrains Mono", monospace';
    c.fillText(`${V.name.toUpperCase()} · ${V.address.street.toUpperCase()}, ${V.address.city.toUpperCase()}`, W / 2, by + 120, W - M * 2);
  };
  const ics = (v) => {
    const d = v.date.replace(/-/g, ''), t = (hm) => hm.replace(':', '') + '00';
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const escI = (s) => String(s).replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
    const loc = `${V.name}, ${V.address.street}, ${V.address.city}, ${V.address.region} ${V.address.postal}`;
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lazer Mania//Invitation//EN', 'CALSCALE:GREGORIAN',
      'BEGIN:VTIMEZONE', 'TZID:America/Toronto',
      'BEGIN:DAYLIGHT', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0400', 'TZNAME:EDT', 'DTSTART:19700308T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'END:DAYLIGHT',
      'BEGIN:STANDARD', 'TZOFFSETFROM:-0400', 'TZOFFSETTO:-0500', 'TZNAME:EST', 'DTSTART:19701101T020000', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU', 'END:STANDARD',
      'END:VTIMEZONE',
      'BEGIN:VEVENT', `UID:${d}-${t(v.start)}-${Math.random().toString(36).slice(2)}@lazermania.ca`, `DTSTAMP:${stamp}`,
      `DTSTART;TZID=America/Toronto:${d}T${t(v.start)}`, `DTEND;TZID=America/Toronto:${d}T${t(v.end)}`,
      `SUMMARY:${escI(v.what + ' at ' + V.name)}`, `LOCATION:${escI(loc)}`,
      `DESCRIPTION:${escI(`Check in at ${fmtTime(v.start)}. RSVP ${v.rsvp} ${v.phone}.`)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  };
  const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); };
  const invite = () => {
    const d = $('#sheet-invite'), form = $('[data-invite-form]', d), out = $('.invite-out', d), cv = $('.invite-canvas', d), st = $('[data-invite-status]', d);
    const t = new Date(); form.date.min = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    const last = store.get('lm-invite', null);
    if (last) ['what', 'date', 'start', 'end', 'rsvp', 'phone'].forEach((k) => { if (last[k]) form[k].value = last[k]; });
    if (last && last.bg) { const r = form.querySelector(`input[name=bg][value="${last.bg}"]`); if (r) r.checked = true; }
    // the room is 1 h 45: a new check-in moves the end time with it
    form.start.addEventListener('change', () => { const m = toMins(form.start.value || '14:00') + V.parties.room_minutes; form.end.value = `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; });
    // one form, two steps (responsive.mjs walks it): step 1 the details, step 2 the invite; the main button follows
    const step1 = $('[data-step="1"]', form), main = $('[data-inv-main]', form), extra = $$('[data-inv]', form);
    const name = 'lazer-mania-invite';
    const show = (made) => {
      step1.hidden = made; out.hidden = !made; main.textContent = made ? 'Download PNG' : 'Make the invite';
      extra.forEach((x) => { x.hidden = !made; });
      if (made) { const sb = $('[data-inv="share"]', form); try { const f = new File([new Blob()], 'x.png', { type: 'image/png' }); sb.hidden = !(navigator.canShare && navigator.canShare({ files: [f] })); } catch (err) { sb.hidden = true; } }
    };
    let cur = null;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!out.hidden && cur) { cv.toBlob((bl) => download(bl, name + '.png'), 'image/png'); return; }
      if (!validate(step1)) { st.textContent = 'Check the highlighted fields.'; return; }
      cur = Object.fromEntries(new FormData(form)); Object.keys(cur).forEach((k) => { cur[k] = String(cur[k]).trim(); });
      if (toMins(cur.end) <= toMins(cur.start)) { st.textContent = 'The end time should be after check-in.'; form.end.focus(); return; }
      store.set('lm-invite', cur);
      st.textContent = 'Making your invite…';
      await drawInvite(cv, cur);
      st.textContent = '';
      $('[data-invite-alt]', d).textContent = `Your invitation: ${cur.what}, ${fmtDate(cur.date)}, check-in ${fmtTime(cur.start)}, ends ${fmtTime(cur.end)}, at ${V.name}. RSVP ${cur.rsvp} ${cur.phone}.`;
      show(true);
      $('.sheet-in', d).scrollTop = 0;
    });
    form.addEventListener('click', (e) => {
      const b = e.target.closest('[data-inv]'); if (!b || !cur) return;
      if (b.dataset.inv === 'ics') download(new Blob([ics(cur)], { type: 'text/calendar' }), name + '.ics');
      if (b.dataset.inv === 'share') cv.toBlob(async (bl) => { try { await navigator.share({ files: [new File([bl], name + '.png', { type: 'image/png' })], title: cur.what, text: `${cur.what} at ${V.name}` }); } catch (err) {} }, 'image/png');
      if (b.dataset.inv === 'edit') { show(false); form.what.focus(); }
    });
    d.addEventListener('close', () => { show(false); st.textContent = ''; });
  };

  // ---------- map: OpenStreetMap, loaded when near or on tap ----------
  const map = () => {
    const box = $('[data-map]'); if (!box) return;
    const go = () => {
      if (box.querySelector('iframe')) return;
      const { lat, lng } = V.address, dx = 0.006, dy = 0.0032;
      const f = document.createElement('iframe');
      f.title = 'Map: Lazer Mania, ' + V.address.street + ', ' + V.address.city; f.loading = 'lazy'; f.referrerPolicy = 'no-referrer';
      f.src = `https://www.openstreetmap.org/export/embed.html?bbox=${lng - dx}%2C${lat - dy}%2C${lng + dx}%2C${lat + dy}&layer=mapnik&marker=${lat}%2C${lng}`;
      box.appendChild(f); const b = $('[data-map-load]', box); if (b) b.remove();
    };
    $('[data-map-load]', box).addEventListener('click', go);
    if ('IntersectionObserver' in window) { const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { go(); io.disconnect(); } }, { rootMargin: '300px 0px' }); io.observe(box); }
  };

  // ---------- phone Book bar: shows once the hero lets go ----------
  const pillBar = () => {
    const bar = $('[data-pill-bar]'); if (!bar) return;
    const foot = $('.foot');
    let heroEnd = (window.ScrollFilm && window.ScrollFilm.heroEnd) || innerHeight;
    const end = $('.end');
    const ui = () => { const er = (end || foot).getBoundingClientRect().top; bar.classList.toggle('show', scrollY > heroEnd + innerHeight * 0.5 && er > innerHeight * 0.7); /* the hero and the end have their own book buttons */ };
    addEventListener('scrollfilm', (e) => { heroEnd = e.detail.heroEnd; ui(); });
    addEventListener('scroll', ui, { passive: true }); ui();
  };

  // ---------- the laser sight: desk dot + beam on click; touch = a small hit flash. Never blocks anything. ----------
  const sight = { hide() {} };
  const laser = () => {
    if (reduce) return;
    const dot = $('.sight'), cv = $('.beams'); if (!dot || !cv) return;
    const ctx = cv.getContext('2d'); let W = 0, H = 0, dpr = 1, shots = [], raf = 0;
    const size = () => { dpr = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; };
    size(); addEventListener('resize', size);
    const draw = (t) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      shots = shots.filter((s) => t - s.t0 < 520);
      shots.forEach((s) => {
        const a = (t - s.t0) / 520, grow = Math.min(1, (t - s.t0) / 90);
        if (s.beam) {
          const x = s.sx + (s.x - s.sx) * grow, y = s.sy + (s.y - s.sy) * grow;
          ctx.save(); ctx.globalAlpha = Math.max(0, 1 - a * 1.3); ctx.strokeStyle = '#ff2a33'; ctx.lineWidth = 2; ctx.shadowColor = '#ff2a33'; ctx.shadowBlur = 12;
          ctx.beginPath(); ctx.moveTo(s.sx, s.sy); ctx.lineTo(x, y); ctx.stroke(); ctx.lineWidth = .8; ctx.strokeStyle = '#ffe9ea'; ctx.stroke(); ctx.restore();
        }
        if (!s.beam || grow >= 1) {
          const b = s.beam ? Math.max(0, (t - s.t0 - 90) / 430) : a;
          ctx.save(); ctx.globalAlpha = Math.max(0, 1 - b); ctx.strokeStyle = '#ff3b43'; ctx.lineWidth = 2; ctx.shadowColor = '#ff2a33'; ctx.shadowBlur = 14;
          ctx.beginPath(); ctx.arc(s.x, s.y, 4 + b * 22, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = 'rgba(255,233,234,' + Math.max(0, .9 - b * 1.6) + ')'; ctx.beginPath(); ctx.arc(s.x, s.y, 3.5 * (1 - b), 0, Math.PI * 2); ctx.fill(); ctx.restore();
        }
      });
      raf = shots.length ? requestAnimationFrame(draw) : 0;
      if (!shots.length) ctx.clearRect(0, 0, W, H);
    };
    const fire = (x, y, beam) => {
      let sx = x, sy = y;
      if (beam) {
        const d = [x, W - x, y, H - y], i = d.indexOf(Math.min(...d)), off = (Math.random() - .5) * Math.min(W, H) * .5;
        if (i === 0) { sx = 0; sy = y + off; } else if (i === 1) { sx = W; sy = y + off; } else if (i === 2) { sx = x + off; sy = 0; } else { sx = x + off; sy = H; }
      }
      shots.push({ x, y, sx, sy, beam, t0: performance.now() });
      if (!raf) raf = requestAnimationFrame(draw);
    };
    const skip = (el) => el.closest('input, textarea, select, option, label, [contenteditable], iframe, dialog');
    const fine = matchMedia('(pointer: fine) and (hover: hover)');
    let mx = -99, my = -99, pend = 0;
    const move = () => { pend = 0; dot.style.transform = `translate3d(${mx}px, ${my}px, 0)`; };
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || !fine.matches) return;
      mx = e.clientX; my = e.clientY; if (!pend) pend = requestAnimationFrame(move);
      dot.classList.toggle('on', !$('dialog[open]') && !skip(e.target));
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => dot.classList.remove('on'));
    addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || skip(e.target) || $('dialog[open]')) return;
      if (e.pointerType === 'mouse') { if (fine.matches) fire(e.clientX, e.clientY, true); }
      else if (!e.target.closest('a, button, summary, [role=tab]')) fire(e.clientX, e.clientY, false);
    }, { passive: true });
    sight.hide = () => dot.classList.remove('on');
  };

  // ---------- phones: the Visit and end words leave before they rise into the neon badge's lettering ----------
  const clearBadge = () => {
    const mq = matchMedia('(max-width: 760px) and (min-height: 561px)');
    const els = $$('.film-chap[data-tr="7"] .fc, .end .wrap'); if (!els.length) return;
    let raf = 0;
    const ui = () => { raf = 0; const on = mq.matches && !reduce; els.forEach((e) => { const r = e.getBoundingClientRect(); e.classList.toggle('badge-clear', on && r.top < innerHeight * 0.6 && r.bottom > 0); }); };
    addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(ui); }, { passive: true });
    addEventListener('resize', ui); ui();
  };

  // ---------- kinetic outline words: right to left across the screen with the chapter's rise (one transform each) ----------
  const kinetic = () => {
    const mq = matchMedia('(max-aspect-ratio: 1/1)');
    if (reduce) return;
    const ks = $$('.kin').map((k) => ({ k, chap: k.closest('.film-chap'), w: 0 }));
    let raf = 0;
    const ui = () => {
      raf = 0; if (!mq.matches) return;
      const vh = innerHeight, vw = innerWidth;
      ks.forEach((o) => {
        const r = o.chap.getBoundingClientRect();
        if (r.bottom < -vh || r.top > vh * 2) return;
        if (!o.w) o.w = o.k.scrollWidth;
        // 0 when the chapter's top enters the screen, 1 when its top is a screen above the top
        const p = Math.min(1, Math.max(0, (vh - r.top) / (vh * 1.9)));
        o.k.style.transform = `translate3d(${Math.round(vw - p * (vw + o.w))}px, 0, 0)`;
      });
    };
    addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(ui); }, { passive: true });
    addEventListener('resize', () => { ks.forEach((o) => { o.w = 0; }); ui(); });
    if (document.fonts) document.fonts.ready.then(() => { ks.forEach((o) => { o.w = 0; }); ui(); });
    ui();
  };

  // ---------- start ----------
  const start = (data) => {
    V = data;
    fillValues(); render(); status(); setInterval(status, 60000);
    builder(); tabs(); sheets(); forms(); invite(); map(); pillBar(); laser(); clearBadge(); kinetic();
    // the content above changed height: put a #link back on its target if the reader hasn't moved yet. Only on a fresh
    // arrival: a reload keeps its place and back/forward lands at the top (film-engine.js), never on an old #hash
    const nav = ((performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || {}).type || 'navigate';
    if (location.hash && nav === 'navigate') {
      const t = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (t && !moved) requestAnimationFrame(() => t.scrollIntoView({ block: 'start' }));
      routeHash();
    }
    addEventListener('hashchange', routeHash);
    document.documentElement.classList.add('lm-ready');
  };
  let moved = false;
  ['wheel', 'touchstart', 'keydown'].forEach((ev) => addEventListener(ev, () => { moved = true; }, { passive: true, once: true }));
  fetch('data/venue.json', { cache: 'no-cache' }).then((r) => r.json()).then(start).catch((e) => {
    console.warn('venue data did not load', e);
    $$('[data-render]').forEach((el) => { el.innerHTML = '<p class="fine">Prices are loading. If this stays, call us.</p>'; });
  });
})();
