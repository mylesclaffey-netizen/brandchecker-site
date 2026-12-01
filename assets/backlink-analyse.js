/* Backlink analyser: reads a list of backlinks (loaded from Brand Checker or uploaded as a CSV)
   and flags spam / link-seller / network footprints, off-topic links, and anchor-text gaps.
   Pure function of its input: no network, no cost. Runs in the browser and in node (tests). */
(function (g) {
  'use strict';

  const SELLER = /\b(pbn|private blog network|buy (cheap )?backlinks?|cheap backlinks?|link[- ]?building (services?|packages?)|premium (pbn|link)|aged domains?|expired domains?|dofollow (article |high[- ]?da )?(links?|backlinks?)|high (da|dr|authority) (links?|backlinks?)|(rank|positions?) (on )?(the )?first page|first page (positions?|google)|seo (authority|rank boost)|quarterlinks|dark side links|t\.me\/|join our telegram|our telegram)/i;
  const OFFTOPIC = /\b(casino|poker|betting|slots?|jackpot|viagra|cialis|stromectol|ivermectin|escort|porn|xxx|payday loans?)\b/i;
  const AUTO_TITLE = /(domain report|url shared|website stats|web directory)/i;
  const AUTO_PATH = /\/(report|share|stats)\/\d+|\/all\/\d+\/\d+\.html/i;
  const RISK_TLD = /\.(click|online|site|xyz|top|icu|website|shop|cloud|buzz|fyi|party|work|rest|monster|cfd|sbs)$/i;
  const GENERIC_SEG = new Set(['page', 'pages', 'blog', 'tag', 'tags', 'category', 'categories', 'p', 'post', 'posts', 'news', 'article', 'articles', 'wp-content', 'uploads', 'en', 'de', 'fr', 'es']);
  const GENERIC_ANCHOR = /^(click here|here|website|visit( (the |our )?(website|site|clinic website))?|visit clinic website|visit website|open website|read more|more|link|source|homepage|home|site|official site|official website|book appointment|learn more|\[\d+\])\W*$/i;
  const PUBLIC_SUFFIX = new Set(['co.uk', 'org.uk', 'com.au', 'co.nz', 'co.in', 'org.in', 'com.br', 'co.za', 'com.mx', 'pages.dev', 'github.io', 'netlify.app', 'vercel.app', 'web.app', 'blogspot.com', 'wordpress.com', 'us.com']);

  const lc = v => String(v == null ? '' : v).toLowerCase();
  const host = u => { try { return new URL(/^https?:\/\//i.test(u) ? u : 'http://' + u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  const rootOf = h => {
    const p = lc(h).split('.');
    if (p.length <= 2) return p.join('.');
    const two = p.slice(-2).join('.');
    return PUBLIC_SUFFIX.has(two) ? p.slice(-3).join('.') : two;
  };
  const normText = t => lc(t).replace(/[^a-zÀ-ɏ\s]/g, ' ').replace(/\s+/g, ' ').trim();
  function pathSig(u) {
    let p; try { p = new URL(/^https?:\/\//i.test(u) ? u : 'http://' + u).pathname; } catch (e) { return ''; }
    p = lc(p).replace(/[0-9a-f]{16,}/g, '~').replace(/\d+/g, '#');
    const segs = p.split('/').filter(Boolean);
    if (segs.length < 2 || !/[#~]/.test(p)) return '';
    const words = segs.map(s => s.replace(/[#~.\-_]|html?|php/g, '')).filter(Boolean);
    if (words.every(w => GENERIC_SEG.has(w))) return '';
    return p;
  }


  /* ---- what kind of link is it: five scores (0-100) and one label ---- */
  const MAP_HOST = /(^|\.)(maps\.apple\.com|mapquest\.com|waze\.com|openstreetmap\.org|mapcarta\.com|wikimapia\.org|here\.com|tomtom\.com|citymaps\.com|g\.page)$/;
  const MAP_PATH = /(\/maps?\/|goo\.gl\/maps|maps\.google)/i;
  const LISTING_HOST = /(^|\.)(yelp\.[a-z.]+|facebook\.com|linkedin\.com|birdeye\.com|trustpilot\.com|bbb\.org|yellowpages\.[a-z.]+|yell\.com|manta\.com|cylex[a-z.-]*|hotfrog\.[a-z.]+|brownbook\.net|foursquare\.com|nextdoor\.com|healthgrades\.com|zocdoc\.com|vitals\.com|webmd\.com|ratemds\.com|angi\.com|angieslist\.com|houzz\.com|thumbtack\.com|tripadvisor\.[a-z.]+|clutch\.co|g2\.com|capterra\.com|glassdoor\.[a-z.]+|gelbeseiten\.de|dasoertliche\.de|11880\.com|europages\.[a-z.]+|kompass\.com|firmy\.cz|zlatestranky\.cz|pagesjaunes\.fr|paginegialle\.it|paginasamarillas\.es|goldenpages\.[a-z.]+|local\.yahoo\.com|superpages\.com|merchantcircle\.com|chamberofcommerce\.com|opendi\.[a-z.]+|cybo\.com|whitepages\.com)$/;
  const SOCIAL_HOST = /(^|\.)(facebook\.com|instagram\.com|linkedin\.com|x\.com|twitter\.com|youtube\.com|pinterest\.[a-z.]+|tiktok\.com|reddit\.com|medium\.com|tumblr\.com)$/;
  const JOB = /(applytojob|indeed\.|ziprecruiter|glassdoor|\/jobs?\/|careers?\b|hiring|job (opening|board)|dental assistant|office manager)/i;
  const DIRLIKE = /(director(y|ies)|listings?\b|find an? |near me|compare|yellow ?pages|business (list|finder)|catalog(ue)?|finder\b|\bbest\b.+\bin\b|\btop \d+|\d+ best)/i;
  const LISTLIKE = /(reviews?|ratings?|opening hours|hours of operation|phone number|\baddress\b|profile|contact (details|us)|book (an )?appointment)/i;
  const LOCAL = /(chamber|council|city of|town of|county|\.gov\b|\.edu\b|school|church|rotary|lions club|gazette|herald|tribune|times\b|news|press|community|association|society)/i;

  function classify(r, ctx) {
    const d = lc(r._d), path = lc((() => { try { return new URL(r.url_from).pathname; } catch (e) { return ''; } })());
    const t = lc(r.title), a = lc(r.anchor), u = lc(r.url_from);
    const hay = t + ' ' + u + ' ' + d;
    const relevant = ctx.kw.length ? ctx.kw.some(s => hay.includes(s)) : false;
    const knownList = LISTING_HOST.test(d);
    const dirlike = DIRLIKE.test(t + ' ' + d + ' ' + path);
    const sc = { geo: null, listings: 0, maps: 0, generic: 0, niche: 0 };
    if (ctx.places.length) {
      sc.geo = Math.min(100, (ctx.places.some(s => lc(t).includes(s)) ? 55 : 0) + (ctx.places.some(s => u.includes(s)) ? 25 : 0) + (ctx.places.some(s => a.includes(s)) ? 20 : 0));
    }
    sc.maps = MAP_HOST.test(d) ? 100 : (MAP_PATH.test(u) ? 60 : (/\/places?\//.test(u) ? 35 : 0));
    sc.listings = knownList ? 90 : (LISTLIKE.test(t) ? (hay.replace(/[^a-z0-9]/g, '').includes(ctx.brand) && ctx.brand ? 75 : 55) : 0);
    sc.generic = dirlike && !relevant ? 70 : (dirlike ? 40 : (knownList ? 30 : 0));
    sc.niche = dirlike && relevant ? 85 : (knownList && relevant ? 60 : 0);
    let kind;
    if (r.verdict === 'spam' || r.verdict === 'suspicious') kind = 'Spam / suspicious';
    else if (sc.maps >= 70) kind = 'Maps';
    else if (SOCIAL_HOST.test(d)) kind = 'Social profile';
    else if (JOB.test(t + ' ' + u)) kind = 'Job board';
    else if (sc.niche >= 70) kind = 'Niche directory';
    else if (knownList || sc.listings >= 75) kind = 'Listing / profile';
    else if (sc.generic >= 60) kind = 'Generic directory';
    else if (sc.listings >= 55) kind = 'Listing / profile';
    else if (LOCAL.test(t + ' ' + d)) kind = 'Local / community / press';
    else kind = 'Editorial / other';
    return { kind, scores: sc };
  }

  /* ---- CSV in: the same columns Brand Checker's own download writes, and most tools' exports ---- */
  function parseCsv(text) {
    text = String(text || '').replace(/^﻿/, '');
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(x => x !== '')) rows.push(row); row = []; }
      else cell += c;
    }
    row.push(cell); if (row.some(x => x !== '')) rows.push(row);
    if (rows.length < 2) return [];
    const head = rows[0].map(h => lc(h).trim());
    const col = (...names) => { for (const n of names) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };
    const ix = {
      from: col('linking page', 'source url', 'url from', 'url_from', 'referring page url'), dom: col('linking domain', 'source domain', 'referring domain', 'domain from'),
      title: col('page title', 'title', 'referring page title'), to: col('links to', 'target url', 'url to', 'url_to'), anchor: col('anchor text', 'anchor', 'link anchor'),
      type: col('link type', 'type'), follow: col('dofollow', 'follow', 'nofollow'), dr: col('domain rank', 'domain rating', 'dr', 'domain score'), pr: col('page rank', 'page rating', 'ur'),
      first: col('first seen'), last: col('last seen'), isnew: col('new'), lost: col('lost')
    };
    if (ix.from < 0 && ix.dom < 0) return [];
    const get = (r, i) => (i >= 0 ? String(r[i] ?? '').trim() : '');
    const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
    return rows.slice(1).map(r => {
      const from = get(r, ix.from), fv = lc(get(r, ix.follow));
      return {
        url_from: from, domain_from: get(r, ix.dom) || host(from), title: get(r, ix.title), url_to: get(r, ix.to), anchor: get(r, ix.anchor), type: get(r, ix.type) || 'anchor',
        dofollow: fv === 'yes' || fv === 'true' || fv === 'dofollow' || fv === '1', domain_rank: num(get(r, ix.dr)), page_rank: num(get(r, ix.pr)),
        first_seen: get(r, ix.first) || null, last_seen: get(r, ix.last) || null, is_new: /^(yes|true|1)$/i.test(get(r, ix.isnew)), is_lost: /^(yes|true|1)$/i.test(get(r, ix.lost))
      };
    }).filter(r => r.url_from || r.domain_from);
  }

  /* ---- the analysis ---- */
  function analyse(links, opts) {
    opts = opts || {};
    const rows = (links || []).map(r => Object.assign({}, r));
    const siteHost = opts.site ? host(opts.site) : (rows.length ? (() => {
      const c = {}; rows.forEach(r => { const h = host(r.url_to); if (h) c[h] = (c[h] || 0) + 1; });
      return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || '';
    })() : '');
    const brand = rootOf(siteHost).split('.')[0].replace(/[^a-z0-9]/g, '');
    const keywords = (opts.keywords || []).map(k => lc(k).trim()).filter(Boolean);
    const kwStems = [...new Set(keywords.flatMap(k => k.split(/[\s,\/&]+/)).map(w => w.replace(/[^a-zÀ-ɏ]/g, '')).filter(w => w.length >= 4).map(w => w.slice(0, 4)))];

    const placeStems = [...new Set((opts.places || []).flatMap(k => lc(k).split(/[\s,\/&]+/)).map(w => w.replace(/[^a-z\u00c0-\u024f]/g, '')).filter(w => w.length >= 4).map(w => w.slice(0, 4)))];

    // repeated templates across different domains: the footprint of a campaign or network
    const titleDoms = {}, anchorDoms = {}, sigDoms = {};
    const add = (m, k, d) => { if (!k) return; (m[k] = m[k] || new Set()).add(d); };
    rows.forEach(r => {
      const d = lc(r.domain_from || host(r.url_from));
      r._d = d;
      r._tn = normText(r.title); r._an = normText(r.anchor); r._sig = pathSig(r.url_from);
      if (r._tn.length >= 12) add(titleDoms, r._tn, d);
      if (r._an.length >= 30) add(anchorDoms, r._an, d);
      add(sigDoms, r._sig, d);
    });
    const rootHosts = {};
    rows.forEach(r => { const rt = rootOf(r._d); (rootHosts[rt] = rootHosts[rt] || new Set()).add(r._d); });

    rows.forEach(r => {
      const why = []; let score = 0;
      const t = r.title || '', a = r.anchor || '';
      const text = t + ' ' + a;
      if (SELLER.test(text)) { score += 65; why.push('Advertises link-building, PBN or aged-domain services'); }
      if (OFFTOPIC.test(text + ' ' + r._d + ' ' + r.url_from)) { score += 25; why.push('Gambling, adult or pharma page, nothing to do with the business'); }
      if (AUTO_TITLE.test(t)) { score += 45; why.push('Auto-generated "report / share / directory" page'); }
      if (AUTO_PATH.test(r.url_from)) { score += 30; why.push('Linking page URL matches a mass-generated pattern'); }
      const nt = titleDoms[r._tn]; if (nt && nt.size >= 3) { score += 40; why.push('Same page title on ' + nt.size + ' different domains'); }
      const na = anchorDoms[r._an]; if (na && na.size >= 3) { score += 30; why.push('Same long anchor text on ' + na.size + ' different domains'); }
      const ns = sigDoms[r._sig]; if (ns && ns.size >= 3) { score += 30; why.push('Same URL pattern on ' + ns.size + ' different domains'); }
      const sib = rootHosts[rootOf(r._d)]; if (sib && sib.size >= 3 && score >= 25) { score += 15; why.push(sib.size + ' subdomains of one site link here'); }
      if (score >= 25 && RISK_TLD.test(r._d)) { score += 10; why.push('Throwaway-style domain ending'); }
      if (score >= 25 && (r.domain_rank === 0 || r.domain_rank == null)) { score += 5; why.push('Domain has no measurable authority'); }
      // topical relevance: only a gentle flag, because directories rarely say much about the business
      if (kwStems.length && score === 0) {
        const hay = lc(t + ' ' + r.url_from + ' ' + r._d);   // the page itself, not the anchor: the anchor is the client's own wording
        const related = kwStems.some(s => hay.includes(s)) || (brand && hay.replace(/[^a-z0-9]/g, '').includes(brand));
        if (!related) { score += 25; why.push('Nothing on the page mentions the business, its services or its place'); }
      }
      r.score = Math.min(100, score);
      r.verdict = score >= 60 ? 'spam' : score >= 30 ? 'suspicious' : score >= 25 ? 'review' : 'ok';
      r.reasons = why;
    });

    const cctx = { kw: kwStems, places: placeStems, brand };
    rows.forEach(r => { const c = classify(r, cctx); r.kind = c.kind; r.scores = c.scores; });

    // domains: worst link decides
    const dom = {};
    rows.forEach(r => {
      const d = dom[r._d] = dom[r._d] || { domain: r._d, links: 0, score: -1, verdict: 'ok', rank: r.domain_rank, reasons: [], kind: r.kind, scores: r.scores, title: r.title, url: r.url_from, dofollow: r.dofollow };
      d.links++;
      if (r.score > d.score) { d.score = r.score; d.verdict = r.verdict; d.reasons = r.reasons; d.kind = r.kind; d.scores = r.scores; d.title = r.title; d.url = r.url_from; }
      if (r.dofollow) d.dofollow = true;
    });
    const doms = Object.values(dom); doms.forEach(d => { if (d.score < 0) d.score = 0; });
    const countV = (arr, v) => arr.filter(x => x.verdict === v).length;

    // clusters worth showing as a group
    const clusters = [];
    const mk = (kind, label, set) => ({ kind, label, domains: set.size, sample: [...set].slice(0, 6) });
    Object.keys(titleDoms).filter(k => titleDoms[k].size >= 3).forEach(k => {
      const ex = rows.find(r => r._tn === k); clusters.push(mk('Same page title', ex.title, titleDoms[k]));
    });
    Object.keys(sigDoms).filter(k => sigDoms[k].size >= 3).forEach(k => clusters.push(mk('Same URL pattern', k, sigDoms[k])));
    Object.keys(anchorDoms).filter(k => anchorDoms[k].size >= 3).forEach(k => {
      const ex = rows.find(r => r._an === k); clusters.push(mk('Same long anchor text', ex.anchor, anchorDoms[k]));
    });
    clusters.sort((x, y) => y.domains - x.domains);

    // anchors, judged on the links that are not spam (spam anchors say nothing about how the site is described)
    const clean = rows.filter(r => r.verdict === 'ok' || r.verdict === 'review');
    const kind = r => {
      const a = lc(r.anchor).trim();
      if (!a) return 'empty';
      if (GENERIC_ANCHOR.test(a)) return 'generic';
      const flat = a.replace(/[^a-z0-9]/g, '');
      if (/^(https?:\/\/)?(www\.)?[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/.test(a) || (siteHost && flat.includes(siteHost.replace(/[^a-z0-9]/g, '')))) return 'url';
      if (brand && flat.includes(brand)) return 'brand';
      if (kwStems.length && kwStems.some(s => a.includes(s))) return 'keyword';
      return 'other';
    };
    const mix = { brand: 0, url: 0, generic: 0, keyword: 0, other: 0, empty: 0 };
    clean.forEach(r => { mix[kind(r)]++; });
    const mine = new Set(clean.map(r => normText(r.anchor)));

    // missed anchors: what a competitor's links say that yours do not
    let missed = [];
    const comp = opts.compLinks || [];
    if (comp.length) {
      const compBrands = [].concat(opts.compSites || opts.compSite || []).map(x => rootOf(host(x)).split('.')[0].replace(/[^a-z0-9]/g, '')).filter(Boolean);
      const by = {};
      comp.forEach(r => {
        const a = normText(r.anchor); const flat = a.replace(/\s/g, '');
        if (a.length < 4 || GENERIC_ANCHOR.test(lc(r.anchor)) || compBrands.some(b => flat.includes(b)) || /\.[a-z]{2,}/.test(lc(r.anchor)) || SELLER.test(r.anchor || '')) return;
        const e = by[a] = by[a] || { anchor: r.anchor, domains: new Set() };
        e.domains.add(lc(r.domain_from || host(r.url_from)));
      });
      missed = Object.values(by).filter(e => !mine.has(normText(e.anchor))).map(e => ({ anchor: e.anchor, domains: e.domains.size })).sort((x, y) => y.domains - x.domains).slice(0, 15);
    }
    // your own wanted phrases with no anchor at all
    const wanted = keywords.filter(k => k.length >= 4).map(k => ({ phrase: k, count: clean.filter(r => normText(r.anchor).includes(normText(k))).length })).filter(w => w.count === 0);

    // where the links land
    const landing = {}, hosts = {};
    rows.forEach(r => {
      let p = '/'; try { p = new URL(r.url_to).pathname || '/'; } catch (e) {}
      if (r.verdict === 'ok' || r.verdict === 'review') landing[p] = (landing[p] || 0) + 1;
      const h = host(r.url_to) + (/^https?:\/\/www\./i.test(r.url_to || '') ? ' (www)' : '');
      hosts[h] = (hosts[h] || 0) + 1;
    });
    const landingList = Object.keys(landing).map(p => ({ path: p, links: landing[p] })).sort((x, y) => y.links - x.links);
    const cleanN = clean.length;
    const pct = n => (cleanN ? Math.round(n / cleanN * 100) : 0);

    const cleanDoms = doms.filter(d => d.verdict === 'ok' || d.verdict === 'review');
    const kinds = {}; cleanDoms.forEach(d => { kinds[d.kind] = (kinds[d.kind] || 0) + 1; });
    const cov = (key) => { const hit = cleanDoms.filter(d => (d.scores[key] || 0) >= 50); return { domains: hit.length, pct: cleanDoms.length ? Math.round(hit.length / cleanDoms.length * 100) : 0, examples: hit.slice(0, 4).map(d => d.domain) }; };
    const coverage = { geo: placeStems.length ? cov('geo') : null, listings: cov('listings'), maps: cov('maps'), generic: cov('generic'), niche: cov('niche') };

    const PLATFORMS = [['Facebook', /(^|\.)facebook\.com$/], ['Instagram', /(^|\.)instagram\.com$/], ['LinkedIn', /(^|\.)linkedin\.com$/], ['X / Twitter', /(^|\.)(x|twitter)\.com$/], ['YouTube', /(^|\.)youtube\.com$/], ['Pinterest', /(^|\.)pinterest\.[a-z.]+$/], ['TikTok', /(^|\.)tiktok\.com$/]];
    const social = PLATFORMS.map(([name, rx]) => {
      const hit = rows.filter(r => (r.verdict === 'ok' || r.verdict === 'review') && rx.test(r._d));
      return { platform: name, links: hit.length, dofollow: hit.some(r => r.dofollow), example: hit[0] ? hit[0].url_from : null };
    });
    // the pages the clean links point at, for the redirect / canonical check
    const tcount = {};
    rows.forEach(r => { if ((r.verdict === 'ok' || r.verdict === 'review') && /^https?:\/\//i.test(r.url_to || '')) tcount[r.url_to] = (tcount[r.url_to] || 0) + 1; });
    const targets = Object.keys(tcount).map(u => ({ url: u, links: tcount[u] })).sort((x, y) => y.links - x.links).slice(0, 25);

    const notes = [];
    const spamShare = rows.length ? Math.round((countV(rows, 'spam') + countV(rows, 'suspicious')) / rows.length * 100) : 0;
    if (spamShare >= 40) notes.push('Most of this profile (' + spamShare + '% of links) is spam or link-seller promotion. Links like these are normally ignored by Google, so treat it as noise to monitor rather than an emergency. A disavow is only worth the effort if you have had a manual action or the volume keeps growing.');
    if (cleanN && pct(mix.keyword) > 30) notes.push('More than 30% of the clean anchors match your target keywords. That can look manufactured; aim for natural, varied wording.');
    if (cleanN && pct(mix.brand + mix.url) > 80) notes.push('Over 80% of the clean anchors are just the brand name or the web address. There is room for descriptive anchors that say what you do and where.');
    const homeShare = landingList.length ? Math.round((landing['/'] || 0) / Math.max(1, cleanN) * 100) : 0;
    if (cleanN >= 5 && homeShare >= 85) notes.push(homeShare + '% of the clean links point at the homepage. Service and location pages earn almost nothing.');
    const hostKeys = Object.keys(hosts).filter(h => !/\(www\)/.test(h));
    const wwwN = Object.keys(hosts).filter(h => /\(www\)/.test(h)).reduce((s, h) => s + hosts[h], 0);
    if (wwwN >= 3 && hostKeys.length && hosts[hostKeys[0]] >= 3) notes.push('Links are split between the www and non-www address. Check that one redirects to the other so none of the strength is lost.');

    return {
      site: siteHost, brand,
      summary: {
        links: rows.length, domains: doms.length, spam: countV(rows, 'spam'), suspicious: countV(rows, 'suspicious'), review: countV(rows, 'review'), ok: countV(rows, 'ok'),
        spamDomains: countV(doms, 'spam'), suspiciousDomains: countV(doms, 'suspicious'), cleanDomains: doms.length - countV(doms, 'spam') - countV(doms, 'suspicious'),
        spamShare, newLinks: rows.filter(r => r.is_new).length, lostLinks: rows.filter(r => r.is_lost).length,
        lostClean: clean.filter(r => r.is_lost).length, dofollowClean: clean.filter(r => r.dofollow).length, clean: cleanN
      },
      links: rows, domains: doms.sort((x, y) => y.score - x.score || y.links - x.links), clusters: clusters.slice(0, 25),
      anchors: { mix, pct: Object.fromEntries(Object.keys(mix).map(k => [k, pct(mix[k])])), missed, wanted, hasComp: comp.length > 0 },
      landing: landingList.slice(0, 12), hosts, notes, kinds, coverage, social, targets
    };
  }


  /* ---- link gap: sites that link to competitors but not to you ---- */
  function gap(own, comps) {
    const mine = new Set(own.links.map(r => rootOf(r._d)));
    const by = {};
    comps.forEach(c => {
      c.res.domains.forEach(d => {
        if (d.verdict !== 'ok' && d.verdict !== 'review') return;
        const root = rootOf(d.domain);
        if (mine.has(root)) return;
        const e = by[root] = by[root] || { domain: d.domain, competitors: new Set(), rank: d.rank, kind: d.kind, scores: d.scores, title: d.title, url: d.url, dofollow: false };
        e.competitors.add(c.site);
        if ((d.rank || 0) > (e.rank || 0)) e.rank = d.rank;
        if (d.dofollow) e.dofollow = true;
      });
    });
    const list = Object.values(by).map(e => ({ domain: e.domain, competitors: [...e.competitors], n: e.competitors.size, rank: e.rank, kind: e.kind, scores: e.scores, title: e.title, url: e.url, dofollow: e.dofollow }))
      .sort((x, y) => y.n - x.n || (y.rank || 0) - (x.rank || 0));
    const byKind = {}; list.forEach(e => { byKind[e.kind] = (byKind[e.kind] || 0) + 1; });
    const kinds = {}; comps.forEach(c => { kinds[c.site] = c.res.kinds; });
    return { domains: list, byKind, compKinds: kinds, sites: comps.map(c => c.site) };
  }

  const disavow = (res, site) => '# Suggested disavow file for ' + site + ' (spam domains only: review before uploading)\n' +
    res.domains.filter(d => d.verdict === 'spam').map(d => 'domain:' + d.domain).sort().join('\n') + '\n';

  g.BLA = { parseCsv, analyse, gap, disavow, host, rootOf };
  if (typeof module !== 'undefined') module.exports = g.BLA;
})(typeof window !== 'undefined' ? window : globalThis);
