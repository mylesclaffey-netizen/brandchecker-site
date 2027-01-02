/* State Of The LLM Union — shared helpers for the form, report and tracker pages. */
(function () {
  var API = 'https://mc2seo-tools-api.mylesclaffey.workers.dev/api';
  var Q = new URLSearchParams(location.search);
  var CODE = Q.get('k') || (function () { try { return localStorage.getItem('mc2seo_code') || ''; } catch (e) { return ''; } })() || window.MC_VISITOR || '';
  var PRESET = Q.get('preset') || '';

  // The English-language markets, plus Czechia in Czech (prompts are translated) and in English. name = the Worker's market name.
  var MARKETS = [
    { name: 'United States', short: 'US', flag: '🇺🇸' },
    { name: 'United Kingdom', short: 'UK', flag: '🇬🇧' },
    { name: 'Canada', short: 'CA', flag: '🇨🇦' },
    { name: 'Ireland', short: 'IE', flag: '🇮🇪' },
    { name: 'Australia', short: 'AU', flag: '🇦🇺' },
    { name: 'Czechia', short: 'CZ', flag: '🇨🇿' },
    { name: 'Czechia (English)', short: 'CZ-EN', flag: '🇨🇿' }
  ];
  function market(name) {
    return MARKETS.filter(function (m) { return m.name === name; })[0] || { name: name, short: name.slice(0, 2).toUpperCase(), flag: '🌐' };
  }

  // One colour per tracked brand; the first (your brand) is the accent. Drawn from Hilma af Klint's
  // Altarpiece No. 1 — your brand is the painting's path indigo, competitors take the rest of its palette.
  var PALETTE = [
    { bg: '#34517A', fg: '#ffffff' }, { bg: '#C99A3E', fg: '#0a0a0a' }, { bg: '#5B8C3E', fg: '#ffffff' },
    { bg: '#A79FD1', fg: '#0a0a0a' }, { bg: '#D97A66', fg: '#0a0a0a' }, { bg: '#6FA0C4', fg: '#ffffff' }
  ];
  function colourMap(brands) {
    var m = {};
    (brands || []).forEach(function (b, i) { m[b.name] = PALETTE[i % PALETTE.length]; });
    return m;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Models answer in markdown. The page shows plain text, so drop the markup characters AFTER the mention
  // ranges have been applied (they point into the raw text) — headings become bold lines, bullets become dots,
  // table rules disappear.
  function tidy(html) {
    return html
      // [n8n](https://n8n.io) → n8n. The address may itself contain a brand highlight (<mark>make.com</mark>), hence [^)\n].
      .replace(/\[([^\]\n]*)\]\((https?:[^)\n]*)\)/g, '$1')
      .replace(/\*\*/g, '').replace(/__/g, '')
      .replace(/(^|\n)#{1,6}[ \t]+([^\n]*)/g, '$1<b>$2</b>')
      .replace(/(^|\n)[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(\|[ \t]*:?-{3,}:?[ \t]*)*\|?[ \t]*(?=\n|$)/g, '$1')
      .replace(/(^|\n)[ \t]*[-*][ \t]+/g, '$1• ')
      .replace(/\n{3,}/g, '\n\n');
  }

  // Escape `text` and wrap every mention (ranges come from the Worker's detector) in a coloured <mark>.
  function highlight(text, mentions, colours) {
    text = String(text == null ? '' : text);
    var spans = [];
    (mentions || []).forEach(function (m) {
      (m.ranges || []).forEach(function (r) { spans.push({ s: r[0], e: r[1], name: m.name }); });
    });
    spans.sort(function (a, b) { return a.s - b.s; });
    var out = '', at = 0;
    spans.forEach(function (sp) {
      if (sp.s < at || sp.e > text.length) return; // overlap or stale offsets: skip
      var c = colours[sp.name] || PALETTE[0];
      out += esc(text.slice(at, sp.s)) + '<mark class="b" style="--bg:' + c.bg + ';--fg:' + c.fg + '">' + esc(text.slice(sp.s, sp.e)) + '</mark>';
      at = sp.e;
    });
    return tidy(out + esc(text.slice(at)));
  }

  function api(path, body) {
    return fetch(API + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ code: CODE }, body || {}))
    }).then(function (r) { return r.json(); });
  }

  // Answers that actually contain text and were checked for brands.
  function answered(cells) {
    return (cells || []).filter(function (c) { return c.status === 'done' && c.result && c.result.text && c.mentions; });
  }
  function rate(list, brand) {
    var n = 0;
    list.forEach(function (c) { var m = (c.mentions || []).filter(function (x) { return x.name === brand; })[0]; if (m && m.mentioned) n++; });
    return list.length ? n / list.length : null;
  }
  function avgPosition(list, brand) {
    var ps = [];
    list.forEach(function (c) { var m = (c.mentions || []).filter(function (x) { return x.name === brand; })[0]; if (m && m.mentioned && m.position) ps.push(m.position); });
    return ps.length ? ps.reduce(function (a, b) { return a + b; }, 0) / ps.length : null;
  }
  // '2026-07-24' -> '24 Jul 2026'
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso + 'T00:00:00Z');
    return isNaN(d) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  }
  function pct(v) { return v == null ? '—' : Math.round(v * 100) + '%'; }
  // "40–82%": the 95% range the Worker computes (sotuStats.js); empty when there is none.
  function range(s) { return s && s.low != null && s.high != null ? Math.round(s.low * 100) + '–' + Math.round(s.high * 100) + '%' : ''; }
  function money(v) { return '$' + (v < 0.01 ? v.toFixed(4) : (v < 0.1 ? v.toFixed(3) : v.toFixed(2))); }
  function ago(iso) {
    if (!iso) return '';
    var s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 90) return 'just now';
    if (s < 5400) return Math.round(s / 60) + ' min ago';
    if (s < 129600) return Math.round(s / 3600) + ' h ago';
    return Math.round(s / 86400) + ' days ago';
  }
  function badgeFor(m) {
    if (!m) return { text: 'No brand set', cls: 'na' };
    if (!m.mentioned) return { text: 'Not mentioned', cls: 'no' };
    return { text: 'Mentioned' + (m.position ? ' #' + m.position : ''), cls: 'yes' };
  }
  var PROVIDER_LABELS = { chatgpt: 'ChatGPT', chatgpt_app: 'ChatGPT app', gemini_app: 'Gemini app', ai_mode: 'AI Mode', claude: 'Claude', perplexity: 'Perplexity', llama: 'Llama',
    mistral: 'Mistral', ai_overviews: 'AI Overviews', gemini: 'Gemini', copilot: 'Copilot' };
  function providerLabel(id) { return PROVIDER_LABELS[id] || id; }

  // The visibility score (Worker: sotuStats.js visibilityStats): one 0–100 number per brand. `opts.compact`: no parts table.
  var VIS_LABEL = { named: 'Named', prominence: 'Prominence', recommended: 'Recommended', top_pick: 'Top pick', cited: 'Cited' };
  function visibilityHtml(vis, d, colours, opts) {
    opts = opts || {};
    if (!vis || !d.brands.length) return '';
    var main = d.brands[0].name, me = vis.by_brand[main] || {};
    var ranked = d.brands.slice().sort(function (a, b) { return ((vis.by_brand[b.name] || {}).score || 0) - ((vis.by_brand[a.name] || {}).score || 0); });
    var h = '<h2 class="h2b">Visibility score</h2><p style="margin:0 0 10px">' + esc(main) + ' scores <b>' + (me.score == null ? '—' : me.score) + '/100</b>' +
      (d.brands.length > 1 ? ' — ' + ranked.filter(function (b) { return b.name !== main; }).slice(0, 4).map(function (b) { return esc(b.name) + ' ' + (vis.by_brand[b.name] || {}).score; }).join(', ') + '.' : '.') + '</p>';
    h += '<div class="tblwrap"><table class="tbl"><tr><th>Brand</th><th style="width:32%">Score</th>' + (opts.compact ? '' : vis.parts_used.map(function (k) { return '<th>' + VIS_LABEL[k] + '<br><small style="font-weight:400">' + vis.weights[k] + '%</small></th>'; }).join('')) + '</tr>' +
      ranked.map(function (b) {
        var x = vis.by_brand[b.name] || { parts: {} }, col = (colours[b.name] || PALETTE[0]).bg;
        return '<tr><td><span class="dot" style="--bg:' + col + '"></span><b>' + esc(b.name) + '</b>' + (b.name === main ? ' <small>(you)</small>' : '') + '</td>' +
          '<td><div style="display:flex;align-items:center;gap:10px"><div class="bar" style="--bg:' + col + ';flex:1"><i style="width:' + (x.score || 0) + '%"></i></div><b style="min-width:32px;text-align:right">' + (x.score == null ? '—' : x.score) + '</b></div></td>' +
          (opts.compact ? '' : vis.parts_used.map(function (k) { return '<td class="num">' + pct(x.parts[k]) + '</td>'; }).join('')) + '</tr>';
      }).join('') + '</table></div>';
    return h + '<p class="hint" style="margin:-18px 0 30px">One number for how visible each brand is in these answers: ' + vis.parts_used.map(function (k) { return VIS_LABEL[k].toLowerCase() + ' ' + vis.weights[k] + '%'; }).join(', ') +
      '. Prominence gives full credit for being named first, half for second, a third for third. ' + (vis.parts_used.length < 5 ? 'Parts this run doesn’t have are left out and the rest scaled to 100, so compare scores between runs made the same way. ' : '') + '</p>';
  }

  // "Who AI recommends" (Worker: sotuStats.js recommendStats) — being named isn't being recommended. `opts.compact`: the
  // summary PDF's version (no per-model table); `opts.named`: brand → named rate, when there are no cells (trackers).
  function recommendHtml(rec, d, colours, opts) {
    opts = opts || {};
    if (!rec || !d.brands.length) return '';
    var main = d.brands[0].name, list = answered(d.cells), m = rec.by_brand[main] || {}, lead = rec.top_picks[0];
    var h = '<h2 class="h2b">Who AI recommends</h2><p style="margin:0 0 10px">' + esc(main) + ' is the <b>top pick in ' + pct(m.top_rate) + '</b> of answers' + (m.top_low != null ? ' (likely ' + Math.round(m.top_low * 100) + '–' + Math.round(m.top_high * 100) + '%)' : '') +
      ' and recommended in ' + pct(m.rec_rate) + '.' + (lead ? ' Most common top pick: <b>' + esc(lead.name) + '</b> (' + lead.answers + ' answer' + (lead.answers === 1 ? '' : 's') + ').' : '') + '</p>';
    h += '<div class="tblwrap"><table class="tbl"><tr><th>Brand</th><th>Named</th><th>Recommended</th><th>Top pick</th><th>Cautioned</th></tr>' + d.brands.map(function (b, i) {
      var x = rec.by_brand[b.name] || {}, heatC = function (v) { return v == null ? '#f3f3ef' : 'rgba(255,61,0,' + (0.08 + 0.72 * v).toFixed(2) + ')'; };
      return '<tr><td><span class="dot" style="--bg:' + ((colours[b.name] || PALETTE[0]).bg) + '"></span><b>' + esc(b.name) + '</b>' + (i === 0 ? ' <small>(you)</small>' : '') + '</td><td class="num">' + pct(opts.named ? opts.named[b.name] : rate(list, b.name)) + '</td>' +
        '<td class="heat" style="background:' + heatC(x.rec_rate) + '">' + pct(x.rec_rate) + '</td><td class="heat" style="background:' + heatC(x.top_rate) + '"><b>' + pct(x.top_rate) + '</b></td><td class="num">' + (x.caution ? pct(x.caution_rate) : '—') + '</td></tr>';
    }).join('') + '</table></div>';
    var others = rec.top_picks.filter(function (t) { return !t.tracked; }).slice(0, 6);
    if (!opts.compact) {
      var provs = Object.keys(rec.by_provider);
      h += '<div class="tblwrap"><table class="tbl"><tr><th>Model</th><th>Most common top pick</th><th>Answers read</th></tr>' + provs.map(function (p) {
        var v = rec.by_provider[p];
        return '<tr><td><b>' + esc(providerLabel(p)) + '</b></td><td>' + (v.leader ? (v.leader === main ? '<b>' + esc(v.leader) + '</b>' : esc(v.leader)) + ' <small>(' + v.leader_answers + ' of ' + v.answers + ')</small>' : '<span class="hint">no single pick</span>') + '</td><td class="num">' + v.answers + '</td></tr>';
      }).join('') + '</table></div>';
    }
    return h + '<p class="hint" style="margin:-18px 0 30px">Each answer was read for how it positions every product it names: its single top pick, recommended, only listed or named as something to connect to, or named with a warning. ' +
      (others.length ? 'Top picks you don’t track: ' + others.map(function (t) { return esc(t.name) + ' (' + t.answers + ')'; }).join(' · ') + '. ' : '') +
      (rec.none ? rec.none + ' answer' + (rec.none === 1 ? '' : 's') + ' made no single pick. ' : '') + 'Read from ' + rec.answers + ' of ' + rec.of + ' answers.</p>';
  }

  // "Pages AI cites — who they mention" (Worker: sotuCitedPages.js): the outreach list. Pages that name competitors but
  // not you first. `opts.max`: rows (the PDFs show fewer); `opts.refresh`: add the "check again" link (owner only).
  function citedHtml(c, d, colours, opts) {
    opts = opts || {};
    if (!c || !c.pages || !c.pages.length || !d.brands.length) return '';
    var main = d.brands[0].name, read = c.pages.filter(function (p) { return p.checked; });
    var gap = read.filter(function (p) { return p.missing_you && p.named.length; }), none = read.filter(function (p) { return !p.named.length; });
    var order = gap.concat(read.filter(function (p) { return !p.missing_you; })).concat(none);
    var chips = function (p) {
      return d.brands.map(function (b) {
        var on = p.named.indexOf(b.name) !== -1, col = colours[b.name] || PALETTE[0];
        return '<span class="chip2" style="--bg:' + (on ? col.bg : '#f3f3ef') + ';--fg:' + (on ? col.fg : '#8a8a8a') + ';' + (on ? '' : 'text-decoration:line-through;') + 'font-size:11.5px;padding:2px 7px">' + esc(b.name) + '</span>';
      }).join(' ');
    };
    var h = '<h2 class="h2b">Pages AI cites — who they mention</h2><p style="margin:0 0 10px">Of the ' + read.length + ' third-party pages we could read, <b>' + gap.length + ' name a competitor but not ' + esc(main) + '</b>' +
      (none.length ? ' and ' + none.length + ' name none of the tracked brands' : '') + '. Those are the pages to get onto: AI answers already trust them.</p>';
    h += '<div class="tblwrap"><table class="tbl"><tr><th>Page AI cites</th><th>Cited in</th><th>Brands the page names</th></tr>' + order.slice(0, opts.max || 25).map(function (p) {
      return '<tr' + (p.missing_you && p.named.length ? ' style="box-shadow:inset 5px 0 0 #ff3d00"' : '') + '><td><a href="' + esc(p.url) + '" target="_blank" rel="noopener">' + esc(p.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 70)) + '</a>' +
        (p.title ? '<br><small>' + esc(p.title.slice(0, 90)) + '</small>' : '') + '</td><td class="num">' + p.answers + '</td><td>' + chips(p) + '</td></tr>';
    }).join('') + '</table></div>';
    var skipped = c.pages.filter(function (p) { return !p.checked; });
    return h + '<p class="hint" style="margin:-18px 0 30px">Each page was loaded and read for the tracked brands (a link to a brand’s website counts). ' +
      (skipped.length ? 'Not checked: ' + skipped.map(function (p) { return esc(p.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]) + ' (' + esc(p.video ? 'video' : p.blocked ? 'blocks automated reads' : p.error) + ')'; }).join(' · ') + '. ' : '') +
      'Checked ' + ago(c.checked_at) + (opts.refresh ? ' · <a href="#" id="citedRefresh">check again</a>' : '') + '.</p>';
  }

  // "What kind of sites the answers cite" (Worker: sotuSourceTypes.js → summary.citations.by_type): the share of
  // citations that go to video, review sites, best-of articles, news, your own site and competitors', with the biggest
  // sites in each kind. Says plainly which models showed sources — a model with web search off cites nothing.
  var PROVIDER_NAMES = { chatgpt: 'ChatGPT', claude: 'Claude', perplexity: 'Perplexity', llama: 'Llama', mistral: 'Mistral', ai_overviews: 'AI Overviews', ai_mode: 'AI Mode', gemini: 'Gemini', copilot: 'Copilot' };
  // The words and numbers behind "what kind of sites the answers cite", as plain text — shared by the page, the PDFs and the slides.
  function sourceTypesFacts(cit, d) {
    if (!cit || !cit.by_type || !cit.by_type.length) return null;
    var main = d.brands && d.brands[0];
    var share = function (v) { return v > 0 && v < 0.01 ? '<1%' : pct(v); };
    var nameOf = function (id) { return PROVIDER_NAMES[id] || id; };
    var from = (cit.by_provider || []).filter(function (p) { return p.with_sources; });
    var none = (cit.by_provider || []).filter(function (p) { return !p.with_sources; });
    // The one caveat that matters, up front: only some models show sources at all.
    var coverage = from.length
      ? 'Only ' + from.map(function (p) { return nameOf(p.provider); }).join(' and ') + ' showed sources (' + cit.answers_with_sources + ' answers).' +
        (none.length ? ' ' + none.map(function (p) { return nameOf(p.provider); }).join(', ') + (d.web ? ' showed none.' : ' answered from their own knowledge (web search off), so they cite nothing.') : '')
      : '';
    // The takeaway in one line: the biggest recognised kind of site, and what share goes to the user's own site.
    var top = cit.by_type.filter(function (t) { return t.type !== 'other' && t.type !== 'own'; })[0];
    var own = cit.by_type.filter(function (t) { return t.type === 'own'; })[0];
    return { main: main, share: share, coverage: coverage, top: top, own: own,
      lead: top ? { pct: share(top.share), kind: top.label.toLowerCase(), you: main ? main.name + '’s own site gets ' + share(own ? own.share : 0) + '.' : '' } : null };
  }

  function sourceTypesHtml(cit, d, colours, opts) {
    var f = sourceTypesFacts(cit, d);
    if (!f) return '';
    opts = opts || {};
    var main = f.main, share = f.share;
    var fill = function (t) { return t === 'own' ? (main && colours[main.name] ? colours[main.name].bg : '#34517A') : t === 'competitors' ? '#C99A3E' : '#6FA0C4'; };
    var biggest = Math.max.apply(null, cit.by_type.map(function (t) { return t.share; })) || 1;
    // Bars are scaled to the biggest kind (the percentage beside each is the real share), so small kinds stay visible.
    var rows = (opts.compact ? cit.by_type.slice(0, 6) : cit.by_type).map(function (t) {
      return '<tr><td><b>' + esc(t.label) + '</b></td>' +
        '<td><div class="bar" style="--bg:' + fill(t.type) + ';height:' + (opts.compact ? 14 : 22) + 'px"><i style="width:' + Math.max(3, Math.round(t.share / biggest * 100)) + '%"></i></div></td>' +
        '<td class="num">' + share(t.share) + '</td>' +
        '<td><small>' + t.domains.map(function (x) { return esc(x.domain) + ' (' + x.answers + ')'; }).join(' · ') + '</small></td></tr>';
    }).join('');
    var lead = f.lead ? '<p style="font-size:' + (opts.compact ? 13 : 17) + 'px;margin:0 0 ' + (opts.compact ? 6 : 14) + 'px"><b>' + f.lead.pct + '</b> of citations go to ' + esc(f.lead.kind) + '. ' + esc(f.lead.you).replace(/^(.*?) gets (\S+)\.$/, '$1 gets <b>$2</b>.') + '</p>' : '';
    return '<h2 class="h2b">What kind of sites the answers cite</h2>' + lead +
      (f.coverage ? (opts.compact ? '<p class="hint" style="margin:0 0 6px">' + esc(f.coverage) + '</p>' : '<div class="banner2" style="margin:0 0 16px">' + esc(f.coverage) + '</div>') : '') +
      '<div class="tblwrap"><table class="tbl"><tr><th>Kind of site</th><th colspan="2">Share of citations</th><th>Biggest sites (answers citing each)</th></tr>' + rows + '</table></div>' +
      (opts.compact ? '' : '<details class="hint" style="margin:-18px 0 30px"><summary style="cursor:pointer">How this is counted</summary>' +
      '<p style="margin:6px 0 0">Each site is counted once per answer. “Best-of &amp; comparison articles” are pages whose address or title reads like “best…”, “top 10…”, “alternatives” or “A vs B”. A site we don’t recognise and that doesn’t look like one of those is “Unclassified”.</p></details>');
  }

  // The same breakdown run by run (tracker): one column per run, newest last. Kinds under 3% in every run are left out.
  function sourceMixTrendHtml(runs, whenFn) {
    var withCit = (runs || []).filter(function (r) { return r.citations && r.citations.by_type && r.citations.by_type.length; });
    if (withCit.length < 2) return '';
    var shown = withCit.slice(-8), latest = shown[shown.length - 1], labels = {}, order = [];
    shown.forEach(function (r) { r.citations.by_type.forEach(function (t) { labels[t.type] = t.label; }); });
    var shareIn = function (r, type) { var t = r.citations.by_type.filter(function (x) { return x.type === type; })[0]; return t ? t.share : 0; };
    Object.keys(labels).forEach(function (type) {
      var top = Math.max.apply(null, shown.map(function (r) { return shareIn(r, type); }));
      if (top >= 0.03 || type === 'own') order.push(type);
    });
    order.sort(function (a, b) { return shareIn(latest, b) - shareIn(latest, a); });
    var head = '<tr><th>Kind of site</th>' + shown.map(function (r) { return '<th class="num">' + esc(whenFn(r.created_at)) + '</th>'; }).join('') + '</tr>';
    var body = order.map(function (type) {
      return '<tr><td><b>' + esc(labels[type]) + '</b></td>' + shown.map(function (r, i) {
        var v = shareIn(r, type), cell = v > 0 && v < 0.01 ? '<1%' : pct(v);
        return '<td class="num">' + (i === shown.length - 1 ? '<b>' + cell + '</b>' : cell) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    return '<h2 class="h2b">Where the answers get their information, run by run</h2>' +
      '<div class="tblwrap"><table class="tbl">' + head + body + '</table></div>' +
      '<p class="hint" style="margin:-18px 0 30px">Share of citations by kind of site, from the answers that showed sources in each run. Only models that search the web show sources, so this follows Perplexity and AI Overviews unless web search is on.</p>';
  }

  // Where each brand ranks in Google's top 10 for each prompt × market, next to how many AI answers named the main brand —
  // as plain data for the page, the PDFs and the slides.
  function googleFacts(g, d) {
    if (!g || !g.rows || !g.rows.length || !d.brands || !d.brands.length) return null;
    var main = d.brands[0], mainHas = g.has_domain.indexOf(main.name) !== -1;
    var placed = d.brands.filter(function (b) { return g.has_domain.indexOf(b.name) !== -1; });
    var missing = d.brands.filter(function (b) { return g.has_domain.indexOf(b.name) === -1; });
    var named = 0, answered = 0, ranked = 0;
    var rows = g.rows.map(function (row) {
      var mine = mainHas ? row.ranks[main.name] : null;
      var rate = row.ai && row.ai.answered ? row.ai.named / row.ai.answered : null;
      if (row.ai) { named += row.ai.named; answered += row.ai.answered; }
      if (mine) ranked++;
      var read = '';
      if (mainHas && rate != null) {
        if (!mine && rate >= 0.5) read = 'AI names you; Google doesn’t rank you';
        else if (mine && mine.rank <= 3 && rate < 0.5) read = 'Google ranks you; AI rarely names you';
      }
      return { prompt: row.prompt, location: row.location, ranks: row.ranks, ai: row.ai, rate: rate, read: read, top: row.top && row.top[0] ? row.top[0].domain : '' };
    });
    var lead = mainHas ? main.name + '’s website is in Google’s top 10 for ' + ranked + ' of ' + rows.length + ' searches' + (answered ? '; AI names it in ' + pct(named / answered) + ' of answers for the same searches' : '') + '.' : 'Add ' + main.name + '’s website to see where it ranks in Google.';
    return { main: main, mainHas: mainHas, placed: placed, missing: missing, rows: rows, ranked: ranked, named: named, answered: answered, lead: lead };
  }

  // "Google next to the AI answers" (Worker: sotuStats.js googleVsAi): for each prompt × market, where each brand's
  // website first appears in Google's top 10 — from the same search as the Google AI Overview answer — beside how many
  // AI answers named the main brand. Says in words when the two disagree. `opts.compact` (the summary PDF): the
  // sentence, then only the rows where the two disagree (or the first few).
  function googleVsAiHtml(g, d, colours, opts) {
    var f = googleFacts(g, d);
    if (!f) return '';
    opts = opts || {};
    var main = f.main;
    var list = f.rows;
    if (opts.compact) { var gaps = f.rows.filter(function (r) { return r.read; }); list = (gaps.length ? gaps : f.rows).slice(0, 4); }
    var body = list.map(function (row) {
      var chips = f.placed.map(function (b) {
        var hit = row.ranks[b.name], col = colours[b.name] || PALETTE[0];
        return hit
          ? '<span class="chip2" title="' + esc(hit.url || '') + '" style="--bg:' + col.bg + ';--fg:' + col.fg + ';font-size:11.5px;padding:2px 7px">' + esc(b.name) + ' #' + hit.rank + '</span>'
          : '<span class="chip2" style="--bg:#f3f3ef;--fg:#8a8a8a;text-decoration:line-through;font-size:11.5px;padding:2px 7px">' + esc(b.name) + '</span>';
      }).join(' ');
      var m = market(row.location);
      return '<tr><td>' + esc(row.prompt) + (row.top ? '<br><small>Google #1: ' + esc(row.top) + '</small>' : '') + '</td>' +
        '<td>' + m.flag + ' ' + esc(m.short) + '</td><td>' + chips + '</td>' +
        '<td class="num">' + (row.ai ? row.ai.named + ' of ' + row.ai.answered + (row.rate != null ? ' · ' + pct(row.rate) : '') : '—') + '</td>' +
        '<td style="font-size:13px">' + esc(row.read) + '</td></tr>';
    }).join('');
    var lead = f.mainHas
      ? '<p style="font-size:' + (opts.compact ? 13 : 17) + 'px;margin:0 0 ' + (opts.compact ? 6 : 14) + 'px"><b>' + esc(main.name) + '</b>’s website is in Google’s top 10 for <b>' + f.ranked + ' of ' + f.rows.length + '</b> searches' +
        (f.answered ? '; AI names it in <b>' + pct(f.named / f.answered) + '</b> of answers for the same searches' : '') + '.</p>'
      : '<p style="margin:0 0 14px">' + esc(f.lead) + '</p>';
    return '<h2 class="h2b">Google next to the AI answers</h2>' + lead +
      '<div class="tblwrap"><table class="tbl"><tr><th>Search</th><th>Market</th><th>Where each website ranks in Google</th><th>AI answers naming ' + esc(main.name) + '</th><th></th></tr>' + body + '</table></div>' +
      '<p class="hint" style="margin:-18px 0 30px">Google’s top 10 is from the same search as the Google AI Overview answer, in the same market. A chip shows where that brand’s website first appears; a struck-through chip means it isn’t in the top 10.' +
      (opts.compact && list.length < f.rows.length ? ' Showing ' + list.length + ' of ' + f.rows.length + ' searches.' : '') +
      (f.missing.length ? ' Add a website for ' + f.missing.map(function (b) { return esc(b.name); }).join(', ') + ' to see where it ranks.' : '') + '</p>';
  }

  var DIM_ORDER = ['ease_of_use', 'power', 'price', 'integrations', 'support', 'reliability', 'scalability', 'enterprise', 'features'];
  var MIN_READ = 5, MIN_MENTIONS = 3;
  var pctNet = function (v) { return Math.round(v * 100) + '%'; };
  // The numbers behind the comparison, shared by the page, the PDFs and the slides: dimensions in a fixed order, the
  // competitors with enough answers to count, each brand's cell, the competitors' average, and the two things worth saying.
  function perceptionModel(p, d) {
    if (!p || !p.dims || !p.dims.length || !d.brands || d.brands.length < 2) return null;
    var main = d.brands[0], mine = p.by_brand[main.name];
    if (!mine || !mine.answers) return null;
    var dims = p.dims.slice().sort(function (a, b) { return DIM_ORDER.indexOf(a.dim) - DIM_ORDER.indexOf(b.dim); });
    var rivals = d.brands.slice(1).filter(function (b) { return p.by_brand[b.name] && p.by_brand[b.name].answers >= MIN_READ; });
    if (!rivals.length) return null;
    var cell = function (name, dim) { var v = p.by_brand[name]; return v && v.dims[dim] ? v.dims[dim] : null; };
    var strong = null, worst = null;
    dims.forEach(function (x) {
      var m = cell(main.name, x.dim); if (!m || m.mentions < MIN_MENTIONS) return;
      var top = null;
      rivals.forEach(function (b) { var c = cell(b.name, x.dim); if (c && c.mentions >= MIN_MENTIONS && (!top || c.net > top.net)) top = { name: b.name, net: c.net }; });
      if (m.net > 0 && (!strong || m.net > strong.mine)) strong = { label: x.label, mine: m.net, rival: top };
      if (top && m.net - top.net < -0.1 && (!worst || m.net - top.net < worst.gap)) worst = { label: x.label, gap: m.net - top.net, mine: m.net, rival: top };
    });
    var mineVals = dims.map(function (x) { var c = cell(main.name, x.dim); return c ? c.net : 0; });
    var rivalVals = dims.map(function (x) {
      var v = rivals.map(function (b) { var c = cell(b.name, x.dim); return c ? c.net : 0; });
      return v.reduce(function (a, b) { return a + b; }, 0) / v.length;
    });
    // The two sentences, as plain text (the page bolds the dimension names itself).
    var lines = [];
    if (strong) {
      var r = strong.rival, gap = r ? strong.mine - r.net : null;
      lines.push({ lead: 'AI links ' + main.name + ' most with ', bold: strong.label, tail: ' (' + pctNet(strong.mine) + ')' +
        (!r ? '.' : gap > 0.1 ? ', ahead of ' + r.name + ' (' + pctNet(r.net) + ').' : gap >= -0.1 ? ' — about level with ' + r.name + ' (' + pctNet(r.net) + ').' : ', but ' + r.name + ' scores ' + pctNet(r.net) + '.') });
    }
    if (worst) lines.push({ lead: 'A rival leads on ', bold: worst.label, tail: ': ' + worst.rival.name + ' ' + pctNet(worst.rival.net) + ' vs ' + main.name + ' ' + pctNet(worst.mine) + '.' });
    return { main: main, mine: mine, dims: dims, rivals: rivals, cell: cell, mineVals: mineVals, rivalVals: rivalVals, lines: lines };
  }

  // "How AI describes you vs your competitors" (Worker: sotuStats.js perceptionStats): per fixed dimension (ease of use,
  // price, integrations…) each brand's net score — favourable minus unfavourable mentions as a share of the answers
  // that name the brand. A radar of you against the competitors' average, a grid of every brand, and the two biggest
  // differences in words. Brands read from fewer than MIN_READ answers are shown faded and left out of the average.
  // `opts.compact` (the summary PDF): the sentences and the radar, without the grid.
  function perceptionHtml(p, d, colours, opts) {
    var m = perceptionModel(p, d);
    if (!m) return '';
    opts = opts || {};
    var main = m.main, dims = m.dims, rivals = m.rivals, cell = m.cell;
    var lines = m.lines.map(function (l) { return '<p style="font-size:17px;margin:0 0 6px">' + esc(l.lead) + '<b>' + esc(l.bold) + '</b>' + esc(l.tail) + '</p>'; }).join('');

    // Radar: you against the average of the competitors with enough answers. Spokes run 0–100% (a negative net draws at 0).
    var radar = '';
    if (dims.length >= 3) {
      var W = 600, H = 410, cx = W / 2, cy = 205, R = 128, n = dims.length;
      var pt = function (i, f) { var a = -Math.PI / 2 + 2 * Math.PI * i / n; return [cx + Math.cos(a) * R * f, cy + Math.sin(a) * R * f]; };
      var clamp = function (v) { return Math.max(0, Math.min(1, v || 0)); };
      var shape = function (vals) { return dims.map(function (x, i) { return pt(i, clamp(vals[i])).map(function (c) { return c.toFixed(1); }).join(','); }).join(' '); };
      var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="How AI describes ' + esc(main.name) + ' compared with its competitors, by dimension" style="max-width:' + (opts.compact ? 460 : 600) + 'px;width:100%;display:block;margin:0 auto 6px">';
      [0.25, 0.5, 0.75, 1].forEach(function (f) { svg += '<polygon points="' + dims.map(function (x, i) { return pt(i, f).map(function (c) { return c.toFixed(1); }).join(','); }).join(' ') + '" fill="none" stroke="#c9c9c9" stroke-width="1"/>'; });
      dims.forEach(function (x, i) {
        var e = pt(i, 1), l = pt(i, 1.17), anchor = Math.abs(l[0] - cx) < 8 ? 'middle' : (l[0] > cx ? 'start' : 'end');
        svg += '<line x1="' + cx + '" y1="' + cy + '" x2="' + e[0].toFixed(1) + '" y2="' + e[1].toFixed(1) + '" stroke="#c9c9c9" stroke-width="1"/>' +
          '<text x="' + l[0].toFixed(1) + '" y="' + (l[1] + 4).toFixed(1) + '" text-anchor="' + anchor + '" style="font-size:14px;fill:#3d3d3d">' + esc(x.label) + '</text>';
      });
      var mc = colours[main.name] || PALETTE[0];
      svg += '<polygon points="' + shape(m.rivalVals) + '" fill="#C99A3E" fill-opacity=".18" stroke="#C99A3E" stroke-width="2.5"/>' +
        '<polygon points="' + shape(m.mineVals) + '" fill="' + mc.bg + '" fill-opacity=".22" stroke="' + mc.bg + '" stroke-width="3"/></svg>';
      radar = svg + '<div class="legend" style="justify-content:center;margin:0 0 ' + (opts.compact ? 8 : 24) + 'px"><span class="chip2" style="--bg:' + mc.bg + ';--fg:' + mc.fg + '">' + esc(main.name) + '</span>' +
        '<span class="chip2" style="--bg:#C99A3E;--fg:#0a0a0a">Competitors’ average</span></div>';
    }
    var head = '<h2 class="h2b">How AI describes ' + esc(main.name) + ' vs competitors</h2>' + lines + (lines ? '<div style="height:10px"></div>' : '') + radar;
    if (opts.compact) return head;

    // Grid: every brand, every dimension.
    var heat = function (v) { return v > 0.2 ? 'rgba(27,112,64,' + (0.12 + 0.4 * Math.min(1, v)).toFixed(2) + ')' : v < -0.2 ? 'rgba(192,50,31,' + (0.12 + 0.4 * Math.min(1, -v)).toFixed(2) + ')' : '#f3f3ef'; };
    var heads = d.brands.map(function (b) {
      var v = p.by_brand[b.name], thin = !v || v.answers < MIN_READ, c = colours[b.name] || PALETTE[0];
      return '<th><span class="dot" style="--bg:' + c.bg + '"></span>' + esc(b.name) + '<br><small style="font-weight:400">' + (v ? v.answers : 0) + ' answers' + (thin ? ' — too few' : '') + '</small></th>';
    }).join('');
    var rows = dims.map(function (x) {
      var vals = d.brands.map(function (b) { var c = cell(b.name, x.dim), v = p.by_brand[b.name]; return c && v && v.answers >= MIN_READ && c.mentions >= MIN_MENTIONS ? c.net : null; });
      var top = Math.max.apply(null, vals.map(function (v) { return v == null ? -9 : v; }));
      return '<tr><td><b>' + esc(x.label) + '</b></td>' + d.brands.map(function (b, i) {
        var c = cell(b.name, x.dim), v = p.by_brand[b.name], thin = !v || v.answers < MIN_READ;
        if (!c) return '<td class="num" style="color:#8a8a8a">—</td>';
        var faded = thin || c.mentions < MIN_MENTIONS, lead = vals[i] != null && vals[i] === top && top > 0.2;
        return '<td class="num" style="background:' + heat(c.net) + (faded ? ';opacity:.55' : '') + '">' + (lead ? '<b>' + pctNet(c.net) + '</b>' : pctNet(c.net)) + ' <small>(' + c.mentions + ')</small></td>';
      }).join('') + '</tr>';
    }).join('');
    return head +
      '<div class="tblwrap"><table class="tbl"><tr><th>Dimension</th>' + heads + '</tr>' + rows + '</table></div>' +
      '<details class="hint" style="margin:-18px 0 30px"><summary style="cursor:pointer">Each cell: favourable minus unfavourable mentions, as a share of that brand’s answers (mentions in brackets). Bold leads the row. How this is read</summary>' +
      '<p style="margin:6px 0 0">So 75% means the point came up favourably in about three of every four answers that name the brand. Faded cells rest on fewer than ' + MIN_MENTIONS + ' mentions, and brands read from fewer than ' + MIN_READ + ' answers are left out of the comparison and the competitors’ average. Each answer is tagged by a small AI model from its own words, so treat small gaps as noise.</p></details>';
  }

  // "What ChatGPT searched for" (Worker: sotuFanout.js): the searches models ran while answering — which vendors they
  // looked up by name, the discovery searches, and (when checked) where each brand ranks for them. `rk`: { google?, bing? }
  // saved rankings; `opts.owner`: show the buttons that check rankings (they cost a few cents); `opts.compact`: PDFs.
  function fanoutHtml(f, rk, d, colours, opts) {
    opts = opts || {}; rk = rk || {};
    if (!f || !f.queries || !f.queries.length || !d.brands.length) return '';
    var main = d.brands[0].name, total = f.queries.reduce(function (t, q) { return t + q.answers; }, 0);
    var lk = f.lookups.filter(function (l) { return l.searches; }).sort(function (a, b) { return b.answers - a.answers; });
    var you = f.lookups.filter(function (l) { return l.brand === main; })[0] || { answers: 0 };
    var h = '<h2 class="h2b">What ChatGPT searched for</h2><p style="margin:0 0 10px">' + f.answers_with_searches + ' answers searched the web while answering — ' + f.queries.length + ' different searches. ' +
      (lk.length ? 'It looked vendors up by name: ' + lk.map(function (l) { return (l.brand === main ? '<b>' + esc(l.brand) + '</b>' : esc(l.brand)) + ' ' + l.answers + '×'; }).join(' · ') + '.' : '') +
      (!you.answers && lk.length ? ' <b>It never looked ' + esc(main) + ' up.</b>' : '') + '</p>';
    if (!opts.compact) {
      var disc = f.queries.filter(function (q) { return q.kind === 'discovery'; }).slice(0, 10);
      if (disc.length) h += '<div class="tblwrap"><table class="tbl"><tr><th>Discovery searches (the ones that decide who gets considered)</th><th>Answers</th><th>Tracked brands in it</th></tr>' + disc.map(function (q) {
        return '<tr><td>' + esc(q.query) + '</td><td class="num">' + q.answers + '</td><td>' + (q.brands.length ? q.brands.map(function (b) { return b === main ? '<b>' + esc(b) + '</b>' : esc(b); }).join(', ') : '—') + '</td></tr>';
      }).join('') + '</table></div>';
      if ((f.other_lookups || []).length) h += '<p class="hint" style="margin:-18px 0 22px">Also looked up by name: ' + f.other_lookups.map(function (o) { return '“' + esc(o.query) + '”'; }).join(' · ') + '.</p>';
    }
    // Rankings for the discovery searches, per engine that has been checked.
    ['google', 'bing'].forEach(function (e) {
      var r = rk[e];
      if (!r || !r.searches) return;
      var ok = r.searches.filter(function (x) { return !x.error; }), E = e === 'google' ? 'Google' : 'Bing';
      var top10 = function (n) { return ok.filter(function (x) { return x.brands[n] && x.brands[n].rank <= 10; }).length; };
      h += '<h3 style="margin:18px 0 8px">Where you rank on ' + E + ' for these searches</h3><p style="margin:0 0 10px">' + esc(main) + ' is on ' + E + '’s first page for <b>' + top10(main) + ' of ' + ok.length + '</b> of them' +
        d.brands.slice(1).map(function (b) { return ' · ' + esc(b.name) + ' ' + top10(b.name); }).join('') + '.</p>';
      if (!opts.compact) h += '<div class="tblwrap"><table class="tbl"><tr><th>Search</th><th>' + esc(main) + '</th><th>Best competitor</th><th>#1 result</th><th>Cited sites in top 20</th></tr>' + ok.slice(0, 15).map(function (x) {
        var comp = d.brands.slice(1).map(function (b) { return { n: b.name, r: x.brands[b.name] }; }).filter(function (c) { return c.r; }).sort(function (a, b) { return a.r.rank - b.r.rank; })[0];
        var mine = x.brands[main];
        return '<tr><td>' + esc(x.query.slice(0, 90)) + '</td><td class="num">' + (mine ? '#' + mine.rank : '—') + '</td><td>' + (comp ? esc(comp.n) + ' #' + comp.r.rank : '—') + '</td><td>' + (x.top[0] ? esc(x.top[0].domain) : '—') + '</td><td class="num">' + x.cited_sites + ' of ' + x.of_sites + '</td></tr>';
      }).join('') + '</table></div>';
      var ex = r.explains || { searches: ok.length, with_cited_site: 0 };
      h += '<p class="hint" style="margin:' + (opts.compact ? '0' : '-18px') + ' 0 22px">' + E + '’s top 20 contained a website the answer went on to cite for ' + ex.with_cited_site + ' of ' + ex.searches + ' searches' +
        (ex.searches && ex.with_cited_site / ex.searches < 0.5 ? ' — so ChatGPT isn’t simply citing what ranks; treat these rankings as context, not the route into the answer.' : ' — rankings and citations line up here, so ranking for these searches is a route into the answer.') + ' Checked ' + ago(r.checked_at) + '.</p>';
    });
    var running = Object.keys(f.running || {});
    if (opts.owner && running.length) h += '<p class="hint" style="margin:0 0 26px">Checking ' + running.map(function (e) { return e === 'google' ? 'Google' : 'Bing'; }).join(' and ') + ' rankings… about two minutes. You can leave this page — they’re saved with the report.</p>';
    else if (opts.owner) {
      var n = f.plan ? f.plan.to_rank : 0;
      if (n) h += '<p style="margin:0 0 26px">' + (!rk.google ? '<button class="btn2 small solid" data-fanrun="google" type="button">Check Google rankings for ' + n + ' searches (about ' + money(n * 0.003) + ')</button> ' : '<button class="btn2 small" data-fanrun="google" type="button">Check Google again</button> ') +
        (!rk.bing ? '<button class="btn2 small" data-fanrun="bing" type="button">Check Bing too (about ' + money(n * 0.004) + ')</button>' : '') + ' <span class="hint" id="fanMsg"></span></p>';
    }
    return h;
  }

  // Agency branding for exports (Worker: branding.js) — the access code's name, logo, accent and white-label choice.
  // Fetched once per page; `refresh` re-reads it after a save.
  var brandingP = null;
  function branding(refresh) {
    if (!brandingP || refresh) brandingP = api('/branding/get').then(function (r) { return r && !r.error ? r : {}; }).catch(function () { return {}; });
    return brandingP;
  }
  // Any image the browser can open (PNG, JPEG, SVG, WebP…) → a PNG of at most 600×200, proportions kept: { data, w, h }.
  // Only this PNG is sent, so the Worker never stores or serves anything but a plain bitmap.
  function logoFromFile(file) {
    return new Promise(function (resolve, reject) {
      var rd = new FileReader();
      rd.onerror = function () { reject(new Error('That file could not be read.')); };
      rd.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('That file isn’t an image this browser can open.')); };
        img.onload = function () {
          var w = img.naturalWidth || 600, h = img.naturalHeight || 200, k = Math.min(1, 600 / w, 200 / h);
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          resolve({ data: c.toDataURL('image/png'), w: c.width, h: c.height });
        };
        img.src = rd.result;
      };
      rd.readAsDataURL(file);
    });
  }
  // The "Your logo on PDFs and slides" panel, filled into `el` (report and tracker pages).
  function brandingPanel(el) {
    var pending = null;   // a new logo chosen but not saved yet; '' = remove
    function paint(br) {
      br = br || {};
      el.innerHTML =
        '<p class="hint" style="margin:0 0 12px">Shown on the PDFs and slide decks made with this access link — including the summary PDF attached to tracker alert emails.</p>' +
        '<div class="brgrid"><div><label for="brName">Agency name</label><input id="brName" type="text" maxlength="80" placeholder="e.g. Northwind Digital" value="' + esc(br.name || '') + '"></div>' +
        '<div><label for="brLogo">Logo</label><input id="brLogo" type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp,image/gif"><div id="brPrev" class="brprev">' +
        (br.logo ? '<img src="' + esc(br.logo) + '" alt="Current logo"> <a href="#" id="brRemove">Remove</a>' : '<span class="hint">No logo yet</span>') + '</div></div></div>' +
        '<div class="brgrid"><div><label for="brAcc">Accent colour</label><div style="display:flex;gap:10px;align-items:center"><input id="brAcc" type="color" value="' + esc(br.accent || '#1e3cff') + '" style="width:56px;height:38px;padding:2px">' +
        '<label style="font-weight:500;display:flex;gap:6px;align-items:center"><input id="brAccOn" type="checkbox"' + (br.accent ? ' checked' : '') + '> Use it instead of ours</label></div></div>' +
        '<div><label class="brwl"><input id="brWhite" type="checkbox"' + (br.white_label ? ' checked' : '') + '><span><b>White label</b><br>Leave “State Of The LLM Union · ' + esc(location.hostname.replace(/^www\./, '')) + '” off the exports.</span></label></div></div>' +
        '<p style="margin:14px 0 0"><button class="btn2 small solid" id="brSave" type="button">Save branding</button> ' + (br.name || br.logo || br.accent ? '<button class="btn2 small" id="brClear" type="button">Remove all</button> ' : '') + '<span class="hint" id="brMsg"></span></p>';
      var q = function (id) { return el.querySelector('#' + id); };
      q('brLogo').onchange = function () {
        var f = this.files && this.files[0];
        if (!f) return;
        logoFromFile(f).then(function (l) { pending = l; q('brPrev').innerHTML = '<img src="' + l.data + '" alt="New logo"> <span class="hint">new — save to keep it</span>'; })
          .catch(function (e) { q('brMsg').textContent = e.message; });
      };
      var rm = q('brRemove'); if (rm) rm.onclick = function (e) { e.preventDefault(); pending = ''; q('brPrev').innerHTML = '<span class="hint">Logo will be removed when you save</span>'; };
      q('brSave').onclick = function () {
        var body = { name: q('brName').value.trim(), accent: q('brAccOn').checked ? q('brAcc').value : '', white_label: q('brWhite').checked };
        if (pending === '') body.logo = '';
        else if (pending) { body.logo = pending.data; body.logo_w = pending.w; body.logo_h = pending.h; }
        q('brSave').disabled = true; q('brMsg').textContent = 'Saving…';
        api('/branding/set', body).then(function (r) {
          if (r.error) { q('brSave').disabled = false; q('brMsg').textContent = r.error; return; }
          pending = null; branding(true); paint(r);
          el.querySelector('#brMsg').textContent = 'Saved — your next PDF or slide deck will use it.';
        });
      };
      var cl = q('brClear'); if (cl) cl.onclick = function () {
        api('/branding/set', { clear: true }).then(function () { pending = null; branding(true); paint({}); el.querySelector('#brMsg').textContent = 'Branding removed.'; });
      };
    }
    el.innerHTML = '<p class="hint">Loading…</p>';
    branding().then(paint);
  }

  // "Share a read-only link" (Worker: share.js) for one report or tracker, filled into `el`: the link opens it without
  // the access code, and can't run or spend anything.
  function sharePanel(el, kind, id) {
    var what = kind === 'tracker' ? 'tracker' : 'report';
    function paint(r) {
      el.innerHTML = r && r.token
        ? '<p class="hint" style="margin:0 0 8px">Anyone with this link can view this ' + what + ' — read-only, without your access code. It can’t start runs or spend anything.</p>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input id="shUrl" type="text" readonly value="' + esc(r.url) + '" style="flex:1;min-width:240px;padding:8px 10px;font-size:14px">' +
          '<button class="btn2 small solid" id="shCopy" type="button">Copy link</button> <button class="btn2 small" id="shOff" type="button">Stop sharing</button></div>'
        : '<p class="hint" style="margin:0 0 8px">Make a link that opens this ' + what + ' read-only, without your access code — for clients and colleagues. It can’t start runs or spend anything, and you can turn it off at any time.</p>' +
          '<button class="btn2 small solid" id="shOn" type="button">Create share link</button>';
      var q = function (x) { return el.querySelector('#' + x); };
      if (q('shOn')) q('shOn').onclick = function () { this.disabled = true; api('/state-of-union/share/create', { kind: kind, id: id }).then(paint); };
      if (q('shCopy')) q('shCopy').onclick = function () {
        var b = this; q('shUrl').select();
        (navigator.clipboard ? navigator.clipboard.writeText(q('shUrl').value) : Promise.reject()).then(function () { b.textContent = 'Copied'; }).catch(function () { document.execCommand('copy'); b.textContent = 'Copied'; });
      };
      if (q('shOff')) q('shOff').onclick = function () { this.disabled = true; api('/state-of-union/share/revoke', { kind: kind, id: id }).then(function () { paint(null); }); };
    }
    el.innerHTML = '<p class="hint">Loading…</p>';
    api('/state-of-union/share/status', { kind: kind, id: id }).then(paint);
  }
  // The agency header on a shared page: logo and "Prepared by", when the owner set branding.
  function sharedHeader(br) {
    if (!br || (!br.logo && !br.name)) return '';
    return '<div class="agencybar">' + (br.logo ? '<img src="' + esc(br.logo) + '" alt="' + esc(br.name || '') + '">' : '<span></span>') + (br.name ? '<span>Prepared by <b>' + esc(br.name) + '</b></span>' : '') + '</div>';
  }

  // Demand weighting (Worker: promptDemand.js). `basis` is 'ai' (AI searches) or 'google'. A prompt × market's weight is its
  // monthly searches on that basis, 0 when unknown.
  function demandWeight(demand, basis, p, m) {
    var e = demand && demand.prompts ? demand.prompts.filter(function (x) { return x.prompt === p; })[0] : null, v = e && e.by_market[m];
    return v ? (basis === 'ai' ? v.ai : v.google) || 0 : 0;
  }
  // Searches a month where the main brand isn't named: Σ over markets of weight × (1 − rate).
  function demandMissed(d, demand, basis, p) {
    var main = d.brands[0], list = answered(d.cells);
    return d.locations.reduce(function (t, m) {
      var r = rate(list.filter(function (c) { return c.prompt === p && c.location === m; }), main.name);
      return t + (r == null ? 0 : demandWeight(demand, basis, p, m) * (1 - r));
    }, 0);
  }
  // AI searches unless none of the prompts has an AI estimate, then Google.
  function demandBasisFor(d, demand) {
    var ai = d.prompts.reduce(function (t, p) { return t + d.locations.reduce(function (u, m) { return u + demandWeight(demand, 'ai', p, m); }, 0); }, 0);
    return ai ? 'ai' : 'google';
  }
  // The weighted-share table and the prompts-by-searches-at-stake table. opts.editable: keyword inputs (the report);
  // opts.compact: the top 3 prompts and a short note (the summary PDF).
  function demandHtml(d, demand, basis, colours, opts) {
    opts = opts || {};
    var main = d.brands[0], list = answered(d.cells);
    var n = function (v) { return v == null ? '—' : Number(v).toLocaleString(); };
    var total = d.prompts.reduce(function (t, p) { return t + d.locations.reduce(function (u, m) { return u + demandWeight(demand, basis, p, m); }, 0); }, 0);
    if (!total) return '<p class="hint">None of these questions has ' + (basis === 'ai' ? 'an AI' : 'a Google') + ' search estimate' + (opts.editable ? ' — try the other basis, or correct the search keywords below' : '') + '.</p>';
    var weighted = function (b) {
      var num = 0, den = 0;
      d.prompts.forEach(function (p) { d.locations.forEach(function (m) {
        var r = rate(list.filter(function (c) { return c.prompt === p && c.location === m; }), b.name), w = demandWeight(demand, basis, p, m);
        if (r != null && w) { num += w * r; den += w; }
      }); });
      return den ? num / den : null;
    };
    var h = '<div class="tblwrap"><table class="tbl"><tr><th>Brand</th><th>Share of answers</th><th>Weighted by ' + (basis === 'ai' ? 'AI' : 'Google') + ' searches</th><th>Difference</th></tr>' + d.brands.map(function (b) {
      var u = rate(list, b.name), w = weighted(b), df = u != null && w != null ? w - u : null;
      return '<tr><td><span class="dot" style="--bg:' + (colours[b.name] || PALETTE[0]).bg + '"></span><b>' + esc(b.name) + '</b>' + (b === main ? ' <small>(you)</small>' : '') + '</td><td class="num">' + pct(u) + '</td><td class="num"><b>' + pct(w) + '</b></td><td class="num">' +
        (df == null || Math.abs(df) < 0.005 ? '—' : (df > 0 ? '▲' : '▼') + Math.round(Math.abs(df) * 100) + ' pts') + '</td></tr>';
    }).join('') + '</table></div>';
    var rows = demand.prompts.map(function (e) {
      var sum = function (k) { return d.locations.reduce(function (t, m) { var v = e.by_market[m]; return v && v[k] != null ? (t || 0) + v[k] : t; }, null); };
      return { e: e, ai: sum('ai'), g: sum('google'), r: rate(list.filter(function (c) { return c.prompt === e.prompt; }), main.name), missed: demandMissed(d, demand, basis, e.prompt) };
    }).sort(function (a, b) { return b.missed - a.missed; });
    if (opts.compact) rows = rows.slice(0, 3);
    h += '<div class="tblwrap"><table class="tbl"><tr><th>Prompt</th><th>Search keyword</th><th>AI searches / mo</th><th>Google searches / mo</th><th>' + esc(main.name) + ' named</th><th>Searches you miss / mo</th></tr>' + rows.map(function (r) {
      var i = d.prompts.indexOf(r.e.prompt);
      var kw = opts.editable
        ? '<input data-kw="' + i + '" value="' + esc(r.e.keyword) + '" style="width:170px;padding:4px 6px;font-size:13px"> <button class="btn2 small" data-kwsave="' + i + '" type="button">Save</button>' + (r.e.edited ? '<br><small>edited</small>' : '')
        : esc(r.e.keyword) + (r.e.edited ? ' <small>(edited)</small>' : '');
      return '<tr><td>' + esc(r.e.prompt) + '</td><td' + (opts.editable ? ' style="white-space:nowrap"' : '') + '>' + kw + '</td><td class="num">' + n(r.ai) + '</td><td class="num">' + n(r.g) + '</td><td class="num">' + pct(r.r) + '</td><td class="num"><b>' + (r.missed ? Math.round(r.missed).toLocaleString() : '0') + '</b></td></tr>';
    }).join('') + '</table></div>';
    var note = opts.compact
      ? 'Top ' + rows.length + ' of ' + demand.prompts.length + ' prompts by searches at stake. Weighted by ' + (basis === 'ai' ? 'AI searches (DataForSEO’s estimate of monthly use in AI tools)' : 'Google searches') + '; “searches you miss” = searches × the share of answers that don’t name ' + esc(main.name) + '.'
      : 'Each prompt is matched to the short keyword people search for the same need' + (opts.editable ? ' (edit it if it’s wrong — trackers keep your edits)' : '') + '. AI searches: DataForSEO’s estimate of monthly use in AI tools, based on Google’s People Also Ask data. Google searches: monthly Google volume. ' +
        (opts.editable ? '' : 'Weighted here by ' + (basis === 'ai' ? 'AI' : 'Google') + ' searches. ') + (d.locations.length > 1 ? 'Summed across this run’s markets. ' : '') + '“Searches you miss” = searches × the share of answers that don’t name ' + esc(main.name) + ' — the value at stake.' + (demand.note ? ' ' + esc(demand.note) + '.' : '');
    return h + '<p class="hint" style="margin:-18px 0 30px">' + note + '</p>';
  }

  // Persona variants (Worker: sotuStats.js personaStats): each brand's rate per buyer, against the plain question.
  function personaName(v) { return v == null ? 'Plain question' : v.charAt(0).toUpperCase() + v.slice(1); }
  function personasHtml(d, colours) {
    var bp = (d.summary || {}).by_persona;
    if (!bp || bp.length < 2 || !d.brands.length) return '';
    var base = bp.filter(function (v) { return v.persona == null; })[0];
    var head = '<tr><th>Brand</th>' + bp.map(function (v) { return '<th>' + esc(personaName(v.persona)) + '<br><small style="font-weight:400">' + v.answers + ' answers</small></th>'; }).join('') + '</tr>';
    var rows = d.brands.map(function (b, bi) {
      return '<tr><td><span class="dot" style="--bg:' + (colours[b.name] || PALETTE[0]).bg + '"></span><b>' + esc(b.name) + '</b>' + (bi === 0 ? ' <small>(you)</small>' : '') + '</td>' + bp.map(function (v) {
        var x = v.by_brand[b.name] || {}, r = x.rate, bg = r == null ? '#f3f3ef' : 'rgba(255,61,0,' + (0.08 + 0.72 * r).toFixed(2) + ')';
        var b0 = base && v !== base ? (base.by_brand[b.name] || {}).rate : null;
        var delta = b0 != null && r != null && Math.abs(r - b0) >= 0.05 ? ' <small>' + (r > b0 ? '▲' : '▼') + Math.round(Math.abs(r - b0) * 100) + '</small>' : '';
        return '<td class="heat" style="background:' + bg + '">' + pct(r) + delta + '<br><small>' + (x.low != null ? Math.round(x.low * 100) + '–' + Math.round(x.high * 100) + '%' : '') + (x.first ? ' · first ' + pct(x.first_rate) : '') + '</small></td>';
      }).join('') + '</tr>';
    }).join('');
    // The buyers where the main brand does best and worst, for a one-line takeaway.
    var main = d.brands[0].name, ps = bp.filter(function (v) { return v.persona != null && (v.by_brand[main] || {}).rate != null; }), take = '';
    if (ps.length > 1) {
      var sorted = ps.slice().sort(function (a, b) { return b.by_brand[main].rate - a.by_brand[main].rate; }), hi = sorted[0], lo = sorted[sorted.length - 1];
      if (hi.by_brand[main].rate > lo.by_brand[main].rate) take = '<p style="margin:0 0 10px">' + esc(main) + ' is named most for <b>' + esc(hi.persona) + '</b> (' + pct(hi.by_brand[main].rate) + ') and least for <b>' + esc(lo.persona) + '</b> (' + pct(lo.by_brand[main].rate) + ').</p>';
    }
    return '<h2 class="h2b">Which buyers name you</h2>' + take + '<div class="tblwrap"><table class="tbl">' + head + rows + '</table></div>' +
      '<p class="hint" style="margin:-18px 0 30px">The same prompts asked as each buyer (“I’m … . What’s the best…?”). Share of answers naming each brand, its likely range, and how often it’s named first. ▲▼ = points above or below the plain question.</p>';
  }

  // "What AI gets wrong about <brand>": fact-check groups from the Worker (sotuStats.js factStats).
  function factsHtml(facts, brand) {
    if (!facts) return '';
    var head = '<h2 class="h2b">What AI gets wrong about ' + esc(brand) + '</h2>';
    if (!facts.groups.length) return head + '<div class="empty2">None of the ' + facts.checked + ' answers that name ' + esc(brand) + ' contradict your fact sheet.</div>';
    return head + '<p class="hint" style="margin:0 0 14px">' + facts.with_issues + ' of ' + facts.checked + ' answers naming ' + esc(brand) +
      ' say something your fact sheet contradicts. Every quote is the model’s own words; the check is done by a small AI model, so confirm before acting.</p>' +
      facts.groups.map(function (g) {
        return '<div style="border:3px solid #0a0a0a;padding:14px 16px;margin:0 0 14px;background:#fff">' +
          '<div style="font-size:13px;text-transform:uppercase;letter-spacing:.05em;font-weight:800">Fact: ' + esc(g.correct) + '</div>' +
          '<div class="hint" style="margin:2px 0 10px">Contradicted in ' + g.answers + ' answer' + (g.answers === 1 ? '' : 's') + ' · ' + g.providers.map(providerLabel).map(esc).join(', ') + '</div>' +
          g.examples.map(function (x) {
            return '<div class="quote" style="--bg:#ff3d00">“' + esc(x.quote.replace(/\*\*|__/g, '').trim()) + '”<br><small>' + esc(x.claim) + ' — ' + esc(providerLabel(x.provider)) + ', ' + esc(x.location) + '</small></div>';
          }).join('') + '</div>';
      }).join('');
  }

  // The fact sheet starter (Worker: sotuFactsDraft.js): drafts lines from the brand's own website into the fact sheet box,
  // keeping whatever is already typed, and lists where each new line came from so it can be checked before saving.
  // o: { textarea, domain, brand, button, msg, list }
  function draftFacts(o) {
    var domain = String(o.domain || '').trim();
    if (!domain) { o.msg.textContent = 'Enter your brand’s website first.'; return Promise.resolve(); }
    o.button.disabled = true; o.msg.textContent = 'Reading your website… (about 15 seconds)'; if (o.list) o.list.innerHTML = '';
    return api('/state-of-union/facts-draft', { domain: domain, brand_name: o.brand || '' }).then(function (r) {
      o.button.disabled = false;
      if (r.error) { o.msg.textContent = r.error; return; }
      var have = o.textarea.value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      var low = have.map(function (l) { return l.toLowerCase(); });
      var add = r.sources.filter(function (x) { return low.indexOf(x.line.toLowerCase()) === -1; });
      var join = function () { return have.concat(add.map(function (x) { return x.line; })).join('\n'); };
      while (add.length && join().length > 1500) add.pop();   // the sheet holds 1,500 characters
      o.textarea.value = join();
      o.textarea.dispatchEvent(new Event('input', { bubbles: true }));
      o.msg.textContent = add.length
        ? 'Drafted ' + add.length + ' line' + (add.length === 1 ? '' : 's') + ' from ' + r.pages.length + ' page' + (r.pages.length === 1 ? '' : 's') + ' of ' + r.domain + ' — read each one, fix anything out of date, then save. Prices and plans change.'
        : (r.lines.length ? 'Nothing new: every fact found on ' + r.domain + ' is already on your sheet.' : 'Those pages state too little to draft from — type the facts in yourself.');
      if (o.list && add.length) o.list.innerHTML = '<details class="hint" open style="margin:8px 0 0"><summary style="cursor:pointer">Where each drafted line came from</summary><ul style="margin:6px 0 0;padding-left:18px">' +
        add.map(function (x) {
          var path = x.page.replace(/^https?:\/\/[^/]+/, '') || '/';
          return '<li style="margin:0 0 4px">' + esc(x.line) + ' — <a href="' + esc(x.page) + '" target="_blank" rel="noopener">' + esc(path) + '</a><br><small>“' + esc(x.evidence) + '”</small></li>';
        }).join('') + '</ul></details>';
    });
  }

  // "What AI says about <brand> — fact-checked" (Worker: factCheck.js readAbout `claims`, grouped in sotuStats.js claimStats):
  // every checkable claim the answers make about the brand, true / false / unverified against the fact sheet. False first,
  // with the answer's own words; unverified means the sheet doesn't cover it. '' when the run has no three-state claims
  // (older runs) — the caller falls back to factsHtml.
  var CLAIM_TOPICS = { pricing: 'Pricing', free_plan: 'Free plan', headquarters: 'Where it’s based', founded: 'Founding', ownership: 'Ownership', certifications: 'Certifications', integrations: 'Integrations', customers: 'Customers', features: 'Features', markets: 'Markets served' };
  // The main line of a claim group, as plain text: the fact-sheet line for a true claim, the answer's claim for a false one,
  // the subject for an unverified one.
  function claimRowText(g) {
    var ex = g.examples && g.examples[0] || {};
    return g.verdict === 'true' ? g.label : g.verdict === 'unverified' && CLAIM_TOPICS[g.topic] ? CLAIM_TOPICS[g.topic] : (ex.claim || g.label);
  }

  function claimsHtml(facts, brand, opts) {
    var c = facts && facts.claims;
    if (!c) return '';
    opts = opts || {};
    var head = '<h2 class="h2b">What AI says about ' + esc(brand) + ' — fact-checked</h2>';
    if (!c.groups.length) return head + '<div class="empty2">None of the ' + c.answers_read + ' answers that name ' + esc(brand) + ' made a claim your fact sheet can check.</div>';
    var look = { 'true': ['✓ TRUE', '#1b7040', '#fff', '#1b7040'], 'false': ['✗ FALSE', '#c0321f', '#fff', '#c0321f'], unverified: ['– UNVERIFIED', '#e4e4de', '#3d3d3d', '#8a8a8a'] };
    var chip = function (v) { var m = look[v]; return '<span class="chip2" style="--bg:' + m[1] + ';--fg:' + m[2] + ';font-size:11.5px;padding:2px 8px;white-space:nowrap">' + m[0] + '</span>'; };
    // The summary PDF: the false and unverified claims (a few of each), and the true ones only in the count.
    var shown = !opts.compact ? c.groups : c.groups.filter(function (g) { return g.verdict === 'false'; }).slice(0, 3).concat(c.groups.filter(function (g) { return g.verdict === 'unverified'; }).slice(0, 3));
    var rows = shown.map(function (g) {
      var ex = g.examples[0] || {};
      var text = esc(claimRowText(g));
      var sub = g.verdict === 'false' ? '<br><small>Your fact sheet: <b>' + esc(g.label) + '</b></small>'
        : g.verdict === 'unverified' ? '<br><small>Not on your fact sheet — add it if it’s true, or check it.</small>' : '';
      var quotes = g.verdict === 'true' ? '' : g.examples.slice(0, opts.compact ? (g.verdict === 'false' ? 1 : 0) : 2).map(function (x) {
        return x.quote ? '<div class="quote" style="--bg:' + look[g.verdict][3] + ';margin:6px 0 0">“' + esc(x.quote.replace(/\*\*|__/g, '').trim()) + '”<br><small>' + esc(providerLabel(x.provider)) + (x.location ? ', ' + esc(x.location) : '') + '</small></div>' : '';
      }).join('');
      return '<tr><td>' + chip(g.verdict) + '</td><td>' + text + sub + quotes + '</td><td class="num">' + g.answers + '</td>' +
        '<td style="font-size:13px">' + g.providers.map(providerLabel).map(esc).join(', ') + '</td></tr>';
    }).join('');
    return head + '<p style="font-size:17px;margin:0 0 14px"><b style="color:#1b7040">' + c.totals['true'] + ' true</b> · <b style="color:#c0321f">' + c.totals['false'] + ' false</b> · <b>' + c.totals.unverified + ' unverified</b>' +
      ' <small style="font-size:14px">claims across the ' + c.answers_read + ' answers that name ' + esc(brand) + '</small></p>' +
      '<div class="tblwrap"><table class="tbl"><tr><th>Verdict</th><th>What the answers say</th><th>Answers</th><th>Models</th></tr>' + rows + '</table></div>' +
      '<p class="hint" style="margin:-18px 0 30px">Each claim is judged by a small AI model against your fact sheet, using the answer’s own words, so confirm before acting. “Unverified” only means your sheet doesn’t cover it — a claim you haven’t checked, not a wrong one.</p>';
  }

  // "How models describe <brand>": per-dimension favourable/unfavourable counts and the answers' own phrases
  // (Worker: factCheck.js readAbout traits, aggregated in sotuStats.js describeStats).
  var GOOD = '#1b7040', BAD = '#c0321f';
  function describeHtml(ds, brand) {
    if (!ds || !ds.dims.length) return '';
    var rows = ds.dims.map(function (d) {
      var w = function (n) { return Math.round(100 * n / ds.answers); };
      var phrases = (d.phrases || []).map(function (p) {
        return '<span style="display:inline-block;margin:2px 4px 2px 0;padding:1px 7px;border:2px solid ' + (p.tone === '-' ? BAD : GOOD) + ';font-size:13px">' + esc(p.phrase) + (p.n > 1 ? ' <small>×' + p.n + '</small>' : '') + '</span>';
      }).join('');
      return '<tr><td><b>' + esc(d.label) + '</b></td>' +
        '<td style="min-width:140px"><div style="display:flex;height:14px;border:2px solid #0a0a0a;background:#f3f3ef"><i style="width:' + w(d.pos) + '%;background:' + GOOD + '"></i><i style="width:' + w(d.neg) + '%;background:' + BAD + '"></i></div></td>' +
        '<td class="num"><span style="color:' + GOOD + '">' + d.pos + ' +</span> / <span style="color:' + BAD + '">' + d.neg + ' −</span></td><td>' + phrases + '</td>' +
        '<td style="font-size:13px">' + (d.models || []).map(function (m) {
          return '<span style="white-space:nowrap">' + esc(providerLabel(m.model)) + (m.pos ? ' <b style="color:' + GOOD + '">+' + m.pos + '</b>' : '') + (m.neg ? ' <b style="color:' + BAD + '">−' + m.neg + '</b>' : '') + '</span>';
        }).join('<br>') + '</td></tr>';
    }).join('');
    var best = (ds.best_for || []).length ? '<p style="margin:0 0 30px"><b>Who they say ' + esc(brand) + ' is best for:</b> ' + ds.best_for.map(function (b) { return '“' + esc(b.phrase) + '”' + (b.n > 1 ? ' ×' + b.n : ''); }).join(' · ') + '</p>' : '';
    return '<h2 class="h2b">How models describe ' + esc(brand) + '</h2><p class="hint" style="margin:0 0 12px">From ' + ds.answers + ' answers that name ' + esc(brand) +
      '. Green: described favourably on that point; red: unfavourably. The chips are the answers’ own words. Tagged by a small AI model.</p>' +
      '<div class="tblwrap"><table class="tbl" style="margin:0 0 12px"><tr><th>Dimension</th><th>Share of answers</th><th>Favourable / unfavourable</th><th>What they say</th><th>Models</th></tr>' + rows + '</table></div>' + best;
  }

  // Tracker: one row per dimension, one column per run (oldest → newest), each cell "favourable / unfavourable".
  function describeTrendHtml(runs, brand, when) {
    var rs = (runs || []).filter(function (r) { return r.describe && r.describe.dims.length; }).slice(-8);
    if (rs.length < 2) return '';
    var dims = [];
    rs.forEach(function (r) { r.describe.dims.forEach(function (d) { if (!dims.some(function (x) { return x.dim === d.dim; })) dims.push({ dim: d.dim, label: d.label }); }); });
    var head = '<tr><th>Dimension</th>' + rs.map(function (r) { return '<th>' + esc(when(r.created_at)) + '</th>'; }).join('') + '</tr>';
    var body = dims.map(function (x) {
      return '<tr><td><b>' + esc(x.label) + '</b></td>' + rs.map(function (r) {
        var d = r.describe.dims.filter(function (y) { return y.dim === x.dim; })[0];
        if (!d) return '<td class="num" style="color:#8a8a8a">—</td>';
        var t = (d.pos - d.neg) / d.mentions;
        var bg = t > 0.2 ? 'rgba(27,112,64,' + (0.12 + 0.4 * t).toFixed(2) + ')' : t < -0.2 ? 'rgba(192,50,31,' + (0.12 - 0.4 * t).toFixed(2) + ')' : '#f3f3ef';
        return '<td class="num" style="background:' + bg + '">' + d.pos + ' / ' + d.neg + '</td>';
      }).join('') + '</tr>';
    }).join('');
    return '<h2 class="h2b">How the description of ' + esc(brand) + ' changes, run by run</h2><p class="hint" style="margin:0 0 12px">Each cell: answers describing ' + esc(brand) +
      ' favourably / unfavourably on that point. Green leans favourable, red unfavourable.</p><div class="tblwrap"><table class="tbl">' + head + body + '</table></div>';
  }

  // The tracker's mention-rate-over-time chart (tracker page and the print/PDF layout). `when` formats a run date.
  function trendChart(d, when) {
    const runs = d.runs, W = 900, H = 320, L = 46, R = 20, T = 16, B = 40;
    const colours = colourMap(d.brands), n = runs.length;
    const x = i => n === 1 ? (L + W - R) / 2 : L + (W - L - R) * i / (n - 1);
    const y = v => T + (H - T - B) * (1 - v);
    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Mention rate over time">';
    [0, .25, .5, .75, 1].forEach(v => { svg += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + Math.round(v * 100) + '%</text>'; });
    svg += '<line class="axis" x1="' + L + '" x2="' + L + '" y1="' + T + '" y2="' + (H - B) + '"/><line class="axis" x1="' + L + '" x2="' + (W - R) + '" y1="' + (H - B) + '" y2="' + (H - B) + '"/>';
    runs.forEach((r, i) => { svg += '<text x="' + x(i) + '" y="' + (H - 14) + '" text-anchor="middle">' + when(r.created_at) + '</text>'; });
  // Your brand's likely range (95%) as a shaded band behind the lines, where runs carry one.
    const main = d.brands[0];
    const band = runs.map((r, i) => { const s = r.by_brand[main.name]; return s && s.low != null ? [x(i), y(s.low), y(s.high)] : null; }).filter(Boolean);
    if (band.length > 1) svg += '<polygon points="' + band.map(p => p[0] + ',' + p[2]).concat(band.slice().reverse().map(p => p[0] + ',' + p[1])).join(' ') + '" fill="' + colours[main.name].bg + '" fill-opacity="0.16"/>';
    else if (band.length === 1) svg += '<line x1="' + band[0][0] + '" x2="' + band[0][0] + '" y1="' + band[0][1] + '" y2="' + band[0][2] + '" stroke="' + colours[main.name].bg + '" stroke-opacity="0.35" stroke-width="14"/>';
  // your brand drawn last so it sits on top
    const order = d.brands.slice(1).concat(d.brands.slice(0, 1));
    order.forEach(b => {
      const pts = runs.map((r, i) => { const s = r.by_brand[b.name]; return s && s.rate != null ? [x(i), y(s.rate), s, r] : null; }).filter(Boolean);
      if (!pts.length) return;
      const c = colours[b.name].bg;
      if (pts.length > 1) svg += '<polyline class="ln" style="stroke:' + c + '" points="' + pts.map(p => p[0] + ',' + p[1]).join(' ') + '"/>';
      pts.forEach(p => { svg += '<circle class="pt" cx="' + p[0] + '" cy="' + p[1] + '" r="7" fill="' + c + '"><title>' + esc(b.name) + ' · ' + when(p[3].created_at) + ' · ' + (p[2].label || Math.round(p[2].rate * 100) + '% (' + p[2].mentioned + ' of ' + p[2].answered + ' answers' + (S.range(p[2]) ? ', likely ' + S.range(p[2]) : '') + ')') + '</title></circle>'; });
    });
    return '<div class="chart">' + svg + '</svg></div>';
  }

  // Brands the answers name that aren't tracked (sotuStats.js discoverBrands). `addable`: show Add buttons.
  function discoveredHtml(list, addable) {
    if (!list || !list.length) return '';
    return '<h2 class="h2b">Brands you’re not tracking</h2><p class="hint" style="margin:0 0 12px">Named in these answers but not on your list. ' +
      (addable ? 'Add one to follow it from the next run.' : 'Add the ones that matter as competitors in your next report or tracker.') + '</p>' +
      '<div class="tblwrap"><table class="tbl"><tr><th>Brand</th><th>Answers naming it</th><th>Named by</th>' + (addable ? '<th></th>' : '') + '</tr>' +
      list.map(function (b) {
        return '<tr><td><b>' + esc(b.name) + '</b>' + (b.variants && b.variants.length ? '<br><small>also ' + b.variants.map(esc).join(', ') + '</small>' : '') + '</td>' +
          '<td class="num">' + b.answers + ' <small>(' + pct(b.share) + ')</small></td><td>' + b.providers.map(providerLabel).map(esc).join(', ') + '</td>' +
          (addable ? '<td><button class="btn2 small" type="button" data-addcomp="' + esc(b.name) + '">Add to tracker</button></td>' : '') + '</tr>';
      }).join('') + '</table></div>';
  }

  // "Download PDF": the Worker prints the print layout (tools/state-of-the-llm-union/print/) in a hosted browser and returns
  // the file. `which` = { id } for a report or { watch } for a tracker, plus summary: true for the ~2-page summary.
  function downloadPdf(which, btn, filename) {
    var label = btn.textContent;
    btn.disabled = true; btn.textContent = 'Making PDF… (up to a minute)';
    return fetch(API + '/state-of-union/pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ code: CODE }, which)) })
      .then(function (r) {
        if ((r.headers.get('Content-Type') || '').indexOf('application/pdf') === -1) return r.json().then(function (d) { throw new Error(d.error || 'The PDF could not be made.'); });
        return r.blob();
      })
      .then(function (blob) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = filename || 'state-of-the-llm-union.pdf';
        document.body.appendChild(a); a.click(); a.remove();
        if (window.BCProjects) window.BCProjects.holdPdf(blob, a.download);   // "Save to project" can keep this PDF
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      })
      .catch(function (e) { alert(e.message); })
      .then(function () { btn.disabled = false; btn.textContent = label; });
  }
  function printUrl(which) {
    return withPreset('/tools/state-of-the-llm-union/print/?k=' + encodeURIComponent(CODE) + (which.watch ? '&w=' + encodeURIComponent(which.watch) : '&id=' + encodeURIComponent(which.id)) + (which.summary ? '&mode=summary' : ''));
  }

  function withPreset(href) {
    if (!PRESET) return href;
    return href + (href.indexOf('?') === -1 ? '?' : '&') + 'preset=' + encodeURIComponent(PRESET);
  }

  window.SOTU = {
    API: API, CODE: CODE, PRESET: PRESET, MARKETS: MARKETS, market: market, PALETTE: PALETTE, colourMap: colourMap,
    esc: esc, highlight: highlight, api: api, answered: answered, rate: rate, avgPosition: avgPosition,
    pct: pct, range: range, personaName: personaName, personasHtml: personasHtml, branding: branding, brandingPanel: brandingPanel, recommendHtml: recommendHtml, visibilityHtml: visibilityHtml, citedHtml: citedHtml, sourceTypesHtml: sourceTypesHtml, sourceTypesFacts: sourceTypesFacts, googleFacts: googleFacts, sourceMixTrendHtml: sourceMixTrendHtml, googleVsAiHtml: googleVsAiHtml, perceptionHtml: perceptionHtml, perceptionModel: perceptionModel, fanoutHtml: fanoutHtml, sharePanel: sharePanel, sharedHeader: sharedHeader, demandWeight: demandWeight, demandMissed: demandMissed, demandBasisFor: demandBasisFor, demandHtml: demandHtml, money: money, factsHtml: factsHtml, claimsHtml: claimsHtml, draftFacts: draftFacts, claimRowText: claimRowText, discoveredHtml: discoveredHtml, describeHtml: describeHtml, describeTrendHtml: describeTrendHtml, trendChart: trendChart, downloadPdf: downloadPdf, printUrl: printUrl, providerLabel: providerLabel, fmtDate: fmtDate, ago: ago, badgeFor: badgeFor, withPreset: withPreset
  };
})();
