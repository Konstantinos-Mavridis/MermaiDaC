/* Copyright (C) 2026 Konstantinos Mavridis - SPDX-License-Identifier: AGPL-3.0-only

   The pattern library: architecture patterns, the 23 design patterns of the "Gang of Four" (GoF),
   and the Enterprise Integration Patterns (EIP). The gallery in MermaiDaC.js shows them.

   A pattern is not a text but a function that writes one, from parameters that the user can change:

     pattern(id, title, description, when to use it, [parameters], (v) => a diagram)

   A diagram is made of the pieces below: flow(...), classes(...), sequence(...) or c4(...). They name
   elements by their label, and the label decides the name in the text: "API gateway" becomes
   APIGateway. So the same label is always the same element, and a pattern that goes into an existing
   diagram can use the elements that are there already and keep clear of the names that are taken. */
const PatternLibrary = (() => {
  'use strict';

  /* ============================================================
     PIECES OF A DIAGRAM
     ============================================================ */
  let names = null;   // key of a label -> its name in the text, for the diagram that is being written
  let taken = null;   // names that can't be given any more
  let known = null;   // key of a label -> name, of the elements in the diagram that this one goes into
  let used = null;    // labels of those that were needed

  const keyOf = (label) => label.trim().toLowerCase();
  // The same label for different elements, such as the API in each of two regions.
  const at = (place, label) => ({ label, key: `${keyOf(place)}\n${keyOf(label)}`, hint: `${label} ${place}` });

  // A group is never the same as an element, even when it has the same title.
  const titled = (title) => ({ label: title, key: `group\n${keyOf(title)}`, hint: title });

  const RESERVED = /^(?:end|graph|flowchart|subgraph|class|namespace|style|state|default|note|participant|actor|box|loop|alt|opt|par|else|rect|critical|break|and|title|direction|click|call|href)$/i;
  function freshName(text) {
    const words = (text.match(/[\p{L}\p{N}]+/gu) || ['Element']).slice(0, 5);
    let name = words.map((w) => w[0].toUpperCase() + w.slice(1)).join('');
    if (/^\p{N}/u.test(name)) name = 'N' + name;
    let unique = name;
    for (let i = 2; taken.has(unique.toLowerCase()) || RESERVED.test(unique); i++) unique = name + i;
    taken.add(unique.toLowerCase());
    return unique;
  }
  // The name of an element in the text.
  function id(item) {
    const { label, key, hint } = typeof item === 'string' ? { label: item, key: keyOf(item), hint: item } : item;
    if (!names.has(key)) {
      const there = known.get(key);
      if (there) used.add(label.trim());
      names.set(key, there || freshName(hint));
    }
    return names.get(key);
  }
  const isThere = (item) => { id(item); return known.has(typeof item === 'string' ? keyOf(item) : item.key); };
  const labelOf = (item) => (typeof item === 'string' ? item : item.label).trim();
  const listOf = (items) => (Array.isArray(items) ? items : [items]);
  const pairs = (from, to) => listOf(from).flatMap((a) => listOf(to).map((b) => [a, b]));

  // Text inside quotes, and text that runs to the end of its line.
  const quoted = (text) => `"${String(text).replace(/"|#(?=\w+;)/g, (c) => (c === '"' ? '#quot;' : '#35;'))}"`;
  const plain = (text) => String(text).replace(/[#;]/g, (c) => (c === '#' ? '#35;' : '#59;'));

  const element = (item, lines) => ({ element: id(item), isThere: isThere(item), lines });
  const link = (ids, line) => ({ ids, lines: [line] });

  /* ---------- Flowcharts ---------- */
  const SHAPES = {
    box: (t) => `[${t}]`, round: (t) => `(${t})`, pill: (t) => `([${t}])`, hex: (t) => `{{${t}}}`, choice: (t) => `{${t}}`,
    store: (t) => `[(${t})]`, parts: (t) => `[[${t}]]`,
    queue: (t) => `@{ shape: h-cyl, label: ${t} }`, message: (t) => `@{ shape: doc, label: ${t} }`, messages: (t) => `@{ shape: docs, label: ${t} }`
  };
  const el = (items, shape = 'box') => listOf(items).map((item) => element(item, [id(item) + SHAPES[shape](quoted(labelOf(item)))]));
  const to = (from, target, label, arrow = '-->') => pairs(from, target).map(([a, b]) =>
    link([id(a), id(b)], `${id(a)} ${arrow}${label ? `|${quoted(label)}|` : ''} ${id(b)}`));
  // One after the other.
  const chain = (items, arrow = '-->') => items.slice(1).map((b, i) => to(items[i], b, '', arrow));
  const group = (title, body, dir) => ({ group: titled(title), title, body: body.flat(Infinity).filter(Boolean), dir });
  const flow = (dir, ...body) => ({ kind: 'flow', dir, body: body.flat(Infinity).filter(Boolean) });

  /* ---------- Class diagrams ---------- */
  function cls(items, members = [], mark = '') {
    return listOf(items).map((item) => {
      const name = id(item);
      const head = `class ${name}${name === labelOf(item) ? '' : `[${quoted(labelOf(item))}]`}`;
      const body = [...(mark ? [`<<${mark}>>`] : []), ...members];
      return element(item, body.length ? [head + ' {', ...body.map((m) => '  ' + m), '}'] : [head]);
    });
  }
  const rel = (from, arrow, target, label) => pairs(from, target).map(([a, b]) =>
    link([id(a), id(b)], `${id(a)} ${arrow} ${id(b)}${label ? ` : ${label}` : ''}`));
  const classes = (...body) => ({ kind: 'class', dir: 'LR', body: body.flat(Infinity).filter(Boolean) });

  /* ---------- Sequence diagrams ---------- */
  const who = (items, kind = 'participant') => listOf(items).map((item) =>
    element(item, [`${kind} ${id(item)}${id(item) === labelOf(item) ? '' : ` as ${plain(labelOf(item))}`}`]));
  const say = (from, target, text, arrow = '->>') => link([id(from), id(target)], `${id(from)}${arrow}${id(target)}: ${plain(text)}`);
  const reply = (from, target, text) => say(from, target, text, '-->>');
  const note = (over, text) => link(listOf(over).map(id), `Note over ${listOf(over).map(id).join(',')}: ${plain(text)}`);
  // block('alt', 'It worked', [...], 'It failed', [...])
  function block(word, ...parts) {
    const lines = [];
    const ids = [];
    for (let i = 0; i < parts.length; i += 2) {
      lines.push(`${i ? (word === 'par' ? 'and' : 'else') : word} ${plain(parts[i])}`);
      for (const part of parts[i + 1].flat(Infinity)) { lines.push(...part.lines.map((l) => '  ' + l)); ids.push(...part.ids); }
    }
    return { ids, lines: [...lines, 'end'] };
  }
  const sequence = (...body) => ({ kind: 'sequence', body: body.flat(Infinity).filter(Boolean) });

  /* ---------- C4 ---------- */
  const c4el = (macro, items, ...texts) => listOf(items).map((item) =>
    element(item, [`${macro}(${[id(item), quoted(labelOf(item)), ...texts.map(quoted)].join(', ')})`]));
  const c4rel = (from, target, ...texts) => pairs(from, target).map(([a, b]) =>
    link([id(a), id(b)], `Rel(${[id(a), id(b), ...texts.map(quoted)].join(', ')})`));
  const boundary = (macro, title, body) => ({ boundary: macro, group: titled(title), title, body: body.flat(Infinity).filter(Boolean) });
  const c4 = (header, ...body) => ({ kind: 'c4', header, body: body.flat(Infinity).filter(Boolean) });

  /* ============================================================
     PARAMETERS
     ============================================================ */
  const name = (key, label, value) => ({ key, label, value, type: 'name' });
  const list = (key, label, value) => ({ key, label, value, type: 'list' });          // "One, Two"
  const sets = (key, label, value) => ({ key, label, value, type: 'sets' });          // "Set: One, Two", one per line
  const choice = (key, label, options) => ({ key, label, options, value: options[0][0], type: 'choice' });
  const flag = (key, label, value = true) => ({ key, label, value, type: 'flag' });

  const MOST = 12;     // of a list: more than that is no pattern any more
  const tidy = (text) => text.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  function items(text) {
    const seen = new Set();
    return text.split(',').map(tidy).filter((t) => t && !seen.has(keyOf(t)) && seen.add(keyOf(t))).slice(0, MOST);
  }
  // What was typed, as the pattern needs it. What is left empty falls back to the example.
  function valueOf(param, raw) {
    const text = raw === undefined ? param.value : raw;
    if (param.type === 'flag') return !!text;
    if (param.type === 'choice') return param.options.some(([v]) => v === text) ? text : param.value;
    if (param.type === 'name') return tidy(text) || param.value;
    if (param.type === 'list') { const found = items(text); return found.length ? found : items(param.value); }
    const read = (t) => t.split('\n').map((line) => {
      const colon = line.indexOf(':');
      return colon === -1 ? [tidy(line), []] : [tidy(line.slice(0, colon)), items(line.slice(colon + 1))];
    }).filter(([title, members]) => title && members.length).slice(0, MOST);
    const found = read(text);
    return found.length ? found : read(param.value);
  }

  const pattern = (id, title, desc, when, params, draw) => ({ id, title, desc, when, params, draw });

  /* ============================================================
     ARCHITECTURE
     ============================================================ */
  const VIEW = choice('view', 'Show as', [['structure', 'Structure'], ['sequence', 'Sequence']]);

  const ARCHITECTURE = [
    { label: 'Enterprise integration', patterns: [
      pattern('api-gateway', 'API Gateway', 'One entrance for all clients, in front of many services.',
        'Clients shouldn’t have to know each service, and sign-in, rate limits and logging belong in one place.',
        [name('gateway', 'Gateway', 'API gateway'), list('clients', 'Clients', 'Web app, Mobile app, Partner'), list('services', 'Services', 'Accounts, Orders, Catalogue'),
          flag('auth', 'Check tokens with an identity provider'), name('idp', 'Identity provider', 'Identity provider')],
        (v) => flow('LR', el(v.clients, 'pill'), el(v.gateway, 'hex'), v.auth && el(v.idp, 'round'), group('Services', [el(v.services)]),
          to(v.clients, v.gateway), to(v.gateway, v.services), v.auth && to(v.gateway, v.idp, 'checks token', '-.->'))),
      pattern('esb', 'Enterprise Service Bus', 'Applications talk through a bus that routes and translates.',
        'Many applications with different protocols and formats have to work together, and the integration logic should be in one place.',
        [name('bus', 'Bus', 'Enterprise service bus'), list('consumers', 'Service consumers', 'Web shop, Mobile app'), list('abilities', 'What the bus does', 'Routing, Transformation, Adapters'),
          list('providers', 'Service providers', 'ERP, CRM, Billing')],
        (v) => flow('LR', el(v.consumers, 'pill'), el(v.bus, 'queue'), group('What the bus does', [el(v.abilities, 'round')]), el(v.providers),
          to(v.consumers, v.bus), to(v.bus, v.abilities, '', '-.-'), to(v.bus, v.providers))),
      pattern('event-bus', 'Event Bus', 'Publishers announce what happened; whoever is interested listens.',
        'Parts of a system should react to each other without knowing each other.',
        [name('bus', 'Event bus', 'Event bus'), list('publishers', 'Publishers', 'Orders, Payments'), list('subscribers', 'Subscribers', 'Shipping, Notifications, Analytics')],
        (v) => flow('LR', el(v.publishers), el(v.bus, 'queue'), el(v.subscribers), to(v.publishers, v.bus, 'publishes'), to(v.bus, v.subscribers, '', '-.->'))),
      pattern('message-broker', 'Message Broker', 'Takes messages in, routes them, and keeps them until they are fetched.',
        'Senders and receivers work at a different pace, or aren’t always online at the same time.',
        [name('broker', 'Broker', 'Message broker'), list('producers', 'Producers', 'Web shop, Back office'), name('exchange', 'Router', 'Exchange'), list('consumers', 'Consumers', 'Billing, Warehouse, Mailer')],
        (v) => flow('LR', el(v.producers), group(v.broker, [el(v.exchange, 'hex'), el(v.consumers.map((c) => `${c} queue`), 'queue'), to(v.exchange, v.consumers.map((c) => `${c} queue`))]), el(v.consumers),
          to(v.producers, v.exchange, 'sends'), v.consumers.map((c) => to(`${c} queue`, c))))
    ] },
    { label: 'Distributed systems', patterns: [
      pattern('saga', 'Saga', 'A transaction across services, as steps that can each be undone.',
        'Several services have to succeed together or not at all, and can’t share a database transaction.',
        [choice('style', 'Coordination', [['orchestration', 'Orchestration'], ['choreography', 'Choreography']]), VIEW,
          name('orchestrator', 'Orchestrator', 'Order saga'), list('steps', 'Steps, in order', 'Reserve stock, Take payment, Ship order')],
        (v) => {
          const back = v.steps.slice(0, -1).reverse();
          if (v.view === 'sequence') {
            if (v.style === 'orchestration') {
              return sequence(who(v.orchestrator), who(v.steps), v.steps.slice(0, -1).map((s) => [say(v.orchestrator, s, 'Do it'), reply(s, v.orchestrator, 'Done')]),
                say(v.orchestrator, v.steps[v.steps.length - 1], 'Do it'),
                block('alt', 'It works', [reply(v.steps[v.steps.length - 1], v.orchestrator, 'Done')],
                  'It fails', [reply(v.steps[v.steps.length - 1], v.orchestrator, 'Failed'), back.map((s) => [say(v.orchestrator, s, 'Undo it'), reply(s, v.orchestrator, 'Undone')])]));
            }
            return sequence(who(v.steps), v.steps.slice(1).map((s, i) => say(v.steps[i], s, 'Done, as an event', '-)')),
              block('opt', 'The last step fails', v.steps.slice(1).map((s, i) => say(s, v.steps[i], 'Failed: undo it', '-)')).reverse()));
          }
          if (v.style === 'orchestration') {
            return flow('LR', el(v.orchestrator, 'hex'), group('Steps', [el(v.steps)]), group('Compensation', [el(back.map((s) => `Undo: ${s}`), 'round')]),
              v.steps.map((s, i) => to(v.orchestrator, s, String(i + 1))), to(v.orchestrator, back.map((s) => `Undo: ${s}`), 'if a step fails', '-.->'));
          }
          return flow('LR', el(v.steps), v.steps.slice(1).map((s, i) => [to(v.steps[i], s, 'done'), to(s, v.steps[i], 'failed: undo', '-.->')]));
        }),
      pattern('cqrs', 'CQRS', 'Separate models for changing data and for reading it.',
        'Reads and writes differ a lot in number, shape or rules, and each should scale by itself.',
        [name('client', 'Client', 'Client'), name('commands', 'Command side', 'Order commands'), name('queries', 'Query side', 'Order queries'), name('write', 'Write store', 'Write model'), name('read', 'Read store', 'Read model'),
          flag('events', 'Update the read store through events'), name('bus', 'Events', 'Order events')],
        (v) => flow('LR', el(v.client, 'pill'), el([v.commands, v.queries]), el(v.write, 'store'), v.events && el(v.bus, 'queue'), el(v.read, 'store'),
          to(v.client, v.commands, 'changes'), to(v.client, v.queries, 'asks'), to(v.commands, v.write),
          v.events ? [to(v.write, v.bus), to(v.bus, v.read, 'updates')] : to(v.write, v.read, 'replicates', '-.->'), to(v.queries, v.read))),
      pattern('event-sourcing', 'Event Sourcing', 'Every change is stored as an event; the state follows from them.',
        'You need a full history, or want to rebuild the state as it was at any time.',
        [name('command', 'Command', 'Place order'), name('aggregate', 'Aggregate', 'Order'), name('store', 'Event store', 'Event store'), list('projections', 'Projections', 'Order list, Sales report'), flag('snapshots', 'Keep snapshots', false)],
        (v) => flow('LR', el(v.command, 'message'), el(v.aggregate, 'hex'), el(v.store, 'store'), v.snapshots && el('Snapshots', 'store'), el(v.projections),
          to(v.command, v.aggregate), to(v.aggregate, v.store, 'appends events'), to(v.store, v.aggregate, 'replays', '-.->'), v.snapshots && to(v.store, 'Snapshots', 'every n events', '-.->'), to(v.store, v.projections, 'updates'))),
      pattern('outbox', 'Transactional Outbox', 'Saves a change and its message together, and sends the message later.',
        'A change in the database and a message about it must never get out of step.',
        [name('service', 'Service', 'Order service'), name('table', 'Table', 'Orders'), name('outbox', 'Outbox', 'Outbox'), name('relay', 'Relay', 'Message relay'), name('broker', 'Broker', 'Message broker'), list('consumers', 'Consumers', 'Shipping, Billing')],
        (v) => flow('LR', el(v.service), group('One transaction', [el([v.table, v.outbox], 'store')]), el(v.relay, 'round'), el(v.broker, 'queue'), el(v.consumers),
          to(v.service, [v.table, v.outbox]), to(v.relay, v.outbox, 'reads', '-.->'), to(v.relay, v.broker, 'publishes'), to(v.broker, v.consumers)))
    ] },
    { label: 'Cloud architecture', patterns: [
      pattern('multi-region', 'Multi-Region', 'The same application in several regions; one of them takes the writes.',
        'Users are spread over the world, and should read from nearby.',
        [name('router', 'Global routing', 'Global DNS'), list('regions', 'Regions, the main one first', 'Europe, US East, Asia'), name('app', 'Application', 'App'), name('db', 'Database', 'Database')],
        (v) => flow('TB', el(v.router, 'hex'), v.regions.map((r, i) => group(r, [el(at(r, v.app)), el(at(r, i ? `${v.db} replica` : v.db), 'store'), to(at(r, v.app), at(r, i ? `${v.db} replica` : v.db), i ? 'reads' : '')])),
          v.regions.map((r) => to(v.router, at(r, v.app))),
          el('Replication', 'round'), to(at(v.regions[0], v.db), 'Replication', 'changes', '-.->'), v.regions.slice(1).map((r) => to(at(r, `${v.db} replica`), 'Replication', 'receives', '-.-')))),
      pattern('active-active', 'Active-Active', 'Every site serves traffic, reads and writes, all the time.',
        'An outage of one site must go unnoticed, and the data can stand being changed in two places.',
        [name('balancer', 'Load balancer', 'Global load balancer'), list('sites', 'Sites', 'Region A, Region B'), name('app', 'Application', 'App'), name('db', 'Database', 'Database')],
        (v) => flow('TB', el(v.balancer, 'hex'), v.sites.map((s) => group(s, [el(at(s, v.app)), el(at(s, v.db), 'store'), to(at(s, v.app), at(s, v.db))])),
          v.sites.map((s) => to(v.balancer, at(s, v.app))), el('Replication', 'round'), v.sites.map((s) => to(at(s, v.db), 'Replication', 'both ways', '<-.->')))),
      pattern('disaster-recovery', 'Disaster Recovery', 'A second site that takes over when the first is lost.',
        'The system may be down for minutes or hours, but not for good. The strategy sets how long, and what it costs.',
        [choice('strategy', 'Strategy', [['warm', 'Warm standby'], ['pilot', 'Pilot light'], ['backup', 'Backup and restore']]), name('router', 'Traffic routing', 'DNS failover'), name('primary', 'Main site', 'Primary region'), name('standby', 'Second site', 'Recovery region'), name('app', 'Application', 'App'), name('db', 'Database', 'Database')],
        (v) => {
          const spare = { warm: `${v.app} (scaled down)`, pilot: `${v.app} (switched off)`, backup: `${v.app} (built when needed)` }[v.strategy];
          const carrier = v.strategy === 'backup' ? 'Nightly backup' : 'Replication';
          const copy = v.strategy === 'backup' ? 'Backups' : `${v.db} replica`;
          return flow('TB', el(v.router, 'hex'), group(v.primary, [el(at(v.primary, v.app)), el(at(v.primary, v.db), 'store'), to(at(v.primary, v.app), at(v.primary, v.db))]),
            group(v.standby, [el(at(v.standby, spare), v.strategy === 'warm' ? 'box' : 'round'), el(at(v.standby, copy), 'store'), to(at(v.standby, spare), at(v.standby, copy), v.strategy === 'backup' ? 'restores' : '', v.strategy === 'warm' ? '-->' : '-.->')]),
            to(v.router, at(v.primary, v.app), 'normally'), to(v.router, at(v.standby, spare), 'after a disaster', '-.->'), 
            el(carrier, 'round'), to(at(v.primary, v.db), carrier, 'changes', '-.->'), to(at(v.standby, copy), carrier, 'receives', '-.-'));
        })
    ] },
    { label: 'Security', patterns: [
      pattern('zero-trust', 'Zero Trust', 'No request is trusted for where it comes from: each one is checked.',
        'People, devices and services reach your systems from anywhere, so a safe inside network no longer exists.',
        [list('subjects', 'Who asks', 'User, Service'), name('pep', 'Enforcement point', 'Access proxy'), name('pdp', 'Decision point', 'Policy engine'), list('signals', 'Signals', 'Identity, Device health, Threat intelligence'), list('resources', 'Resources', 'Application, Data')],
        (v) => flow('LR', el(v.subjects, 'pill'), el(v.pep, 'hex'), group('Control plane', [el(v.signals, 'round'), el(v.pdp, 'choice'), to(v.signals, v.pdp)]), el(v.resources),
          to(v.subjects, v.pep, 'request'), to(v.pep, v.pdp, 'allowed?', '<-.->'), to(v.pep, v.resources, 'only what is needed'))),
      pattern('oauth', 'OAuth 2.0', 'An app gets limited access to an API, without ever seeing a password.',
        'An app acts for a user, or for itself, at an API that another system protects.',
        [choice('flow', 'Flow', [['code', 'Authorization code with PKCE'], ['client', 'Client credentials'], ['device', 'Device code']]), name('user', 'User', 'User'), name('app', 'App', 'App'), name('server', 'Authorization server', 'Authorization server'), name('api', 'API', 'API')],
        (v) => {
          const call = [say(v.app, v.api, 'Request with access token'), reply(v.api, v.app, 'Data')];
          if (v.flow === 'client') return sequence(who([v.app, v.server, v.api]), say(v.app, v.server, 'Client ID and secret'), reply(v.server, v.app, 'Access token'), call);
          if (v.flow === 'device') {
            return sequence(who(v.user, 'actor'), who([v.app, v.server, v.api]), say(v.app, v.server, 'Ask for a device code'), reply(v.server, v.app, 'Device code, user code and address'), reply(v.app, v.user, 'Show the code and the address'),
              say(v.user, v.server, 'Sign in on another device, enter the code'), block('loop', 'Until the user is done', [say(v.app, v.server, 'Device code')]), reply(v.server, v.app, 'Access token'), call);
          }
          return sequence(who(v.user, 'actor'), who([v.app, v.server, v.api]), say(v.user, v.app, 'Sign in'), say(v.app, v.server, 'Authorize, with code challenge'), say(v.server, v.user, 'Ask to sign in and agree'), reply(v.user, v.server, 'Agreed'),
            reply(v.server, v.app, 'Authorization code'), say(v.app, v.server, 'Code and code verifier'), reply(v.server, v.app, 'Access token'), call);
        }),
      pattern('identity-federation', 'Identity Federation', 'People sign in at their own organisation to use another’s application.',
        'Partners or customers should use their own accounts, so that you don’t keep passwords for them.',
        [VIEW, choice('protocol', 'Protocol', [['OpenID Connect', 'OpenID Connect'], ['SAML 2.0', 'SAML 2.0']]), name('user', 'User', 'Employee'), name('home', 'Home organisation', 'Partner company'), name('idp', 'Identity provider', 'Identity provider'), name('host', 'Organisation with the application', 'Our company'), name('broker', 'Federation', 'Federation service'), name('app', 'Application', 'Application')],
        (v) => {
          const proof = v.protocol === 'SAML 2.0' ? 'SAML assertion' : 'ID token';
          if (v.view === 'sequence') {
            return sequence(who(v.user, 'actor'), who([v.app, v.broker, v.idp]), say(v.user, v.app, 'Open'), say(v.app, v.broker, 'Who is this?'), say(v.broker, v.idp, `Sign-in request (${v.protocol})`), say(v.idp, v.user, 'Ask to sign in'), reply(v.user, v.idp, 'Signed in'),
              reply(v.idp, v.broker, proof), reply(v.broker, v.app, 'Token with local roles'), reply(v.app, v.user, 'Welcome'));
          }
          return flow('LR', group(v.home, [el(v.user, 'pill'), el(v.idp, 'hex'), to(v.user, v.idp, 'signs in')]), group(v.host, [el(v.broker, 'hex'), el(v.app), to(v.broker, v.app, 'token')]),
            to(v.idp, v.broker, proof), to(v.broker, v.idp, `trusts (${v.protocol})`, '-.->'));
        })
    ] },
    { label: 'Data architecture', patterns: [
      pattern('data-lakehouse', 'Data Lakehouse', 'One store for raw files and for tables, refined in three layers.',
        'Reports and machine learning should work on the same data, without a copy for each.',
        [list('sources', 'Sources', 'Applications, Files, Events'), name('ingest', 'Ingestion', 'Ingestion'), list('layers', 'Layers', 'Bronze: raw, Silver: cleaned, Gold: curated'), name('catalogue', 'Governance', 'Catalogue'), list('consumers', 'Consumers', 'BI reports, Machine learning')],
        (v) => flow('LR', el(v.sources, 'pill'), el(v.ingest, 'hex'), group('Lakehouse', [el(v.layers, 'store'), chain(v.layers)]), el(v.catalogue, 'round'), el(v.consumers),
          to(v.sources, v.ingest), to(v.ingest, v.layers[0]), to(v.layers[v.layers.length - 1], v.consumers), to(v.catalogue, v.layers[v.layers.length - 1], 'governs', '-.->'))),
      pattern('cdc', 'Change Data Capture', 'Reads a database’s log, and passes on every change as it happens.',
        'Other systems need a database’s changes soon, without extra load on it or changes to the application.',
        [name('app', 'Application', 'Application'), name('db', 'Database', 'Database'), name('connector', 'Connector', 'CDC connector'), name('topic', 'Change events', 'Change events'), list('targets', 'Targets', 'Search index, Cache, Data warehouse')],
        (v) => flow('LR', el(v.app), el(v.db, 'store'), el(v.connector, 'hex'), el(v.topic, 'queue'), el(v.targets, 'store'), to(v.app, v.db, 'writes'), to(v.db, v.connector, 'log', '-.->'), to(v.connector, v.topic), to(v.topic, v.targets))),
      pattern('etl', 'ETL and ELT', 'Brings data from many sources into a warehouse, in batches.',
        'Reports need data from several systems in one form, and it may be some hours old.',
        [choice('order', 'Order', [['etl', 'Transform, then load (ETL)'], ['elt', 'Load, then transform (ELT)']]), list('sources', 'Sources', 'CRM, ERP, Web shop'), name('warehouse', 'Warehouse', 'Data warehouse'), list('marts', 'Data marts', 'Sales, Finance')],
        (v) => (v.order === 'etl'
          ? flow('LR', el(v.sources, 'store'), group('Pipeline', [el(['Extract', 'Transform', 'Load'], 'hex'), chain(['Extract', 'Transform', 'Load'])]), el(v.warehouse, 'store'), el(v.marts), to(v.sources, 'Extract'), to('Load', v.warehouse), to(v.warehouse, v.marts))
          : flow('LR', el(v.sources, 'store'), el(['Extract', 'Load'], 'hex'), group(v.warehouse, [el('Raw data', 'store'), el('Transform', 'hex'), el('Models', 'store'), chain(['Raw data', 'Transform', 'Models'])]), el(v.marts), to(v.sources, 'Extract'), chain(['Extract', 'Load', 'Raw data']), to('Models', v.marts)))),
      pattern('streaming', 'Stream Processing', 'Works on events as they arrive instead of in nightly batches.',
        'A result is only worth something within seconds. Lambda adds a batch layer that corrects it later; Kappa replays the stream instead.',
        [choice('style', 'Architecture', [['kappa', 'Kappa: streams only'], ['lambda', 'Lambda: streams and batches']]), list('sources', 'Sources', 'Sensors, Clicks, Orders'), name('log', 'Event log', 'Event log'), name('speed', 'Stream processor', 'Stream processor'), name('serving', 'Serving store', 'Serving store'), list('consumers', 'Consumers', 'Dashboard, Alerts')],
        (v) => flow('LR', el(v.sources, 'pill'), el(v.log, 'queue'), el(v.speed, 'hex'), v.style === 'lambda' && [el('Data lake', 'store'), el('Batch job', 'hex')], el(v.serving, 'store'), el(v.consumers),
          to(v.sources, v.log), to(v.log, v.speed), v.style === 'kappa' ? to(v.log, v.speed, 'replay', '-.->') : [to(v.log, 'Data lake'), to('Data lake', 'Batch job'), to('Batch job', v.serving, 'exact, later')], to(v.speed, v.serving, v.style === 'lambda' ? 'fast' : ''), to(v.serving, v.consumers)))
    ] },
    { label: 'Software architecture', patterns: [
      pattern('hexagonal', 'Hexagonal Architecture', 'The domain in the middle; everything else plugs in through ports.',
        'The rules of the business should be testable by themselves, and outlive databases and frameworks. Also called ports and adapters.',
        [name('domain', 'Domain', 'Order domain'), list('driving', 'Driving adapters', 'REST API, Message listener, Command line'), list('driven', 'Driven adapters', 'Order database, Payment provider, Mailer'), name('inbound', 'Inbound port', 'Inbound port'), name('outbound', 'Outbound port', 'Outbound port')],
        (v) => flow('LR', el(v.driving), group('Application', [el(v.inbound, 'round'), el(v.domain, 'hex'), el(v.outbound, 'round'), chain([v.inbound, v.domain, v.outbound])]), el(v.driven), to(v.driving, v.inbound), to(v.outbound, v.driven, 'implemented by'))),
      pattern('clean-architecture', 'Clean Architecture', 'Layers around the business rules; dependencies only point inwards.',
        'An application should live long, and its frameworks, user interface and database should stay replaceable.',
        [list('entities', 'Entities', 'Order, Customer'), list('cases', 'Use cases', 'Place order'), list('adapters', 'Interface adapters', 'Controller, Repository'), list('outside', 'Frameworks and drivers', 'Web framework, Database')],
        (v) => flow('LR', group('Frameworks and drivers', [el(v.outside)]), group('Interface adapters', [el(v.adapters)]), group('Use cases', [el(v.cases, 'round')]), group('Entities', [el(v.entities, 'hex')]),
          v.outside.map((o, i) => to(o, v.adapters[i % v.adapters.length])), v.adapters.slice(v.outside.length).map((a) => to(v.outside[0], a)), to(v.adapters, v.cases), to(v.cases, v.entities))),
      pattern('ddd', 'Domain-Driven Design', 'Splits a large domain into contexts, each with a language of its own.',
        'A domain is too large for one model: the same word means different things to different teams.',
        [choice('view', 'Show', [['map', 'Context map'], ['aggregate', 'Aggregate']]), name('core', 'Core context', 'Ordering'), list('supporting', 'Supporting contexts', 'Inventory, Billing'), list('generic', 'Generic contexts', 'Identity'), name('legacy', 'Legacy system', 'Legacy ERP'),
          name('root', 'Aggregate root', 'Order'), list('parts', 'Entities in it', 'OrderLine'), list('values', 'Value objects', 'Money, Address')],
        (v) => (v.view === 'map'
          ? flow('LR', group('Generic', [el(v.generic, 'round')]), group('Core domain', [el(v.core, 'hex')]), group('Supporting', [el(v.supporting)]), el(v.legacy, 'parts'),
            to(v.generic, v.core, 'open host service'), to(v.core, v.supporting, 'customer / supplier'), to(v.legacy, v.core, 'anti-corruption layer', '-.->'))
          : classes(cls(v.root, ['+id', '+status', '+addPart()', '+confirm()'], 'aggregate root'), cls(v.parts, ['+id'], 'entity'), cls(v.values, [], 'value object'), cls(`${v.root}Repository`, [`+find(id) ${id(v.root)}`, `+save(${id(v.root)})`], 'repository'), cls(`${v.root}Confirmed`, ['+occurredAt'], 'domain event'),
            rel(v.root, '*--', v.parts), rel(v.root, '*--', v.values), rel(`${v.root}Repository`, '..>', v.root, 'stores'), rel(v.root, '..>', `${v.root}Confirmed`, 'raises'))))
    ] },
    { label: 'Enterprise architecture', patterns: [
      pattern('c4-views', 'C4 Views', 'One system at three levels: in its surroundings, its containers, its components.',
        'You explain a system to different readers, each at the level of detail they need.',
        [choice('level', 'Level', [['context', '1. System context'], ['container', '2. Containers'], ['component', '3. Components']]), name('person', 'Person', 'Customer'), name('system', 'System', 'Web shop'), list('externals', 'Other systems', 'Payment provider, Mail service'), name('web', 'Web application', 'Web application'), name('api', 'API', 'Shop API'), name('db', 'Database', 'Database'), list('components', 'Components of the API', 'Orders, Catalogue')],
        (v) => {
          if (v.level === 'context') {
            return c4('C4Context', c4el('Person', v.person, 'Uses the system'), c4el('System', v.system, 'What this is about'), c4el('System_Ext', v.externals), c4rel(v.person, v.system, 'Uses'), c4rel(v.system, v.externals, 'Calls'));
          }
          if (v.level === 'container') {
            return c4('C4Container', c4el('Person', v.person, 'Uses the system'), boundary('System_Boundary', v.system, [c4el('Container', v.web, 'JavaScript', 'What people see'), c4el('Container', v.api, 'HTTP', 'What it can do'), c4el('ContainerDb', v.db, 'SQL', 'What it keeps')]), c4el('System_Ext', v.externals),
              c4rel(v.person, v.web, 'Uses'), c4rel(v.web, v.api, 'Calls', 'JSON'), c4rel(v.api, v.db, 'Reads and writes'), c4rel(v.api, v.externals, 'Calls'));
          }
          return c4('C4Component', c4el('Container', v.web, 'JavaScript', 'What people see'), boundary('Container_Boundary', v.api, [c4el('Component', v.components, 'Module')]), c4el('ContainerDb', v.db, 'SQL', 'What it keeps'),
            c4rel(v.web, v.components, 'Calls', 'JSON'), c4rel(v.components, v.db, 'Reads and writes'));
        }),
      pattern('application-landscape', 'Application Landscape', 'All applications by business area, and how they are connected.',
        'You plan changes or look for overlaps, and need to see what there is.',
        [sets('areas', 'Areas and applications', 'Sales: CRM, Web shop\nOperations: ERP, Warehouse system\nFinance: Accounting, Reporting'), flag('hub', 'Connect them through a platform'), name('platform', 'Platform', 'Integration platform')],
        (v) => flow('LR', v.areas.slice(0, Math.ceil(v.areas.length / 2)).map(([area, apps]) => group(area, [el(apps)])), v.hub && el(v.platform, 'hex'), v.areas.slice(Math.ceil(v.areas.length / 2)).map(([area, apps]) => group(area, [el(apps)])),
          v.areas.map(([, apps], i) => (v.hub ? (i < v.areas.length / 2 ? to(apps, v.platform, '', '<-->') : to(v.platform, apps, '', '<-->')) : (i ? to(v.areas[i - 1][1][0], apps[0]) : []))))),
      pattern('capability-map', 'Capability Map', 'What a business does, whatever its teams and systems are.',
        'You discuss strategy or investments, and need a stable picture that doesn’t change with the organisation.',
        [sets('areas', 'Areas and capabilities', 'Customers: Marketing, Sales, Service\nProducts: Design, Pricing, Quality\nSupply: Purchasing, Stock, Delivery\nSupport: Finance, People, IT')],
        (v) => flow('LR', v.areas.map(([area, abilities]) => group(area, [el(abilities.map((a) => at(area, a)), 'round'), chain(abilities.map((a) => at(area, a)), '~~~')], 'LR')), v.areas.slice(2).map(([area, abilities], i) => to(at(v.areas[i][0], v.areas[i][1][v.areas[i][1].length - 1]), at(area, abilities[0]), '', '~~~'))))
    ] }
  ];

  /* ============================================================
     DESIGN PATTERNS (GoF)
     ============================================================ */
  const DESIGN = [
    { label: 'Creational', patterns: [
      pattern('abstract-factory', 'Abstract Factory', 'Creates families of objects that belong together.',
        'A system must work with one of several product families, and never mix them.',
        [name('factory', 'Abstract factory', 'AbstractFactory'), list('factories', 'Concrete factories', 'ConcreteFactory1, ConcreteFactory2'), list('products', 'Abstract products', 'ProductA, ProductB')],
        (v) => classes(cls(v.factory, v.products.map((p) => `+create${id(p)}() ${id(p)}`), 'interface'), cls(v.factories), cls(v.products, [], 'interface'), v.products.map((p) => cls(v.factories.map((_, i) => p + (i + 1)))),
          rel(v.factory, '<|..', v.factories), v.products.map((p) => rel(p, '<|..', v.factories.map((_, i) => p + (i + 1)))), v.factories.map((f, i) => rel(f, '..>', v.products.map((p) => p + (i + 1)), 'creates')))),
      pattern('builder', 'Builder', 'Builds a complex object step by step.',
        'The same construction steps should lead to different results, or a constructor has grown too many parameters.',
        [name('director', 'Director', 'Director'), name('builder', 'Builder', 'Builder'), list('concrete', 'Concrete builders', 'ConcreteBuilder'), name('product', 'Product', 'Product'), list('parts', 'Parts', 'PartA, PartB')],
        (v) => classes(cls(v.director, ['+construct()']), cls(v.builder, v.parts.map((p) => `+build${id(p)}()`), 'interface'), cls(v.concrete, [`+getResult() ${id(v.product)}`]), cls(v.product),
          rel(v.director, 'o-->', v.builder), rel(v.builder, '<|..', v.concrete), rel(v.concrete, '..>', v.product, 'creates'))),
      pattern('factory-method', 'Factory Method', 'Lets subclasses decide which class to create.',
        'A class can’t know beforehand which kind of object it has to create.',
        [name('creator', 'Creator', 'Creator'), list('concrete', 'Concrete creators', 'ConcreteCreator'), name('product', 'Product', 'Product'), list('products', 'Concrete products', 'ConcreteProduct')],
        (v) => classes(cls(v.creator, [`+factoryMethod() ${id(v.product)}*`, '+operation()'], 'abstract'), cls(v.concrete, [`+factoryMethod() ${id(v.product)}`]), cls(v.product, [], 'interface'), cls(v.products),
          rel(v.creator, '<|--', v.concrete), rel(v.product, '<|..', v.products), rel(v.creator, '..>', v.product), v.concrete.map((c, i) => rel(c, '..>', v.products[i % v.products.length], 'creates')))),
      pattern('prototype', 'Prototype', 'Makes new objects by copying an existing one.',
        'Creating an object is costly, or its class is only known while the program runs.',
        [name('client', 'Client', 'Client'), name('prototype', 'Prototype', 'Prototype'), list('concrete', 'Concrete prototypes', 'ConcretePrototype1, ConcretePrototype2')],
        (v) => classes(cls(v.client, ['+operation()']), cls(v.prototype, [`+clone() ${id(v.prototype)}`], 'interface'), cls(v.concrete, [`+clone() ${id(v.prototype)}`]), rel(v.client, '-->', v.prototype, 'copies'), rel(v.prototype, '<|..', v.concrete))),
      pattern('singleton', 'Singleton', 'Makes sure that a class has only one instance.',
        'Exactly one object must coordinate something, and everyone needs to reach it.',
        [name('singleton', 'Singleton', 'Singleton'), name('client', 'Client', 'Client')],
        (v) => classes(cls(v.client), cls(v.singleton, [`-${id(v.singleton)} instance$`, `-${id(v.singleton)}()`, `+getInstance() ${id(v.singleton)}$`, '+operation()']), rel(v.client, '..>', v.singleton, 'uses'), rel(v.singleton, '-->', v.singleton, 'instance')))
    ] },
    { label: 'Structural', patterns: [
      pattern('adapter', 'Adapter', 'Makes a class fit an interface that it wasn’t written for.',
        'You want to use an existing class, but its interface doesn’t match the one you need.',
        [choice('kind', 'Kind', [['object', 'Object adapter'], ['class', 'Class adapter']]), name('client', 'Client', 'Client'), name('target', 'Target', 'Target'), name('adapter', 'Adapter', 'Adapter'), name('adaptee', 'Adaptee', 'Adaptee')],
        (v) => classes(cls(v.client), cls(v.target, ['+request()'], 'interface'), cls(v.adapter, ['+request()']), cls(v.adaptee, ['+specificRequest()']), rel(v.client, '-->', v.target), rel(v.target, '<|..', v.adapter), v.kind === 'object' ? rel(v.adapter, '-->', v.adaptee, 'calls') : rel(v.adaptee, '<|--', v.adapter))),
      pattern('bridge', 'Bridge', 'Separates what something does from how it is done.',
        'Both the abstraction and its implementation should grow by themselves, without a class for each combination.',
        [name('abstraction', 'Abstraction', 'Abstraction'), list('refined', 'Refined abstractions', 'RefinedAbstraction'), name('implementor', 'Implementor', 'Implementor'), list('concrete', 'Concrete implementors', 'ConcreteImplementorA, ConcreteImplementorB')],
        (v) => classes(cls(v.abstraction, ['+operation()']), cls(v.refined), cls(v.implementor, ['+operationImpl()'], 'interface'), cls(v.concrete, ['+operationImpl()']), rel(v.abstraction, 'o-->', v.implementor), rel(v.abstraction, '<|--', v.refined), rel(v.implementor, '<|..', v.concrete))),
      pattern('composite', 'Composite', 'Treats single objects and groups of them alike.',
        'You have a hierarchy of parts and wholes, and clients shouldn’t care which one they deal with.',
        [name('client', 'Client', 'Client'), name('component', 'Component', 'Component'), list('leaves', 'Leaves', 'Leaf'), name('composite', 'Composite', 'Composite')],
        (v) => classes(cls(v.client), cls(v.component, ['+operation()'], 'interface'), cls(v.leaves, ['+operation()']), cls(v.composite, ['+operation()', `+add(${id(v.component)})`, `+remove(${id(v.component)})`]), rel(v.client, '-->', v.component), rel(v.component, '<|..', [...v.leaves, v.composite]), rel(v.composite, 'o-->', v.component, 'children'))),
      pattern('decorator', 'Decorator', 'Adds abilities to an object by wrapping it.',
        'Abilities should be added to single objects, in any combination, without a subclass for each.',
        [name('component', 'Component', 'Component'), name('concrete', 'Concrete component', 'ConcreteComponent'), name('decorator', 'Decorator', 'Decorator'), list('decorators', 'Concrete decorators', 'ConcreteDecoratorA, ConcreteDecoratorB')],
        (v) => classes(cls(v.component, ['+operation()'], 'interface'), cls(v.concrete, ['+operation()']), cls(v.decorator, ['+operation()'], 'abstract'), cls(v.decorators, ['+operation()', '+addedBehaviour()']), rel(v.component, '<|..', [v.concrete, v.decorator]), rel(v.decorator, 'o-->', v.component, 'wraps'), rel(v.decorator, '<|--', v.decorators))),
      pattern('facade', 'Facade', 'One simple interface to a complicated subsystem.',
        'Clients only need a small part of a subsystem, and shouldn’t depend on all of it.',
        [list('clients', 'Clients', 'Client'), name('facade', 'Facade', 'Facade'), list('parts', 'Classes of the subsystem', 'SubsystemA, SubsystemB, SubsystemC')],
        (v) => classes(cls(v.clients), cls(v.facade, ['+operation()']), cls(v.parts, ['+work()']), rel(v.clients, '-->', v.facade), rel(v.facade, '-->', v.parts))),
      pattern('flyweight', 'Flyweight', 'Shares what many objects have in common.',
        'There are very many similar objects, and they take too much memory.',
        [name('client', 'Client', 'Client'), name('factory', 'Factory', 'FlyweightFactory'), name('flyweight', 'Flyweight', 'Flyweight'), name('concrete', 'Shared flyweight', 'ConcreteFlyweight'), name('unshared', 'Unshared flyweight', 'UnsharedFlyweight')],
        (v) => classes(cls(v.client, ['-extrinsicState']), cls(v.factory, ['-pool', `+get(key) ${id(v.flyweight)}`]), cls(v.flyweight, ['+operation(extrinsicState)'], 'interface'), cls(v.concrete, ['-intrinsicState', '+operation(extrinsicState)']), cls(v.unshared, ['-allState', '+operation(extrinsicState)']), rel(v.client, '-->', v.factory), rel(v.factory, 'o-->', v.flyweight, 'shares'), rel(v.flyweight, '<|..', [v.concrete, v.unshared]))),
      pattern('proxy', 'Proxy', 'A stand-in that controls access to an object.',
        'An object is far away, costly to create or protected, and clients shouldn’t notice.',
        [name('client', 'Client', 'Client'), name('subject', 'Subject', 'Subject'), name('real', 'Real subject', 'RealSubject'), name('proxy', 'Proxy', 'Proxy')],
        (v) => classes(cls(v.client), cls(v.subject, ['+request()'], 'interface'), cls(v.real, ['+request()']), cls(v.proxy, [`-${id(v.real)} real`, '+request()']), rel(v.client, '-->', v.subject), rel(v.subject, '<|..', [v.real, v.proxy]), rel(v.proxy, '-->', v.real, 'controls')))
    ] },
    { label: 'Behavioural', patterns: [
      pattern('chain-of-responsibility', 'Chain of Responsibility', 'Passes a request along until somebody handles it.',
        'More than one object may handle a request, and the sender shouldn’t know which.',
        [name('client', 'Client', 'Client'), name('handler', 'Handler', 'Handler'), list('concrete', 'Concrete handlers', 'ConcreteHandler1, ConcreteHandler2')],
        (v) => classes(cls(v.client), cls(v.handler, [`+setNext(${id(v.handler)})`, '+handle(request)'], 'abstract'), cls(v.concrete, ['+handle(request)']), rel(v.client, '-->', v.handler), rel(v.handler, '-->', v.handler, 'next'), rel(v.handler, '<|--', v.concrete))),
      pattern('command', 'Command', 'Turns a request into an object.',
        'Requests should be queued, logged, sent elsewhere or undone.',
        [name('client', 'Client', 'Client'), name('invoker', 'Invoker', 'Invoker'), name('command', 'Command', 'Command'), list('concrete', 'Concrete commands', 'ConcreteCommand'), name('receiver', 'Receiver', 'Receiver')],
        (v) => classes(cls(v.client), cls(v.invoker, [`+setCommand(${id(v.command)})`]), cls(v.command, ['+execute()', '+undo()'], 'interface'), cls(v.concrete, ['+execute()', '+undo()']), cls(v.receiver, ['+action()']), rel(v.client, '..>', v.concrete, 'creates'), rel(v.invoker, 'o-->', v.command), rel(v.command, '<|..', v.concrete), rel(v.concrete, '-->', v.receiver, 'calls'))),
      pattern('interpreter', 'Interpreter', 'Represents the grammar of a small language as classes.',
        'Sentences of a simple language, such as rules or filters, have to be evaluated again and again.',
        [name('client', 'Client', 'Client'), name('context', 'Context', 'Context'), name('expression', 'Expression', 'Expression'), list('terminal', 'Terminal expressions', 'TerminalExpression'), list('nonterminal', 'Composed expressions', 'NonterminalExpression')],
        (v) => classes(cls(v.client), cls(v.context), cls(v.expression, [`+interpret(${id(v.context)})`], 'interface'), cls([...v.terminal, ...v.nonterminal], [`+interpret(${id(v.context)})`]), rel(v.client, '-->', [v.context, v.expression]), rel(v.expression, '<|..', [...v.terminal, ...v.nonterminal]), rel(v.nonterminal, 'o-->', v.expression, 'parts'))),
      pattern('iterator', 'Iterator', 'Goes through a collection without showing how it is built.',
        'Clients should visit all elements of different collections in the same way.',
        [name('client', 'Client', 'Client'), name('aggregate', 'Collection', 'Aggregate'), name('concrete', 'Concrete collection', 'ConcreteAggregate'), name('iterator', 'Iterator', 'Iterator'), name('concreteIterator', 'Concrete iterator', 'ConcreteIterator')],
        (v) => classes(cls(v.client), cls(v.aggregate, [`+createIterator() ${id(v.iterator)}`], 'interface'), cls(v.concrete, [`+createIterator() ${id(v.iterator)}`]), cls(v.iterator, ['+next()', '+hasNext() bool'], 'interface'), cls(v.concreteIterator, ['-position', '+next()', '+hasNext() bool']), rel(v.client, '-->', [v.aggregate, v.iterator]), rel(v.aggregate, '<|..', v.concrete), rel(v.iterator, '<|..', v.concreteIterator), rel(v.concrete, '..>', v.concreteIterator, 'creates'), rel(v.concreteIterator, '-->', v.concrete))),
      pattern('mediator', 'Mediator', 'Objects talk through one in the middle, not to each other.',
        'Many objects depend on each other in ways that are hard to follow.',
        [name('mediator', 'Mediator', 'Mediator'), name('concrete', 'Concrete mediator', 'ConcreteMediator'), name('colleague', 'Colleague', 'Colleague'), list('colleagues', 'Concrete colleagues', 'ConcreteColleague1, ConcreteColleague2')],
        (v) => classes(cls(v.mediator, ['+notify(sender, event)'], 'interface'), cls(v.concrete, ['+notify(sender, event)']), cls(v.colleague, ['+operation()'], 'abstract'), cls(v.colleagues), rel(v.mediator, '<|..', v.concrete), rel(v.colleague, '-->', v.mediator), rel(v.colleague, '<|--', v.colleagues), rel(v.concrete, '-->', v.colleagues))),
      pattern('memento', 'Memento', 'Keeps an earlier state, to go back to it later.',
        'You need undo or checkpoints, and the state should stay private to its object.',
        [name('originator', 'Originator', 'Originator'), name('memento', 'Memento', 'Memento'), name('caretaker', 'Caretaker', 'Caretaker')],
        (v) => classes(cls(v.originator, ['-state', `+save() ${id(v.memento)}`, `+restore(${id(v.memento)})`]), cls(v.memento, ['-state', '+getState()']), cls(v.caretaker, ['-history', '+undo()']), rel(v.originator, '..>', v.memento, 'creates'), rel(v.caretaker, 'o-->', v.memento, 'keeps'), rel(v.caretaker, '-->', v.originator))),
      pattern('observer', 'Observer', 'Tells everyone who is interested when something changes.',
        'A change in one object has to reach others, and it shouldn’t know how many or which.',
        [name('subject', 'Subject', 'Subject'), name('concreteSubject', 'Concrete subject', 'ConcreteSubject'), name('observer', 'Observer', 'Observer'), list('observers', 'Concrete observers', 'ConcreteObserverA, ConcreteObserverB')],
        (v) => classes(cls(v.subject, [`+attach(${id(v.observer)})`, `+detach(${id(v.observer)})`, '+notify()'], 'abstract'), cls(v.concreteSubject, ['-state', '+getState()']), cls(v.observer, ['+update()'], 'interface'), cls(v.observers, ['+update()']), rel(v.subject, 'o-->', v.observer, 'notifies'), rel(v.subject, '<|--', v.concreteSubject), rel(v.observer, '<|..', v.observers), rel(v.observers, '-->', v.concreteSubject, 'reads'))),
      pattern('state', 'State', 'An object behaves differently in each of its states.',
        'Behaviour depends on a state, and the same conditions are repeated in many methods.',
        [name('context', 'Context', 'Context'), name('state', 'State', 'State'), list('states', 'Concrete states', 'ConcreteStateA, ConcreteStateB')],
        (v) => classes(cls(v.context, [`+setState(${id(v.state)})`, '+request()']), cls(v.state, ['+handle()'], 'interface'), cls(v.states, ['+handle()']), rel(v.context, 'o-->', v.state, 'current'), rel(v.state, '<|..', v.states))),
      pattern('strategy', 'Strategy', 'Makes algorithms interchangeable.',
        'There are several ways to do something, and it should be chosen while the program runs.',
        [name('context', 'Context', 'Context'), name('strategy', 'Strategy', 'Strategy'), list('strategies', 'Concrete strategies', 'ConcreteStrategyA, ConcreteStrategyB, ConcreteStrategyC')],
        (v) => classes(cls(v.context, [`+setStrategy(${id(v.strategy)})`, '+execute()']), cls(v.strategy, ['+algorithm()'], 'interface'), cls(v.strategies, ['+algorithm()']), rel(v.context, 'o-->', v.strategy), rel(v.strategy, '<|..', v.strategies))),
      pattern('template-method', 'Template Method', 'Fixes the outline of an algorithm, and leaves steps to subclasses.',
        'Several classes do the same with small differences.',
        [name('base', 'Abstract class', 'AbstractClass'), list('concrete', 'Concrete classes', 'ConcreteClassA, ConcreteClassB'), list('steps', 'Steps', 'stepOne, stepTwo')],
        (v) => {
          const steps = v.steps.map((s) => `#${s.replace(/[^\p{L}\p{N}_]/gu, '') || 'step'}()`);
          return classes(cls(v.base, ['+templateMethod()', ...steps.map((s) => s + '*')], 'abstract'), cls(v.concrete, steps), rel(v.base, '<|--', v.concrete));
        }),
      pattern('visitor', 'Visitor', 'Adds operations to a set of classes without changing them.',
        'The classes rarely change, but new operations on them are needed often.',
        [name('visitor', 'Visitor', 'Visitor'), list('visitors', 'Concrete visitors', 'ConcreteVisitor1, ConcreteVisitor2'), name('element', 'Element', 'Element'), list('elements', 'Concrete elements', 'ElementA, ElementB')],
        (v) => classes(cls(v.visitor, v.elements.map((e) => `+visit${id(e)}(${id(e)})`), 'interface'), cls(v.visitors), cls(v.element, [`+accept(${id(v.visitor)})`], 'interface'), cls(v.elements, [`+accept(${id(v.visitor)})`]), rel(v.visitor, '<|..', v.visitors), rel(v.element, '<|..', v.elements), rel(v.element, '..>', v.visitor, 'accepts')))
    ] }
  ];

  /* ============================================================
     ENTERPRISE INTEGRATION PATTERNS (EIP)
     ============================================================ */
  const SENDER = name('sender', 'Sender', 'Sender');
  const RECEIVER = name('receiver', 'Receiver', 'Receiver');
  const CHANNEL = name('channel', 'Channel', 'Channel');
  const IN = name('input', 'Channel in', 'Incoming');
  const OUT = name('output', 'Channel out', 'Outgoing');

  const INTEGRATION = [
    { label: 'Channels', patterns: [
      pattern('point-to-point-channel', 'Point-to-Point Channel', 'Each message reaches exactly one receiver.',
        'A message is a task that must be done once, even if several receivers are listening.',
        [SENDER, CHANNEL, RECEIVER],
        (v) => flow('LR', el(v.sender), el(v.channel, 'queue'), el(v.receiver), to(v.sender, v.channel, 'order 3, 2, 1'), to(v.channel, v.receiver, 'order 1'))),
      pattern('publish-subscribe-channel', 'Publish-Subscribe Channel', 'Every subscriber gets its own copy of each message.',
        'Several receivers need to know about the same event.',
        [name('publisher', 'Publisher', 'Publisher'), name('channel', 'Channel', 'Address changed'), list('subscribers', 'Subscribers', 'Subscriber A, Subscriber B, Subscriber C')],
        (v) => flow('LR', el(v.publisher), el(v.channel, 'queue'), el(v.subscribers), to(v.publisher, v.channel), to(v.channel, v.subscribers, 'copy'))),
      pattern('datatype-channel', 'Datatype Channel', 'One channel for each type of message.',
        'Receivers should know what a message is from the channel it comes from.',
        [SENDER, list('types', 'Types', 'Query, Price quote, Purchase order'), RECEIVER],
        (v) => flow('LR', el(v.sender), el(v.types.map((t) => `${t} channel`), 'queue'), el(v.receiver), to(v.sender, v.types.map((t) => `${t} channel`)), to(v.types.map((t) => `${t} channel`), v.receiver))),
      pattern('invalid-message-channel', 'Invalid Message Channel', 'A receiver puts messages it can’t make sense of aside.',
        'A malformed message shouldn’t block the others, nor disappear.',
        [SENDER, CHANNEL, RECEIVER, name('invalid', 'Channel for invalid messages', 'Invalid messages')],
        (v) => flow('LR', el(v.sender), el(v.channel, 'queue'), el(v.receiver), el(v.invalid, 'queue'), to(v.sender, v.channel), to(v.channel, v.receiver), to(v.receiver, v.invalid, 'can’t read it', '-.->'))),
      pattern('dead-letter-channel', 'Dead Letter Channel', 'The messaging system moves what it can’t deliver to a channel of its own.',
        'A message can’t be delivered, or fails again and again, and somebody has to look at it.',
        [SENDER, CHANNEL, RECEIVER, name('dead', 'Dead letter channel', 'Dead letters'), name('operator', 'Who looks at them', 'Operator')],
        (v) => flow('LR', el(v.sender), el(v.channel, 'queue'), el(v.receiver), el(v.dead, 'queue'), el(v.operator, 'pill'), to(v.sender, v.channel), to(v.channel, v.receiver, 'delivers'), to(v.channel, v.dead, 'can’t deliver', '-.->'), to(v.dead, v.operator))),
      pattern('guaranteed-delivery', 'Guaranteed Delivery', 'Messages are stored on disk until they have arrived.',
        'No message may be lost, even if a system fails.',
        [SENDER, CHANNEL, RECEIVER],
        (v) => flow('LR', group('Computer 1', [el(v.sender), el('Store 1', 'store'), to(v.sender, 'Store 1', 'saves first')]), el(v.channel, 'queue'), group('Computer 2', [el('Store 2', 'store'), el(v.receiver), to('Store 2', v.receiver)]), to('Store 1', v.channel), to(v.channel, 'Store 2'))),
      pattern('channel-adapter', 'Channel Adapter', 'Connects an application to messaging that knows nothing of it.',
        'An application can’t be changed, but has an interface or a database that can be used.',
        [name('app', 'Application', 'Application'), name('adapter', 'Adapter', 'Channel adapter'), CHANNEL],
        (v) => flow('LR', el(v.app), el(v.adapter, 'hex'), el(v.channel, 'queue'), to(v.app, v.adapter, 'API, files or data', '<-->'), to(v.adapter, v.channel, 'messages', '<-->'))),
      pattern('messaging-bridge', 'Messaging Bridge', 'Connects two messaging systems, so that messages reach both.',
        'Parts of a company use different messaging systems.',
        [name('one', 'Messaging system 1', 'Messaging system 1'), name('bridge', 'Bridge', 'Messaging bridge'), name('two', 'Messaging system 2', 'Messaging system 2'), list('channels', 'Channels', 'Orders, Invoices')],
        (v) => flow('LR', group(v.one, [el(v.channels.map((c) => at(v.one, c)), 'queue')]), el(v.bridge, 'hex'), group(v.two, [el(v.channels.map((c) => at(v.two, c)), 'queue')]), to(v.channels.map((c) => at(v.one, c)), v.bridge, '', '<-->'), to(v.bridge, v.channels.map((c) => at(v.two, c)), '', '<-->'))),
      pattern('message-bus', 'Message Bus', 'All applications share one set of channels and message formats.',
        'Applications should be added and removed without affecting the others.',
        [name('bus', 'Bus', 'Message bus'), list('apps', 'Applications', 'Web shop, CRM, ERP, Billing')],
        (v) => flow('LR', el(v.apps.slice(0, Math.ceil(v.apps.length / 2))), el(v.bus, 'queue'), el(v.apps.slice(Math.ceil(v.apps.length / 2))), to(v.apps.slice(0, Math.ceil(v.apps.length / 2)), v.bus, '', '<-->'), to(v.bus, v.apps.slice(Math.ceil(v.apps.length / 2)), '', '<-->')))
    ] },
    { label: 'Messages', patterns: [
      pattern('message-types', 'Command, Document, Event', 'What a message is for: to ask for something, pass on data, or tell what happened.',
        'You design a message and want its purpose to be clear.',
        [choice('kind', 'Message', [['command', 'Command message'], ['document', 'Document message'], ['event', 'Event message']]), SENDER, RECEIVER],
        (v) => {
          const text = { command: 'Command: get last price', document: 'Document: purchase order', event: 'Event: price changed' }[v.kind];
          return flow('LR', el(v.sender), el(text, 'message'), el(v.receiver), to(v.sender, text), to(text, v.receiver, { command: 'does it', document: 'uses the data', event: 'reacts, or not' }[v.kind], v.kind === 'event' ? '-.->' : '-->'));
        }),
      pattern('request-reply', 'Request-Reply', 'A pair of messages, each on a channel of its own.',
        'A sender needs an answer, but shouldn’t have to wait for it.',
        [VIEW, name('requestor', 'Requestor', 'Requestor'), name('replier', 'Replier', 'Replier'), name('request', 'Request channel', 'Requests'), name('reply', 'Reply channel', 'Replies')],
        (v) => (v.view === 'sequence'
          ? sequence(who([v.requestor, v.request, v.reply, v.replier]), say(v.requestor, v.request, 'Request', '-)'), say(v.request, v.replier, 'Request', '-)'), say(v.replier, v.reply, 'Reply', '-)'), say(v.reply, v.requestor, 'Reply', '-)'))
          : flow('LR', el(v.requestor), el([v.request, v.reply], 'queue'), el(v.replier), to(v.requestor, v.request), to(v.request, v.replier), to(v.replier, v.reply), to(v.reply, v.requestor)))),
      pattern('return-address', 'Return Address', 'A request says which channel the reply should go to.',
        'Several requestors share one replier.',
        [list('requestors', 'Requestors', 'Requestor 1, Requestor 2'), name('request', 'Request channel', 'Requests'), name('replier', 'Replier', 'Replier')],
        (v) => flow('LR', el(v.requestors), el(v.request, 'queue'), el(v.replier), el(v.requestors.map((r) => `Replies to ${r}`), 'queue'), v.requestors.map((r, i) => to(r, v.request, `reply to ${i + 1}`)), to(v.request, v.replier), v.requestors.map((r, i) => to(v.replier, `Replies to ${r}`, String(i + 1))))),
      pattern('correlation-identifier', 'Correlation Identifier', 'A reply carries the number of the request that it answers.',
        'Several requests are open at once, and replies can arrive in any order.',
        [name('requestor', 'Requestor', 'Requestor'), name('replier', 'Replier', 'Replier')],
        (v) => sequence(who([v.requestor, v.replier]), say(v.requestor, v.replier, 'Request, message ID 1', '-)'), say(v.requestor, v.replier, 'Request, message ID 2', '-)'), say(v.replier, v.requestor, 'Reply, correlation ID 2', '-)'), say(v.replier, v.requestor, 'Reply, correlation ID 1', '-)'), note(v.requestor, 'Matches each reply to its request'))),
      pattern('message-sequence', 'Message Sequence', 'Sends a lot of data as numbered pieces.',
        'The data is too large for one message.',
        [SENDER, name('pieces', 'Number of pieces', '3'), RECEIVER],
        (v) => {
          const n = Math.min(6, Math.max(2, parseInt(v.pieces, 10) || 3));
          const parts = Array.from({ length: n }, (_, i) => `Piece ${i + 1} of ${n}`);
          return flow('LR', el(v.sender), group('One sequence', [el(parts, 'message')]), el(v.receiver), to(v.sender, parts), to(parts, v.receiver));
        }),
      pattern('message-expiration', 'Message Expiration', 'A message that comes too late is not delivered.',
        'Old information is worse than none, as with prices or alarms.',
        [SENDER, CHANNEL, RECEIVER, name('late', 'Where late messages go', 'Dead letters')],
        (v) => flow('LR', el(v.sender), el(v.channel, 'queue'), el('Expired?', 'choice'), el(v.receiver), el(v.late, 'queue'), to(v.sender, v.channel, 'valid for 5 min'), to(v.channel, 'Expired?'), to('Expired?', v.receiver, 'no'), to('Expired?', v.late, 'yes', '-.->')))
    ] },
    { label: 'Routing', patterns: [
      pattern('pipes-and-filters', 'Pipes and Filters', 'Large work as small, independent steps, joined by channels.',
        'Steps should be changed, reordered or tested by themselves.',
        [IN, list('filters', 'Steps', 'Decrypt, Authenticate, Remove duplicates'), OUT],
        (v) => flow('LR', el(v.input, 'queue'), el(v.filters), el(v.output, 'queue'), chain([v.input, ...v.filters, v.output]))),
      pattern('content-based-router', 'Content-Based Router', 'Looks at each message to decide where it goes.',
        'Messages on one channel belong to different systems, and their content says which.',
        [IN, name('router', 'Router', 'Router'), list('outputs', 'Destinations', 'Widget inventory, Gadget inventory')],
        (v) => flow('LR', el(v.input, 'queue'), el(v.router, 'choice'), el(v.outputs), to(v.input, v.router), v.outputs.map((o) => to(v.router, o, `is for ${o}`)))),
      pattern('message-filter', 'Message Filter', 'Lets only those messages through that matter.',
        'A receiver gets more than it is interested in.',
        [IN, name('filter', 'Filter', 'Matters?'), OUT],
        (v) => flow('LR', el(v.input, 'queue'), el(v.filter, 'choice'), el(v.output, 'queue'), el('Dropped', 'pill'), to(v.input, v.filter), to(v.filter, v.output, 'yes'), to(v.filter, 'Dropped', 'no', '-.->'))),
      pattern('dynamic-router', 'Dynamic Router', 'A router whose rules the receivers set themselves.',
        'Receivers come and go, and the router shouldn’t be changed each time.',
        [IN, name('router', 'Router', 'Dynamic router'), list('outputs', 'Receivers', 'Receiver A, Receiver B, Receiver C'), name('rules', 'Rules', 'Rules'), name('control', 'Control channel', 'Control channel')],
        (v) => flow('LR', el(v.input, 'queue'), el(v.router, 'choice'), el(v.rules, 'store'), el(v.outputs), el(v.control, 'queue'), to(v.input, v.router), to(v.router, v.outputs), to(v.outputs, v.control, 'register', '-.->'), to(v.control, v.rules, '', '-.->'), to(v.rules, v.router, '', '-.->'))),
      pattern('recipient-list', 'Recipient List', 'Sends a message to a list of receivers, chosen for each message.',
        'The sender decides who gets a message, unlike with a publish-subscribe channel.',
        [IN, name('router', 'Recipient list', 'Recipient list'), list('outputs', 'Receivers', 'Supplier A, Supplier B, Supplier C')],
        (v) => flow('LR', el(v.input, 'queue'), el(v.router, 'hex'), el(v.outputs), to(v.input, v.router), v.outputs.map((o, i) => to(v.router, o, i % 3 === 1 ? 'not this time' : '', i % 3 === 1 ? '-.->' : '-->')))),
      pattern('splitter', 'Splitter', 'Turns one message into one for each of its parts.',
        'The parts of a message, such as the items of an order, are handled separately.',
        [name('whole', 'Message', 'New order'), name('splitter', 'Splitter', 'Splitter'), list('parts', 'Parts', 'Order item 1, Order item 2, Order item 3')],
        (v) => flow('LR', el(v.whole, 'messages'), el(v.splitter, 'hex'), el(v.parts, 'message'), to(v.whole, v.splitter), to(v.splitter, v.parts))),
      pattern('aggregator', 'Aggregator', 'Collects messages that belong together into one.',
        'A result is complete only when several messages have arrived.',
        [list('parts', 'Parts', 'Item 1, Item 2, Item 3'), name('aggregator', 'Aggregator', 'Aggregator'), name('whole', 'Result', 'Complete order')],
        (v) => flow('LR', el(v.parts, 'message'), el(v.aggregator, 'hex'), el('Collected so far', 'store'), el(v.whole, 'messages'), to(v.parts, v.aggregator), to(v.aggregator, 'Collected so far', '', '<-.->'), to(v.aggregator, v.whole, 'when complete'))),
      pattern('resequencer', 'Resequencer', 'Puts messages back into their order.',
        'Messages can overtake each other on their way, and the receiver needs them in order.',
        [IN, name('resequencer', 'Resequencer', 'Resequencer'), OUT],
        (v) => flow('LR', el(v.input, 'queue'), el(v.resequencer, 'hex'), el('Waiting messages', 'store'), el(v.output, 'queue'), to(v.input, v.resequencer, '3, 1, 2'), to(v.resequencer, 'Waiting messages', 'holds 3', '<-.->'), to(v.resequencer, v.output, '1, 2, 3'))),
      pattern('composed-message-processor', 'Composed Message Processor', 'Splits a message, has each part handled, and puts the answers together.',
        'Parts of a message need different handling, but the answer should be one message.',
        [name('input', 'Message', 'New order'), list('handlers', 'Handlers', 'Widget inventory, Gadget inventory'), name('output', 'Result', 'Checked order')],
        (v) => flow('LR', el(v.input, 'messages'), el('Splitter', 'hex'), el('Router', 'choice'), el(v.handlers), el('Aggregator', 'hex'), el(v.output, 'messages'), chain([v.input, 'Splitter', 'Router']), to('Router', v.handlers), to(v.handlers, 'Aggregator'), to('Aggregator', v.output))),
      pattern('scatter-gather', 'Scatter-Gather', 'Asks several receivers at once, and makes one answer of theirs.',
        'You want the best of several offers, or need all answers together.',
        [name('input', 'Request', 'Quote request'), list('receivers', 'Receivers', 'Vendor A, Vendor B, Vendor C'), name('aggregator', 'Aggregator', 'Best offer'), name('output', 'Result', 'Best quote')],
        (v) => flow('LR', el(v.input, 'message'), el('Broadcast', 'queue'), el(v.receivers), el(v.aggregator, 'hex'), el(v.output, 'message'), to(v.input, 'Broadcast'), to('Broadcast', v.receivers), to(v.receivers, v.aggregator, 'offer'), to(v.aggregator, v.output))),
      pattern('routing-slip', 'Routing Slip', 'A message carries the list of steps that it still has to go through.',
        'The steps differ from message to message, and are known at the start.',
        [IN, list('steps', 'Steps', 'Step A, Step B, Step C'), OUT],
        (v) => {
          const onSlip = v.steps.filter((_, i) => i % 3 !== 1);
          const skipped = v.steps.filter((_, i) => i % 3 === 1);
          return flow('LR', el(v.input, 'queue'), el('Attach slip', 'hex'), el(v.steps), el(v.output, 'queue'), chain([v.input, 'Attach slip', ...onSlip, v.output]), skipped.map((s) => to('Attach slip', s, 'not on the slip', '-.-')));
        }),
      pattern('process-manager', 'Process Manager', 'Keeps track of a process, and decides its next step.',
        'The steps depend on results along the way, or run side by side.',
        [name('trigger', 'What starts it', 'New order'), name('manager', 'Process manager', 'Process manager'), list('steps', 'Steps', 'Check credit, Reserve stock, Ship'), name('state', 'State', 'Process state')],
        (v) => flow('LR', el(v.trigger, 'message'), el(v.manager, 'hex'), el(v.state, 'store'), el(v.steps), to(v.trigger, v.manager), to(v.manager, v.state, '', '<-.->'), to(v.manager, v.steps, '', '<-->')))
    ] },
    { label: 'Transformation', patterns: [
      pattern('message-translator', 'Message Translator', 'Turns one format into another.',
        'Two systems have to talk, but use different data formats.',
        [name('one', 'Message in format 1', 'Order as XML'), name('translator', 'Translator', 'Translator'), name('two', 'Message in format 2', 'Order as JSON')],
        (v) => flow('LR', el(v.one, 'message'), el(v.translator, 'hex'), el(v.two, 'message'), chain([v.one, v.translator, v.two]))),
      pattern('envelope-wrapper', 'Envelope Wrapper', 'Wraps data the way the messaging system needs it, and unwraps it at the end.',
        'The messaging system wants headers, encryption or a format that applications know nothing about.',
        [SENDER, CHANNEL, RECEIVER],
        (v) => flow('LR', el(v.sender), el(['Wrap', 'Unwrap'], 'hex'), el(v.channel, 'queue'), el(v.receiver), to(v.sender, 'Wrap', 'data'), to('Wrap', v.channel, 'in an envelope'), to(v.channel, 'Unwrap'), to('Unwrap', v.receiver, 'data'))),
      pattern('content-enricher', 'Content Enricher', 'Adds what is missing in a message from another source.',
        'A receiver needs more than the sender knows.',
        [name('input', 'Message', 'Order'), name('enricher', 'Enricher', 'Enricher'), name('resource', 'Source', 'Customer data'), name('output', 'Complete message', 'Order with address')],
        (v) => flow('LR', el(v.input, 'message'), el(v.enricher, 'hex'), el(v.resource, 'store'), el(v.output, 'message'), chain([v.input, v.enricher, v.output]), to(v.enricher, v.resource, 'looks up', '<-.->'))),
      pattern('content-filter', 'Content Filter', 'Takes out of a message what the receiver doesn’t need.',
        'Messages are large, or hold data that shouldn’t leave a system.',
        [name('input', 'Message', 'Full customer record'), name('filter', 'Filter', 'Content filter'), name('output', 'Smaller message', 'Name and address')],
        (v) => flow('LR', el(v.input, 'messages'), el(v.filter, 'hex'), el(v.output, 'message'), chain([v.input, v.filter, v.output]))),
      pattern('claim-check', 'Claim Check', 'Stores the data, and sends only a ticket to fetch it with.',
        'A message is large, but not every step needs its data.',
        [name('input', 'Large message', 'Order with documents'), name('store', 'Store', 'Document store'), list('steps', 'Steps in between', 'Check order'), name('output', 'Message again', 'Complete order')],
        (v) => flow('LR', el(v.input, 'messages'), el(['Check in', 'Fetch'], 'hex'), el(v.store, 'store'), el(v.steps), el(v.output, 'messages'), to(v.input, 'Check in'), to('Check in', v.store, 'data', '-.->'), to(v.store, 'Fetch', 'data', '-.->'), to('Check in', v.steps[0], 'ticket'), chain([...v.steps, 'Fetch', v.output]))),
      pattern('normalizer', 'Normalizer', 'Brings messages of many formats into one.',
        'Partners send the same information, each in their own format.',
        [list('formats', 'Formats', 'CSV, XML, EDI'), name('router', 'Router', 'Which format?'), name('output', 'Common format', 'Common format')],
        (v) => flow('LR', el(v.formats, 'message'), el(v.router, 'choice'), el(v.formats.map((f) => `${f} translator`), 'hex'), el(v.output, 'message'), to(v.formats, v.router), v.formats.map((f) => [to(v.router, `${f} translator`), to(`${f} translator`, v.output)]))),
      pattern('canonical-data-model', 'Canonical Data Model', 'One format in the middle that every application is translated to.',
        'Many applications have to talk, and a translator for each pair would be too many.',
        [list('senders', 'Sending applications', 'CRM, Web shop'), name('model', 'Common model', 'Canonical model'), list('receivers', 'Receiving applications', 'ERP, Billing')],
        (v) => flow('LR', el([...v.senders, ...v.receivers]), el([...v.senders, ...v.receivers].map((a) => `${a} translator`), 'hex'), el(v.model, 'queue'), v.senders.map((a) => chain([a, `${a} translator`, v.model])), v.receivers.map((a) => chain([v.model, `${a} translator`, a]))))
    ] },
    { label: 'Endpoints', patterns: [
      pattern('messaging-gateway', 'Messaging Gateway', 'Hides messaging from the rest of the application.',
        'The application’s code should call plain methods, and stay free of the messaging system.',
        [name('app', 'Application', 'Application code'), name('gateway', 'Gateway', 'Messaging gateway'), CHANNEL],
        (v) => flow('LR', group('Application', [el(v.app), el(v.gateway, 'hex'), to(v.app, v.gateway, 'calls a method')]), el(v.channel, 'queue'), to(v.gateway, v.channel, 'sends a message'))),
      pattern('transactional-client', 'Transactional Client', 'Receiving, working and sending succeed together or not at all.',
        'A failure half-way must not lose a message or handle it twice.',
        [IN, name('client', 'Client', 'Client'), OUT],
        (v) => flow('LR', el(v.input, 'queue'), group('One transaction', [el(['Receive', v.client, 'Send']), chain(['Receive', v.client, 'Send'])]), el(v.output, 'queue'), to(v.input, 'Receive'), to('Send', v.output))),
      pattern('polling-consumer', 'Polling Consumer', 'Asks for the next message when it is ready for one.',
        'The receiver must control how much it takes on.',
        [CHANNEL, name('consumer', 'Consumer', 'Consumer')],
        (v) => sequence(who([v.consumer, v.channel]), block('loop', 'When it has time', [say(v.consumer, v.channel, 'Anything new?'), reply(v.channel, v.consumer, 'Message, or nothing'), say(v.consumer, v.consumer, 'Handle it')]))),
      pattern('event-driven-consumer', 'Event-Driven Consumer', 'Is called as soon as a message arrives.',
        'Messages should be handled at once, without asking for them again and again.',
        [SENDER, CHANNEL, name('consumer', 'Consumer', 'Consumer')],
        (v) => sequence(who([v.sender, v.channel, v.consumer]), note(v.consumer, 'Asleep'), say(v.sender, v.channel, 'Message', '-)'), say(v.channel, v.consumer, 'Calls it with the message', '-)'), say(v.consumer, v.consumer, 'Handle it'))),
      pattern('competing-consumers', 'Competing Consumers', 'Several consumers share the messages of one channel.',
        'Messages arrive faster than one consumer can handle them.',
        [SENDER, CHANNEL, list('consumers', 'Consumers', 'Consumer 1, Consumer 2, Consumer 3')],
        (v) => flow('LR', el(v.sender), el(v.channel, 'queue'), el(v.consumers), to(v.sender, v.channel), v.consumers.map((c, i) => to(v.channel, c, `message ${i + 1}`)))),
      pattern('message-dispatcher', 'Message Dispatcher', 'One consumer hands messages out to performers.',
        'Messages should be handled side by side, but the choice of who does it needs rules.',
        [CHANNEL, name('dispatcher', 'Dispatcher', 'Dispatcher'), list('performers', 'Performers', 'Performer 1, Performer 2, Performer 3')],
        (v) => flow('LR', el(v.channel, 'queue'), el(v.dispatcher, 'hex'), el(v.performers), to(v.channel, v.dispatcher), to(v.dispatcher, v.performers, 'hands over'))),
      pattern('selective-consumer', 'Selective Consumer', 'Takes only the messages that fit its rule.',
        'Different consumers on one channel are responsible for different messages.',
        [CHANNEL, list('consumers', 'Consumers', 'Large orders, Small orders')],
        (v) => flow('LR', el(v.channel, 'queue'), el(v.consumers.map((c) => `Only: ${c}`), 'choice'), el(v.consumers), v.consumers.map((c) => [to(v.channel, `Only: ${c}`), to(`Only: ${c}`, c)]))),
      pattern('durable-subscriber', 'Durable Subscriber', 'Gets the messages that were published while it was away.',
        'A subscriber isn’t always connected, but mustn’t miss anything.',
        [name('publisher', 'Publisher', 'Publisher'), name('channel', 'Channel', 'Topic'), name('durable', 'Durable subscriber', 'Durable subscriber'), name('other', 'Other subscriber', 'Other subscriber')],
        (v) => flow('LR', el(v.publisher), el(v.channel, 'queue'), el('Saved while away', 'store'), el([v.durable, v.other]), to(v.publisher, v.channel), to(v.channel, 'Saved while away'), to('Saved while away', v.durable, 'on return'), to(v.channel, v.other, 'only while connected', '-.->'))),
      pattern('idempotent-receiver', 'Idempotent Receiver', 'Handles a message once, even if it arrives twice.',
        'The messaging system may deliver a message more than once.',
        [CHANNEL, name('receiver', 'Receiver', 'Receiver'), name('seen', 'Memory', 'IDs seen before')],
        (v) => flow('LR', el(v.channel, 'queue'), el('Seen before?', 'choice'), el(v.seen, 'store'), el(v.receiver), el('Ignored', 'pill'), to(v.channel, 'Seen before?', '1, 2, 2, 3'), to('Seen before?', v.seen, 'looks up', '<-.->'), to('Seen before?', v.receiver, 'no'), to('Seen before?', 'Ignored', 'yes', '-.->'))),
      pattern('service-activator', 'Service Activator', 'Lets messages call a service that also has other callers.',
        'A service should be reachable both directly and through messaging.',
        [name('requestor', 'Requestor', 'Requestor'), CHANNEL, name('activator', 'Activator', 'Service activator'), name('service', 'Service', 'Service'), name('direct', 'Direct caller', 'Direct caller')],
        (v) => flow('LR', el(v.requestor), el(v.channel, 'queue'), el(v.activator, 'hex'), el(v.service), el(v.direct), to(v.requestor, v.channel), to(v.channel, v.activator), to(v.activator, v.service, 'calls'), to(v.direct, v.service, 'calls')))
    ] },
    { label: 'Monitoring & operations', patterns: [
      pattern('control-bus', 'Control Bus', 'Manages and watches all parts over channels of their own.',
        'A system of many parts on many computers has to be run from one place.',
        [list('parts', 'Components', 'Router, Translator, Endpoint'), name('bus', 'Control bus', 'Control bus'), name('console', 'Console', 'Console')],
        (v) => flow('LR', el(v.parts), el(v.bus, 'queue'), el(v.console, 'pill'), to(v.parts, v.bus, 'status, settings', '<-->'), to(v.bus, v.console, '', '<-->'))),
      pattern('detour', 'Detour', 'Sends messages through extra steps when they are switched on.',
        'You want to validate, test or debug messages now and then, without slowing them down always.',
        [IN, name('switch', 'Switch', 'Detour on?'), list('steps', 'Extra steps', 'Validate, Log'), OUT],
        (v) => flow('LR', el(v.input, 'queue'), el(v.switch, 'choice'), el(v.steps), el(v.output, 'queue'), to(v.input, v.switch), to(v.switch, v.steps[0], 'yes'), chain([...v.steps, v.output]), to(v.switch, v.output, 'no'))),
      pattern('wire-tap', 'Wire Tap', 'Copies each message to a second channel, to look at it.',
        'You want to see what passes through a channel, without getting in its way.',
        [name('source', 'From', 'Source'), name('tap', 'Wire tap', 'Wire tap'), name('destination', 'To', 'Destination'), name('monitor', 'Who looks on', 'Monitor')],
        (v) => flow('LR', el(v.source), el(v.tap, 'hex'), el(v.destination), el(v.monitor, 'pill'), chain([v.source, v.tap, v.destination]), to(v.tap, v.monitor, 'copy', '-.->'))),
      pattern('message-history', 'Message History', 'A message carries a list of the places it has been to.',
        'In a system of loosely joined parts you need to find out which way a message came.',
        [list('parts', 'Components', 'Component A, Component B, Component C')],
        (v) => flow('LR', el(v.parts), el('Message with its history', 'message'), v.parts.slice(1).map((p, i) => to(v.parts[i], p, `came by ${i + 1}`)), to(v.parts[v.parts.length - 1], 'Message with its history'))),
      pattern('message-store', 'Message Store', 'Keeps a copy of every message in one place.',
        'You want to report on messages, or search them, after they are gone.',
        [list('parts', 'Components', 'Component A, Component B, Component C'), name('store', 'Message store', 'Message store'), name('reader', 'Who reads it', 'Reports')],
        (v) => flow('LR', el(v.parts), el(v.store, 'store'), el(v.reader, 'pill'), to(v.parts, v.store, 'copy', '-.->'), to(v.store, v.reader))),
      pattern('smart-proxy', 'Smart Proxy', 'Stands between requestors and a service, to follow requests and their replies.',
        'You want to measure a service whose replies go to an address that each requestor chooses.',
        [name('requestor', 'Requestor', 'Requestor'), name('proxy', 'Proxy', 'Smart proxy'), name('service', 'Service', 'Service'), name('data', 'What it remembers', 'Open requests')],
        (v) => flow('LR', el(v.requestor), el(v.proxy, 'hex'), el(v.data, 'store'), el(v.service), to(v.requestor, v.proxy, 'request'), to(v.proxy, v.service, 'request'), to(v.service, v.proxy, 'reply'), to(v.proxy, v.requestor, 'reply'), to(v.proxy, v.data, 'return address', '<-.->'))),
      pattern('test-message', 'Test Message', 'Mixes messages with a known answer into the real ones.',
        'A component may run and still give wrong results, and you want to notice.',
        [IN, name('generator', 'Generator', 'Test data generator'), name('part', 'Component', 'Component'), OUT, name('verifier', 'Verifier', 'Verifier')],
        (v) => flow('LR', el(v.input, 'queue'), el(v.generator), el(v.part), el('Is it a test?', 'choice'), el(v.output, 'queue'), el(v.verifier, 'hex'), to(v.input, v.part), to(v.generator, v.part, 'test message', '-.->'), to(v.part, 'Is it a test?'), to('Is it a test?', v.output, 'no'), to('Is it a test?', v.verifier, 'yes', '-.->')))
    ] }
  ];

  const COLLECTIONS = [
    { id: 'architecture', label: 'Architecture', groups: ARCHITECTURE },
    { id: 'design', label: 'Design patterns', tip: 'The 23 of the “Gang of Four”', groups: DESIGN },
    { id: 'integration', label: 'Integration patterns', tip: 'Enterprise Integration Patterns', groups: INTEGRATION }
  ];
  const BY_ID = new Map(COLLECTIONS.flatMap((c) => c.groups.flatMap((g) => g.patterns)).map((p) => [p.id, p]));

  /* ============================================================
     WRITING
     ============================================================ */
  // Most class diagrams are easier to read from left to right. These are wide already.
  const UPRIGHT = new Set(['abstract-factory', 'facade', 'visitor']);
  const HEADERS = { flow: (d) => `flowchart ${d.dir}`, class: (d) => (d.dir === 'TB' ? 'classDiagram' : `classDiagram\n  direction ${d.dir}`), sequence: () => 'sequenceDiagram', c4: (d) => d.header };

  // The lines of a diagram's body, indented. Links are left out when `isOutside` says so.
  function write(body, indent, isOutside = () => false) {
    const written = new Set();
    const lines = (parts, pad) => parts.flatMap((part) => {
      if (part.body) {
        const inner = lines(part.body, pad + '  ');
        const open = part.boundary ? `${part.boundary}(${id(part.group)}, ${quoted(part.title)}) {` : `subgraph ${id(part.group)} [${quoted(part.title)}]`;
        // All that was in it may be in the diagram already.
        if (!inner.length) return [];
        return [pad + open, ...(part.dir ? [`${pad}  direction ${part.dir}`] : []), ...inner, pad + (part.boundary ? '}' : 'end')];
      }
      if (part.element) {
        if (part.isThere || written.has(part.element)) return [];
        written.add(part.element);
      } else if (isOutside(part)) return [];
      return part.lines.map((l) => pad + l);
    });
    return lines(body, indent);
  }
  const linksIn = (body) => body.flatMap((part) => (part.body ? linksIn(part.body) : part.element ? [] : [part]));
  const elementsIn = (body) => body.flatMap((part) => (part.body ? elementsIn(part.body) : part.element ? [part] : []));

  // Writes a pattern. `raw` has what was typed for its parameters, by key, and the direction.
  //   kind     'flow', 'class', 'sequence' or 'c4'; some patterns have more than one view
  //   dir      its direction, if it has one
  //   needs    the keys of the parameters that matter for it
  //   text     the diagram by itself
  //   lines    what goes into an existing diagram. `into` describes that one:
  //            { known: Map of labels to names, taken: names, frame: whether to put it in a group }
  //   used     the labels of elements it has in common with that diagram
  function build(pattern, raw = {}, into = null) {
    const v = {};
    for (const p of pattern.params) v[p.key] = valueOf(p, raw[p.key]);
    names = new Map();
    known = new Map(into ? [...into.known].map(([label, n]) => [keyOf(label), n]) : []);
    taken = new Set(into ? [...into.taken].map((n) => n.toLowerCase()) : []);
    used = new Set();
    const needs = new Set();
    const diagram = pattern.draw(new Proxy(v, { get: (all, key) => { needs.add(key); return all[key]; } }));
    if (diagram.dir) diagram.dir = raw.direction || (UPRIGHT.has(pattern.id) ? 'TB' : diagram.dir);
    const { kind, dir, body } = diagram;
    if (!into) return { kind, dir, needs, text: [HEADERS[kind](diagram), ...write(body, '  ')].join('\n') };

    // A shape becomes part of the group in which it is mentioned. So links to shapes that were there
    // before come after the group.
    const there = new Set(elementsIn(body).filter((e) => e.isThere).map((e) => e.element));
    const isNew = elementsIn(body).some((e) => !e.isThere);
    const isFramed = kind === 'flow' && into.frame && isNew;
    const isOutside = (part) => kind === 'flow' && part.ids.some((n) => there.has(n));
    const outside = linksIn(body).filter(isOutside).flatMap((part) => part.lines);
    const frame = isFramed ? [{ group: { ...titled(pattern.title), key: 'the frame' }, title: pattern.title, body, dir }] : body;
    return { kind, dir, lines: [...write(frame, '', isOutside), ...outside], used: [...used], isNew };
  }

  return { COLLECTIONS, BY_ID, build };
})();
