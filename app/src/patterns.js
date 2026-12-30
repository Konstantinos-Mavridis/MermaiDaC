/* Copyright (C) 2026 Konstantinos Mavridis - SPDX-License-Identifier: AGPL-3.0-only

   The pattern library: catalogues of patterns, from the views of a whole company to the 23 design
   patterns of the "Gang of Four". The gallery in MermaiDaC.js shows them.

   A pattern is not a text but a function that writes one, from parameters that the user can change:

     pattern(id, title, description, when to use it, [parameters], (v) => a diagram)

   What it gains and costs, and what to compare it with, is in NOTES. What it promises, and what that takes for
   granted, is in GUARANTEES.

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

  const keyOf = (label) => label.trim().normalize('NFC').toLowerCase();   // é is the same letter, however it was typed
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

  // What Mermaid would take for something other than text is written as its code. So a name is only ever a name,
  // and no line goes missing because of one. The words of a direction, anywhere in a line, make Mermaid 13.0.0 take
  // the whole line for a setting, and it says nothing (mermaid-js/mermaid#9460).
  const MEANINGS = [
    '[\\\\`*]', '#(?=\\w+;)', '&(?=#?\\w+;)', '<(?=[a-z/!])',       // codes, tags and Markdown
    '(?<=\\$)\\$', '(?<=%)%', '(?<=:):',                          // formulas, comments and directives, classes
    '(?<=direction)\\s+(?=LR|RL|TB|TD|BT)',
    '(?<=\\b(?:fa\\w?|mdi)):(?=[a-z])',                          // icons
    '(?<![\\p{L}\\p{N}])_|_(?![\\p{L}\\p{N}])', '^[-+](?=\\s)'   // Markdown again
  ].join('|');
  const codes = (...also) => { const all = new RegExp([...also, MEANINGS].join('|'), 'giu'); return (text) => text.replace(all, (c) => (c === '"' ? '#quot;' : /\s/.test(c) ? '#32;' : `#${c.codePointAt(0)};`)); };
  // While a twin is written, each text is a harmless word instead: see `build`.
  let twins = null;
  let texts = null;   // all that was written, for `lacks`
  const written = (encode) => (text) => {
    if (texts) texts.add(String(text));
    if (!twins) return encode(String(text));
    if (!twins.has(text)) twins.set(text, `Word ${twins.size + 1}`);
    return twins.get(text);
  };
  // Text inside quotes, text that runs to the end of its line, and text that ends at a colon or a comma. The last
  // one can begin a line, where some words have a meaning.
  const inQuotes = written(codes('"'));
  const quoted = (text) => `"${inQuotes(text)}"`;
  const plain = written(codes('[#;]'));
  const OPENS = /^(?:title|section|acc(?:title|descr)|click|call|href|(?:date|axis)format|tickinterval|(?:in|ex)cludes|inclusiveenddates|todaymarker|topaxis|week(?:day|end)|direction|gantt|timeline)(?![\p{L}\p{N}])/iu;
  const untilColon = codes('[#;":,%]');
  const bare = written((text) => (OPENS.test(text) ? `#${text.codePointAt(0)};${untilColon(text.slice(1))}` : untilColon(text)));

  const element = (item, lines) => { if (texts) texts.add(labelOf(item)); return { element: id(item), isThere: isThere(item), lines }; };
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

  /* ---------- State diagrams ---------- */
  const st = (items) => listOf(items).map((item) => element(item, [`state ${quoted(labelOf(item))} as ${id(item)}`]));
  const go = (from, target, label) => link([id(from), id(target)], `${id(from)} --> ${id(target)}${label ? ` : ${plain(label)}` : ''}`);
  // Where it begins: not in a diagram that has a beginning already.
  const start = (item) => ({ ...link([id(item)], `[*] --> ${id(item)}`), isOnlyAlone: true });
  const states = (dir, ...body) => ({ kind: 'state', dir, body: body.flat(Infinity).filter(Boolean) });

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
  const number = (key, label, value, least, most) => ({ key, label, value, least, most, type: 'number' });

  // Nothing that was typed is shortened, and what can't be used is named: see `remarksOn`.
  // There is no limit for a list either: Mermaid reads up to 50,000 characters and refuses more, with the reason.
  //   UNDRAWABLE  what no drawing can hold: control characters, and halves of a character that was cut in two
  const UNDRAWABLE = /[\u0000-\u0008\u000E-\u001F\u007F-\u0084\u0086-\u009F\uFFFE\uFFFF]|\p{Cs}/gu;
  const tidy = (text) => text.replace(UNDRAWABLE, '').replace(/[\s\u0085]+/g, ' ').trim();
  // The names in a list: those to use, and those that were there already.
  function sorted(text) {
    const seen = new Set();
    const [used, again] = [[], []];
    for (const one of text.split(',').map(tidy).filter(Boolean)) {
      (seen.has(keyOf(one)) ? again : used).push(one);
      seen.add(keyOf(one));
    }
    return { used, again };
  }
  const items = (text) => sorted(text).used;
  // "Set: One, Two", line by line. Without a colon, or with nothing after it, there is nothing to draw.
  const linesOf = (text) => text.split('\n').map((line, i) => {
    const colon = line.indexOf(':');
    const title = tidy(colon === -1 ? line : line.slice(0, colon)), of = sorted(colon === -1 ? '' : line.slice(colon + 1));
    return { n: i + 1, title, of, isEmpty: !tidy(line), isUsed: !!title && of.used.length > 0 };
  });
  const isWhole = (text) => /^\s*\d+\s*$/.test(text);
  // What was typed, as the pattern needs it. What is left empty falls back to the example.
  function valueOf(param, raw) {
    const text = raw === undefined ? param.value : raw;
    if (param.type === 'flag') return !!text;
    if (param.type === 'choice') return param.options.some(([v]) => v === text) ? text : param.value;
    if (param.type === 'name') return tidy(text) || param.value;
    if (param.type === 'number') return Math.min(param.most, Math.max(param.least, isWhole(text) ? Number(text) : Number(param.value)));
    if (param.type === 'list') { const found = items(text); return found.length ? found : items(param.value); }
    const read = (t) => linesOf(t).filter((line) => line.isUsed).map(({ title, of }) => [title, of.used]);
    const found = read(text);
    return found.length ? found : read(param.value);
  }
  // What is different between what was typed and what is drawn, in sentences. Nothing when there is no difference.
  function remarksOn(param, raw) {
    if (raw === undefined || !['name', 'list', 'sets', 'number'].includes(param.type)) return [];
    if (param.type === 'number') return isWhole(raw) && Number(raw) === valueOf(param, raw) ? [] : [`This has to be a number from ${param.least} to ${param.most}, so ${valueOf(param, raw)} is used.`];
    const says = [];
    const some = (names) => (names.length > 6 ? `${names.slice(0, 5).map((one) => `“${one}”`).join(', ')} and ${names.length - 5} more` : names.map((one) => `“${one}”`).join(', '));
    const about = ({ again }, where = '') => {
      if (again.length) says.push(`${where}${some(again)} ${again.length === 1 ? 'is' : 'are'} there already, and drawn once.`);
    };
    const gone = (raw.match(UNDRAWABLE) || []).length;
    if (gone) says.push(gone === 1 ? 'One character can’t be drawn, and is left out.' : `${gone} characters can’t be drawn, and are left out.`);
    if (param.type === 'list') about(sorted(raw));
    if (param.type === 'sets') {
      const lines = linesOf(raw);
      const bad = lines.filter((line) => !line.isUsed && !line.isEmpty);
      if (bad.length) says.push(`Line${bad.length === 1 ? '' : 's'} ${bad.map((line) => line.n).join(', ')} ${bad.length === 1 ? 'isn’t' : 'aren’t'} used: ${bad.length === 1 ? 'it needs' : 'they need'} a name, a colon and something after it.`);
      for (const { title, of } of lines.filter((line) => line.isUsed)) about(of, `${title}: `);
    }
    const isExample = param.type === 'name' ? !tidy(raw) : param.type === 'list' ? !items(raw).length : !linesOf(raw).some((line) => line.isUsed);
    if (isExample) says.push('There is nothing to draw here, so the example is used.');
    return says;
  }

  const pattern = (id, title, desc, when, params, draw) => ({ id, title, desc, when, params, draw });

  /* ============================================================
     ENTERPRISE VIEWS
     ============================================================ */
  const VIEW = choice('view', 'Show as', [['structure', 'Structure'], ['sequence', 'Sequence']]);
  // A field, a method or a class, inside a class: as it was typed. What has a meaning there is written as its code.
  const asMember = written(codes('[#;{}<>$"~()]'));
  const word = (item) => asMember(labelOf(item));
  const capital = (item) => { const [first, ...others] = labelOf(item); return word(first.toUpperCase() + others.join('')); };

  const ENTERPRISE = [
    { label: 'Views', patterns: [
      pattern('capability-map', 'Capability Map', 'What a business does, whatever its teams and systems are.',
        'You discuss strategy or investments, and need a stable picture that doesn’t change with the organisation.',
        [sets('areas', 'Areas and capabilities', 'Customers: Marketing, Sales, Service\nProducts: Design, Pricing, Quality\nSupply: Purchasing, Stock, Delivery\nSupport: Finance, People, IT')],
        (v) => flow('LR', v.areas.map(([area, abilities]) => group(area, [el(abilities.map((a) => at(area, a)), 'round'), chain(abilities.map((a) => at(area, a)), '~~~')], 'LR')), v.areas.slice(2).map(([area, abilities], i) => to(at(v.areas[i][0], v.areas[i][1][v.areas[i][1].length - 1]), at(area, abilities[0]), '', '~~~')))),
      pattern('application-landscape', 'Application Landscape', 'All applications by business area, and how they are connected.',
        'You plan changes or look for overlaps, and need to see what there is.',
        [sets('areas', 'Areas and applications', 'Sales: CRM, Web shop\nOperations: ERP, Warehouse system\nFinance: Accounting, Reporting'), flag('hub', 'Connect them through a platform'), name('platform', 'Platform', 'Integration platform')],
        (v) => flow('LR', v.areas.slice(0, Math.ceil(v.areas.length / 2)).map(([area, apps]) => group(area, [el(apps)])), v.hub && el(v.platform, 'hex'), v.areas.slice(Math.ceil(v.areas.length / 2)).map(([area, apps]) => group(area, [el(apps)])),
          v.areas.map(([, apps], i) => (v.hub ? (i < v.areas.length / 2 ? to(apps, v.platform, '', '<-->') : to(v.platform, apps, '', '<-->')) : (i ? to(v.areas[i - 1][1][0], apps[0]) : []))))),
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
        })
    ] }
  ];

  /* ============================================================
     ARCHITECTURE STYLES
     ============================================================ */
  const STYLES = [
    { label: 'One deployable unit', patterns: [
      pattern('layered', 'Layered Architecture', 'Horizontal layers, each of which only uses the one below.',
        'A business application of moderate size is built by a team that wants a structure everyone knows.',
        [sets('layers', 'Layers and what is in them', 'Presentation: Web pages, REST API\nBusiness: Orders, Customers\nPersistence: Order data access, Customer data access\nStorage: Database')],
        (v) => flow('TB', v.layers.map(([layer, parts]) => group(layer, [el(parts)])),
          v.layers.slice(1).map(([, below], i) => v.layers[i][1].map((part, n) => to(part, below[n % below.length]))))),
      pattern('hexagonal', 'Hexagonal Architecture', 'The domain in the middle; everything else plugs in through ports.',
        'The rules of the business should be testable by themselves, and outlive databases and frameworks. Also called ports and adapters.',
        [name('domain', 'Domain', 'Order domain'), list('driving', 'Driving adapters', 'REST API, Message listener, Command line'), list('driven', 'Driven adapters', 'Order database, Payment provider, Mailer'), name('inbound', 'Inbound port', 'Inbound port'), name('outbound', 'Outbound port', 'Outbound port')],
        (v) => flow('LR', el(v.driving), group('Application', [el(v.inbound, 'round'), el(v.domain, 'hex'), el(v.outbound, 'round'), chain([v.inbound, v.domain, v.outbound])]), el(v.driven), to(v.driving, v.inbound), to(v.outbound, v.driven, 'implemented by'))),
      pattern('clean-architecture', 'Clean Architecture', 'Layers around the business rules; dependencies only point inwards.',
        'An application should live long, and its frameworks, user interface and database should stay replaceable.',
        [list('entities', 'Entities', 'Order, Customer'), list('cases', 'Use cases', 'Place order'), list('adapters', 'Interface adapters', 'Controller, Repository'), list('outside', 'Frameworks and drivers', 'Web framework, Database')],
        (v) => flow('LR', group('Frameworks and drivers', [el(v.outside)]), group('Interface adapters', [el(v.adapters)]), group('Use cases', [el(v.cases, 'round')]), group('Entities', [el(v.entities, 'hex')]),
          v.outside.map((o, i) => to(o, v.adapters[i % v.adapters.length])), v.adapters.slice(v.outside.length).map((a) => to(v.outside[0], a)), to(v.adapters, v.cases), to(v.cases, v.entities))),
      pattern('modular-monolith', 'Modular Monolith', 'One application, cut into modules that could stand alone.',
        'You want clear boundaries between teams or topics, without the cost of a distributed system.',
        [name('app', 'Application', 'Shop application'), list('modules', 'Modules', 'Orders, Billing, Stock'), name('db', 'Database', 'One database')],
        (v) => flow('TB', el('Client', 'pill'), group(v.app, [el(v.modules), v.modules.slice(1).map((m, i) => to(v.modules[i], m, 'public API'))]), group(v.db, [el(v.modules.map((m) => `${m} tables`), 'store')]),
          to('Client', v.modules[0]), v.modules.map((m) => to(m, `${m} tables`)))),
      pattern('microkernel', 'Microkernel', 'A small core, and plug-ins for everything that varies.',
        'Customers or users need different features on the same product. Also called plug-in architecture.',
        [name('core', 'Core', 'Core system'), name('registry', 'Registry', 'Plug-in registry'), list('plugins', 'Plug-ins', 'Invoice rules, Tax rules, Export, Reports')],
        (v) => flow('LR', el(v.core, 'hex'), el(v.registry, 'store'), el(v.plugins, 'parts'), to(v.core, v.registry, 'finds'), to(v.registry, v.plugins, 'plug-in interface', '-.->'))),
      pattern('pipeline', 'Pipeline Architecture', 'Data flows through a chain of steps, each with one task.',
        'A system mostly transforms data, such as a compiler, an import or a build.',
        [name('source', 'Source', 'Log files'), list('steps', 'Steps', 'Read, Check, Summarise'), name('sink', 'Result', 'Report')],
        (v) => flow('LR', el(v.source, 'messages'), group('One process', [el(v.steps, 'hex'), chain(v.steps)]), el(v.sink, 'message'), to(v.source, v.steps[0]), to(v.steps[v.steps.length - 1], v.sink)))
    ] },
    { label: 'Distributed', patterns: [
      pattern('esb', 'Service-Oriented Architecture', 'Applications share services through an enterprise service bus (ESB), which routes and translates.',
        'Many applications with different protocols and formats have to work together, and the integration logic should be in one place.',
        [name('bus', 'Bus', 'Enterprise service bus'), list('consumers', 'Service consumers', 'Web shop, Mobile app'), list('abilities', 'What the bus does', 'Routing, Transformation, Adapters'),
          list('providers', 'Service providers', 'ERP, CRM, Billing')],
        (v) => flow('LR', el(v.consumers, 'pill'), el(v.bus, 'queue'), group('What the bus does', [el(v.abilities, 'round')]), el(v.providers),
          to(v.consumers, v.bus), to(v.bus, v.abilities, '', '-.-'), to(v.bus, v.providers))),
      pattern('microservices', 'Microservices', 'Small services, each with its own data, deployed by itself.',
        'Several teams work on one large product, and each has to release and scale without waiting for the others.',
        [list('clients', 'Clients', 'Web app, Mobile app'), name('gateway', 'Entrance', 'API gateway'), list('services', 'Services', 'Orders, Payments, Shipping'), flag('events', 'Tell each other about events'), name('bus', 'Event bus', 'Event bus')],
        (v) => flow('LR', el(v.clients, 'pill'), el(v.gateway, 'hex'), v.services.map((s) => group(`${s} service`, [el(s), el(`${s} data`, 'store'), to(s, `${s} data`)])), v.events && el(v.bus, 'queue'),
          to(v.clients, v.gateway), to(v.gateway, v.services), v.events && to(v.services, v.bus, '', '<-.->'))),
      pattern('event-bus', 'Event-Driven Architecture', 'Parts announce on an event bus what happened; whoever is interested reacts.',
        'Parts of a system should react to each other without knowing each other.',
        [name('bus', 'Event bus', 'Event bus'), list('publishers', 'Publishers', 'Orders, Payments'), list('subscribers', 'Subscribers', 'Shipping, Notifications, Analytics')],
        (v) => flow('LR', el(v.publishers), el(v.bus, 'queue'), el(v.subscribers), to(v.publishers, v.bus, 'publishes'), to(v.bus, v.subscribers, '', '-.->'))),
      pattern('serverless', 'Serverless', 'Functions that run when something happens, on managed services.',
        'Load comes and goes, and you don’t want to run servers for it.',
        [list('triggers', 'What sets them off', 'HTTP request, File upload, Schedule'), list('functions', 'Functions', 'Create order, Resize image, Send report'), list('services', 'Managed services', 'Database, File store, Mail service')],
        (v) => flow('LR', el(v.triggers, 'pill'), group('Functions', [el(v.functions, 'round')]), el(v.services, 'store'),
          v.functions.map((f, i) => [to(v.triggers[i % v.triggers.length], f), to(f, v.services[i % v.services.length])])))
    ] }
  ];

  /* ============================================================
     DOMAIN-DRIVEN DESIGN
     ============================================================ */
  const UP = name('up', 'Upstream context', 'Catalogue');
  const DOWN = name('down', 'Downstream context', 'Ordering');

  const DOMAIN = [
    { label: 'Strategic: between models', patterns: [
      pattern('subdomains', 'Subdomains', 'Sorts a business into what sets it apart, what supports that, and what anyone could supply.',
        'You decide where your best people should work, and what to buy instead.',
        [list('core', 'Core: sets you apart', 'Pricing, Recommendations'), list('supporting', 'Supporting: needed, but not special', 'Catalogue, Stock'), list('generic', 'Generic: buy it', 'Accounting, Identity')],
        (v) => flow('LR', group('Core: build with care', [el(v.core, 'hex')]), group('Supporting: keep it simple', [el(v.supporting)]), group('Generic: buy or reuse', [el(v.generic, 'round')]), to(v.core[0], v.supporting[0], 'relies on'), to(v.supporting[0], v.generic[0], 'relies on'))),
      pattern('bounded-context', 'Bounded Context', 'A boundary within which each word has one meaning.',
        'Teams use the same word for different things, and one model for all of them gets in everyone’s way.',
        [name('term', 'The word', 'Customer'), sets('contexts', 'Contexts, and what the word means there', 'Sales: Discount, Contact person\nSupport: Open tickets, Service level\nBilling: Tax number, Payment terms')],
        (v) => flow('LR', v.contexts.map(([context, meanings]) => group(`${context} context`, [el(at(context, v.term), 'hex'), el(meanings.map((m) => at(context, m)), 'round'), to(at(context, v.term), meanings.map((m) => at(context, m)), '', '---')])))),
      pattern('context-map', 'Context Map', 'Shows all bounded contexts, and who depends on whom.',
        'You plan work across teams, and need to see where a change in one model reaches others.',
        [name('core', 'Core context', 'Ordering'), list('supporting', 'Supporting contexts', 'Inventory, Billing'), list('generic', 'Generic contexts', 'Identity'), name('legacy', 'Legacy system', 'Legacy ERP')],
        (v) => flow('LR', group('Generic', [el(v.generic, 'round')]), group('Core domain', [el(v.core, 'hex')]), group('Supporting', [el(v.supporting)]), el(v.legacy, 'parts'),
          to(v.generic, v.core, 'open host service'), to(v.core, v.supporting, 'customer / supplier'), to(v.legacy, v.core, 'anticorruption layer', '-.->'))),
      pattern('partnership', 'Partnership', 'Two contexts that succeed or fail together, and plan together.',
        'Neither team can deliver without the other, and both can agree on every change.',
        [name('one', 'One context', 'Ordering'), name('two', 'The other context', 'Payments')],
        (v) => flow('LR', el(v.one, 'hex'), el('Shared plan and releases', 'message'), el(v.two, 'hex'), to(v.one, v.two, 'partnership', '<-->'), to([v.one, v.two], 'Shared plan and releases', '', '-.-'))),
      pattern('shared-kernel', 'Shared Kernel', 'A small part of the model that two contexts own together.',
        'Two teams work closely, and keeping a small common part in step costs less than translating it.',
        [name('one', 'One context', 'Sales'), name('two', 'The other context', 'Marketing'), list('shared', 'What they share', 'Customer ID, Money')],
        (v) => flow('LR', el(v.one, 'hex'), group('Shared kernel', [el(v.shared, 'round')]), el(v.two, 'hex'), to(v.one, v.shared, '', '---'), to(v.shared, v.two, '', '---'))),
      pattern('customer-supplier', 'Customer / Supplier', 'The upstream team plans for what the downstream team needs.',
        'One context depends on another, and both teams answer to the same goals.',
        [UP, DOWN],
        (v) => flow('LR', el(v.up, 'hex'), el(v.down, 'hex'), el('Agreed needs and tests', 'message'), to(v.up, v.down, 'supplies'), to(v.down, 'Agreed needs and tests', 'asks for', '-.->'), to('Agreed needs and tests', v.up, 'goes into its plan', '-.->'))),
      pattern('conformist', 'Conformist', 'The downstream team takes the upstream model as it is.',
        'The upstream team has no reason to listen to you, and its model is good enough.',
        [name('up', 'Upstream context', 'Payment provider'), name('down', 'Downstream context', 'Checkout')],
        (v) => flow('LR', el(v.up, 'parts'), el(`Model of ${v.up}`, 'message'), el(v.down, 'hex'), to(v.up, `Model of ${v.up}`, 'sets'), to(v.down, `Model of ${v.up}`, 'uses as it is', '-.->'))),
      pattern('anticorruption-layer', 'Anticorruption Layer', 'A layer that translates another model, so that it doesn’t leak into yours.',
        'You depend on a legacy or foreign system whose model would spoil your own.',
        [name('down', 'Your context', 'Ordering'), list('parts', 'What the layer is made of', 'Facade, Translator, Adapter'), name('legacy', 'The other system', 'Legacy ERP')],
        (v) => flow('LR', el(v.down, 'hex'), group('Anticorruption layer', [el(v.parts, 'round'), chain(v.parts)]), el(v.legacy, 'parts'), to(v.down, v.parts[0], 'in your terms'), to(v.parts[v.parts.length - 1], v.legacy, 'in its terms'))),
      pattern('open-host-service', 'Open Host Service', 'One well-described interface for everyone who needs your context.',
        'Many others depend on you, and a special solution for each would be too much. Its format is the published language.',
        [name('host', 'Your context', 'Catalogue'), name('language', 'Published language', 'Product schema'), list('users', 'Who uses it', 'Ordering, Search, Partner shop')],
        (v) => flow('LR', el(v.host, 'hex'), el('Open host service', 'round'), el(v.language, 'message'), el(v.users), to(v.host, 'Open host service'), to('Open host service', v.users), to('Open host service', v.language, 'speaks', '-.->'))),
      pattern('separate-ways', 'Separate Ways', 'No integration at all: each context solves it for itself.',
        'Connecting two contexts would cost more than it brings.',
        [name('one', 'One context', 'Canteen menu'), name('two', 'The other context', 'Payroll'), name('need', 'What both need', 'Employee list')],
        (v) => flow('LR', group(v.one, [el(at(v.one, v.need), 'store')]), group(v.two, [el(at(v.two, v.need), 'store')]), to(at(v.one, v.need), at(v.two, v.need), 'on purpose not connected', '-.-x')))
    ] },
    { label: 'Tactical: inside a model', patterns: [
      pattern('entity', 'Entity', 'An object that stays the same one while its data changes.',
        'It matters which one it is, not only what it looks like, as with a customer or an order.',
        [name('entity', 'Entity', 'Customer'), name('identity', 'Its identity', 'CustomerId'), list('values', 'What can change', 'name, address')],
        (v) => classes(cls(v.entity, [`+id ${word(v.identity)}`, ...v.values.map((x) => `-${word(x)}`), '+equals(other) same id?'], 'entity'), cls(v.identity, ['+value'], 'value object'), rel(v.entity, '*--', v.identity, 'identified by'))),
      pattern('value-object', 'Value Object', 'An object that is only its values, and never changes.',
        'Something describes or measures, such as money, a date range or an address.',
        [name('owner', 'Who uses it', 'Product'), name('value', 'Value object', 'Money'), list('fields', 'Its values', 'amount, currency')],
        (v) => classes(cls(v.owner, [`-price ${word(v.value)}`], 'entity'), cls(v.value, [...v.fields.map((f) => `+${word(f)}`), `+add(${word(v.value)}) ${word(v.value)}`, '+equals(other) same values?'], 'value object'), rel(v.owner, '*--', v.value))),
      pattern('aggregate', 'Aggregate', 'Objects that change together, with one of them in charge.',
        'Rules hold for a group of objects, and must never be broken from outside.',
        [name('root', 'Aggregate root', 'Order'), list('parts', 'Entities in it', 'OrderLine'), list('values', 'Value objects', 'Money, Address'), name('other', 'Another aggregate', 'Customer')],
        (v) => classes(cls(v.root, ['+id', '+status', '+addPart()', '+confirm()'], 'aggregate root'), cls(v.parts, ['+id'], 'entity'), cls(v.values, [], 'value object'), cls(v.other, ['+id'], 'aggregate root'),
          rel(v.root, '*--', v.parts), rel(v.root, '*--', v.values), rel(v.root, '..>', v.other, 'only by ID'))),
      pattern('domain-event', 'Domain Event', 'Something that happened, and that experts care about.',
        'Other parts have to react to a change, or you need to know later what happened.',
        [name('source', 'Who raises it', 'Order'), name('event', 'Event', 'OrderPlaced'), list('handlers', 'Who reacts', 'ReserveStock, SendConfirmation')],
        (v) => classes(cls(v.source, ['+place()'], 'aggregate root'), cls(v.event, ['+orderId', '+occurredAt'], 'domain event'), cls(v.handlers, [`+handle(${word(v.event)})`], 'handler'), rel(v.source, '..>', v.event, 'raises'), rel(v.handlers, '..>', v.event, 'reacts to'))),
      pattern('domain-service', 'Domain Service', 'Business logic that belongs to no single object.',
        'A rule involves several aggregates, and would look out of place in any of them.',
        [name('service', 'Domain service', 'TransferService'), name('operation', 'What it does', 'transfer'), list('objects', 'What it works on', 'Account, Money')],
        (v) => classes(cls(v.service, [`+${word(v.operation)}(${v.objects.map(word).join(', ')})`], 'domain service'), cls(v.objects), rel(v.service, '..>', v.objects, 'uses'))),
      pattern('ddd-repository', 'Repository (DDD)', 'Gives the illusion that all aggregates of a kind are in memory.',
        'The model should find and keep aggregates without knowing about databases. There is one for each aggregate.',
        [name('root', 'Aggregate', 'Order'), name('repository', 'Repository', 'OrderRepository'), name('impl', 'Implementation', 'SqlOrderRepository')],
        (v) => classes(cls(v.root, ['+id'], 'aggregate root'), cls(v.repository, [`+get(id) ${word(v.root)}`, `+add(${word(v.root)})`, `+remove(${word(v.root)})`], 'interface'), cls(v.impl, [], 'infrastructure'), rel(v.repository, '..>', v.root, 'whole aggregates'), rel(v.repository, '<|..', v.impl))),
      pattern('ddd-factory', 'Factory (DDD)', 'Creates a complete and valid aggregate in one step.',
        'Creating an aggregate has rules of its own, or needs other objects.',
        [name('factory', 'Factory', 'OrderFactory'), name('root', 'Aggregate', 'Order'), name('from', 'What it starts from', 'Basket')],
        (v) => classes(cls(v.factory, [`+createFrom(${word(v.from)}) ${word(v.root)}`], 'factory'), cls(v.root, ['+id', '+lines'], 'aggregate root'), cls(v.from), rel(v.factory, '..>', v.from, 'reads'), rel(v.factory, '..>', v.root, 'creates, always valid')))
    ] }
  ];

  /* ============================================================
     MICROSERVICES
     ============================================================ */
  const SERVICES = [
    { label: 'Access', patterns: [
      pattern('api-gateway', 'API Gateway', 'One entrance for all clients, in front of many services.',
        'Clients shouldn’t have to know each service, and sign-in, rate limits and logging belong in one place.',
        [name('gateway', 'Gateway', 'API gateway'), list('clients', 'Clients', 'Web app, Mobile app, Partner'), list('services', 'Services', 'Accounts, Orders, Catalogue'),
          flag('auth', 'Check tokens with an identity provider'), name('idp', 'Identity provider', 'Identity provider')],
        (v) => flow('LR', el(v.clients, 'pill'), el(v.gateway, 'hex'), v.auth && el(v.idp, 'round'), group('Services', [el(v.services)]),
          to(v.clients, v.gateway), to(v.gateway, v.services), v.auth && to(v.gateway, v.idp, 'checks token', '-.->'))),
      pattern('bff', 'Backend for Frontend', 'A gateway of its own for each kind of client.',
        'Web, mobile and partners need different data in different shapes, and one gateway for all has become a bottleneck.',
        [list('clients', 'Clients', 'Web app, Mobile app, Partner'), list('services', 'Services', 'Accounts, Orders, Catalogue')],
        (v) => flow('LR', el(v.clients, 'pill'), el(v.clients.map((c) => `${c} backend`), 'hex'), group('Services', [el(v.services)]), v.clients.map((c) => [to(c, `${c} backend`), to(`${c} backend`, v.services)]))),
      pattern('service-discovery', 'Service Discovery', 'Services find each other through a registry.',
        'Instances come and go, so their addresses can’t be in a configuration.',
        [name('client', 'Caller', 'Orders'), name('registry', 'Registry', 'Service registry'), name('service', 'Service', 'Payments'), number('count', 'Number of instances', '3', 1, 6)],
        (v) => {
          const all = Array.from({ length: v.count }, (_, i) => `${v.service} ${i + 1}`);
          return flow('LR', el(v.client), el(v.registry, 'store'), group(v.service, [el(all)]), to(v.client, v.registry, '1. where is it?'), to(v.client, all[0], '2. calls'), to(all, v.registry, 'registers', '-.->'));
        })
    ] },
    { label: 'Data', patterns: [
      pattern('database-per-service', 'Database per Service', 'Only the service itself touches its data.',
        'Services should change and scale by themselves, and a shared database ties them together.',
        [name('others', 'Who needs the data', 'Other services'), list('services', 'Services', 'Orders, Customers, Stock')],
        (v) => flow('TB', el(v.others, 'pill'), v.services.map((s) => group(`${s} service`, [el(s), el(`${s} database`, 'store'), to(s, `${s} database`)])), to(v.others, v.services, 'only by its API'))),
      pattern('saga', 'Saga', 'A transaction across services, in steps that can be undone up to a point of no return.',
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
      pattern('api-composition', 'API Composition', 'Asks several services, and puts their answers together.',
        'A page needs data that belongs to several services, and the amounts are small.',
        [name('client', 'Client', 'Client'), name('composer', 'Composer', 'Order page composer'), list('services', 'Services', 'Orders, Customers, Shipping')],
        (v) => flow('LR', el(v.client, 'pill'), el(v.composer, 'hex'), el(v.services), to(v.client, v.composer, 'one request'), to(v.composer, v.services, 'asks', '<-->'))),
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
        'A change in the database has to be followed by a message about it, also after a crash in between.',
        [name('service', 'Service', 'Order service'), name('table', 'Table', 'Orders'), name('outbox', 'Outbox', 'Outbox'), name('relay', 'Relay', 'Message relay'), name('broker', 'Broker', 'Message broker'), list('consumers', 'Consumers', 'Shipping, Billing')],
        (v) => flow('LR', el(v.service), group('One transaction', [el([v.table, v.outbox], 'store')]), el(v.relay, 'round'), el(v.broker, 'queue'), el(v.consumers),
          to(v.service, [v.table, v.outbox]), to(v.relay, v.outbox, 'reads', '-.->'), to(v.relay, v.broker, 'publishes'), to(v.broker, v.consumers)))
    ] },
    { label: 'Reliability', patterns: [
      pattern('circuit-breaker', 'Circuit Breaker', 'Stops calling a service that keeps failing, and tries again later.',
        'A slow or broken service would take its callers down with it.',
        [choice('view', 'Show as', [['states', 'States'], ['structure', 'Structure']]), name('caller', 'Caller', 'Orders'), name('service', 'Service', 'Payments'), name('fallback', 'Instead of the service', 'Pay later'), name('failures', 'Failures that open it', '5'), name('pause', 'Pause', '30 s')],
        (v) => (v.view === 'structure'
          ? flow('LR', el(v.caller), el('Circuit breaker', 'choice'), el(v.service), el(v.fallback, 'round'), to(v.caller, 'Circuit breaker'), to('Circuit breaker', v.service, 'closed'), to('Circuit breaker', v.fallback, 'open', '-.->'))
          : states('LR', st(['Closed', 'Open', 'Half open']), start('Closed'), go('Closed', 'Open', `${v.failures} failures in a row`), go('Open', 'Half open', `after ${v.pause}`), go('Half open', 'Closed', 'a trial call works'), go('Half open', 'Open', 'it fails')))),
      pattern('bulkhead', 'Bulkhead', 'Separate resources, so that one failure can’t use them all up.',
        'One slow dependency would otherwise occupy every thread or connection.',
        [name('caller', 'Caller', 'Orders'), list('services', 'What it depends on', 'Payments, Stock, Recommendations'), name('size', 'Connections for each', '10')],
        (v) => flow('LR', el(v.caller), group('Separate pools', [el(v.services.map((s) => `${v.size} for ${s}`), 'parts')]), el(v.services), v.services.map((s) => [to(v.caller, `${v.size} for ${s}`), to(`${v.size} for ${s}`, s)]))),
      pattern('retry', 'Retry with Backoff', 'Tries again after a pause that grows each time.',
        'Failures are short, as with a lost connection, and the call can safely be repeated.',
        [name('caller', 'Caller', 'Orders'), name('service', 'Service', 'Payments'), number('tries', 'Number of tries', '3', 2, 5)],
        (v) => {
          const n = v.tries;
          return sequence(who([v.caller, v.service]), Array.from({ length: n - 1 }, (_, i) => [say(v.caller, v.service, i ? `Try ${i + 1}, same request ID` : 'Request, with an ID'), say(v.service, v.caller, 'No answer, or an error', '--x'), note(v.caller, `Waits ${2 ** i} s and a random bit`)]),
            say(v.caller, v.service, `Try ${n}, same request ID`), reply(v.service, v.caller, 'Answer'));
        })
    ] },
    { label: 'Operation', patterns: [
      pattern('sidecar', 'Sidecar', 'A helper beside each instance that takes over common tasks.',
        'Logging, certificates or configuration should work alike for services in different languages.',
        [list('services', 'Services', 'Orders, Payments'), list('tasks', 'What the sidecar does', 'Encryption, Metrics')],
        (v) => flow('LR', v.services.map((s) => group(`${s} instance`, [el(s), el(`${s} sidecar`, 'hex'), to(s, `${s} sidecar`, 'local', '<-->')])), el(v.tasks, 'round'), v.services.map((s) => to(`${s} sidecar`, v.tasks, '', '-.->')))),
      pattern('service-mesh', 'Service Mesh', 'Proxies beside all services carry their traffic, steered from one place.',
        'Many services need encryption, retries and traffic rules, and not each in its own code.',
        [list('services', 'Services', 'Orders, Payments, Stock'), name('control', 'Control plane', 'Control plane')],
        (v) => flow('TB', el(v.control, 'hex'), v.services.map((s) => group(`${s} instance`, [el(`${s} proxy`, 'round'), el(s), to(`${s} proxy`, s, '', '<-->')])), to(v.control, v.services.map((s) => `${s} proxy`), 'rules', '-.->'), el('Encrypted traffic', 'queue'), to(v.services.map((s) => `${s} proxy`), 'Encrypted traffic', '', '<-->'))),
      pattern('strangler-fig', 'Strangler Fig', 'Replaces an old system bit by bit, behind a facade.',
        'A legacy system is too large to replace at once, and has to keep running meanwhile.',
        [name('client', 'Clients', 'Clients'), name('facade', 'Facade', 'Routing facade'), name('legacy', 'Old system', 'Legacy monolith'), list('services', 'What is new already', 'Catalogue, Orders')],
        (v) => flow('LR', el(v.client, 'pill'), el(v.facade, 'hex'), group('New', [el(v.services)]), el(v.legacy, 'parts'), to(v.client, v.facade), to(v.facade, v.services, 'moved already'), to(v.facade, v.legacy, 'everything else', '-.->')))
    ] }
  ];

  /* ============================================================
     PATTERNS OF ENTERPRISE APPLICATION ARCHITECTURE
     ============================================================ */
  const APPLICATION = [
    { label: 'Business logic', patterns: [
      pattern('transaction-script', 'Transaction Script', 'One procedure for each thing the user can do.',
        'The logic is simple, and it should stay easy to follow from top to bottom.',
        [name('script', 'Scripts', 'OrderScripts'), list('actions', 'Actions', 'placeOrder, cancelOrder, refundOrder'), name('data', 'Data access', 'OrderData')],
        (v) => classes(cls(v.script, v.actions.map((a) => `+${word(a)}()`)), cls(v.data, ['+find(id)', '+save(row)']), rel(v.script, '-->', v.data, 'reads and writes'))),
      pattern('domain-model', 'Domain Model', 'Objects of the business, with both data and behaviour.',
        'The rules are complicated, change often, and depend on each other.',
        [name('root', 'Main object', 'Order'), name('part', 'Part of it', 'OrderLine'), name('other', 'What it refers to', 'Product')],
        (v) => classes(cls(v.root, ['+total()', '+confirm()']), cls(v.part, ['+quantity', '+price()']), cls(v.other, ['+priceFor(quantity)']), rel(v.root, '*--', v.part), rel(v.part, '-->', v.other))),
      pattern('service-layer', 'Service Layer', 'The operations of an application, in one place for all its users.',
        'A web page, an API and a nightly job should do the same thing in the same way.',
        [list('users', 'Who uses it', 'Web pages, REST API, Batch job'), name('layer', 'Service layer', 'Order application service'), name('model', 'Business logic', 'Domain model'), name('data', 'Data access', 'Data source layer')],
        (v) => flow('LR', el(v.users, 'pill'), el(v.layer, 'hex'), el(v.model), el(v.data), to(v.users, v.layer), to(v.layer, v.model, 'delegates'), to(v.layer, v.data, 'transactions')))
    ] },
    { label: 'Access to data', patterns: [
      pattern('table-data-gateway', 'Table Data Gateway', 'One object for all rows of a table.',
        'You want all SQL for a table in one place, and work with plain records.',
        [name('client', 'Client', 'Client'), name('gateway', 'Gateway', 'PersonGateway')],
        (v) => classes(cls(v.client), cls(v.gateway, ['+find(id) RecordSet', '+findByName(name) RecordSet', '+insert(name)', '+update(id, name)', '+delete(id)']), rel(v.client, '-->', v.gateway))),
      pattern('row-data-gateway', 'Row Data Gateway', 'One object for each row, with nothing but access to it.',
        'Each record should be an object, but without any business logic.',
        [name('finder', 'Finder', 'PersonFinder'), name('row', 'Row', 'PersonRow')],
        (v) => classes(cls(v.finder, [`+find(id) ${word(v.row)}`, `+findByName(name) ${word(v.row)}`]), cls(v.row, ['+name', '+insert()', '+update()', '+delete()']), rel(v.finder, '..>', v.row, 'creates'))),
      pattern('active-record', 'Active Record', 'An object that is a row, and also knows how to save itself and what it can do.',
        'Objects match tables one to one, and the logic is not too complicated.',
        [name('record', 'Record', 'Person'), list('logic', 'Its logic', 'fullName, isAdult'), name('table', 'Table', 'PersonTable')],
        (v) => classes(cls(v.record, ['+name', '+birthday', ...v.logic.map((l) => `+${word(l)}()`), '+save()', '+delete()', `+find(id) ${word(v.record)}$`]), cls(v.table, ['name', 'birthday'], 'table'), rel(v.record, '..>', v.table, 'one row'))),
      pattern('data-mapper', 'Data Mapper', 'Moves data between objects and tables that don’t know each other.',
        'The domain model should be free of the database, and the two differ in shape.',
        [name('object', 'Object', 'Person'), name('mapper', 'Mapper', 'PersonMapper'), name('table', 'Table', 'PersonTable')],
        (v) => classes(cls(v.object, ['+name', '+isAdult()']), cls(v.mapper, [`+find(id) ${word(v.object)}`, `+insert(${word(v.object)})`, `+update(${word(v.object)})`]), cls(v.table, [], 'table'), rel(v.mapper, '..>', v.object, 'fills'), rel(v.mapper, '..>', v.table, 'reads and writes'))),
      pattern('eaa-repository', 'Repository (Fowler)', 'A collection of objects that you can query, in front of the data mapping.',
        'Queries are needed in many places, and shouldn’t be written in each.',
        [name('client', 'Client', 'Client'), name('repository', 'Repository', 'PersonRepository'), name('criteria', 'Criteria', 'Criteria'), name('mapper', 'Mapper', 'PersonMapper')],
        (v) => classes(cls(v.client), cls(v.repository, [`+matching(${word(v.criteria)}) List`, '+add(object)', '+remove(object)']), cls(v.criteria, ['+equal(field, value)']), cls(v.mapper), rel(v.client, '-->', v.repository), rel(v.client, '..>', v.criteria, 'builds'), rel(v.repository, '-->', v.mapper)))
    ] },
    { label: 'Objects and the database', patterns: [
      pattern('unit-of-work', 'Unit of Work', 'Remembers what has changed, and writes it all at once.',
        'A business action changes several objects, and they have to be saved together.',
        [name('unit', 'Unit of work', 'UnitOfWork'), name('client', 'Client', 'Client'), name('mapper', 'Mapper', 'DataMapper')],
        (v) => classes(cls(v.client), cls(v.unit, ['+registerNew(object)', '+registerDirty(object)', '+registerDeleted(object)', '+commit()', '+rollback()']), cls(v.mapper, ['+insert()', '+update()', '+delete()']), rel(v.client, '-->', v.unit), rel(v.unit, '-->', v.mapper, 'on commit'))),
      pattern('identity-map', 'Identity Map', 'Makes sure that each record is loaded only once.',
        'The same record could be in memory twice, with different changes in each copy.',
        [name('finder', 'Finder', 'Finder'), name('map', 'Identity map', 'Identity map'), name('db', 'Database', 'Database')],
        (v) => sequence(who([v.finder, v.map, v.db]), say(v.finder, v.map, 'Get person 1'), block('alt', 'Loaded before', [reply(v.map, v.finder, 'The same object')], 'Not yet', [reply(v.map, v.finder, 'Nothing'), say(v.finder, v.db, 'Load person 1'), reply(v.db, v.finder, 'Row'), say(v.finder, v.map, 'Keep it')]))),
      pattern('lazy-load', 'Lazy Load', 'Loads related data only when somebody asks for it.',
        'An object refers to much more data than is needed most of the time.',
        [name('client', 'Client', 'Client'), name('object', 'Object', 'Customer'), name('db', 'Database', 'Database')],
        (v) => sequence(who([v.client, v.object, v.db]), say(v.client, v.object, 'Get orders'), block('opt', 'Not loaded yet', [say(v.object, v.db, 'Load orders'), reply(v.db, v.object, 'Orders')]), reply(v.object, v.client, 'Orders')))
    ] },
    { label: 'User interface & distribution', patterns: [
      pattern('mvc', 'Model View Controller', 'Separates data, its display, and the reaction to the user.',
        'The same data is shown in several ways, and the user interface changes more often than the logic.',
        [name('model', 'Model', 'Model'), name('view', 'View', 'View'), name('controller', 'Controller', 'Controller'), name('user', 'User', 'User')],
        (v) => flow('LR', el(v.user, 'pill'), el(v.controller, 'hex'), el(v.model, 'store'), el(v.view), to(v.user, v.controller, 'acts'), to(v.controller, v.model, 'changes'), to(v.controller, v.view, 'chooses'), to(v.view, v.model, 'reads', '-.->'))),
      pattern('front-controller', 'Front Controller', 'One entrance handles all requests of a website.',
        'Sign-in, languages or logging have to work alike for every page.',
        [name('handler', 'Handler', 'Front controller'), list('commands', 'Commands', 'Show order, List orders, Sign in'), list('common', 'Done for each request', 'Authentication, Logging')],
        (v) => flow('LR', el('Browser', 'pill'), el(v.common, 'round'), el(v.handler, 'hex'), el(v.commands), chain(['Browser', ...v.common, v.handler]), to(v.handler, v.commands, 'picks one'))),
      pattern('remote-facade', 'Remote Facade', 'Few large calls over the network, in front of many small ones.',
        'Objects with many small methods have to be used from another computer.',
        [name('client', 'Client', 'Client'), name('facade', 'Remote facade', 'AddressFacade'), list('objects', 'Fine-grained objects', 'Address, Person')],
        (v) => classes(cls(v.client), cls(v.facade, ['+getAddressData(id) AddressData', '+setAddressData(id, AddressData)']), cls(v.objects, ['+getName()', '+setName(name)']), rel(v.client, '..>', v.facade, 'one call over the network'), rel(v.facade, '-->', v.objects, 'many local calls'))),
      pattern('dto', 'Data Transfer Object', 'Carries all data for a call in one object without logic.',
        'Every call over a network is slow, so each one should bring all that is needed.',
        [name('dto', 'Data transfer object', 'AlbumData'), name('assembler', 'Assembler', 'AlbumAssembler'), list('sources', 'Where the data is from', 'Album, Artist, Track')],
        (v) => classes(cls(v.assembler, [`+write(${word(v.sources[0])}) ${word(v.dto)}`]), cls(v.dto, ['+title', '+artist', '+toJson()'], 'DTO'), cls(v.sources), rel(v.assembler, '..>', v.dto, 'creates'), rel(v.assembler, '-->', v.sources, 'reads'))),
      pattern('optimistic-lock', 'Optimistic Offline Lock', 'Notices at saving that somebody else was faster.',
        'People rarely change the same record at the same time, and doing it again is bearable.',
        [name('one', 'One user', 'Ann'), name('two', 'Another user', 'Ben'), name('db', 'Database', 'Database')],
        (v) => sequence(who([v.one, v.two], 'actor'), who(v.db), reply(v.db, v.one, 'Record, version 1'), reply(v.db, v.two, 'Record, version 1'), say(v.one, v.db, 'Save, if still version 1'), reply(v.db, v.one, 'Saved as version 2'), say(v.two, v.db, 'Save, if still version 1'), say(v.db, v.two, 'Refused: it is version 2 now', '--x'))),
      pattern('pessimistic-lock', 'Pessimistic Offline Lock', 'Only one person at a time may work on a record.',
        'Conflicts are likely, or losing work is not acceptable.',
        [name('one', 'One user', 'Ann'), name('two', 'Another user', 'Ben'), name('locks', 'Lock manager', 'Lock manager')],
        (v) => sequence(who([v.one, v.two], 'actor'), who(v.locks), say(v.one, v.locks, 'Lock record 7'), reply(v.locks, v.one, 'Locked for you'), say(v.two, v.locks, 'Lock record 7'), say(v.locks, v.two, 'Refused: in use', '--x'), say(v.one, v.locks, 'Saved: release it'), say(v.two, v.locks, 'Lock record 7'), reply(v.locks, v.two, 'Locked for you')))
    ] }
  ];

  /* ============================================================
     CLOUD, DATA AND SECURITY
     ============================================================ */
  const CLOUD = [
    { label: 'Availability', patterns: [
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
    ] }
  ];
  const DATA = [
    { label: 'Data platforms', patterns: [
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
    ] }
  ];
  const SECURITY = [
    { label: 'Identity & access', patterns: [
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
        (v) => classes(cls(v.factory, v.products.map((p) => `+create${capital(p)}() ${word(p)}`), 'interface'), cls(v.factories), cls(v.products, [], 'interface'), v.products.map((p) => cls(v.factories.map((_, i) => p + (i + 1)))),
          rel(v.factory, '<|..', v.factories), v.products.map((p) => rel(p, '<|..', v.factories.map((_, i) => p + (i + 1)))), v.factories.map((f, i) => rel(f, '..>', v.products.map((p) => p + (i + 1)), 'creates')))),
      pattern('builder', 'Builder', 'Builds a complex object step by step.',
        'The same construction steps should lead to different results, or a constructor has grown too many parameters.',
        [name('director', 'Director', 'Director'), name('builder', 'Builder', 'Builder'), list('concrete', 'Concrete builders', 'ConcreteBuilder'), name('product', 'Product', 'Product'), list('parts', 'Parts', 'PartA, PartB')],
        (v) => classes(cls(v.director, ['+construct()']), cls(v.builder, v.parts.map((p) => `+build${capital(p)}()`), 'interface'), cls(v.concrete, [`+getResult() ${word(v.product)}`]), cls(v.product),
          rel(v.director, 'o-->', v.builder), rel(v.builder, '<|..', v.concrete), rel(v.concrete, '..>', v.product, 'creates'))),
      pattern('factory-method', 'Factory Method', 'Lets subclasses decide which class to create.',
        'A class can’t know beforehand which kind of object it has to create.',
        [name('creator', 'Creator', 'Creator'), list('concrete', 'Concrete creators', 'ConcreteCreator'), name('product', 'Product', 'Product'), list('products', 'Concrete products', 'ConcreteProduct')],
        (v) => classes(cls(v.creator, [`+factoryMethod() ${word(v.product)}*`, '+operation()'], 'abstract'), cls(v.concrete, [`+factoryMethod() ${word(v.product)}`]), cls(v.product, [], 'interface'), cls(v.products),
          rel(v.creator, '<|--', v.concrete), rel(v.product, '<|..', v.products), rel(v.creator, '..>', v.product), v.concrete.map((c, i) => rel(c, '..>', v.products[i % v.products.length], 'creates')))),
      pattern('prototype', 'Prototype', 'Makes new objects by copying an existing one.',
        'Creating an object is costly, or its class is only known while the program runs.',
        [name('client', 'Client', 'Client'), name('prototype', 'Prototype', 'Prototype'), list('concrete', 'Concrete prototypes', 'ConcretePrototype1, ConcretePrototype2')],
        (v) => classes(cls(v.client, ['+operation()']), cls(v.prototype, [`+clone() ${word(v.prototype)}`], 'interface'), cls(v.concrete, [`+clone() ${word(v.prototype)}`]), rel(v.client, '-->', v.prototype, 'copies'), rel(v.prototype, '<|..', v.concrete))),
      pattern('singleton', 'Singleton', 'Makes sure that a class has only one instance.',
        'Exactly one object must coordinate something, and everyone needs to reach it.',
        [name('singleton', 'Singleton', 'Singleton'), name('client', 'Client', 'Client')],
        (v) => classes(cls(v.client), cls(v.singleton, [`-${word(v.singleton)} instance$`, `-${word(v.singleton)}()`, `+getInstance() ${word(v.singleton)}$`, '+operation()']), rel(v.client, '..>', v.singleton, 'uses'), rel(v.singleton, '-->', v.singleton, 'instance')))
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
        (v) => classes(cls(v.client), cls(v.component, ['+operation()'], 'interface'), cls(v.leaves, ['+operation()']), cls(v.composite, ['+operation()', `+add(${word(v.component)})`, `+remove(${word(v.component)})`]), rel(v.client, '-->', v.component), rel(v.component, '<|..', [...v.leaves, v.composite]), rel(v.composite, 'o-->', v.component, 'children'))),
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
        (v) => classes(cls(v.client, ['-extrinsicState']), cls(v.factory, ['-pool', `+get(key) ${word(v.flyweight)}`]), cls(v.flyweight, ['+operation(extrinsicState)'], 'interface'), cls(v.concrete, ['-intrinsicState', '+operation(extrinsicState)']), cls(v.unshared, ['-allState', '+operation(extrinsicState)']), rel(v.client, '-->', v.factory), rel(v.factory, 'o-->', v.flyweight, 'shares'), rel(v.flyweight, '<|..', [v.concrete, v.unshared]))),
      pattern('proxy', 'Proxy', 'A stand-in that controls access to an object.',
        'An object is far away, costly to create or protected, and clients shouldn’t notice.',
        [name('client', 'Client', 'Client'), name('subject', 'Subject', 'Subject'), name('real', 'Real subject', 'RealSubject'), name('proxy', 'Proxy', 'Proxy')],
        (v) => classes(cls(v.client), cls(v.subject, ['+request()'], 'interface'), cls(v.real, ['+request()']), cls(v.proxy, [`-${word(v.real)} real`, '+request()']), rel(v.client, '-->', v.subject), rel(v.subject, '<|..', [v.real, v.proxy]), rel(v.proxy, '-->', v.real, 'controls')))
    ] },
    { label: 'Behavioural', patterns: [
      pattern('chain-of-responsibility', 'Chain of Responsibility', 'Passes a request along until somebody handles it.',
        'More than one object may handle a request, and the sender shouldn’t know which.',
        [name('client', 'Client', 'Client'), name('handler', 'Handler', 'Handler'), list('concrete', 'Concrete handlers', 'ConcreteHandler1, ConcreteHandler2')],
        (v) => classes(cls(v.client), cls(v.handler, [`+setNext(${word(v.handler)})`, '+handle(request)'], 'abstract'), cls(v.concrete, ['+handle(request)']), rel(v.client, '-->', v.handler), rel(v.handler, '-->', v.handler, 'next'), rel(v.handler, '<|--', v.concrete))),
      pattern('command', 'Command', 'Turns a request into an object.',
        'Requests should be queued, logged, sent elsewhere or undone.',
        [name('client', 'Client', 'Client'), name('invoker', 'Invoker', 'Invoker'), name('command', 'Command', 'Command'), list('concrete', 'Concrete commands', 'ConcreteCommand'), name('receiver', 'Receiver', 'Receiver')],
        (v) => classes(cls(v.client), cls(v.invoker, [`+setCommand(${word(v.command)})`]), cls(v.command, ['+execute()', '+undo()'], 'interface'), cls(v.concrete, ['+execute()', '+undo()']), cls(v.receiver, ['+action()']), rel(v.client, '..>', v.concrete, 'creates'), rel(v.invoker, 'o-->', v.command), rel(v.command, '<|..', v.concrete), rel(v.concrete, '-->', v.receiver, 'calls'))),
      pattern('interpreter', 'Interpreter', 'Represents the grammar of a small language as classes.',
        'Sentences of a simple language, such as rules or filters, have to be evaluated again and again.',
        [name('client', 'Client', 'Client'), name('context', 'Context', 'Context'), name('expression', 'Expression', 'Expression'), list('terminal', 'Terminal expressions', 'TerminalExpression'), list('nonterminal', 'Composed expressions', 'NonterminalExpression')],
        (v) => classes(cls(v.client), cls(v.context), cls(v.expression, [`+interpret(${word(v.context)})`], 'interface'), cls([...v.terminal, ...v.nonterminal], [`+interpret(${word(v.context)})`]), rel(v.client, '-->', [v.context, v.expression]), rel(v.expression, '<|..', [...v.terminal, ...v.nonterminal]), rel(v.nonterminal, 'o-->', v.expression, 'parts'))),
      pattern('iterator', 'Iterator', 'Goes through a collection without showing how it is built.',
        'Clients should visit all elements of different collections in the same way.',
        [name('client', 'Client', 'Client'), name('aggregate', 'Collection', 'Aggregate'), name('concrete', 'Concrete collection', 'ConcreteAggregate'), name('iterator', 'Iterator', 'Iterator'), name('concreteIterator', 'Concrete iterator', 'ConcreteIterator')],
        (v) => classes(cls(v.client), cls(v.aggregate, [`+createIterator() ${word(v.iterator)}`], 'interface'), cls(v.concrete, [`+createIterator() ${word(v.iterator)}`]), cls(v.iterator, ['+next()', '+hasNext() bool'], 'interface'), cls(v.concreteIterator, ['-position', '+next()', '+hasNext() bool']), rel(v.client, '-->', [v.aggregate, v.iterator]), rel(v.aggregate, '<|..', v.concrete), rel(v.iterator, '<|..', v.concreteIterator), rel(v.concrete, '..>', v.concreteIterator, 'creates'), rel(v.concreteIterator, '-->', v.concrete))),
      pattern('mediator', 'Mediator', 'Objects talk through one in the middle, not to each other.',
        'Many objects depend on each other in ways that are hard to follow.',
        [name('mediator', 'Mediator', 'Mediator'), name('concrete', 'Concrete mediator', 'ConcreteMediator'), name('colleague', 'Colleague', 'Colleague'), list('colleagues', 'Concrete colleagues', 'ConcreteColleague1, ConcreteColleague2')],
        (v) => classes(cls(v.mediator, ['+notify(sender, event)'], 'interface'), cls(v.concrete, ['+notify(sender, event)']), cls(v.colleague, ['+operation()'], 'abstract'), cls(v.colleagues), rel(v.mediator, '<|..', v.concrete), rel(v.colleague, '-->', v.mediator), rel(v.colleague, '<|--', v.colleagues), rel(v.concrete, '-->', v.colleagues))),
      pattern('memento', 'Memento', 'Keeps an earlier state, to go back to it later.',
        'You need undo or checkpoints, and the state should stay private to its object.',
        [name('originator', 'Originator', 'Originator'), name('memento', 'Memento', 'Memento'), name('caretaker', 'Caretaker', 'Caretaker')],
        (v) => classes(cls(v.originator, ['-state', `+save() ${word(v.memento)}`, `+restore(${word(v.memento)})`]), cls(v.memento, ['-state', '+getState()']), cls(v.caretaker, ['-history', '+undo()']), rel(v.originator, '..>', v.memento, 'creates'), rel(v.caretaker, 'o-->', v.memento, 'keeps'), rel(v.caretaker, '-->', v.originator))),
      pattern('observer', 'Observer', 'Tells everyone who is interested when something changes.',
        'A change in one object has to reach others, and it shouldn’t know how many or which.',
        [name('subject', 'Subject', 'Subject'), name('concreteSubject', 'Concrete subject', 'ConcreteSubject'), name('observer', 'Observer', 'Observer'), list('observers', 'Concrete observers', 'ConcreteObserverA, ConcreteObserverB')],
        (v) => classes(cls(v.subject, [`+attach(${word(v.observer)})`, `+detach(${word(v.observer)})`, '+notify()'], 'abstract'), cls(v.concreteSubject, ['-state', '+getState()']), cls(v.observer, ['+update()'], 'interface'), cls(v.observers, ['+update()']), rel(v.subject, 'o-->', v.observer, 'notifies'), rel(v.subject, '<|--', v.concreteSubject), rel(v.observer, '<|..', v.observers), rel(v.observers, '-->', v.concreteSubject, 'reads'))),
      pattern('state', 'State', 'An object behaves differently in each of its states.',
        'Behaviour depends on a state, and the same conditions are repeated in many methods.',
        [name('context', 'Context', 'Context'), name('state', 'State', 'State'), list('states', 'Concrete states', 'ConcreteStateA, ConcreteStateB')],
        (v) => classes(cls(v.context, [`+setState(${word(v.state)})`, '+request()']), cls(v.state, ['+handle()'], 'interface'), cls(v.states, ['+handle()']), rel(v.context, 'o-->', v.state, 'current'), rel(v.state, '<|..', v.states))),
      pattern('strategy', 'Strategy', 'Makes algorithms interchangeable.',
        'There are several ways to do something, and it should be chosen while the program runs.',
        [name('context', 'Context', 'Context'), name('strategy', 'Strategy', 'Strategy'), list('strategies', 'Concrete strategies', 'ConcreteStrategyA, ConcreteStrategyB, ConcreteStrategyC')],
        (v) => classes(cls(v.context, [`+setStrategy(${word(v.strategy)})`, '+execute()']), cls(v.strategy, ['+algorithm()'], 'interface'), cls(v.strategies, ['+algorithm()']), rel(v.context, 'o-->', v.strategy), rel(v.strategy, '<|..', v.strategies))),
      pattern('template-method', 'Template Method', 'Fixes the outline of an algorithm, and leaves steps to subclasses.',
        'Several classes do the same with small differences.',
        [name('base', 'Abstract class', 'AbstractClass'), list('concrete', 'Concrete classes', 'ConcreteClassA, ConcreteClassB'), list('steps', 'Steps', 'stepOne, stepTwo')],
        (v) => {
          const steps = v.steps.map((s) => `#${word(s)}()`);
          return classes(cls(v.base, ['+templateMethod()', ...steps.map((s) => s + '*')], 'abstract'), cls(v.concrete, steps), rel(v.base, '<|--', v.concrete));
        }),
      pattern('visitor', 'Visitor', 'Adds operations to a set of classes without changing them.',
        'The classes rarely change, but new operations on them are needed often.',
        [name('visitor', 'Visitor', 'Visitor'), list('visitors', 'Concrete visitors', 'ConcreteVisitor1, ConcreteVisitor2'), name('element', 'Element', 'Element'), list('elements', 'Concrete elements', 'ElementA, ElementB')],
        (v) => classes(cls(v.visitor, v.elements.map((e) => `+visit${capital(e)}(${word(e)})`), 'interface'), cls(v.visitors), cls(v.element, [`+accept(${word(v.visitor)})`], 'interface'), cls(v.elements, [`+accept(${word(v.visitor)})`]), rel(v.visitor, '<|..', v.visitors), rel(v.element, '<|..', v.elements), rel(v.element, '..>', v.visitor, 'accepts')))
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
      pattern('point-to-point-channel', 'Point-to-Point Channel', 'Each message is for one receiver, however many are listening.',
        'A message is a task for one receiver, and several may be there to take it on.',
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
      pattern('guaranteed-delivery', 'Guaranteed Delivery', 'Each step stores a message before it confirms it, and keeps it until the next one has it.',
        'Messages have to survive the crash of a system that they pass through.',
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
        [SENDER, number('pieces', 'Number of pieces', '3', 2, 6), RECEIVER],
        (v) => {
          const n = v.pieces;
          const parts = Array.from({ length: n }, (_, i) => `Piece ${i + 1} of ${n}`);
          return flow('LR', el(v.sender), group('One sequence', [el(parts, 'message')]), el(v.receiver), to(v.sender, parts), to(parts, v.receiver));
        }),
      pattern('message-expiration', 'Message Expiration', 'A message that comes too late is not delivered.',
        'Old information is worse than none, as with prices or alarms.',
        [SENDER, CHANNEL, RECEIVER, name('late', 'Where late messages go', 'Dead letters')],
        (v) => flow('LR', el(v.sender), el(v.channel, 'queue'), el('Expired?', 'choice'), el(v.receiver), el(v.late, 'queue'), to(v.sender, v.channel, 'valid for 5 min'), to(v.channel, 'Expired?'), to('Expired?', v.receiver, 'no'), to('Expired?', v.late, 'yes', '-.->')))
    ] },
    { label: 'Routing', patterns: [
      pattern('message-broker', 'Message Broker', 'Takes messages in, routes them, and keeps them until they are fetched.',
        'Senders and receivers work at a different pace, or aren’t always online at the same time.',
        [name('broker', 'Broker', 'Message broker'), list('producers', 'Producers', 'Web shop, Back office'), name('exchange', 'Router', 'Exchange'), list('consumers', 'Consumers', 'Billing, Warehouse, Mailer')],
        (v) => flow('LR', el(v.producers), group(v.broker, [el(v.exchange, 'hex'), el(v.consumers.map((c) => `${c} queue`), 'queue'), to(v.exchange, v.consumers.map((c) => `${c} queue`))]), el(v.consumers),
          to(v.producers, v.exchange, 'sends'), v.consumers.map((c) => to(`${c} queue`, c)))),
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
      pattern('transactional-client', 'Transactional Client', 'Receiving and sending count together or not at all, within one messaging system.',
        'After a failure half-way, a message mustn’t be gone without its result being sent, or the other way round.',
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
        'A subscriber isn’t always connected, and has to catch up on what was published meanwhile.',
        [name('publisher', 'Publisher', 'Publisher'), name('channel', 'Channel', 'Topic'), name('durable', 'Durable subscriber', 'Durable subscriber'), name('other', 'Other subscriber', 'Other subscriber')],
        (v) => flow('LR', el(v.publisher), el(v.channel, 'queue'), el('Saved while away', 'store'), el([v.durable, v.other]), to(v.publisher, v.channel), to(v.channel, 'Saved while away'), to('Saved while away', v.durable, 'on return'), to(v.channel, v.other, 'only while connected', '-.->'))),
      pattern('idempotent-receiver', 'Idempotent Receiver', 'A message that arrives again has no further effect.',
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

  /* ============================================================
     WHAT EACH PATTERN GAINS AND COSTS, AND WHAT TO COMPARE IT WITH
     ============================================================ */
  // Catalogues overlap: the same idea often has a name in each. So a pattern is described where it
  // belongs, and this says which others are alike, and what the difference is.
  const NOTES = {
    /* ---------- Enterprise views ---------- */
    'capability-map': ['A stable picture that business and IT both understand, to hang costs, systems and plans on.', 'It says what is done, not how or how well. Agreeing on the names takes time.', { 'application-landscape': 'the systems behind the capabilities', subdomains: 'also cuts up a business, but to design software' }],
    'application-landscape': ['Shows overlaps, gaps and dependencies between systems at a glance.', 'Out of date soon unless somebody owns it. Says nothing about the inside of a system.', { 'capability-map': 'what the business does, whatever the systems are', 'c4-views': 'goes inside one of the systems', 'context-map': 'shows models and teams, not applications' }],
    'c4-views': ['Each reader gets the right level of detail, with the same few symbols throughout.', 'Several diagrams to keep in step. Shows structure, not behaviour.', { 'application-landscape': 'many systems at once, without their inside', 'context-map': 'why systems are cut the way they are' }],

    /* ---------- Architecture styles ---------- */
    layered: ['Simple, well known, and easy to start with. Layers can be tested and replaced one by one.', 'A new feature touches every layer. The domain tends to depend on the database.', { hexagonal: 'the domain depends on nothing, not even storage', 'clean-architecture': 'layers too, but all dependencies point inwards', 'modular-monolith': 'cuts by topic instead of by technique' }],
    hexagonal: ['The domain can be tested without a database or a user interface, and technology can be exchanged.', 'More interfaces and mapping. Too much for an application that mostly stores and shows data.', { 'clean-architecture': 'the same principle, with more layers inside', layered: 'simpler, but the domain depends on storage', adapter: 'the same idea for a single class', 'anticorruption-layer': 'an adapter that protects a whole model' }],
    'clean-architecture': ['Business rules outlive frameworks, databases and user interfaces.', 'Many small classes and mappings between layers. Slow to set up for a small application.', { hexagonal: 'the same principle, with ports instead of fixed layers', layered: 'simpler, but dependencies point down to the database' }],
    'modular-monolith': ['Clear boundaries with one deployment, one database and calls in memory. Modules can become services later.', 'Boundaries need discipline. Everything is released and scaled together.', { microservices: 'the same boundaries, over a network', 'bounded-context': 'helps to find the modules', layered: 'cuts by technique instead of by topic' }],
    microkernel: ['Features can be added, removed or sold separately without touching the core.', 'The plug-in interface is hard to change later, and plug-ins can get in each other’s way.', { strategy: 'the same idea inside a class', 'modular-monolith': 'modules that are always there' }],
    pipeline: ['Steps are simple, easy to test, and can be reused and reordered.', 'Poor for anything interactive. The slowest step sets the pace.', { 'pipes-and-filters': 'the same principle between systems, with channels', streaming: 'for events that never end', 'chain-of-responsibility': 'one of the steps handles the request, not all' }],
    esb: ['Existing applications can be combined and reused, whatever their protocols and formats are.', 'The bus becomes a bottleneck and a single point of failure, and the team behind it as well.', { microservices: 'simple connections, and the logic in the services', 'event-bus': 'only passes events on, without logic', 'message-bus': 'the integration pattern behind it', 'canonical-data-model': 'the common format that a bus often uses' }],
    microservices: ['Teams release by themselves, and services scale and fail separately.', 'A distributed system: network failures, data that is consistent later, and a lot to operate.', { 'modular-monolith': 'the same boundaries without the network; often the better start', 'bounded-context': 'a good size for a service', esb: 'shared services with the logic in the middle' }],
    'event-bus': ['Parts don’t know each other, so new ones can listen without changing the others. Scales well.', 'The whole flow is nowhere to be read, and is hard to debug. Data is consistent only later.', { 'publish-subscribe-channel': 'the channel that it is built on', observer: 'the same idea between objects', 'domain-event': 'what a good event says', 'process-manager': 'when somebody has to keep track of the flow' }],
    serverless: ['No servers to run, costs follow use, and it scales by itself.', 'Slow first calls, limits on run time, and a close tie to one provider.', { microservices: 'services that always run, on your own terms', 'event-bus': 'what usually sets functions off' }],

    /* ---------- Domain-driven design ---------- */
    subdomains: ['Effort goes where it pays off, and you don’t build what you can buy.', 'What is core changes over time, and opinions on it differ.', { 'bounded-context': 'the solution to a subdomain: a model and its boundary', 'capability-map': 'the same exercise for the whole business' }],
    'bounded-context': ['Each model stays small and clear, and each team has a language of its own.', 'The same thing exists in several models, and has to be translated between them.', { 'context-map': 'shows how contexts are connected', subdomains: 'the problem that a context solves', microservices: 'one way to deploy it', 'modular-monolith': 'another way to deploy it' }],
    'context-map': ['Makes dependencies between teams and models visible before they hurt.', 'Must be kept up to date, and be honest about who has the say.', { 'bounded-context': 'what is on the map', 'application-landscape': 'shows systems instead of models' }],
    partnership: ['Both sides get what they need, without an extra layer between them.', 'A lot of coordination. Either team can hold up the other.', { 'shared-kernel': 'shares code as well, not only plans', 'customer-supplier': 'when one side depends on the other' }],
    'shared-kernel': ['No translation for the common part, and no second version of it.', 'Nobody can change it alone. It tends to grow.', { partnership: 'shares plans but no model', 'canonical-data-model': 'a common format for messages, not a common model' }],
    'customer-supplier': ['The downstream team can rely on what it gets, and has a say in it.', 'Only works while the upstream team has the time and the will.', { conformist: 'when upstream doesn’t listen', partnership: 'when both depend on each other', 'anticorruption-layer': 'when the upstream model doesn’t suit you' }],
    conformist: ['Simple: nothing to translate, and nothing to negotiate.', 'Upstream decides what your model looks like, and its changes hit you directly.', { 'anticorruption-layer': 'costs more, but keeps your model your own', 'customer-supplier': 'when upstream does listen' }],
    'anticorruption-layer': ['Your model stays clean, and the other system can be replaced later.', 'One more layer to build and maintain, for every change on either side.', { conformist: 'takes the other model as it is, and saves the layer', adapter: 'the same idea for one class', facade: 'often one of its parts', 'message-translator': 'the same idea for messages', 'strangler-fig': 'often needs one while old and new live side by side' }],
    'open-host-service': ['One interface to maintain for any number of users.', 'It can’t suit everyone, and has to stay compatible for a long time.', { 'customer-supplier': 'for a few users with their own wishes', 'api-gateway': 'a technical entrance, without a model of its own', 'canonical-data-model': 'a common format that belongs to nobody in particular' }],
    'separate-ways': ['Complete freedom on both sides, and no dependency.', 'The same work is done twice, and bringing the two together later is expensive.', { 'shared-kernel': 'the opposite: one common part', conformist: 'a cheap way to connect after all' }],
    entity: ['Its history and references stay right, whatever changes about it.', 'Identity has to come from somewhere, and changing state makes it harder to reason about.', { 'value-object': 'when only the values matter; prefer that where you can', aggregate: 'a group of entities with one in charge' }],
    'value-object': ['Safe to share, easy to test, and has rules such as “never negative” in one place.', 'A change means a new object, and it takes some mapping to store.', { entity: 'when it matters which one it is', flyweight: 'shares objects to save memory, not for their meaning', dto: 'carries data between systems, without any rules' }],
    aggregate: ['Rules always hold, and it is clear what is saved together.', 'Too large, and people block each other; too small, and rules span several of them.', { entity: 'what it is made of', 'domain-event': 'how it tells other aggregates', composite: 'a tree of objects, without rules for changing it', 'ddd-repository': 'loads and saves it as a whole' }],
    'domain-event': ['Says in the words of the business what happened, and keeps the parts independent.', 'Names and contents are hard to change once others rely on them.', { observer: 'the same mechanism, without a business meaning', 'event-sourcing': 'keeps the events as the only record', outbox: 'gets it to other services safely', 'message-types': 'an event as a message between systems' }],
    'domain-service': ['Keeps rules that span objects in the model, with a name of their own.', 'Used too often, it leaves objects without any behaviour.', { 'service-layer': 'runs the use cases, and has no business rules itself', aggregate: 'the better place, if one aggregate can do it', 'transaction-script': 'all logic in procedures' }],
    'ddd-repository': ['The model stays free of storage, and can be tested with a repository in memory.', 'Queries for lists and reports don’t fit it well.', { 'eaa-repository': 'the same name: for any object, with queries', 'data-mapper': 'often what is behind it', cqrs: 'a model of its own for queries' }],
    'ddd-factory': ['No half-finished objects, and rules for creation in one place.', 'One more class. Where creating is simple, a constructor will do.', { 'factory-method': 'the same name: lets subclasses choose the class', 'abstract-factory': 'creates families of objects that match', builder: 'creates step by step' }],

    /* ---------- Microservices ---------- */
    'api-gateway': ['One address for clients, and one place for sign-in, limits and logging.', 'One more part that must not fail, and that can become a bottleneck for teams.', { bff: 'one gateway for each kind of client', facade: 'the same idea inside a program', 'service-mesh': 'for traffic between services, not from outside', 'api-composition': 'when it also puts answers together' }],
    bff: ['Each client gets exactly what it needs, and its team can change its backend alone.', 'More to run, and similar code in each of them.', { 'api-gateway': 'one for all clients', 'remote-facade': 'the same idea for objects: few large calls', 'api-composition': 'what each of them usually does' }],
    'service-discovery': ['Instances can come, go and move without anyone changing a configuration.', 'The registry has to be up and right at all times. Many platforms have one built in.', { 'service-mesh': 'does this too, out of sight of the services', 'dynamic-router': 'receivers that register with a router' }],
    'database-per-service': ['Services change their data freely, and choose the kind of database that fits.', 'No transactions or joins across services.', { saga: 'replaces the transaction', 'api-composition': 'replaces the join', cqrs: 'replaces a join over a lot of data', 'bounded-context': 'says which data belongs together' }],
    saga: ['Keeps data of several services in step without locking them.', 'Others see states in between. Early steps need an undo, and the later ones have to succeed.', { 'process-manager': 'the same role in messaging, for any process', 'unit-of-work': 'all or nothing within one database', outbox: 'makes sure that each step is announced', 'database-per-service': 'why a saga is needed' }],
    'api-composition': ['Simple. Each service gives its latest answer, though two can come from different moments.', 'As slow as the slowest service, and unavailable when one of them is. Poor for large amounts.', { cqrs: 'a prepared copy, for large or frequent queries', 'scatter-gather': 'the same idea with messages', bff: 'often the place where it happens' }],
    cqrs: ['Reads and writes each get the best model, and scale separately.', 'Twice the models, and what is read can be a little old.', { 'event-sourcing': 'often used together, but neither needs the other', 'api-composition': 'simpler, as long as the amounts are small', 'ddd-repository': 'the side that writes' }],
    'event-sourcing': ['A complete history, and new views of the past can be made at any time.', 'Hard to change old events, and to query without projections. Deleting personal data is difficult.', { cqrs: 'provides the views to query', 'domain-event': 'what is stored', memento: 'keeps states instead of changes', 'message-store': 'keeps messages to look at, not as the truth' }],
    outbox: ['Each stored change leaves a message for the relay, and none is sent for a change that failed.', 'Messages can arrive twice, and the relay needs looking after.', { 'guaranteed-delivery': 'the same care inside the messaging system', 'idempotent-receiver': 'copes with messages that arrive twice', cdc: 'one way to build the relay', 'transactional-client': 'when database and messaging share a transaction' }],
    'circuit-breaker': ['Failures don’t spread, callers get an answer at once, and the service can recover.', 'The limits take some tuning, and you need an answer for when it is open.', { retry: 'for short failures; put it inside the breaker', bulkhead: 'limits the damage, whatever the cause', proxy: 'how it is usually built' }],
    bulkhead: ['One failing dependency leaves the others alone.', 'Some resources stay unused, and the sizes have to be chosen.', { 'circuit-breaker': 'stops the calls altogether', 'competing-consumers': 'a pool for work instead of calls' }],
    retry: ['Hides short failures from people and other systems.', 'Adds load to a service in trouble, and needs calls that can be repeated safely.', { 'circuit-breaker': 'stops when it doesn’t help', 'idempotent-receiver': 'makes repeating safe', 'dead-letter-channel': 'where messages go after the last try' }],
    sidecar: ['Common tasks work alike in every language, without changing the services.', 'One more process for each instance, and a little more delay.', { 'service-mesh': 'sidecars everywhere, steered from one place', decorator: 'the same idea for an object', proxy: 'what it is when it carries the traffic' }],
    'service-mesh': ['Encryption, retries and traffic rules for all services, without code.', 'Complex to run, and worth it only for many services.', { sidecar: 'the building block', 'api-gateway': 'for traffic from outside', 'control-bus': 'the same idea for messaging' }],
    'strangler-fig': ['Small steps with little risk, and each brings something at once.', 'Two systems to run for a long time, and data to keep in step.', { 'anticorruption-layer': 'protects the new model from the old', 'content-based-router': 'the facade, for messages', facade: 'what stands in front' }],

    /* ---------- Enterprise application architecture ---------- */
    'transaction-script': ['Easy to write and to follow.', 'Code is repeated as the logic grows.', { 'domain-model': 'for rules that are complicated', 'service-layer': 'a similar entrance, with the logic behind it' }],
    'domain-model': ['Complicated rules stay in order, and can be tested by themselves.', 'Takes practice, and some effort to store.', { 'transaction-script': 'for logic that is simple', aggregate: 'adds boundaries to a large model', 'data-mapper': 'stores it without tying it to the database' }],
    'service-layer': ['One definition of what the application can do, with its transactions and permissions.', 'An empty layer when there is only one user interface.', { facade: 'the same idea for any subsystem', 'domain-service': 'business rules, not use cases', 'remote-facade': 'for callers on another computer' }],
    'table-data-gateway': ['All SQL for a table is in one place, and easy to find.', 'Works with rows, not with objects of the business.', { 'row-data-gateway': 'one object for each row', 'data-mapper': 'for real objects' }],
    'row-data-gateway': ['Simple objects that match the table, and easy to generate.', 'Business logic has to live somewhere else.', { 'active-record': 'the same, with the logic in it', 'table-data-gateway': 'one object for the whole table' }],
    'active-record': ['Little code: data, logic and storage in one class.', 'Objects and tables have to match, and logic is hard to test without a database.', { 'data-mapper': 'keeps the two apart', 'row-data-gateway': 'the same without logic' }],
    'data-mapper': ['Objects and tables can change separately, and the model knows nothing of the database.', 'The most complicated of them. Best left to a library.', { 'active-record': 'simpler, while objects match tables', 'ddd-repository': 'hides it from the model', 'message-translator': 'the same idea between systems' }],
    'eaa-repository': ['Queries read like the business, and live in one place.', 'Can become a collection of special queries.', { 'ddd-repository': 'the same name: one for each aggregate, without free queries', 'data-mapper': 'does the work behind it' }],
    'unit-of-work': ['Everything is saved together and in the right order, in one short transaction.', 'Has to know about every change. Only works within one database.', { saga: 'across several services', 'identity-map': 'usually used together', 'transactional-client': 'includes messages as well' }],
    'identity-map': ['No conflicting copies, and fewer queries.', 'Uses memory, and can show old data if it is kept too long.', { 'unit-of-work': 'notes what has changed in those objects', flyweight: 'also shares objects, but to save memory' }],
    'lazy-load': ['Starts fast, and loads only what is needed.', 'Easily leads to very many small queries, and to surprises when the connection is closed.', { proxy: 'one way to build it', 'claim-check': 'the same idea for messages' }],
    mvc: ['Views can be added or changed without touching the logic.', 'Over time, controllers tend to collect logic that belongs in the model.', { 'front-controller': 'one entrance before the controllers', observer: 'tells views about changes', layered: 'the same separation for a whole application' }],
    'front-controller': ['What every request needs is written once.', 'Every request depends on it.', { 'api-gateway': 'the same idea in front of services', mvc: 'what happens after it', 'chain-of-responsibility': 'how the common steps are often built' }],
    'remote-facade': ['Far fewer calls over the network.', 'Methods made for one client suit others badly.', { facade: 'makes things simpler, not fewer', dto: 'what it sends and receives', bff: 'the same idea for services' }],
    dto: ['Few calls, and the inside stays hidden from the outside.', 'More classes, and mapping in both directions.', { 'remote-facade': 'where it is used', 'value-object': 'has meaning and rules; this has neither', 'message-types': 'the same as a message' }],
    'optimistic-lock': ['Nobody has to wait, and no locks are left behind.', 'The slower one learns about it only when saving.', { 'pessimistic-lock': 'prevents the conflict beforehand', 'idempotent-receiver': 'also uses a number to notice what is out of date' }],
    'pessimistic-lock': ['Nobody loses work.', 'Others have to wait, and forgotten locks need a time limit.', { 'optimistic-lock': 'when conflicts are rare' }],

    /* ---------- Cloud ---------- */
    'multi-region': ['Fast for readers everywhere, and a copy of the data in each region.', 'Writes travel to the main region, and readers can be a little behind.', { 'active-active': 'takes writes everywhere', 'disaster-recovery': 'the other regions only wait' }],
    'active-active': ['Losing a site is hardly noticed, and all of them do useful work.', 'Conflicting changes have to be resolved. The most expensive of the three.', { 'multi-region': 'one region for writes, so no conflicts', 'disaster-recovery': 'cheaper, with an interruption' }],
    'disaster-recovery': ['Much cheaper than running twice. The strategy sets the balance.', 'An interruption, and perhaps the loss of the last changes. Only works if it is practised.', { 'active-active': 'without an interruption', 'multi-region': 'the other regions are in use all the time' }],

    /* ---------- Data ---------- */
    'data-lakehouse': ['One copy of the data for reports and for machine learning, in open formats.', 'Takes experienced people, and the layers need clear owners.', { etl: 'a classic warehouse, filled in batches', streaming: 'when results are needed within seconds' }],
    cdc: ['Others get changes within seconds, and the application stays as it is.', 'Shows tables and not business events, and ties others to the structure of the database.', { outbox: 'announces business events on purpose', etl: 'copies in batches', 'domain-event': 'says why something changed' }],
    etl: ['Proven and easy to check, and spares the sources during the day.', 'Data is hours old, and one failed run leaves a gap.', { cdc: 'passes each change on at once', 'data-lakehouse': 'keeps the raw data as well', streaming: 'works on events as they come', 'message-translator': 'the transformation, for a single message' }],
    streaming: ['Results within seconds, and peaks are spread out by the log.', 'Late and repeated events are hard to get right, and it runs all the time.', { etl: 'simpler, if hours are soon enough', pipeline: 'the same steps for data that has an end', 'event-sourcing': 'a log of events as the truth of one application' }],

    /* ---------- Security ---------- */
    'zero-trust': ['A stolen password or one broken machine opens far less.', 'Every system has to take part, and the policies need constant care.', { 'identity-federation': 'where the identity comes from', 'service-mesh': 'does it for traffic between services', 'api-gateway': 'a common place to enforce it' }],
    oauth: ['Apps never see passwords, and access can be limited and taken back.', 'Easy to get wrong, so use a library. It says what is allowed, not who somebody is.', { 'identity-federation': 'says who somebody is', 'api-gateway': 'where tokens are often checked', 'zero-trust': 'checks every request, not only the token' }],
    'identity-federation': ['One sign-in for people, no passwords to keep for you, and those who leave lose access.', 'You depend on the other side’s care, and on its being available.', { oauth: 'says what an app is allowed to do', 'anticorruption-layer': 'the same idea: translate foreign roles to yours' }],

    /* ---------- Design patterns ---------- */
    'abstract-factory': ['Products always match, and a whole family can be exchanged in one place.', 'A new kind of product changes every factory.', { 'factory-method': 'for a single product', builder: 'for one complicated object', prototype: 'copies instead of creating' }],
    builder: ['Readable creation of complicated objects, and the same steps for different results.', 'One more class for each kind of product.', { 'abstract-factory': 'creates families in one step', 'ddd-factory': 'makes sure the result is valid', composite: 'what builders often build' }],
    'factory-method': ['New products fit in without changing the code that uses them.', 'Often needs a subclass just to create one object.', { 'abstract-factory': 'for families of products', 'template-method': 'the same idea for a step of an algorithm', prototype: 'without subclasses' }],
    prototype: ['Quick copies, also of objects whose class you don’t know.', 'Copying objects that refer to each other is hard to get right.', { 'factory-method': 'creates from a class', memento: 'a copy to go back to' }],
    singleton: ['One instance that is easy to reach.', 'Global state: hidden dependencies, and hard to test. Often it is better to pass the object in.', { flyweight: 'a few shared objects instead of one', facade: 'often there only once' }],
    adapter: ['Existing classes can be used without changing them.', 'One more layer that only translates.', { bridge: 'planned beforehand, not added later', decorator: 'keeps the interface and adds to it', facade: 'a new, simpler interface', 'channel-adapter': 'the same idea for a whole application', 'anticorruption-layer': 'the same idea for a whole model' }],
    bridge: ['Both sides can grow without a class for each combination.', 'Harder to follow, and too much while there is only one implementation.', { adapter: 'makes things fit afterwards', strategy: 'exchanges one algorithm, not a whole side' }],
    composite: ['Clients treat a part and the whole alike, and new parts fit in easily.', 'Hard to limit what may be put into what.', { decorator: 'has one child, and adds to it', iterator: 'goes through it', visitor: 'adds operations to it' }],
    decorator: ['Abilities can be combined freely, and added while the program runs.', 'Many small objects, and the order can matter.', { proxy: 'the same structure, but controls access', adapter: 'changes the interface', composite: 'has many children', sidecar: 'the same idea for a service' }],
    facade: ['Clients are simple, and don’t notice changes behind it.', 'Can grow into an object that knows everything.', { adapter: 'fits an interface that is given', mediator: 'the parts know it and talk through it', 'api-gateway': 'the same idea in front of services', 'service-layer': 'the same idea for an application' }],
    flyweight: ['Saves a lot of memory when there are many objects.', 'Harder to read, and the rest of the state has to be passed in each time.', { singleton: 'one object instead of a few', 'identity-map': 'shares records, so that there is only one copy' }],
    proxy: ['Adds checks, caching or remote access, and neither side notices.', 'Hides that a call can be slow or fail.', { decorator: 'adds abilities, and doesn’t control access', adapter: 'changes the interface', 'circuit-breaker': 'a proxy that stops calls', 'smart-proxy': 'the same idea for messages' }],
    'chain-of-responsibility': ['Handlers can be added and reordered without touching the sender.', 'A request can fall through without anyone handling it.', { command: 'the request as an object', decorator: 'every link does its part', 'content-based-router': 'decides in one place', 'pipes-and-filters': 'every step works on the message' }],
    command: ['Actions can be undone, logged, queued and combined.', 'A class for every action.', { memento: 'keeps the state for undo', strategy: 'how something is done, not what', 'message-types': 'a command sent to another system' }],
    interpreter: ['The grammar is easy to change and to extend.', 'Slow and unwieldy for large languages; use a parser there.', { composite: 'the structure of its expressions', visitor: 'adds operations to them' }],
    iterator: ['Clients don’t depend on how a collection is built, and several can go through it at once.', 'Most languages have it built in.', { composite: 'what it often goes through', visitor: 'does something with each element', 'polling-consumer': 'the same idea for messages' }],
    mediator: ['Objects can be reused by themselves, and their interplay is in one place.', 'The mediator can become large and complicated.', { observer: 'without anyone in the middle who decides', facade: 'the parts don’t know about it', 'process-manager': 'the same role between systems', 'message-broker': 'the same role for messages' }],
    memento: ['Going back is easy, and private state stays private.', 'Can take a lot of memory.', { command: 'undoes by doing the opposite', 'event-sourcing': 'keeps changes instead of states', prototype: 'copies to use, not to keep' }],
    observer: ['The subject knows nothing about its observers, and they can come and go.', 'Unexpected chains of updates, and observers that are never removed.', { mediator: 'one object that decides who does what', 'publish-subscribe-channel': 'the same idea between systems', 'domain-event': 'gives it a business meaning' }],
    state: ['Each state has its behaviour in one place, and new ones are easy to add.', 'Too much for a few states that rarely change.', { strategy: 'the same structure, but chosen from outside', 'circuit-breaker': 'a well-known example' }],
    strategy: ['Algorithms can be exchanged and tested by themselves.', 'Clients have to know the difference. In many languages a function will do.', { state: 'changes by itself', 'template-method': 'varies steps through subclasses', microkernel: 'the same idea for a whole system' }],
    'template-method': ['The common part is written once, and the order is always right.', 'Subclasses are tied closely to the base class.', { strategy: 'exchanges the whole algorithm, without subclasses', 'factory-method': 'a step that creates something' }],
    visitor: ['New operations without touching the classes, each in one place.', 'A new class of element changes every visitor.', { iterator: 'goes through elements, but does nothing with them', composite: 'what it often visits', interpreter: 'often uses it' }],

    /* ---------- Integration: channels ---------- */
    'point-to-point-channel': ['One receiver takes on each message, and several can share the work.', 'A second interested system gets nothing.', { 'publish-subscribe-channel': 'a copy for everyone', 'competing-consumers': 'several receivers on it' }],
    'publish-subscribe-channel': ['New subscribers can join without changing the publisher.', 'You don’t see who listens, and everyone gets everything.', { 'point-to-point-channel': 'for one receiver', 'recipient-list': 'the sender’s side decides who gets it', observer: 'the same idea inside a program', 'durable-subscriber': 'for those who aren’t always there' }],
    'datatype-channel': ['Receivers know what to expect without looking into the message.', 'Many channels to set up and manage.', { 'content-based-router': 'sorts a channel with mixed messages', 'selective-consumer': 'picks its own from a mixed channel' }],
    'invalid-message-channel': ['Mistakes become visible, and don’t hold up the rest.', 'Somebody has to look into it.', { 'dead-letter-channel': 'for messages that couldn’t be delivered', 'message-filter': 'drops what isn’t wanted, rather than what is wrong' }],
    'dead-letter-channel': ['What can’t be delivered is put aside where somebody can look at it, and one bad message doesn’t block the queue.', 'Needs an alarm, and a way to send messages again.', { 'invalid-message-channel': 'arrived, but can’t be understood', 'message-expiration': 'one of the reasons a message ends here', retry: 'what should happen before' }],
    'guaranteed-delivery': ['A message that was confirmed survives a crash on either side, as long as the disks do.', 'Slower, and takes disk space while a receiver is away.', { outbox: 'includes the change in your database', 'durable-subscriber': 'the same for subscribers that are away', 'idempotent-receiver': 'needed as well, as messages can arrive twice' }],
    'channel-adapter': ['Connects applications that can’t be changed.', 'Depends on the inside of the application, such as its tables.', { 'messaging-gateway': 'inside the application, for its own code', adapter: 'the same idea for a class', 'service-activator': 'calls a service for a message' }],
    'messaging-bridge': ['Two messaging systems work like one, without changes to applications.', 'Must run reliably, and can deliver twice or send messages in circles.', { 'channel-adapter': 'connects an application', 'message-translator': 'when formats differ too' }],
    'message-bus': ['Applications can be added or removed easily.', 'Everyone has to agree on formats and channels.', { 'message-broker': 'routes as well', 'canonical-data-model': 'the common format it needs', esb: 'an architecture that is built on it' }],

    /* ---------- Integration: messages ---------- */
    'message-types': ['It is clear what the sender expects: an action, or nothing at all.', 'In practice they get mixed, such as events that are really commands.', { 'request-reply': 'when an answer is expected', 'domain-event': 'an event in the words of the business', command: 'the same idea inside a program' }],
    'request-reply': ['An answer, without both sides having to be there at once.', 'More complicated than a call, and you need a plan for answers that never come.', { 'correlation-identifier': 'matches replies to requests', 'return-address': 'says where the reply goes', 'remote-facade': 'a direct call, if both are there' }],
    'return-address': ['One replier can serve any number of requestors.', 'The replier has to be trusted to use it, and the address to exist.', { 'correlation-identifier': 'finds the right request afterwards', 'request-reply': 'where it is used' }],
    'correlation-identifier': ['Many requests can be open at once, and a flow can be followed through all systems.', 'Every system along the way has to pass it on.', { 'return-address': 'finds the right channel', 'message-history': 'the way that a message took', aggregator: 'uses it to find what belongs together' }],
    'message-sequence': ['Any amount of data gets through.', 'The receiver has to collect, sort and notice what is missing.', { 'claim-check': 'sends a ticket instead of the data', resequencer: 'puts pieces in order', splitter: 'cuts by meaning, not by size' }],
    'message-expiration': ['Nobody acts on old information, and queues stay short.', 'Clocks have to agree, and the sender doesn’t learn about it.', { 'dead-letter-channel': 'where they end up', 'message-filter': 'drops for other reasons' }],

    /* ---------- Integration: routing ---------- */
    'message-broker': ['Senders and receivers know only the broker, and rules are in one place.', 'A central part that everything depends on.', { 'message-bus': 'without rules in the middle', esb: 'an architecture around it', mediator: 'the same role between objects', 'content-based-router': 'the simplest rule in it' }],
    'pipes-and-filters': ['Steps can be reused, reordered, and run side by side.', 'Much passing on and converting. Errors are hard to handle halfway.', { pipeline: 'the same principle inside one program', 'routing-slip': 'steps that differ for each message', 'chain-of-responsibility': 'stops at the one that handles it' }],
    'content-based-router': ['Senders don’t need to know the receivers.', 'Has to be changed whenever a receiver is added.', { 'dynamic-router': 'receivers register themselves', 'message-filter': 'one way out, or none', 'recipient-list': 'several receivers for one message', 'selective-consumer': 'the receivers choose' }],
    'message-filter': ['Receivers only get what matters to them.', 'Dropped messages are gone without a trace.', { 'content-based-router': 'finds a place for every message', 'selective-consumer': 'the receiver filters by itself', 'content-filter': 'drops parts of a message' }],
    'dynamic-router': ['Receivers come and go without changing the router.', 'Rules can contradict each other, and it is hard to see where a message will go.', { 'content-based-router': 'with fixed rules', 'service-discovery': 'the same idea for calls', 'recipient-list': 'with a list for each message' }],
    'recipient-list': ['Full control over who gets a message.', 'The list has to be kept up to date.', { 'publish-subscribe-channel': 'receivers decide for themselves', 'scatter-gather': 'collects their answers too', 'routing-slip': 'one after the other instead of all at once' }],
    splitter: ['Each part takes its own way, and can be handled side by side.', 'Putting the results together again is the harder half.', { aggregator: 'its counterpart', 'composed-message-processor': 'both, with a router in between', 'message-sequence': 'cuts by size' }],
    aggregator: ['Receivers get one complete result.', 'Has to remember parts, and to decide when it has waited long enough.', { splitter: 'its counterpart', resequencer: 'sorts messages, but doesn’t join them', 'scatter-gather': 'one of its uses' }],
    resequencer: ['Receivers can rely on the order.', 'One missing message holds up all that follow.', { aggregator: 'joins messages into one', 'message-sequence': 'provides the numbers' }],
    'composed-message-processor': ['Each part is handled by the right system, and the sender notices nothing.', 'All the difficulties of an aggregator.', { 'scatter-gather': 'the same message for everyone', 'process-manager': 'when steps depend on each other' }],
    'scatter-gather': ['All answers in the time of the slowest one, or of a limit you set.', 'You have to decide what to do when some don’t answer.', { 'composed-message-processor': 'a different part for each', 'api-composition': 'the same idea with calls', 'recipient-list': 'without collecting answers' }],
    'routing-slip': ['Each message has its own way, and nobody in the middle has to remember it.', 'The way can’t change later, and steps can’t run side by side.', { 'process-manager': 'decides after each step', 'pipes-and-filters': 'the same steps for all', 'message-history': 'where it has been, not where it goes' }],
    'process-manager': ['Handles any flow, and knows the state of each one.', 'Can become a bottleneck with all the logic in it.', { 'routing-slip': 'simpler, for steps in a fixed order', saga: 'a process that can be undone up to a point', mediator: 'the same role between objects', 'event-bus': 'without anyone in charge' }],

    /* ---------- Integration: transformation ---------- */
    'message-translator': ['Both systems keep their own format.', 'One translator for each pair of formats.', { 'canonical-data-model': 'two for each system, however many there are', adapter: 'the same idea for a class', 'anticorruption-layer': 'the same idea for a model', normalizer: 'for many formats at once' }],
    'envelope-wrapper': ['Applications stay free of what the messaging system needs.', 'A little more work on both ends.', { 'content-enricher': 'adds content, not packaging', decorator: 'the same idea for objects', 'message-translator': 'changes the content itself' }],
    'content-enricher': ['The sender can stay simple, and the receiver gets all it needs.', 'Depends on the other source: if it is slow, so are the messages.', { 'content-filter': 'the opposite', 'claim-check': 'fetches what was stored before', 'api-composition': 'the same idea with calls' }],
    'content-filter': ['Smaller messages, and nothing leaves that shouldn’t.', 'What is gone can’t be had again later.', { 'content-enricher': 'the opposite', 'claim-check': 'keeps the rest, to fetch later', 'message-filter': 'drops whole messages' }],
    'claim-check': ['Small messages, and large or private data in one safe place.', 'Everyone needs access to the store, and somebody has to tidy it up.', { 'content-filter': 'without keeping the rest', 'content-enricher': 'what fetches it again', 'message-sequence': 'sends all of it in pieces', 'lazy-load': 'the same idea for objects' }],
    normalizer: ['The rest of the system sees one format only.', 'A translator for each format, and a way to tell them apart.', { 'canonical-data-model': 'the format it produces', 'message-translator': 'one of its parts', 'content-based-router': 'its other part' }],
    'canonical-data-model': ['Far fewer translators when there are many applications.', 'Hard to agree on, and it easily becomes large and vague.', { 'message-translator': 'one for each pair, better for a few', 'bounded-context': 'argues against one model for everyone', 'open-host-service': 'a format that one context owns' }],

    /* ---------- Integration: endpoints ---------- */
    'messaging-gateway': ['Code is easy to test, and the messaging system can be exchanged.', 'Can hide that an answer takes time, or never comes.', { 'channel-adapter': 'when the application can’t be changed', facade: 'the same idea for any subsystem', 'service-activator': 'the other direction' }],
    'transactional-client': ['When something fails before the end, the message comes back, and nothing was sent.', 'Slower, can’t include other systems, and many cloud services don’t have it.', { outbox: 'includes your database', 'idempotent-receiver': 'accepts repeats instead', 'unit-of-work': 'the same idea within a database' }],
    'polling-consumer': ['The receiver decides how much it takes on, and when.', 'Asks in vain, or notices late.', { 'event-driven-consumer': 'is called at once', iterator: 'the same idea for a collection' }],
    'event-driven-consumer': ['Reacts at once, and doesn’t ask in vain.', 'Can be overwhelmed when many messages arrive together.', { 'polling-consumer': 'takes its time', observer: 'the same idea inside a program', serverless: 'a platform built on it' }],
    'competing-consumers': ['More consumers, more throughput, and one may fail.', 'Messages are no longer handled in order.', { 'message-dispatcher': 'one consumer that shares work out by rules', 'point-to-point-channel': 'what it needs', 'publish-subscribe-channel': 'everyone gets a copy' }],
    'message-dispatcher': ['Rules decide who does what, and one connection is enough.', 'All work goes through one part.', { 'competing-consumers': 'simpler, if it doesn’t matter who does it', 'content-based-router': 'sends to other channels' }],
    'selective-consumer': ['Fewer channels, and each consumer gets its own kind.', 'Messages that fit no one stay where they are.', { 'message-filter': 'before the receiver', 'datatype-channel': 'a channel for each kind', 'content-based-router': 'decides in one place' }],
    'durable-subscriber': ['It catches up on what was published while it was away, for as long as that is kept.', 'Messages pile up if it never comes back.', { 'guaranteed-delivery': 'the same care on the sender’s side', 'publish-subscribe-channel': 'what it listens to' }],
    'idempotent-receiver': ['Sending again is safe, so others can simply retry.', 'Has to remember what it has seen, and for how long.', { 'transactional-client': 'tries to prevent repeats', outbox: 'a source of repeats', retry: 'relies on it', 'correlation-identifier': 'a number for another purpose' }],
    'service-activator': ['The same service for direct calls and for messages.', 'The service must cope with calls at any time, in any number.', { 'messaging-gateway': 'the other direction', 'channel-adapter': 'connects a whole application', 'service-layer': 'what it usually calls' }],

    /* ---------- Integration: operations ---------- */
    'control-bus': ['One place to see and steer everything.', 'Each component has to take part.', { 'service-mesh': 'the same idea for services', 'wire-tap': 'looks at messages, not at components' }],
    detour: ['Checks can be switched on without a release.', 'More work for the router, and extra steps change the timing.', { 'wire-tap': 'only looks, and changes nothing', 'content-based-router': 'what it is made with', 'control-bus': 'what switches it' }],
    'wire-tap': ['You see real messages, and the flow isn’t disturbed.', 'Copies can hold private data, and double the traffic.', { detour: 'sends the message itself another way', 'message-store': 'where the copies often go', decorator: 'the same idea for a call' }],
    'message-history': ['Shows how a message came to be where it is.', 'Messages grow, and loops still have to be noticed.', { 'message-store': 'keeps it in one place', 'correlation-identifier': 'ties messages of a flow together', 'routing-slip': 'the way still to go' }],
    'message-store': ['Messages can be searched, counted and sent again.', 'Large, and full of data that has to be protected.', { 'wire-tap': 'how messages get there', 'event-sourcing': 'events as the truth, not as a copy', 'message-history': 'in the message itself' }],
    'smart-proxy': ['Measures a service without changing it or its callers.', 'Has to remember each open request.', { 'wire-tap': 'only sees one direction', proxy: 'the same idea for an object', 'return-address': 'what it replaces' }],
    'test-message': ['Finds components that run, but give wrong results.', 'Test data must never reach real results.', { 'control-bus': 'says whether a component runs at all', 'wire-tap': 'looks at real messages' }]
  };

  /* ============================================================
     GUARANTEES AND ASSUMPTIONS
     ============================================================ */
  // What a pattern that passes messages or changes on, or that deals with failures, promises, and what that takes
  // for granted. Each says what applies to it. No product is named: their settings and limits change, and what holds
  // in a system is in the documentation of what it is built with. The README has the sources.
  const PROPERTIES = { delivery: 'Delivery semantics', kept: 'Persistence', order: 'Ordering', twice: 'Duplicate handling', recovery: 'Recovery', effect: 'Business effect' };
  const GUARANTEES = {
    'event-bus': {
      delivery: 'As the broker is set up: mostly at least once, and only for those that are subscribed by then.',
      kept: 'Needs a broker that stores events. How long it keeps them decides who can still catch up.',
      order: 'At most for events about the same thing, when they go through the same queue or partition.',
      twice: 'Each part that reacts has to cope with an event that comes again.',
      recovery: 'From the events that are still kept.',
      effect: 'Consistent only after a while. That a step is missing isn’t noticed by itself.'
    },
    saga: {
      delivery: 'Commands and answers come at least once at best, so each step and each undo has to bear being asked for twice.',
      kept: 'How far the saga has come has to be saved with each step.',
      order: 'An undo can arrive before the step that it undoes.',
      twice: 'Up to each service, by the number of the saga and of the step.',
      recovery: 'On or back from the saved state. An undo that fails is tried again until it works, or a person sees to it.',
      effect: 'Others can see and use states in between. An undo is a new action, such as a refund, and doesn’t make the first one unhappen.'
    },
    cqrs: {
      delivery: 'With events in between, a change can reach the side that reads late, or twice.',
      order: 'An older change can overwrite a newer one, unless each has a version.',
      recovery: 'What is read can be built again from what was written, as far as that is kept.',
      effect: 'Somebody may not see their own change yet. A decision that has to be right asks the side that writes.'
    },
    'event-sourcing': {
      delivery: 'Passing the events on to projections and to others is at least once at best.',
      kept: 'Everything hangs on the event store. It needs copies and backups, like any main database.',
      order: 'Within one aggregate, by a version number. Across several, only if the store gives one order to all.',
      twice: 'A projection has to remember how far it has come, best in the same transaction as its data.',
      recovery: 'By replaying the events. Effects outside, such as emails, mustn’t be replayed.',
      effect: 'Of two changes to the same aggregate at the same time, one is refused by its version, and has to be tried again.'
    },
    outbox: {
      delivery: 'At least once: the relay can crash after it has sent a message, and before it has noted that.',
      kept: 'As safe as the database up to the relay, and after it as the broker is set up.',
      order: 'By a number in the table, with one relay at a time for each key. Several relays, or a broker without an order, can change it.',
      twice: 'Each consumer has to notice them, by the number of the message.',
      recovery: 'The relay goes on with what is still in the table. While it stands still, nothing is sent, so it has to be watched.',
      effect: 'Each change that was committed gets its message, and one that wasn’t gets none. What consumers make of it is up to them.'
    },
    'circuit-breaker': {
      delivery: 'While it is open, calls don’t reach the service. A call that ran out of time may have worked all the same.',
      twice: 'It prevents none: to try again later, a call has to be safe to repeat.',
      recovery: 'By a few trial calls. Mostly each caller has a breaker of its own, so they don’t open and close together.',
      effect: 'What was turned away hasn’t happened. Somebody has to decide what becomes of it.'
    },
    bulkhead: {
      delivery: 'Calls over the limit wait, or are turned away.',
      recovery: 'A full pool only gets free again with a time limit on each call.',
      effect: 'It keeps a failure from spreading, and does nothing for the calls that fail.'
    },
    retry: {
      delivery: 'More tries, and no promise: after the last one, the call has failed.',
      kept: 'Tries that are only in memory are gone after a restart. For longer ones, use a queue.',
      order: 'A later call can overtake one that is tried again.',
      twice: 'A call whose answer got lost may have worked. So each try needs the same number, and a service that knows it.',
      recovery: 'From failures that pass. One that stays, such as a wrong request, isn’t worth another try.',
      effect: 'Without such a number, a payment can be made twice.'
    },
    'multi-region': {
      kept: 'Copies mostly follow a little later, so the last writes can be lost with the main region.',
      order: 'By the region that writes. The others are behind it, each by a time of its own.',
      recovery: 'Another region has to become the main one, and the old one mustn’t go on writing.',
      effect: 'Somebody can save something, and not see it in the region that they read from.'
    },
    'active-active': {
      kept: 'A write waits for another site, which takes time, or the last ones can be lost with a site.',
      order: 'There is no single order for changes at several sites at the same time.',
      twice: 'A request that goes to another site after a failure can be carried out at both.',
      recovery: 'The others only take over if they have room for the load.',
      effect: 'Two sites alone can’t keep a rule such as “sell each seat once”. One of them has to own the seat, or they have to agree first.'
    },
    'disaster-recovery': {
      kept: 'What wasn’t copied yet is lost. How much that may be is the recovery point objective (RPO).',
      twice: 'Messages and jobs from before the failure can run again at the second site.',
      recovery: 'How long it may take is the recovery time objective (RTO). It only holds if the change of sites is practised.',
      effect: 'People and partners can have confirmations that the second site knows nothing about.'
    },
    cdc: {
      delivery: 'At least once: after a crash, it goes on from the last position that it has noted.',
      kept: 'The database has to keep its log until it was read. When that is gone, everything has to be copied again.',
      order: 'As in the log, for a table or a key. Across partitions, it isn’t kept.',
      twice: 'Up to those who get the changes, by the key and the position in the log.',
      recovery: 'From the noted position, or with a new copy of everything.',
      effect: 'It shows which rows have changed, and not what was meant by it.'
    },
    streaming: {
      delivery: 'At least once. Exactly once, if the platform offers it, only covers what it reads, its state, and what it writes in the same platform.',
      kept: 'The log, and the state of the calculation, by checkpoints or copies.',
      order: 'Within a partition. An event can still come later than it happened.',
      twice: 'Results that go to another system need a key, so that a repeat replaces the same entry.',
      recovery: 'From the last checkpoint, as long as the log still has the events after it.',
      effect: 'A figure can change when late events arrive. Say how long you wait for them.'
    },
    'point-to-point-channel': {
      delivery: 'To one receiver at a time. With acknowledgements that is at least once: without an answer, the message is delivered again, perhaps to another receiver. Without them, it is at most once.',
      kept: 'Has to be set up: a channel that survives a restart, messages that are stored, and a confirmation for the sender.',
      order: 'Within one channel, with one receiver. Several receivers, or a second delivery, can change it.',
      twice: 'Up to the receiver, which notices them or makes repeats harmless.',
      recovery: 'What wasn’t acknowledged comes back. How often, and what happens after that, is a setting.',
      effect: 'That a task is done once takes more than a channel: a number for each task, and a check where the result is saved.'
    },
    'publish-subscribe-channel': {
      delivery: 'A copy for each subscription that is there when the message is published. For each, it is at least once or at most once, depending on the acknowledgements.',
      kept: 'Without a durable subscription, a subscriber that is away gets nothing.',
      order: 'At most within one subscription. Two subscribers can see a different order.',
      twice: 'Each subscriber has to cope with them.',
      recovery: 'Each subscription catches up by itself, as far back as messages are kept.',
      effect: 'Whether all of them have acted, nobody knows unless they say so.'
    },
    'dead-letter-channel': {
      delivery: 'A message gets there after the tries or the time that you set. Without such a channel, some systems drop it.',
      kept: 'It needs the same storage as the channel itself, and messages can expire there as well.',
      order: 'Lost for this message: those behind it go on.',
      twice: 'Its work may have been done, when only the acknowledgement got lost. To send it again repeats that.',
      recovery: 'By a person, or by a program that sends messages again once the cause is gone.',
      effect: 'Until then, the order or the payment in it hasn’t happened.'
    },
    'guaranteed-delivery': {
      delivery: 'At least once, from the moment that the sender has its confirmation. Without one, it has to send again.',
      kept: 'On disk at each step. To survive the loss of a disk, it takes copies on several machines.',
      order: 'Not promised: a step that sends again can change it.',
      twice: 'To be expected: a step sends again when only the confirmation got lost.',
      recovery: 'From the disk after a restart, unless messages have expired or the disk is full.',
      effect: 'Arrived isn’t handled. What the receiver does with a message is a matter of its own.'
    },
    'messaging-bridge': {
      delivery: 'At least once, if it acknowledges on one side only after the other has confirmed. The other way round, a crash loses messages.',
      kept: 'Only what the two systems store. The bridge itself should hold nothing.',
      order: 'With one bridge for each channel, and only until a message is sent again.',
      twice: 'A crash between the two sides sends a message again. By a number in each message, receivers notice it.',
      recovery: 'It goes on with what wasn’t acknowledged, for as long as the first system keeps it.'
    },
    'request-reply': {
      delivery: 'Two deliveries, and each can fail. That there is no reply doesn’t say which one it was.',
      order: 'Replies come in any order, and need a number to match them.',
      twice: 'A request that is sent again can be handled twice, and then two replies can come.',
      recovery: 'Needs a time limit, and a way to ask what became of a request.',
      effect: 'Without a reply, the work may have been done. So ask again with the same number, and not with a new one.'
    },
    'message-expiration': {
      delivery: 'What is too late isn’t delivered, although nobody has seen it. Some systems only look at the time when it is a message’s turn.',
      recovery: 'Only if expired messages go to a Dead Letter Channel.',
      effect: 'The sender isn’t told. What has to happen in any case shouldn’t expire.'
    },
    'message-broker': {
      delivery: 'At most once without acknowledgements, and at least once with them on both sides. Exactly once, where it is offered, has limits, such as a time or a single product.',
      kept: 'Has to be set up: queues that survive a restart, stored messages, and copies on several nodes.',
      order: 'Within a queue, a partition or a group of messages, and not across them.',
      twice: 'Up to the receivers. Some brokers remove repeats of the sender, for a while.',
      recovery: 'What was confirmed and is still kept. A log can be read again, and a queue forgets what was acknowledged.',
      effect: 'It moves messages, and doesn’t know whether the work was done.'
    },
    aggregator: {
      delivery: 'Parts can come late, twice or never. A time limit decides, and then the result isn’t complete.',
      kept: 'The parts that are there have to be stored before they are acknowledged, or a restart loses them.',
      order: 'Not needed, if each part says which one it is.',
      twice: 'A part that comes again mustn’t count again.',
      effect: 'What a result with a part missing is worth, the business has to say.'
    },
    resequencer: {
      delivery: 'A message that never comes holds up the others until a time limit. After that, there is a gap.',
      kept: 'Those that wait have to be stored before they are acknowledged.',
      order: 'By the numbers in the messages, and only within one sequence.',
      twice: 'A number that was there already can be left out.'
    },
    'process-manager': {
      delivery: 'Commands and answers come at least once at best, so a step can be asked for again.',
      kept: 'The state of each process has to be saved together with the message that changed it, or a crash repeats or skips a step.',
      order: 'Answers come in any order, also after a time limit.',
      twice: 'Each step has to bear being asked for twice.',
      recovery: 'From the saved state, with time limits for answers that never come.',
      effect: 'A process can be stuck half-way. Somebody has to see that, and be able to go on.'
    },
    'transactional-client': {
      delivery: 'What is received and what is sent count together, in a messaging system that has transactions.',
      kept: 'As the channels are set up. A transaction by itself stores nothing.',
      order: 'A message that goes back can come after others.',
      twice: 'After a crash before the end, the message comes again, and the work in between is done again.',
      recovery: 'The message goes back to its channel, or can be seen again after a time limit.',
      effect: 'A database, an email or a payment isn’t part of it, and needs an outbox or an idempotent receiver.'
    },
    'polling-consumer': {
      delivery: 'At most once, if it says that a message is done before the work. At least once, if it does so after it.',
      order: 'Only while one consumer takes one message after the other.',
      twice: 'Up to the consumer.',
      recovery: 'What wasn’t confirmed can be fetched again after a time limit. Work that takes longer than that can be done twice.'
    },
    'event-driven-consumer': {
      delivery: 'At most once, if a message counts as done when it is handed over. At least once, if the consumer confirms it after the work.',
      order: 'Only while it handles one message after the other.',
      twice: 'Up to the consumer.',
      recovery: 'What wasn’t confirmed comes again. A limit for messages under way keeps it from having more than it can handle.'
    },
    'competing-consumers': {
      delivery: 'To one of them at a time, and at least once: when one fails or is too slow, another gets the message.',
      order: 'None across the consumers. To keep it for one customer, all messages about them have to go to the same consumer, as with partitions or message groups.',
      twice: 'Two consumers can work on the same message, also at the same time. They need a common note of what was done.',
      recovery: 'When a connection is lost or a time limit has passed, a message is given out again.',
      effect: 'That a task counts once has to be checked where it is saved, for example by its number in the same transaction.'
    },
    'durable-subscriber': {
      delivery: 'With acknowledgements, at least once for what was published since it subscribed, and nothing from before that.',
      kept: 'The messaging system has to store the messages, and to know the subscription by its name.',
      order: 'As published, within one channel or partition, with one reader.',
      twice: 'Up to the subscriber, above all when it comes back.',
      recovery: 'As far back as messages are kept. Where a limit of time or size has passed, there is a gap.',
      effect: 'What it learns late can be out of date by then.'
    },
    'idempotent-receiver': {
      delivery: 'Expects at least once. It can’t bring back a message that was lost.',
      kept: 'Its memory has to survive a restart, and is best saved in the same transaction as the work.',
      order: 'Not its task: an old message that comes late is a case of its own.',
      twice: 'Noticed for as long as the numbers are kept. After that, a repeat counts as new.',
      recovery: 'After a crash between the work and the note of it, the work is done again, unless both are one transaction.',
      effect: 'Once, for what it saves itself. An email or a payment elsewhere needs the same number over there.'
    }
  };
  // As rows of a title and a text, always in the same order.
  const asRows = (own) => Object.entries(PROPERTIES).filter(([key]) => own[key]).map(([key, title]) => [title, own[key]]);

  /* ============================================================
     THE CATALOGUES
     ============================================================ */
  // From the whole company down to classes. Each says at which level it works, where it comes from,
  // and how it differs from the ones next to it.
  const COLLECTIONS = [
    { id: 'enterprise', label: 'Enterprise views', scope: 'A whole company', groups: ENTERPRISE,
      about: 'Pictures of what a company does, and of the systems it does it with. They don’t solve a problem by themselves, but show where one is.',
      source: 'TOGAF and similar frameworks; C4 by Simon Brown' },
    { id: 'styles', label: 'Architecture styles', scope: 'The shape of a system', groups: STYLES,
      about: 'How a whole system is put together, and deployed. Choose one first: it decides which of the other patterns you need.',
      source: 'Various authors, such as Alistair Cockburn (Hexagonal) and Robert C. Martin (Clean)' },
    { id: 'domain', label: 'Domain-Driven Design', short: 'DDD', scope: 'Models and their limits', groups: DOMAIN,
      about: 'How to cut a complicated business into models (strategic), and how to build each one (tactical). It says where the borders are, not how to cross them technically.',
      source: 'Eric Evans, Domain-Driven Design, 2003' },
    { id: 'services', label: 'Microservices', scope: 'Services of one system', groups: SERVICES,
      about: 'What you need once a system consists of services with data of their own: to reach them, keep their data in step, and live with failures.',
      source: 'Chris Richardson, Microservices Patterns, 2018; Michael Nygard, Release It!, 2007' },
    { id: 'integration', label: 'Enterprise Integration Patterns', short: 'EIP', scope: 'Messages between systems', groups: INTEGRATION,
      about: 'How separate applications exchange messages, whoever built them. Every messaging product uses these words.',
      source: 'Gregor Hohpe and Bobby Woolf, Enterprise Integration Patterns, 2003' },
    { id: 'application', label: 'Enterprise application patterns', short: 'PoEAA', scope: 'Layers of one application', groups: APPLICATION,
      about: 'How a business application organises its logic, its access to a database and its user interface. Most frameworks are built from these.',
      source: 'Martin Fowler, Patterns of Enterprise Application Architecture, 2002' },
    { id: 'design', label: 'Design Patterns', short: 'GoF', scope: 'Classes and objects', groups: DESIGN,
      about: 'How a few classes work together inside a program. Many patterns of the other catalogues are the same ideas on a larger scale.',
      source: 'Gamma, Helm, Johnson and Vlissides (the “Gang of Four”), Design Patterns, 1994' },
    { id: 'cloud', label: 'Cloud availability', scope: 'Sites and regions', groups: CLOUD,
      about: 'How a system survives the loss of a data centre. They differ in how long an outage lasts, how much data is lost, and what it costs.',
      source: 'Architecture guides of the large cloud providers' },
    { id: 'data', label: 'Data architecture', scope: 'Data for analysis', groups: DATA,
      about: 'How data gets from the systems where it arises to those who analyse it.',
      source: 'Various authors, such as Ralph Kimball (ETL), Nathan Marz (Lambda) and Jay Kreps (Kappa)' },
    { id: 'security', label: 'Security', scope: 'Who may do what', groups: SECURITY,
      about: 'How to find out who is asking, and what they are allowed to do.',
      source: 'NIST SP 800-207 (Zero Trust), RFC 6749 (OAuth 2.0), OpenID Connect and SAML' }
  ];
  /* ============================================================
     ANTI-PATTERNS
     ============================================================ */
  // Shapes to look out for. They are no patterns: nobody wants one in a diagram, so they are apart from the
  // catalogues above and aren't inserted. The review of a flowchart looks for each of them.
  //
  //   anti(id, title, description, { looks, why, costs, fine }, ways out, [parameters], (v) => a diagram)
  const anti = (id, title, desc, { looks, why, costs, fine }, see, params, draw) => ({ id, title, desc, when: looks, gains: why, costs, fine, see: Object.entries(see), params, draw });
  const inRing = (items) => items.map((s, i) => (items.length > 1 ? to(s, items[(i + 1) % items.length]) : []));
  const ANTI_PATTERNS = { id: 'anti', label: 'Anti-patterns', scope: 'What to look out for',
    about: 'Shapes that systems slide into, one convenient step at a time. Each says how to recognise it, when it is fine all the same, and which patterns lead out of it.',
    source: 'Various authors, such as Sam Newman (Monolith to Microservices) and Arthur Riel, who wrote about god classes',
    groups: [{ label: 'Between services', patterns: [
      anti('distributed-monolith', 'Distributed Monolith', 'Services that run apart, but can only be changed and released together.', {
        looks: 'They call each other, share a database, and nothing between them is asynchronous, so one failure stops most of them. A small change needs several releases at once.',
        why: 'A program was cut along its technical parts, or its database stayed whole. It also grows one convenient call at a time.',
        costs: 'All the trouble of a network and none of the freedom: each release has to be arranged, and the slowest service sets the pace for all.',
        fine: 'It is a step on the way out of a monolith, and the next cut is planned.'
      }, { 'modular-monolith': 'one program, if they belong together anyway', 'bounded-context': 'finds better places to cut', 'event-bus': 'one announces what happened, and nobody waits', 'database-per-service': 'ends the tie through the data' },
      [name('client', 'Who calls it', 'Web shop'), list('services', 'Services', 'Orders, Payments, Stock'), name('store', 'Shared store', 'Shared database')],
      (v) => flow('LR', el(v.client, 'pill'), el(v.services), el(v.store, 'store'), to(v.client, v.services[0]), inRing(v.services), to(v.services, v.store))),

      anti('shared-database', 'Shared Database', 'Several services read and write the same tables.', {
        looks: 'More than one service has an arrow to the same store, and nobody can say for certain who may change a table.',
        why: 'It is the quickest way to the data of others, and the database was there first.',
        costs: 'A change of a table can break services that nobody thought of, and all of them share its load and its outages.',
        fine: 'Only one of them writes, or they are parts of one service that one team looks after.'
      }, { 'database-per-service': 'each has data of its own, and the others ask it', cdc: 'others follow the changes, without touching the tables', outbox: 'changes are passed on as messages', 'api-composition': 'puts answers together, instead of joining tables' },
      [list('services', 'Services', 'Orders, Payments, Stock'), name('store', 'Shared store', 'Shared database')],
      (v) => flow('LR', el(v.services), el(v.store, 'store'), to(v.services, v.store))),

      anti('chatty-services', 'Chatty Services', 'Many small calls where one would do.', {
        looks: 'Several arrows lead from one service to the same other one, or it is called once for each item of a list.',
        why: 'An interface was made like that of a class, with a call for each field, or a loop was written as if the other one was local.',
        costs: 'Each call is a trip over the network. The answer takes longer with every one, and each of them can fail.',
        fine: 'Both run in one program, or the calls are for different things that are never needed together.'
      }, { 'remote-facade': 'one call brings all that is needed', dto: 'what travels together is one object', 'api-composition': 'one place close to the services asks for all of it', cqrs: 'a prepared copy, so that nobody has to ask' },
      [VIEW, name('caller', 'Who calls', 'Orders'), name('called', 'Who is called', 'Customers'), list('calls', 'Calls', 'Get customer, Get address, Get discount')],
      (v) => (v.view === 'sequence' ? sequence(who(v.caller), who(v.called), v.calls.map((c) => [say(v.caller, v.called, c), reply(v.called, v.caller, 'Done')]))
        : flow('LR', el(v.caller), el(v.called), v.calls.map((c) => to(v.caller, v.called, c))))),

      anti('god-service', 'God Service', 'One service that knows and decides everything.', {
        looks: 'It is connected to most of the others and has data of its own, and nearly every change touches it. A gateway has the same shape, but decides nothing.',
        why: 'It began as the centre of the system, and each new rule was easiest to add there.',
        costs: 'Everybody waits for one team. It is hard to understand and to test, and when it stops, so does everything.',
        fine: 'It only passes things on, as a gateway, a bus or a registry does.'
      }, { 'bounded-context': 'finds the parts of the business that are in it', 'event-bus': 'others react by themselves, instead of being told', 'process-manager': 'keeps only the flow, and the decisions go to where the data is', 'strangler-fig': 'takes it apart step by step' },
      [name('service', 'The service', 'Order service'), name('client', 'Who calls it', 'Web shop'), list('others', 'What it uses', 'Users, Prices, Stock, Billing, Reports, E-mail'), name('store', 'Its store', 'Order database')],
      (v) => flow('LR', el(v.client, 'pill'), el(v.service), el(v.others), el(v.store, 'store'), to(v.client, v.service), to(v.service, v.others), to(v.service, v.store))),

      anti('cyclic-dependencies', 'Cyclic Dependencies', 'Parts that need each other, directly or through others.', {
        looks: 'The arrows lead back to where they started.',
        why: 'Something was cut where it belongs together, or one asks back for what it could have been told.',
        costs: 'None of them can be released, tested or understood alone, and a failure can come back to where it began.',
        fine: 'The arrows show data or replies, or these are parts of one thing that is released as a whole.'
      }, { 'event-bus': 'one of them announces what happened, instead of calling the other', saga: 'the steps are coordinated in one place', 'modular-monolith': 'what always changes together is one part', 'domain-event': 'says what happened, for whoever needs it' },
      [list('services', 'Parts', 'Orders, Payments, Customers')],
      (v) => flow('LR', el(v.services), inRing(v.services)))
    ] }] };

  const BY_ID = new Map(COLLECTIONS.flatMap((c) => c.groups.flatMap((g) => g.patterns)).map((p) => [p.id, p]));
  for (const [key, [gains, costs, see]] of Object.entries(NOTES)) Object.assign(BY_ID.get(key), { gains, costs, see: Object.entries(see) });
  for (const [key, own] of Object.entries(GUARANTEES)) BY_ID.get(key).guarantees = asRows(own);

  /* ============================================================
     WRITING
     ============================================================ */
  // Most class diagrams are easier to read from left to right. These are wide already.
  const UPRIGHT = new Set(['abstract-factory', 'facade', 'visitor']);
  const HEADERS = { flow: (d) => `flowchart ${d.dir}`, class: (d) => (d.dir === 'TB' ? 'classDiagram' : `classDiagram\n  direction ${d.dir}`), sequence: () => 'sequenceDiagram', state: (d) => `stateDiagram-v2\n  direction ${d.dir}`, c4: (d) => d.header, own: (d) => d.header };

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
  //   kind     'flow', 'class', 'sequence', 'state' or 'c4'; some patterns have more than one view. 'own' is a
  //            diagram of another type, for questions.js, which brings its first line.
  //   dir      its direction, if it has one
  //   needs    the keys of the parameters that matter for it
  //   text     the diagram by itself
  //   lines    what goes into an existing diagram. `into` describes that one:
  //            { known: Map of labels to names, taken: names, frame: whether to put it in a group }
  //   used     the labels of elements it has in common with that diagram
  //   twin     the same again with harmless words: what Mermaid has to read, whatever the words are
  //   lacks    names that were typed and aren't in it. There should be none, and it isn't used when there is one.
  //   shared   { key, name } of those that are one element with another of the same name, such as a client and a
  //            service. That can be meant, as with one that sends and receives, so it is only said.
  function build(pattern, raw = {}, into = null) {
    texts = new Set();
    const made = make(pattern, raw, into), all = [...texts].map(keyOf);
    texts = null;
    return {
      ...made,
      get twin() { twins = new Map(); try { return make(pattern, raw, into); } finally { twins = null; } },
      get lacks() { return askedFor(pattern, raw, made.needs).map(({ name }) => name).filter((name) => !all.some((one) => one.includes(keyOf(name)))); },
      get shared() { return sharedIn(pattern, raw, made); }
    };
  }
  // The names in the fields that matter, read by themselves: what `valueOf` left out would be missed here.
  const askedFor = (pattern, raw, needs) => pattern.params.filter((p) => needs.has(p.key)).flatMap((p) => {
    const text = raw[p.key] === undefined ? p.value : raw[p.key];
    const names = p.type === 'name' ? [text] : p.type === 'list' ? text.split(',') : p.type === 'sets' ? text.split('\n').filter((line) => /[^\s:][^:]*:.*[^\s,]/.test(line)).flatMap((line) => line.split(/[:,]/)) : [];
    return names.map((one) => ({ key: p.key, name: tidy(one) })).filter(({ name }) => name);
  });
  // With a name of its own for each, there would be more elements. Which ones, is only looked for when there are.
  function sharedIn(pattern, raw, made) {
    const count = (one) => new Set(elementsIn(one.body).map((e) => e.element)).size;
    const asked = askedFor(pattern, raw, made.needs);
    const apart = (which) => {
      const own = new Map();
      const other = (key, name) => { const one = `${key}\n${keyOf(name)}`; if (!which(key, name)) return name; if (!own.has(one)) own.set(one, `A name of its own ${own.size + 1}`); return own.get(one); };
      const now = { ...raw };
      for (const p of pattern.params) {
        if (!made.needs.has(p.key)) continue;
        const value = valueOf(p, raw[p.key]);
        if (p.type === 'name') now[p.key] = other(p.key, value);
        if (p.type === 'list') now[p.key] = value.map((one) => other(p.key, one)).join(', ');
        if (p.type === 'sets') now[p.key] = value.map(([title, of]) => `${title.replace(/:/g, ' ')}: ${of.map((one) => other(p.key, one)).join(', ')}`).join('\n');
      }
      return count(make(pattern, now, null));
    };
    const here = count(made);
    if (here >= apart(() => true)) return [];
    return asked.filter(({ key, name }, i) => asked.findIndex((one) => one.key === key && keyOf(one.name) === keyOf(name)) === i && apart((k, n) => k === key && keyOf(n) === keyOf(name)) > here);
  }
  function make(pattern, raw, into) {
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
    if (!into) return { kind, dir, needs, body, text: [HEADERS[kind](diagram), ...write(body, '  ')].join('\n') };

    // A shape becomes part of the group in which it is mentioned. So links to shapes that were there
    // before come after the group.
    const there = new Set(elementsIn(body).filter((e) => e.isThere).map((e) => e.element));
    const isNew = elementsIn(body).some((e) => !e.isThere);
    const isFramed = kind === 'flow' && into.frame && isNew;
    const isOutside = (part) => part.isOnlyAlone || (kind === 'flow' && part.ids.some((n) => there.has(n)));
    const outside = linksIn(body).filter((part) => isOutside(part) && !part.isOnlyAlone).flatMap((part) => part.lines);
    const frame = isFramed ? [{ group: { ...titled(pattern.title), key: 'the frame' }, title: pattern.title, body, dir }] : body;
    return { kind, dir, needs, body, lines: [...write(frame, '', isOutside), ...outside], used: [...used], isNew };
  }

  // For the questions in questions.js, which are written with the same pieces.
  const PIECES = { id, quoted, bare, link, el, to, group, flow, who, say, reply, note, block, sequence, st, go, start, states, c4el, c4rel, boundary, c4, name, valueOf, build };

  return { COLLECTIONS, ANTI_PATTERNS, BY_ID, PIECES, asRows, build, remarksOn };
})();
