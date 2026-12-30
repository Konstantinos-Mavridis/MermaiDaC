/* Copyright (C) 2026 Konstantinos Mavridis - SPDX-License-Identifier: AGPL-3.0-only

   The checks of an architecture: what a flowchart says, whether it keeps its rules, a ruleset and the assumptions
   of decisions, what stands out in it, what is different from another version, and what a failure can reach.

   The editor uses them, and so does the command line (check-cli.mjs). So nothing here may need a page: all of it
   works on a text, and on how Mermaid reads it. */
const ArchitectureChecks = (() => {
  'use strict';

  // What the checks go by, apart from the text. The editor and the command line put it here.
  const given = {
    ruleset: null,           // as from `readRuleset`
    decisions: new Map(),    // key: as from `readDecision`
    decisionFolder: null,    // where they are from: { name, files, … }, with `isFresh` once it was read since the start
    requirements: [],        // as from `readRequirements`
    prepare: null            // has Mermaid read a text: (text) => a promise of { parse, warnings, … }
  };

  /* ---------- Reading a text ---------- */
  function lineKinds(lines) {
    const kinds = new Uint8Array(lines.length);
    let i = 0;
    if (/^\s*---\s*$/.test(lines[0])) {
      let end = -1;
      for (let j = 1; j < lines.length; j++) if (/^\s*---\s*$/.test(lines[j])) { end = j; break; }
      if (end > 0) { kinds.fill(1, 0, end + 1); i = end + 1; }
    }
    for (; i < lines.length; i++) {
      const t = lines[i].trim();
      if (t && !t.startsWith('%%')) { kinds[i] = 2; break; }
    }
    return kinds;
  }

  // Mermaid 13 reports where a problem is: line and column in the text as typed, the span it
  // covers (`offset`, `length`), and every problem it found (`diagnostics`).
  function describeError(err, src) {
    const raw = String((err && (err.message || err.str)) || err || 'Unknown error').trim();

    if ((err && err.name === 'UnknownDiagramError') || /^No diagram type detected/i.test(raw)) {
      const kinds = lineKinds(src.split('\n'));
      const idx = kinds.indexOf(2);
      return {
        title: 'Unknown diagram type',
        line: idx === -1 ? null : idx + 1,
        range: null,
        detail: 'The first line has to declare the diagram, for example:\n  flowchart LR\n  sequenceDiagram\n  classDiagram',
        summary: 'Start with a diagram declaration such as “flowchart LR” or “sequenceDiagram”.'
      };
    }

    const counted = (n) => Number.isInteger(n) && n >= 0;
    const said = /\bline\s+(\d+)/i.exec(raw);
    const line = err && counted(err.line) && err.line >= 1 ? err.line : said ? parseInt(said[1], 10) : null;
    const range = err && counted(err.offset) && err.offset <= src.length
      ? { start: err.offset, end: Math.min(src.length, err.offset + Math.max(1, counted(err.length) ? err.length : 1)) }
      : null;
    const more = err && Array.isArray(err.diagnostics) ? err.diagnostics.filter((d) => d && d.severity !== 'warning').length - 1 : 0;
    const where = line ? `line ${line}` + (err && counted(err.column) && err.column >= 1 ? `, column ${err.column}` : '') : '';
    return {
      title: line ? 'Syntax error' : 'Can’t render this diagram',
      line,
      range,
      detail: raw,
      summary: line
        ? `There is a syntax error on ${where}${more > 0 ? ` (and ${more} more)` : ''}. Fix it to see the preview.`
        : raw.split('\n')[0].slice(0, 220)
    };
  }
  const DIRECTION_WORDS = /direction\s+(?:LR|RL|TB|TD|BT)/;
  const IS_DIRECTION = /^\s*direction\s+(?:LR|RL|TB|TD|BT)\s*;?\s*(?:%%.*)?$/;
  const lineOf = (src, at) => src.slice(0, at).split('\n').length;

  async function findSwallowed(src, parsed) {
    const found = [];
    for (const { type, range, bodyRange } of syntaxNodes(parsed && parsed.ast)) {
      if (type === 'Embed' && bodyRange) {
        // A diagram inside this one is read on its own. That is only worth it when it has the words at all.
        const body = src.slice(bodyRange.start, bodyRange.end);
        if (!body.split('\n').some((line) => DIRECTION_WORDS.test(line) && !IS_DIRECTION.test(line))) continue;
        let inner = null;
        try { inner = (await given.prepare(body)).parse; } catch (_) { continue; }
        for (const one of await findSwallowed(body, inner)) {
          const start = bodyRange.start + one.start;
          found.push({ ...one, start, end: bodyRange.start + one.end, line: lineOf(src, start) });
        }
        continue;
      }
      const whole = type === 'Direction' ? src.slice(range.start, range.end) : '';
      const words = DIRECTION_WORDS.exec(whole);
      if (!words || IS_DIRECTION.test(whole)) continue;
      const text = whole.trim();
      const start = range.start + whole.indexOf(text);
      found.push({ line: lineOf(src, start), start, end: start + text.length, text, words: words[0].replace(/\s+/g, ' ') });
    }
    return found.sort((a, b) => a.start - b.start);
  }

  // Mermaid's own warnings that something in the source isn't in the drawing, such as a second section of the
  // same name in a pie. Not those about settings and styles: the drawing is whole without them.
  const LEFT_OUT = /\b(?:left out|not drawn|no longer drawn|ignored|dropped|lost|skipped|removed)\b/;
  const ABOUT_LOOKS = /CONFIG|STYLE|THEME|LAYOUT|LOOK|COLOR|CURVE|TICK|SCALE|PALETTE|HOVER|CALLBACK|MENU|ICON|PIN_|PORT|PLACEMENT|ALIGN|SETTINGS|VIEW_|LINK_TARGET|PLUGIN|ELK|FRONT_MATTER|DIRECTIVE|UNKNOWN_CLASS|EXCLUDES|ACC_/;
  // Drawn as text, a diagram has no styles, icons or links, as everyone expects. But it also lacks these.
  const NOT_IN_TEXT = ['embed', 'aliases'];
  const saysLeftOut = (w) => !!w && (w.code === 'ASCII_DROPPED' ? NOT_IN_TEXT.includes(w.feature)
    : LEFT_OUT.test(String(w.message || '')) && !ABOUT_LOOKS.test(String(w.code || '')));
  const leftOutOf = (warnings) => [...new Set((warnings || []).filter(saysLeftOut).map((w) => String(w.message)))];

  /* ---------- Elements, and what they are called ---------- */
  // Is one word the other with a single slip: two letters swapped, or one wrong, missing or extra?
  // The first and last letters must agree unless they were swapped, because pairs such as
  // Order/Orders, Create/Created and Sender/Render are usually meant.
  // It makes no new strings, as it is asked millions of times when thousands of names are alike.
  function isOneSlip(a, b) {
    if (a.length > b.length) { const longer = a; a = b; b = longer; }
    if (a.length < 4 || b.length - a.length > 1) return false;
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    if (a.length === b.length) {
      if (a[i] === b[i + 1] && a[i + 1] === b[i] && endsAlike(a, i + 2, b, i + 2)) return true;
      return a.length >= 5 && i > 0 && i < a.length - 1 && endsAlike(a, i + 1, b, i + 1);
    }
    return a.length >= 5 && i > 0 && i < a.length && endsAlike(a, i, b, i + 1);
  }
  // Is a from i on the same as b from j on?
  function endsAlike(a, i, b, j) {
    if (Math.max(a.length - i, 0) !== Math.max(b.length - j, 0)) return false;
    for (; i < a.length; i++, j++) if (a[i] !== b[j]) return false;
    return true;
  }

  // The elements of a flowchart, their groups and the links between them, from the parsed text alone. `start`
  // is where an element is first mentioned. `without` has the ids of links that are left out, to see how it
  // would be.
  function architectureOf({ ast, model }, src, noDotted, without = null) {
    const elements = new Map();
    const element = (name) => {
      if (!elements.has(name)) elements.set(name, { name, label: '', shape: '', isGroup: false, start: -1, tags: new Set(), props: new Map(), propAt: new Map(), parent: null, children: [], out: [], in: [], told: { in: [], out: [] }, confirmed: [], inferred: [] });
      return elements.get(name);
    };
    const edges = (model && model.edges) || [];
    const linkIds = new Set(edges.map((e) => e.id));   // e1@{ … } is about a link
    const at = new Map();
    for (const node of syntaxNodes(ast).sort((a, b) => a.range.start - b.range.start)) {
      if (node.type === 'Edge') at.set(node.id, node.range);
      if (node.type === 'Subgraph' && typeof node.name === 'string' && !at.has(node.name)) at.set(node.name, node.range);
      if (node.type !== 'Node' || typeof node.name !== 'string' || linkIds.has(node.name)) continue;
      const one = element(node.name);
      if (one.start < 0) one.start = node.range.start;
      if (node.dataRange) readProps(src.slice(node.dataRange.start, node.dataRange.end), one, node.dataRange.start);
      const hasLabel = node.label || (node.dataRange && /\blabel\s*:/.test(src.slice(node.dataRange.start, node.dataRange.end)));
      const label = hasLabel && labelIn(node, src);
      if (label) one.label = src.slice(label.start, label.end);
    }
    const { vertices, shapes = vertices && typeof vertices.values === 'function' ? [...vertices.values()].map((v) => [v.id, v.type, v.classes]) : [] } = model || {};
    const tag = (one, classes) => { for (const word of classes || []) one.tags.add(String(word).toLowerCase()); };
    for (const [name, shape, classes] of shapes) if (elements.has(name)) { elements.get(name).shape = shape || ''; tag(elements.get(name), classes); }
    for (const { id, title, nodes, classes } of (model && model.subgraphs) || []) {
      const group = element(id);
      tag(group, classes);
      group.isGroup = true;
      group.label = title || id;
      if (at.has(id)) group.start = at.get(id).start;
      for (const name of nodes) { const one = element(name); one.parent = group; group.children.push(one); }
    }
    for (const e of edges) {
      const way = wayNow(e);
      const range = at.get(e.ast);
      if (!way || way === 'open' || !range) continue;   // leads nowhere
      const [from, to] = [element(e.start), element(e.end)];
      const link = { id: e.ast, start: range.start, end: range.end, says: String(e.text || '').trim() };
      const isLeftOut = (noDotted && e.stroke === 'dotted') || (without && without.has(e.ast));
      for (const [a, b] of way === 'both' && from !== to ? [[from, to], [to, from]] : way === 'back' ? [[to, from]] : [[from, to]]) {
        // What an element is doesn't change with the arrows that a check leaves out.
        if (link.says) { a.told.out.push(link.says); b.told.in.push(link.says); }
        if (isLeftOut) continue;
        a.out.push({ id: e.ast, to: b, way, link });
        b.in.push({ id: e.ast, to: a, way, link });
      }
    }
    return withConfirmed(src, [...elements.values()]);
  }
  // The properties in A@{ type: service, idempotent: true }, by their names in small letters, and where they are.
  // A comma ends a value, but not the one in 5,000.
  function readProps(text, { props, propAt }, from) {
    for (const m of text.replace(/\}$/, ' ').matchAll(/([\w-]+)\s*:\s*("(?:[^"\\]|\\.)*"|'[^']*'|\d{1,3}(?:,\d{3})+(?!\d)[^,\n]*|[^,\n]*)/g)) {
      props.set(m[1].toLowerCase(), m[2].trim().replace(/^(["'])(.*)\1$/, '$2'));
      propAt.set(m[1].toLowerCase(), from + m.index);
    }
  }
  const calledSo = (one) => (one.isGroup ? one.label : one.name);
  function routeTo(target, came) {
    let words = '';
    const links = [];
    for (let n = target; ;) {
      const step = came.get(n);
      if (!step) { words = calledSo(n) + words; break; }
      words = step.on ? `${step.at === step.from ? '' : ` (in ${calledSo(step.at)})`} → ${calledSo(n)}${words}` : ` (contains ${calledSo(n)})${words}`;
      if (step.on) links.unshift(step.on.link);
      n = step.from;
    }
    return { words, links };
  }
  // A way round as it is told, from its links { at, on }. `byGroup` tells that a link counts for what is in a group.
  function roundOf(steps) {
    const way = turnsOf(steps);
    let words = calledSo(way[0]);
    let byGroup = false;
    steps.forEach(({ at, on: { to } }, i) => {
      const then = way[(i + 1) % way.length];
      words += `${at === way[i] ? '' : ` (in ${calledSo(at)})`} → ${calledSo(to)}${to === then ? '' : ` (contains ${calledSo(then)})`}`;
      byGroup = byGroup || at !== way[i] || to !== then;
    });
    return { words, links: steps.map(({ on }) => on.link), way, byGroup };
  }
  // The shortest way round for each element that goes round and isn't in one of those found before: up to
  // one more than a message shows. These are examples: that there are no others, they don't tell.
  const SHOWN_ROUTES = 3;
  function waysRound(elements, most = SHOWN_ROUTES) {
    const found = [];
    const covered = new Set();
    for (const one of cyclesOf(elements)) {
      if (covered.has(one)) continue;
      if (found.length > most) break;
      const steps = wayRound(one);
      if (!steps) continue;
      const round = roundOf(steps);
      for (const n of round.way) for (const m of allIn(n)) covered.add(m);
      found.push(round);
    }
    return found;
  }

  // Every way round, for what must not miss one, such as whether all are approved. Each is told once for the elements
  // it goes through, as an approval names these. None uses a link twice. One that comes to the same element twice, or
  // goes twice from one to the same other one, is made of two that are told, so it isn't told itself. There can be
  // more than can be looked at. `isAll` is false when it stopped before the end, and then nothing may be claimed
  // about the rest. Those that are known, by `isKnown`, don't count for that.
  const MOST_ROUNDS = 100;
  const MOST_STEPS = 3e6;
  function allRounds(elements, isKnown = () => false) {
    const goes = new Set(cyclesOf(elements));
    const number = new Map(elements.map((e, i) => [e, i]));
    const holds = new Set();   // what goes round, and the groups it is in
    for (const e of goes) for (let g = e; g && !holds.has(g); g = g.parent) holds.add(g);
    // The links from one to the same other one, as one.
    const arcs = [], from = new Map(), into = new Map();
    for (const at of elements) {
      const own = new Map();
      if (holds.has(at)) for (const on of at.out) if (on.way !== 'open' && holds.has(on.to)) { if (own.has(on.to)) own.get(on.to).push(on); else own.set(on.to, [on]); }
      const all = [...own].map(([to, ons]) => ({ at, to, ons, i: 0, before: [], back: null, isUsed: false }));
      from.set(at, all);
      for (const arc of all) { arc.i = arcs.push(arc); if (into.has(arc.to)) into.get(arc.to).push(arc); else into.set(arc.to, [arc]); }
    }
    // Going to and fro on one link is no way round. With another one between the two, there is one for each direction.
    const placed = new Map(arcs.map((arc) => [`${number.get(arc.at)} ${number.get(arc.to)}`, arc]));
    for (const arc of arcs) {
      const back = placed.get(`${number.get(arc.to)} ${number.get(arc.at)}`);
      if (back && back !== arc && new Set([...arc.ons, ...back.ons].map((on) => on.id)).size === 1) arc.back = back;
    }
    // What leads on from where a link comes to, with the element where it turns: the inner one, when one is a group.
    const onwards = new Map();
    for (const to of into.keys()) {
      const all = [];
      const turnsAt = (e, at) => { if (goes.has(e)) for (const arc of from.get(at)) all.push({ arc, turn: number.get(e) }); };
      for (let g = to; g; g = g.parent) turnsAt(to, g);
      for (const m of allIn(to)) if (m !== to) turnsAt(m, m);
      for (const { arc, turn } of all) arc.before.push({ to, turn });
      onwards.set(to, all);
    }

    const rounds = new Map();
    const busy = new Uint8Array(elements.length);
    let left = MOST_STEPS, open = 0;
    const goesOn = () => left > 0 && open < MOST_ROUNDS;
    // Each one is looked for from the first of its links, so only those after it are used.
    const isFree = (arc, first) => arc.i > first.i && !arc.isUsed && !(arc.back && arc.back.isUsed);
    // From where the way back to `first` is still open, and how far it is.
    const waysBack = (first) => {
      const far = new Map();
      for (const { to, turn } of first.before) if (!busy[turn]) far.set(to, 0);
      for (const [to, n] of far) for (const arc of into.get(to)) {
        left--;
        if (isFree(arc, first)) for (const one of arc.before) { left--; if (!busy[one.turn] && !far.has(one.to)) far.set(one.to, n + 1); }
      }
      return far;
    };
    const choicesAt = (to, first, isHome) => {
      const all = onwards.get(to).filter(({ arc, turn }) => !busy[turn] && isFree(arc, first));
      left -= onwards.get(to).length + 1;
      if (all.length < 2 && !isHome) return all;
      return [...new Set(all.map((one) => one.turn))].flatMap((turn) => {
        busy[turn] = 1;
        const far = waysBack(first);
        busy[turn] = 0;
        return all.filter((one) => one.turn === turn && far.has(one.arc.to)).map((one) => ({ ...one, far: far.get(one.arc.to) }));
      }).sort((a, b) => a.far - b.far);
    };
    const take = (path, last) => {
      const turns = [last, ...path.slice(1).map((step) => step.turn)];
      const key = [...turns].sort((a, b) => a - b).join();
      left -= path.length;
      if (rounds.has(key)) return;
      const taken = new Set(), used = new Map();
      for (const step of [...path].sort((a, b) => a.arc.ons.length - b.arc.ons.length)) { const on = step.arc.ons.find(({ id }) => !taken.has(id)); taken.add(on.id); used.set(step, on); }
      const start = turns.reduce((best, turn, i) => (turn < turns[best] ? i : best), 0);
      const round = roundOf([...path.slice(start), ...path.slice(0, start)].map((step) => ({ at: step.arc.at, on: used.get(step) })));
      rounds.set(key, round);
      if (!isKnown(round)) open++;
    };
    // Two links that each lead from around a group into it: all in it lead to each other by these.
    for (const arc of arcs) for (const { arc: next, turn } of onwards.get(arc.to)) {
      if (next.i < arc.i || next === arc.back || (next === arc && arc.ons.length < 2) || !elements[turn].children.length) continue;
      if (arc.before.some((one) => one.to === next.to && one.turn === turn)) take([{ arc }, { arc: next, turn }], turn);
    }
    for (const first of arcs) {
      if (!goesOn()) break;
      const home = new Map(first.before.map(({ to, turn }) => [to, turn]));
      first.isUsed = true;
      const path = home.size && waysBack(first).has(first.to) ? [{ arc: first, turn: -1, choices: null, next: 0 }] : [];
      while (path.length) {   // without recursion, as a ring can be thousands long
        const step = path[path.length - 1];
        const { to } = step.arc;
        if (!step.choices) {
          if (path.length > 1 && home.has(to) && !busy[home.get(to)]) take(path, home.get(to));
          step.choices = goesOn() ? choicesAt(to, first, home.has(to)) : [];
        }
        if (step.next < step.choices.length && goesOn()) {
          const { arc, turn } = step.choices[step.next++];
          arc.isUsed = true;
          busy[turn] = 1;
          path.push({ arc, turn, choices: null, next: 0 });
        } else {
          path.pop();
          step.arc.isUsed = false;
          if (path.length) busy[step.turn] = 0;
        }
      }
      first.isUsed = false;
    }
    return { rounds: [...rounds.values()].sort((a, b) => a.way.length - b.way.length), isAll: goesOn() };
  }
  // The same, with those that are good examples first: { rounds, isAll }, where each says whether it `isExample`.
  function roundsIn(elements, isKnown) {
    const keyOfWay = ({ way }) => way.map(drawnBy).sort().join('\n');
    const all = new Map(waysRound(elements, 20).map((round) => [keyOfWay(round), { ...round, isExample: true }]));
    const { rounds, isAll } = all.size ? allRounds(elements, isKnown) : { rounds: [], isAll: true };
    for (const round of rounds) if (!all.has(keyOfWay(round))) all.set(keyOfWay(round), { ...round, isExample: false });
    return { rounds: [...all.values()], isAll };
  }

  /* ---------- Rules in a diagram ---------- */
  // A pilot, for flowcharts. A rule is a comment in the diagram, which Mermaid leaves alone:
  //   %% rule: Client must go through Gateway to OrdersDB because it checks every request
  //   %% rule: Web must not reach OrdersDB
  //   %% rule: a failure of Warehouse must not reach Customer because orders go on without it
  //   %% rule: no cycles, ignoring dotted links
  // It is about the drawing as it is written: whether a system is built so, nothing here can tell. A rule
  // that can't be checked is always said to be so, as it would seem to be kept otherwise.

  // Names can be written as they are, or in quotes when they have a word of the rule in them.
  // Of one element, or of all lines between two: what fails comes first, and then who must not be affected.
  const FAILURE = (name) => `(?:an?\\s+|the\\s+|any\\s+)?failure\\s+(?:of\\s+${name}|between\\s+${name}\\s+and\\s+${name})\\s+must\\s+(?:not|never)\\s+(?:reach|affect)\\s+${name}`;
  const RULE_FORMS = (() => {
    const name = '("[^"]+"|\\S.*?)';
    return [
      ['through', new RegExp(`^${name}\\s+must\\s+(?:go|pass)\\s+through\\s+${name}(?:\\s+to\\s+(?:reach\\s+)?${name})?$`, 'i')],
      ['apart', new RegExp(`^${name}\\s+must\\s+(?:not|never)\\s+reach\\s+${name}$`, 'i')],
      ['round', /^no\s+cycles$/i],
      ['fails', new RegExp(`^${FAILURE(name)}$`, 'i')]   // after “A must not reach B”, which it would be as well
    ];
  })();
  function readRules(src) {
    return [...src.matchAll(/^[ \t]*(%%[ \t]*rule:[ \t]*(.*?))[ \t]*$/gim)].map((m) => {
      const start = m.index + m[0].indexOf('%%');
      const [, said, because = ''] = /^((?:"[^"]*"|[^"])*?)(?:\s+because\s+(.+))?$/i.exec(m[2]) || [null, m[2]];
      const noDotted = /,?\s+ignoring\s+dotted\s+links$/i;
      const words = said.length > 400 ? '' : said.replace(noDotted, '');
      const rule = { line: lineOf(src, start), start, end: start + m[1].length, text: m[1], said, because, noDotted: noDotted.test(said), kind: '', names: [], state: 'unread', why: '', routes: [] };
      for (const [kind, form] of RULE_FORMS) {
        const parts = form.exec(words);
        if (parts) Object.assign(rule, { kind, names: parts.slice(1).filter(Boolean).map((part) => part.replace(/^"(.*)"$/, '$1')) });
      }
      return rule;
    });
  }

  // Which element is meant: by its name, or else by its label. Gives the element, or why there is none.
  function meantBy(name, elements) {
    const small = name.toLowerCase();
    for (const is of [(e) => e.name === name, (e) => e.label === name, (e) => e.name.toLowerCase() === small || e.label.toLowerCase() === small, (e) => [headOf(e), wordOf(e)].some((one) => one.toLowerCase() === small)]) {
      const found = elements.filter(is);
      if (found.length === 1) return found[0];
      if (found.length) return `${found.length} elements are called “${name}”: use the name of one, ${found.slice(0, 3).map((e) => e.name).join(' or ')}`;
    }
    const near = elements.find((e) => [e.name, e.label].some((other) => isOneSlip(other.toLowerCase(), small)));
    return `there is no “${name}” in the diagram${near ? `; is “${near.name}” meant?` : ''}`;
  }

  // Each rule with its `state`: 'kept', 'idle' when nothing leads where it is about, 'broken' with the
  // routes that break it, or 'unread' with the reason.
  function checkRules(src, parsed, type, without = null) {
    const rules = readRules(src);
    // Whatever goes wrong here, the diagram is shown.
    try {
      checkAll(rules, src, parsed, type, without);
      const guessed = type === 'flowchart-v2' && rules.length && SAYS_INFERRED.test(src) ? guessedLines(versionOf(src, parsed), without) : [];
      weighGuesses(rules, guessed, () => { const again = readRules(src); checkAll(again, src, parsed, type, without); return again; }, (rule) => ({
        is: rule.state, isLoose: rule.kind === 'fails', texts: rule.routes.map((r) => r.words), links: rule.routes.flatMap((r) => r.links), add: (i, more) => { rule.routes[i].words += more; }, at: (i) => rule.routes[i].links
      }));
    }
    catch (err) {
      console.error(err);
      for (const rule of rules) Object.assign(rule, { state: 'unread', why: 'something went wrong in the check itself', routes: [] });
    }
    return rules;
  }
  function checkAll(rules, src, parsed, type, without) {
    const drawn = new Map();
    for (const rule of rules) {
      const { kind, names, noDotted } = rule;
      if (type !== 'flowchart-v2') { rule.why = 'rules are only for flowcharts so far'; continue; }
      if (!kind) { rule.why = 'write it as “A must go through B”, “A must go through B to C”, “A must not reach B”, “a failure of A must not reach B” or “no cycles”'; continue; }
      if (!drawn.has(noDotted)) drawn.set(noDotted, architectureOf(parsed, src, noDotted, without));
      const elements = drawn.get(noDotted);
      judge(rule, elements, names.map((name) => meantBy(name, elements)), src);
    }
  }
  // Whether a rule is kept in these elements. `meant` has the element for each of its names, or a text that
  // says why there is none. It is null for one that the version before had, and this one doesn't: what had to
  // go through that goes around it now.
  function judge(rule, elements, meant, src) {
    const { kind, names } = rule;
    const problem = meant.find((one) => typeof one === 'string');
    if (problem) { rule.why = problem; return; }
    const sets = meant.map((one) => (one instanceof Set ? one : one ? allIn(one) : new Set()));
    const overlap = sets.some((a, i) => sets.some((b, j) => j > i && [...a].some((one) => b.has(one))));
    if (overlap) { rule.why = 'one of its elements is the same as another, or in it'; return; }
    const [from, second, third] = sets;
    const firstOf = (came, set) => [...came.keys()].find((one) => set.has(one));
    if (kind === 'round') {
      rule.routes = waysRound(elements).map(({ words, links }) => ({ words: `${words} goes round`, links }));
      rule.state = rule.routes.length ? 'broken' : 'kept';
    } else if (kind === 'apart') {
      const came = routesFrom(from);
      const target = firstOf(came, second);
      if (target) { const { words, links } = routeTo(target, came); rule.routes = [{ words: `${words} leads there`, links }]; }
      rule.state = target ? 'broken' : meant.includes(null) ? 'idle' : 'kept';
    } else if (kind === 'fails') {
      const [what, other, target] = meant.length > 2 ? meant : [meant[0], null, meant[1]];
      const look = () => (meant.includes(null) ? null : fallsOn(elements, src, what, other, [target]));
      const found = look();
      rule.routes = (found || []).map(({ words, links }) => ({ words, links }));
      rule.state = !found ? 'idle' : found.length ? 'broken' : 'kept';
      const why = rule.state === 'kept' && hangsOn(elements, () => look().map(({ words }) => words));
      if (why) Object.assign(rule, { state: 'unread', why });
    } else {
      const round = routesFrom(from, { closed: second });
      const targets = [];
      if (third) { const target = firstOf(round, third); if (target) targets.push(target); }
      else {
        // One for each link that leaves without it: to what lies behind it, when it leads there.
        const behind = routesFrom(second, { closed: from });
        const best = new Map();
        for (const [one, step] of round) {
          if (!step) continue;
          const had = best.get(step.first);
          if (!had || (!behind.has(had) && behind.has(one))) best.set(step.first, one);
        }
        targets.push(...best.values());
      }
      rule.routes = targets.map((target) => { const { words, links } = routeTo(target, round); return { words: `${words} goes around ${meant[1] && !(meant[1] instanceof Set) ? calledSo(meant[1]) : names[1]}`, links }; });
      const open = rule.routes.length ? null : routesFrom(from);
      rule.state = rule.routes.length ? 'broken' : (third ? firstOf(open, third) : open.size > from.size) ? 'kept' : 'idle';
    }
    for (const route of rule.routes) route.links = route.links.map((l) => ({ ...l, line: lineOf(src, l.start), text: src.slice(l.start, l.end) }));
  }
  const linesOf = (links) => {
    const lines = [...new Set(links.map((l) => l.line))].sort((a, b) => a - b);
    return lines.length === 1 ? `line ${lines[0]}` : `lines ${lines.slice(0, -1).join(', ')} and ${lines[lines.length - 1]}`;
  };
  function aboutRoutes(rule) {
    const because = rule.because ? ` Its reason: ${rule.because.replace(/[.\s]+$/, '')}.` : '';
    const routes = rule.routes.slice(0, SHOWN_ROUTES).map((r) => `${r.words} (${linesOf(r.links)}).`);
    if (rule.routes.length > SHOWN_ROUTES) routes.push(rule.kind === 'round' ? 'There are more.' : `So do ${rule.routes.length - SHOWN_ROUTES} more routes.`);
    return routes.join(' ') + because;
  }

  /* ---------- What leads where ---------- */
  // Everything in the syntax tree that has an id and a place in the source.
  function syntaxNodes(ast) {
    const nodes = [];
    const seen = new Set();
    const todo = [ast];
    while (todo.length) {
      const node = todo.pop();
      if (!node || typeof node !== 'object' || seen.has(node)) continue;
      seen.add(node);
      todo.push(...Object.values(node));
      if (typeof node.id === 'string' && node.range) nodes.push(node);
    }
    return nodes;
  }

  // Names that are part of the language: the start and end of states, and Cynefin's five domains.
  const isFixedName = (s) => s.name === '[*]' || s.kind === 'domain';

  // Where a piece of the syntax tree has its label in the text: { start, end }, without quotes or
  // brackets. Diagram types report it in different ways, some only as text.
  function labelIn(node, src) {
    if (isFixedName({ name: node.name, kind: String(node.type).toLowerCase() })) return null;
    const text = src.slice(node.range.start, node.range.end);
    const within = (start, end, words) => {
      const part = src.slice(start, end);
      const at = words ? part.indexOf(words) : -1;
      const m = at !== -1 ? null : /^([^"]*")([^"]*)"[^"]*$/.exec(part) || /^([\s:[({]*)([\s\S]*?)[\s\])}]*$/.exec(part);
      const from = start + (m ? m[1].length : at);
      const to = from + (m ? m[2].length : words.length);
      return to > from && !src.slice(from, to).includes('\n') ? { start: from, end: to } : null;
    };
    if (node.dataRange) {   // A@{ shape: doc, label: "Order" }
      const data = src.slice(node.dataRange.start, node.dataRange.end);
      const m = /(\blabel:\s*(["']))([^\n]*?)\2/.exec(data) || /(\blabel:\s*)()([^\s"',}][^,}\n]*)/.exec(data);
      const start = m ? node.dataRange.start + m.index + m[1].length : 0;
      if (m && m[3].trim()) return { start, end: start + m[3].trimEnd().length };
    }
    if (node.macro) {   // C4 has its labels in quotes, among other arguments
      const quoted = /"([^"\n]+)"/.exec(text);
      return quoted ? { start: node.range.start + quoted.index + 1, end: node.range.start + quoted.index + 1 + quoted[1].length } : null;
    }
    for (const key of ['alias', 'label', 'title', 'description', 'text', 'name']) {
      const value = node[key];
      const words = typeof value === 'string' ? value : (value && value.text) || '';
      const range = (value && (value.range || (typeof value.start === 'number' && value))) || node[key + 'Range'];
      if (range) return within(range.start, range.end, words);
      if (!words.trim()) continue;
      const at = text.lastIndexOf(words.trim());
      if (at !== -1) return within(node.range.start + at, node.range.start + at + words.trim().length, words.trim());
    }
    return null;
  }

  // Which way a link leads: 'on' as it is written, 'back', 'both', or 'open' for a line without an arrow.
  // Its id doesn't tell, as it only has the names in the order of the text. '' when nothing is drawn.
  const wayWith = (on, back) => (on && back ? 'both' : on ? 'on' : back ? 'back' : 'open');
  // As the edge says it itself, as all of a flowchart do. Null when it doesn't.
  function wayOfEdge(edge) {
    if (edge && edge.stroke === 'invisible') return '';
    if (edge && edge.type) return wayWith(edge.type !== 'arrow_open', edge.type.startsWith('double_'));
    if (edge && edge.arrowTypeEnd) return wayWith(edge.arrowTypeEnd !== 'arrow_open', edge.arrowTypeStart !== 'arrow_open');
    return null;
  }
  // While something is tried, some lines lead another way, by their ids: { id: 'on', 'back', 'both', or '' for not at all }.
  let asThough = null;
  const wayNow = (edge) => { const way = wayOfEdge(edge) ?? 'on'; return way && asThough && asThough.has(edge.ast) ? asThough.get(edge.ast) : way; };
  // The same for the outline, focus, the rules and the review. An element has its links, `out` and `in`, as
  // { id, to, way }, and can be in a group, its `parent`. A link to a group leads to all in it, and one from
  // a group leads on from all in it.
  const isLinked = (n) => !!(n.out.length || n.in.length || (n.parent && isLinked(n.parent)));
  const isIn = (n, group) => { while (n && n !== group) n = n.parent; return !!n; };
  function allIn(one) {
    const found = new Set([one]);
    for (const each of found) for (const m of each.children) found.add(m);
    return found;
  }
  // The links that lead on from an element, as { at, on }: its own, and those of the groups it is in, `at`
  // being whose they are. What is in `done` is left out, and what was looked at goes into it.
  function leaving(n, way = 'out', done = new Set()) {
    const found = [];
    for (let at = n; at && !done.has(at); at = at.parent) {
      done.add(at);
      for (const on of at[way]) found.push({ at, on });
    }
    return found;
  }

  // Everything that can be reached from `starts`, the nearest first, and how: { from, at, on, first }, by the
  // link `on` of `at`. What was reached by being in a group has only `from`, that group. `first` is the step
  // that left the start. `closed` can't be entered, a link that `isShut` isn't followed, and a link to one of
  // `home` ends it: that step is `home` of what it gives.
  function routesFrom(starts, { way, closed = new Set(), isShut = () => false, home = new Set() } = {}) {
    const came = new Map([...starts].map((s) => [s, null]));
    const done = new Set();
    const enter = (to, step) => {
      if (closed.has(to) || came.has(to)) return;
      came.set(to, step);
      for (const m of to.children) enter(m, { from: to, first: step.first });
    };
    for (const [from, step] of came) {   // a map goes on with what is added to it meanwhile
      for (const { at, on } of leaving(from, way, done)) {
        if (isShut(on)) continue;
        const next = { from, at, on };
        next.first = step ? step.first : next;
        if (home.has(on.to)) { came.home = next; return came; }
        enter(on.to, next);
      }
    }
    return came;
  }

  // The shortest way from an element back to itself, through another and without using a link twice, as its
  // links { at, on }. Going to and fro on one link is no cycle, whether it is between two elements or at a
  // group: there it can take a search without the one direction and without the other. That doubles with each
  // such link, so after `tries.left` of them a way that goes to and fro is given, rather than none.
  const MOST_TRIES = 500;
  function wayRound(one, tries = { left: MOST_TRIES }) {
    const home = new Set();
    for (let g = one; g; g = g.parent) home.add(g);
    const shorter = (a, b) => (a && (!b || a.length <= b.length) ? a : b);
    const goOn = (first, shut) => {
      const starts = allIn(first.on.to);
      starts.delete(one);
      const came = routesFrom(starts, { home, isShut: (on) => on.way === 'open' || on.id === first.on.id || shut.includes(on) });
      if (!came.home) return null;
      const steps = [];
      for (let step = came.home; step; step = came.get(step.from)) if (step.on) steps.unshift(step);
      const way = new Map();
      const back = steps.find(({ on }) => way.has(on.id) || !way.set(on.id, on));
      if (!back || tries.left-- <= 0) return [first, ...steps];
      return shorter(goOn(first, [...shut, back.on]), goOn(first, [...shut, way.get(back.on.id)]));
    };
    return leaving(one).filter(({ on }) => on.way !== 'open').reduce((best, first) => shorter(best, goOn(first, [])), null);
  }
  // Where each link of a way round begins: at an element, or at a group when the way comes to it as a whole.
  const turnsOf = (steps) => steps.map(({ at }, i) => { const { to } = steps[(i || steps.length) - 1].on; return isIn(at, to) ? at : to; });

  // The elements that lead back to themselves through others, one cycle after the other.
  function cyclesOf(nodes) {
    // At a group, a link both ways is no longer one between the same two. One that nothing else leads back
    // from can only be used to and fro. The others, and links between a group and what is in it, are `odd`.
    const shut = new Set(), odd = new Set(), seen = new Set();
    const isShut = (on) => on.way === 'open' || shut.has(on.id);
    for (const n of nodes) for (const on of n.out) {
      const { id, to, way } = on;
      if (seen.has(id) || isShut(on) || !(n.children.length || to.children.length)) continue;
      seen.add(id);
      const leads = (a, b) => { const came = routesFrom(allIn(a), { isShut: (l) => l.id === id || isShut(l) }); return [...allIn(b)].some((m) => came.has(m)); };
      if (isIn(n, to) || isIn(to, n)) odd.add(id);
      else if (way === 'both') (leads(n, to) || leads(to, n) ? odd : shut).add(id);
    }
    // As single points: a group has one more that leads to all in it, and one that all in it lead to.
    const points = nodes.map((of) => ({ of, out: [], in: [] }));
    const own = new Map(nodes.map((n, i) => [n, points[i]]));
    const [into, outOf] = [new Map(own), new Map(own)];
    for (const n of nodes) if (n.children.length) for (const ends of [into, outOf]) { ends.set(n, { of: null, out: [], in: [] }); points.push(ends.get(n)); }
    const join = (a, b, id) => { a.out.push({ id, to: b }); b.in.push({ id, to: a }); };
    for (const n of nodes) for (const on of n.out) if (!isShut(on)) join(outOf.get(n), into.get(on.to), on.id);
    let made = 0;
    for (const n of nodes) {
      if (n.children.length) { join(into.get(n), own.get(n), made++); join(own.get(n), outOf.get(n), made++); }
      if (n.parent && into.has(n.parent)) { join(into.get(n.parent), into.get(n), made++); join(outOf.get(n), outOf.get(n.parent), made++); }
    }
    const tries = { left: MOST_TRIES };
    return leadingToEachOther(points).flatMap((group) => {
      const members = new Set(group);
      if (!group.some((p) => p.out.some(({ id, to }) => odd.has(id) && members.has(to)))) return goingRound(group).flatMap((p) => p.of || []);
      const found = new Set();
      for (const { of } of group) {
        const steps = of && !found.has(of) && wayRound(of, tries);
        if (steps) for (const n of turnsOf(steps)) for (const m of allIn(n)) found.add(m);
      }
      return group.map((p) => p.of).filter((n) => found.has(n));
    });
  }

  // The groups of points that all lead to each other (Tarjan's algorithm, without recursion: a chain can be
  // thousands long).
  function leadingToEachOther(nodes) {
    const seen = new Map();   // element: { index, low }
    const stack = [];
    const onStack = new Set();
    const found = [];
    for (const first of nodes) {
      if (seen.has(first)) continue;
      const path = [{ node: first, next: 0 }];
      while (path.length) {
        const step = path[path.length - 1];
        const { node } = step;
        if (!seen.has(node)) { seen.set(node, { index: seen.size, low: seen.size }); stack.push(node); onStack.add(node); }
        const own = seen.get(node);
        if (step.next < node.out.length) {
          const { to } = node.out[step.next++];
          if (!seen.has(to)) path.push({ node: to, next: 0 });
          else if (onStack.has(to)) own.low = Math.min(own.low, seen.get(to).index);
          continue;
        }
        path.pop();
        if (path.length) { const up = seen.get(path[path.length - 1].node); up.low = Math.min(up.low, own.low); }
        if (own.low !== own.index) continue;
        const group = stack.splice(stack.indexOf(node));
        for (const n of group) onStack.delete(n);
        if (group.length > 1) found.push(group);
      }
    }
    return found;
  }
  // In a group whose elements all lead to each other, finds those that do so without using a link twice:
  // going to and fro on one link is no cycle. So links that are the only way between two parts are left
  // out, and what still hangs together goes round. It goes by the links, not by the neighbours, as there
  // can be several links between two elements.
  function goingRound(group) {
    const members = new Set(group);
    const around = new Map(group.map((n) => {
      const own = new Map();   // a link both ways is among the ones out and the ones in
      for (const { id, to } of [...n.out, ...n.in]) if (to !== n && members.has(to)) own.set(id, to);
      return [n, [...own]];
    }));
    // Depth first, again without recursion: `low` is how far back an element leads by other links.
    const seen = new Map();
    const only = new Set();   // links that are the only way
    const path = [{ node: group[0], via: '', next: 0 }];
    seen.set(group[0], { index: 0, low: 0 });
    while (path.length) {
      const { node, via, next } = path[path.length - 1];
      const own = seen.get(node);
      if (next < around.get(node).length) {
        path[path.length - 1].next++;
        const [id, to] = around.get(node)[next];
        if (id === via) continue;
        if (seen.has(to)) { own.low = Math.min(own.low, seen.get(to).index); continue; }
        seen.set(to, { index: seen.size, low: seen.size });
        path.push({ node: to, via: id, next: 0 });
        continue;
      }
      path.pop();
      if (!path.length) break;
      const up = seen.get(path[path.length - 1].node);
      up.low = Math.min(up.low, own.low);
      if (own.low > up.index) only.add(via);
    }
    return group.filter((n) => around.get(n).some(([id]) => !only.has(id)));
  }

  /* ---------- Rulesets ---------- */
  // A ruleset is a file of its own, in YAML or JSON. It is opened once, and kept in this browser. A diagram can't
  // change or leave out its rules. What it can have are approvals of single cases, in comments:
  //   %% approved: ARCH-004 for Orders, Payments by Ann until 2027-06-30 because the contract runs out then
  // Its rules are about kinds of elements, as they have to fit diagrams that nobody has seen. So each one says
  // for how many elements it was looked at: that nothing was found to look at doesn't mean that it is kept.

  // Reads the part of YAML that a ruleset needs: maps, lists, and text that is plain, quoted, or in a block. All
  // else is an error with its line, and never left out. A map is a Map of { value, line }, and all values are text.
  const YAML_KEY = /^(?!-(?:\s|$))("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s"'[\]{}&*!|>%@`#,][^:]*?)\s*:(?:\s+(.*))?$/;
  const NOT_READ = /^[{&*!|>%@`\]}]/;
  const isItem = (body) => /^-(?:\s|$)/.test(body);
  function readYaml(text) {
    const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
    const fail = (line, why) => { throw Object.assign(new Error(why), { line }); };
    // Without its comment, which begins with # after a space. Quotes begin a text, and aren't an apostrophe.
    const bare = (line) => {
      let quote = '';
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (quote) { if (c === '\\' && quote === '"') i++; else if (c === quote) quote = ''; }
        else if ((c === '"' || c === "'") && !/[\p{L}\p{N}]/u.test(line[i - 1] || '')) quote = c;
        else if (c === '#' && (!i || /\s/.test(line[i - 1]))) return line.slice(0, i).trimEnd();
      }
      return line.trimEnd();
    };
    let at = 0;
    let row = null;   // the next line with something in it: { indent, body, line }
    const next = () => {
      for (row = null; at < lines.length; at++) {
        const line = bare(lines[at]);
        if (!line.trim()) continue;
        if (/^ *\t/.test(line)) fail(at + 1, 'it is indented with a tab, and YAML wants spaces');
        return void (row = { indent: line.length - line.trimStart().length, body: line.trimStart(), line: at + 1 });
      }
    };
    const step = () => { at++; next(); };
    const scalar = (s, line) => {
      if (s === '' || s === '~' || s === 'null') return '';
      if (s[0] === '"') { try { return String(JSON.parse(s)); } catch (_) { fail(line, 'the quotes don’t match'); } }
      if (s[0] === "'") { if (!/^'(?:[^']|'')*'$/.test(s)) fail(line, 'the quotes don’t match'); return s.slice(1, -1).replace(/''/g, "'"); }
      if (s[0] === '[') {
        if (!s.endsWith(']')) fail(line, 'a list in brackets has to end on its line');
        return (s.slice(1, -1).match(/"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,]+/g) || []).map((part) => part.trim()).filter(Boolean).map((part) => scalar(part, line));
      }
      if (NOT_READ.test(s)) fail(line, `“${s.slice(0, 12)}” isn’t understood here; put it in quotes`);
      return s;
    };
    const wrong = () => fail(row.line, 'it is indented in another way than the lines around it');
    const block = (style, indent) => {
      const own = [];
      let depth = 0;
      for (at++; at < lines.length; at++) {
        const deep = lines[at].length - lines[at].trimStart().length;
        if (lines[at].trim() && deep <= indent) break;
        if (lines[at].trim() && !depth) depth = deep;
        own.push(lines[at].slice(Math.min(depth, deep)));
      }
      next();
      const all = own.join('\n').trimEnd();
      return style === '|' ? all : all.replace(/([^\n])\n(?=[^\n])/g, '$1 ');
    };
    // What comes after "key:" or "-". Plain text can go on in lines that are indented more.
    const value = (s, indent, line, canBeside = false) => {
      if (/^[|>][+-]?$/.test(s)) return block(s[0], indent);
      if (NOT_READ.test(s)) scalar(s, line);   // says why
      step();
      if (!s) return row && (row.indent > indent || (canBeside && row.indent === indent && isItem(row.body))) ? node() : '';
      let all = s;
      for (; row && row.indent > indent; step()) { if (/^["'[]/.test(s) || YAML_KEY.test(row.body) || isItem(row.body)) wrong(); all += ` ${row.body}`; }
      return scalar(all, line);
    };
    const list = (indent) => {
      const all = [];
      while (row && row.indent === indent && isItem(row.body)) {
        const { body, line } = row;
        const inner = body.slice(1).trimStart();
        if (inner && (YAML_KEY.test(inner) || isItem(inner))) { row = { indent: indent + body.length - inner.length, body: inner, line }; all.push(node()); }
        else all.push(value(inner, indent, line));
      }
      if (row && row.indent > indent) wrong();
      return all;
    };
    const map = (indent) => {
      const all = new Map();
      while (row && row.indent === indent) {
        const { body, line } = row;
        const [, name, rest = ''] = YAML_KEY.exec(body) || fail(line, 'it isn’t written as “key: value”');
        const key = scalar(name, line);
        if (all.has(key)) fail(line, `“${key}” is there twice`);
        all.set(key, { value: value(rest, indent, line, true), line });
      }
      if (row && row.indent > indent) wrong();
      return all;
    };
    function node() { return isItem(row.body) ? list(row.indent) : YAML_KEY.test(row.body) ? map(row.indent) : value(row.body, row.indent, row.line); }
    next();
    if (row && row.body === '---') step();
    if (!row) fail(1, 'there is nothing in it');
    const all = node();
    if (row) wrong();
    return all;
  }
  const fromJson = (v) => (Array.isArray(v) ? v.map(fromJson) : v && typeof v === 'object' ? new Map(Object.entries(v).map(([key, one]) => [key, { value: fromJson(one), line: 0 }])) : v === null || v === undefined ? '' : String(v));

  // The checks that a rule can have. A term is "every service" or "a gateway", for a kind, or else a name.
  const CHECK_FORMS = (() => {
    const T = '("[^"]+"|\\S.*?)';
    return [
      ['links', `(?:links|arrows|dependencies)\\s+between\\s+${T}\\s+(?:need|require)\\s+(?:an?\\s+)?(?:explicit\\s+)?approval`],
      ['round', 'no\\s+cycles'],
      ['catches', `${T}\\s+must\\s+catch\\s+up(?:\\s+within\\s+(\\S.*?))?(?:\\s+after\\s+(?:(?:an?\\s+)?outage\\s+of\\s+)?(\\d.*?))?`],
      ['users', `${T}\\s+must\\s+have\\s+(?:at\\s+most\\s+|only\\s+)?one\\s+user`],
      ['declare', `${T}\\s+must\\s+declare\\s+(?:an?\\s+)?([\\w-]+)(?:(?:\\s*([=:])\\s*|\\s+(is|below|above|at\\s+least|at\\s+most)\\s+)("[^"]+"|\\S.*?))?`],
      ['fails', FAILURE(T)],
      ['apart', `${T}\\s+must\\s+(?:not|never)\\s+reach\\s+${T}`],
      ['use', `${T}\\s+must\\s+(?:not|never)\\s+(?:use|call|access)\\s+${T}(?:\\s+directly)?`],
      ['through', `${T}\\s+must\\s+(?:go|pass)\\s+through\\s+${T}(?:\\s+to\\s+(?:reach\\s+)?${T})?`]
    ].map(([form, pattern]) => [form, new RegExp(`^${pattern}$`, 'i')]);
  })();
  const oneOfThem = (word) => { const w = word.toLowerCase().replace(/^"(.*)"$/, '$1').trim().replace(/\s+/g, ' '); return w.endsWith('ies') ? `${w.slice(0, -3)}y` : /(?:ss|us|is)$/.test(w) ? w : w.replace(/s$/, ''); };
  function termOf(text) {
    const [, said, rest] = /^(every|each|any|an?|all)\s+(.+)$/i.exec(text) || [];
    return rest ? { kind: oneOfThem(rest), said: `${/^an?$/i.test(said) ? said.toLowerCase() : 'any'} ${oneOfThem(rest)}` } : { name: text.replace(/^"(.*)"$/, '$1'), said: `“${text.replace(/^"(.*)"$/, '$1')}”` };
  }
  function readCheck(text) {
    const noDotted = /,?\s+ignoring\s+dotted\s+links$/i;
    const words = text.replace(noDotted, '').replace(/[.\s]+$/, '').replace(/^no\s+(.+?)\s+may\s+/i, 'every $1 must not ');
    if (words.length > 400) return null;
    for (const [form, pattern] of CHECK_FORMS) {
      const found = pattern.exec(words);
      if (!found) continue;
      if (form === 'catches') {
        const [, who, within = '', outage = ''] = found;
        if ([within, outage].some((one) => one && timeIn(one).why)) return null;
        return { form, terms: [termOf(who)], within, outage, noDotted: noDotted.test(text) };
      }
      const parts = found.slice(1).filter(Boolean);
      if (form === 'declare') {
        const [who, word, op = '', value = ''] = parts;
        const test = op && { op: /[=:]/.test(op) ? 'is' : op.toLowerCase().replace(/\s+/g, ' '), value: value.replace(/^"(.*)"$/, '$1') };
        if (test && test.op !== 'is' && !numberIn(test.value)) return null;
        return { form, terms: [termOf(who), { name: word.toLowerCase(), said: word }], test: test || null, noDotted: noDotted.test(text) };
      }
      const terms = form === 'links' ? [{ kind: oneOfThem(parts[0]), said: `any ${oneOfThem(parts[0])}` }] : parts.map(termOf);
      return { form, terms, noDotted: noDotted.test(text) };
    }
    return null;
  }
  // The number that a text begins with, and its unit, as in "5,000 events/s", "200 ms" or "2M". Null when it isn't
  // clear: 5.000 is five for some and five thousand for others.
  function numberIn(text) {
    const m = /^(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*([kKM](?![\p{L}\d]))?\s*(%|[^\d\s].*)?$/u.exec(text.trim());
    if (!m || /^-?[1-9]\d{0,2}\.\d{3}$/.test(m[1])) return null;
    return { n: Number(m[1].replace(/,/g, '')) * (m[2] ? { k: 1e3, K: 1e3, M: 1e6 }[m[2]] : 1), unit: (m[3] || '').toLowerCase().replace(/\s+/g, '') };
  }
  const HOW_TO_CHECK = '“every external must go through a gateway”, “every service must not reach X”, “a failure of every external must not reach X”, “no web may use a store”, “every store must have one user”, “every consumer must declare idempotent”, “every queue must catch up within 5 min”, “links between regions need approval” or “no cycles”';

  // The ruleset in a text: { file, name, version, kinds, rules, notes }, or with a `problem` when it can't be used.
  // A rule that can't be checked has its reason in `why`, and is always said not to be checked.
  function readRuleset(text, file) {
    const ruleset = { file, name: file.replace(/\.\w+$/, ''), version: '', kinds: new Map(), rules: [], notes: [], problem: '' };
    const cannot = (problem) => ({ ...ruleset, problem });
    let doc;
    try { doc = /^\s*[{[]/.test(text) ? fromJson(JSON.parse(text)) : readYaml(text); }
    catch (err) { return cannot(err.line ? `line ${err.line} can’t be read: ${err.message}` : 'it is neither YAML nor JSON'); }
    const own = doc instanceof Map && doc.has('architecture') ? doc.get('architecture').value : doc;
    const words = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
    const other = (map, known, where) => { for (const [key, { line }] of map) if (!known.includes(key)) ruleset.notes.push(`“${key}”${where}${line ? ` on line ${line}` : ''} isn’t known, so it isn’t used`); };
    if (!(own instanceof Map) || !own.has('rules')) return cannot('there are no “rules” in it');
    const list = own.get('rules').value;
    if (!Array.isArray(list) || !list.length) return cannot('its “rules” aren’t a list');
    if (list.length > 300) return cannot('it has more than 300 rules');
    const get = (map, key) => words(map.has(key) ? map.get(key).value : '');
    ruleset.name = get(own, 'name') || ruleset.name;
    ruleset.version = get(own, 'version');
    other(own, ['name', 'version', 'kinds', 'rules'], '');
    const kinds = own.has('kinds') ? own.get('kinds').value : new Map();
    if (kinds !== '' && !(kinds instanceof Map)) return cannot('its “kinds” aren’t written as “kind: [names]”');
    for (const [kind, { value }] of kinds || []) {
      const names = (Array.isArray(value) ? value : [value]).map(words).filter(Boolean);
      ruleset.kinds.set(oneOfThem(kind), names.map((name) => name.toLowerCase()));
    }
    const ids = new Set();
    list.forEach((one, i) => {
      if (!(one instanceof Map)) { ruleset.rules.push({ id: `Rule ${i + 1}`, description: '', severity: 'error', check: '', why: 'it isn’t written as “id: …”, “check: …”' }); return; }
      const rule = { id: get(one, 'id'), description: get(one, 'description'), severity: get(one, 'severity').toLowerCase() || 'error', check: get(one, 'check'), why: '' };
      const parts = rule.check && readCheck(rule.check);
      rule.why = !rule.id ? 'it has no “id”' : ids.has(rule.id.toLowerCase()) ? 'another rule has the same “id”' : !['error', 'warning'].includes(rule.severity) ? `its severity is “${rule.severity}”, and has to be “error” or “warning”`
        : !rule.check ? 'it has no “check”, and a description alone can’t be checked' : !parts ? `“${rule.check}” isn’t a check that is known. It can be ${HOW_TO_CHECK}` : '';
      if (rule.severity !== 'warning') rule.severity = 'error';
      ids.add(rule.id.toLowerCase());
      rule.id = rule.id || `Rule ${i + 1}`;
      other(one, ['id', 'description', 'severity', 'check'], ` in ${rule.id}`);
      ruleset.rules.push({ ...rule, ...(parts || {}) });
    });
    return ruleset;
  }

  // Which elements are of a kind. One is when it has the kind as its class or type, when it is called like it, or
  // when the ruleset lists its name. Stores, queues and those that use a queue show it in the drawing. `isLoose`
  // also takes a word in its label, as in "Order service". That can only add to what is looked at: what a rule
  // allows, such as the gateway to go through, has to be said.
  const SAME_KIND = { database: 'store', db: 'store', datastore: 'store', topic: 'queue', broker: 'queue', subscriber: 'consumer', receiver: 'consumer', producer: 'publisher', component: 'element', subgraph: 'group' };
  function kindsIn({ kinds }, elements, links, src) {
    const takes = new Set(), gives = new Set();
    const ways = links.filter((l) => l.way !== 'open' && !REPLIES.test(l.says)).flatMap((l) => (l.way === 'both' ? [[l.from, l.to, l], [l.to, l.from, l]] : [[l.from, l.to, l]]));
    // A decision takes no messages itself: what comes after it does, and what comes before one sends them.
    const beyond = (e, i, seen = new Set()) => (!DECISIONS.has(e.shape) ? [e] : seen.has(e) ? [] : (seen.add(e), ways.filter((w) => w[1 - i] === e).flatMap((w) => beyond(w[i], i, seen))));
    for (const [a, b, l] of ways) {
      if (isQueue(a) && !isQueue(b)) for (const e of beyond(b, 1)) if (!isQueue(e) && !isStore(e)) takes.add(e.name);
      if (isQueue(b) && !isQueue(a)) for (const e of beyond(a, 0)) if (!isQueue(e) && !isStore(e)) (SUBSCRIBES.test(l.says) ? takes : gives).add(e.name);
    }
    const swaps = new Set(readMarks({ src, elements, links }).filter((m) => !m.why && m.kind === 'substitute').map((m) => m.what));
    const drawnKinds = { substitute: (e) => swaps.has(e), store: isStore, queue: isQueue, consumer: (e) => takes.has(e.name), publisher: (e) => gives.has(e.name), element: (e) => !e.isGroup, group: (e) => e.isGroup };
    const has = (e, kind, isLoose) => {
      const known = SAME_KIND[kind] || kind;
      // When somebody has said what it is, neither its shape nor a word in its label counts.
      if (known === 'store' || known === 'queue') { const r = readingOf(e); if (r.isSaid) return r.is === known; }
      if (Object.hasOwn(drawnKinds, known) && drawnKinds[known](e)) return true;
      const listed = new Set([kind, ...(kinds.get(kind) || [])]);
      const tags = [...e.tags, ...['type', 'kind'].map((key) => (e.props.get(key) || '').toLowerCase())].filter(Boolean);
      if (tags.some((one) => listed.has(one) || oneOfThem(one) === kind)) return true;
      if ([calledSo(e), wordOf(e), headOf(e)].some((name) => listed.has(name.toLowerCase()))) return true;
      // By a word in its label. A group called "Services" isn't one, but all in it are. The store of a service isn't.
      if (!isLoose || ['substitute', 'consumer', 'publisher', 'element', 'group'].includes(known) || (known !== 'store' && known !== 'queue' && (isStore(e) || isQueue(e)))) return false;
      const says = (one, word) => ` ${plainWords(one)} `.includes(` ${word} `);
      const several = kind.endsWith('y') ? `${kind.slice(0, -1)}ies` : `${kind}s`;
      return says(e, kind) || (!e.isGroup && says(e, several)) || (!!e.parent && says(e.parent, several));
    };
    // The outermost ones: what a group is, isn't asked of all in it again.
    const of = ({ kind, name }, isLoose) => {
      const asked = kind || (kinds.has(oneOfThem(name)) ? oneOfThem(name) : '');
      const all = elements.filter((e) => (asked ? has(e, asked, isLoose) : [calledSo(e), wordOf(e), headOf(e)].some((one) => one.toLowerCase() === name.toLowerCase())));
      const found = new Set(all);
      return all.filter((e) => { for (let g = e.parent; g; g = g.parent) if (found.has(g)) return false; return true; });
    };
    return { has, of };
  }

  // Today as in 2027-06-30, from its numbers: how a language writes a date can change with the browser.
  const isoToday = () => isoDay(new Date());
  const isoDay = (d) => [String(d.getFullYear()).padStart(4, '0'), ...[d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0'))].join('-');
  // What is wrong with a day, or nothing. The calendar is worked out here, as Date.parse takes 31 February for
  // 3 March, and Firefox even takes a day 0.
  const DAY = /^(\d{4})-(\d\d)-(\d\d)$/;
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function wrongDay(text) {
    const [y, m, d] = (DAY.exec(text) || []).slice(1).map(Number);
    if (!d || !MONTHS[m - 1]) return `“${text}” is no date, as in 2027-06-30`;
    const isLeap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
    const days = m === 2 ? (isLeap ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31;
    return d > days ? `“${text}” is no date, as ${MONTHS[m - 1]}${m === 2 ? ` ${text.slice(0, 4)}` : ''} has ${days} days` : '';
  }
  // The approvals in a text, each with the elements it is for. `why` says what is wrong with one, and then it
  // approves nothing.
  const SAYS_SOMETHING = /[\p{L}\p{N}]/u;
  function readApprovals({ src, elements }, { rules }) {
    return [...src.matchAll(/^[ \t]*(%%[ \t]*approved:[ \t]*(.*?))[ \t]*$/gim)].map((m) => {
      const start = m.index + m[0].indexOf('%%');
      const [, id = '', names = '', rest = ''] = /^(\S+)\s+for\s+((?:"[^"]*"|[^"])+?)\s+by\s+(.+)$/i.exec(m[2]) || [];
      const [, who = '', because = ''] = /^(.*?)(?:\s+because\s+(.+))?$/i.exec(rest) || [];
      const [, owner = '', until = ''] = /^(.*?)(?:(?:^|\s+)until\s+(.+))?$/i.exec(who) || [];   // all after the first "until", so that two dates are none
      const meant = (names.match(/"[^"]*"|[^,"]+/g) || []).map((n) => n.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean).map((n) => meantBy(n, elements));
      const why = !id ? 'write it as “ARCH-001 for A, B by Ann until 2027-06-30 because …”' : !rules.some((r) => r.id.toLowerCase() === id.toLowerCase()) ? `the ruleset has no rule “${id}”`
        : meant.find((one) => typeof one === 'string') || (!until ? 'it has no end date, as in “until 2027-06-30”' : wrongDay(until)) || (!SAYS_SOMETHING.test(owner) ? 'it doesn’t say by whom, as in “by Ann”' : !SAYS_SOMETHING.test(because) ? 'it has no reason, as in “because …”' : '');
      return { line: lineOf(src, start), start, id, owner: owner.trim(), until, because, why, key: why ? '' : caseKey(id, meant), isOver: !why && until < isoToday() };
    });
  }
  const caseKey = (id, elements) => JSON.stringify([id.toLowerCase(), [...new Set(elements.map(standsFor))].sort()]);

  // Checks a ruleset in a version of a diagram. Each result has a `state`: 'broken', 'approved' when all that
  // breaks it is, 'kept', 'idle' when there was nothing to look at, or 'unread'. `covered` is what was looked at,
  // and `cases` is what breaks it: { key, elements, text, links, lines, approval, over }, first those that aren't
  // approved. These have to be all there are, not only examples, or an approval would hide the others. When there
  // are too many to look at, `isAll` is false, and it is never 'kept' or 'approved'.
  function checkRuleset(ruleset, version, without = null) {
    const isLeft = (l) => !without || !without.has(l.id);
    const links = version.links.filter(isLeft);
    const drawn = new Map();
    const drawing = (noDotted) => {
      if (!drawn.has(noDotted)) {
        const elements = !noDotted && !(without && without.size) ? version.elements : architectureOf(version.parsed, version.src, noDotted, without);
        drawn.set(noDotted, { elements, kinds: kindsIn(ruleset, elements, links, version.src) });
      }
      return drawn.get(noDotted);
    };
    const approvals = readApprovals(version, ruleset);
    const used = new Set(), unsure = new Set();
    const results = ruleset.rules.map((rule) => {
      const result = { rule, state: 'unread', why: rule.why, covered: [], cases: [] };
      if (rule.why) return result;
      const counting = new Set(approvals.filter((a) => !a.why && !a.isOver).map((a) => a.key));
      try { Object.assign(result, casesOf(rule, drawing(rule.noDotted), links.filter((l) => !rule.noDotted || l.stroke !== 'dotted'), version.src, (all) => counting.has(caseKey(rule.id, all)))); }
      catch (err) { console.error(err); return { ...result, why: 'something went wrong in the check itself' }; }
      for (const one of result.cases) {
        one.key = caseKey(rule.id, one.elements);
        one.lines = one.at !== undefined ? [lineOf(version.src, one.at)] : [...new Set([...one.links.map((l) => l.line), ...(one.links.length ? [] : one.elements.map((e) => (e.start < 0 ? 0 : lineOf(version.src, e.start))))])].filter(Boolean).sort((a, b) => a - b);
        const own = approvals.filter((a) => a.key === one.key);
        for (const a of own) used.add(a);
        one.approval = own.find((a) => !a.isOver) || null;
        one.over = one.approval ? null : own[0] || null;
      }
      const open = openCases(result);
      result.cases = [...open, ...result.cases.filter((one) => one.approval)];
      if (result.isAll === false) unsure.add(rule.id.toLowerCase());
      result.state = open.length ? 'broken' : result.isAll === false ? 'unread' : result.cases.length ? 'approved' : result.covered.length ? 'kept' : 'idle';
      if (result.state === 'unread') result.why = `${result.cases.length} ways round were found, and all are approved, but there are more than can be looked at`;
      else if (result.state !== 'broken') Object.assign(result, doubtOn(rule, counting));
      return result;
    });
    const guessed = asThough || !SAYS_INFERRED.test(version.src) ? [] : guessedLines(version, without);
    weighGuesses(results, guessed, () => checkRuleset(ruleset, { ...version, ...versionOf(version.src, version.parsed) }, without).results, (result) => {
      const open = openCases(result);
      return { is: result.state, isLoose: ['fails', 'catches'].includes(result.rule.form), texts: open.map((c) => c.text), links: open.flatMap((c) => c.links), add: (i, more) => { open[i].text = `${open[i].text.replace(/[.\s]+$/, '')}${more}.`; }, at: (i) => open[i].links };
    });
    function doubtOn(rule, counting) {
      const { elements } = drawing(rule.noDotted);
      const why = hangsOn(version.elements, () => {
        const { cases } = casesOf(rule, { elements, kinds: kindsIn(ruleset, elements, links, version.src) }, links.filter((l) => !rule.noDotted || l.stroke !== 'dotted'), version.src, (all) => counting.has(caseKey(rule.id, all)));
        return cases.filter((c) => !counting.has(caseKey(rule.id, c.elements))).map((c) => c.text);
      });
      return why ? { state: 'unread', isDoubted: true, why } : null;
    }
    // Those that are of no kind the ruleset speaks of. Its rules for kinds don't look at them.
    const { elements, kinds } = drawing(false);
    const spoken = [...new Set([...ruleset.kinds.keys(), ...ruleset.rules.flatMap((r) => (r.terms || []).map((t) => t.kind)).filter(Boolean)])];
    const isPlain = (kind) => ['substitute', 'element', 'group', 'store', 'queue', 'consumer', 'publisher'].includes(SAME_KIND[kind] || kind);
    const untyped = spoken.every(isPlain) ? [] : elements.filter((e) => {
      if (e.children.length || isStore(e) || isQueue(e) || DECISIONS.has(e.shape)) return false;
      for (let g = e; g; g = g.parent) if (spoken.some((kind) => kinds.has(g, kind, true))) return false;
      return true;
    });
    const notes = [...approvals.filter((a) => a.why).map((a) => `The approval on line ${a.line} isn’t used: ${a.why}${a.why.endsWith('?') ? '' : '.'}`), ...approvals.filter((a) => !a.why && !used.has(a) && !unsure.has(a.id.toLowerCase())).map((a) => `Line ${a.line} approves something that doesn’t break ${a.id} any more.`)];
    return { ruleset, results, untyped, notes, approvals: approvals.filter((a) => used.has(a) && !a.isOver) };
  }

  // The links by which `starts` come into each of the targets from outside it, however long the way: one for each
  // element or group that such a link leads to, as { to, words, links }. An approval names the one it leads to, so
  // each of them has to be told. What is `closed` can't be gone through. Targets aren't in one another. Starts that
  // are in a target themselves come into the rest of it.
  function doorsTo(starts, targets, closed = new Set()) {
    const targetOf = new Map();
    for (const t of targets) for (const m of allIn(t)) if (!closed.has(m) && !starts.has(m)) targetOf.set(m, t);
    const entered = new Map();   // what a link leads to: the targets that it comes into there
    const enteredBy = (to) => {
      if (!entered.has(to)) entered.set(to, closed.has(to) ? [] : targetOf.has(to) ? [targetOf.get(to)] : [...new Set([...allIn(to)].map((m) => targetOf.get(m)).filter(Boolean))]);
      return entered.get(to);
    };
    const search = (own) => {
      const came = routesFrom(starts, { closed: own ? new Set([...closed, ...allIn(own)]) : closed });
      const doors = new Map();
      const done = new Set();
      const isOutside = (x, t) => starts.has(x) || (targetOf.get(x) !== t && !isIn(t, x));
      for (const first of came.keys()) for (const { at, on } of leaving(first, 'out', done)) for (const t of enteredBy(on.to)) {
        if (own && t !== own) continue;
        const x = isOutside(first, t) ? first : [...came.keys()].find((one) => isIn(one, at) && isOutside(one, t));
        if (!x) continue;
        if (!doors.has(t)) doors.set(t, new Map());
        if (!doors.get(t).has(on.to)) doors.get(t).set(on.to, { x, at, on, came });
      }
      return doors;
    };
    const doors = search(null);
    // With several, some can be reached only by going through the target itself. These are no way into it.
    for (const [t, all] of doors) if (all.size > 1) doors.set(t, search(t).get(t));
    return [...doors].flatMap(([t, all]) => [...all].map(([to, { x, at, on, came }]) => {
      const { words, links } = routeTo(x, came);
      const inner = [];
      if (!targetOf.has(to)) for (let n = t; n !== to; n = n.parent) inner.unshift(` (contains ${calledSo(n)})`);
      return { to, words: `${words}${at === x ? '' : ` (in ${calledSo(at)})`} → ${calledSo(to)}${inner.join('')}`, links: [...links, on.link] };
    }));
  }

  // What breaks one rule, and what was looked at for it. `isApproved` tells whether a case for some elements is.
  function casesOf({ form, terms, test, noDotted, within, outage }, { elements, kinds }, links, src, isApproved) {
    const [first, second, third] = terms;
    const nothing = (term) => ({ covered: [], cases: [], why: term.kind ? `nothing here is of the kind “${term.kind}”` : `there is no “${term.name}” in the diagram` });
    const name = namesIn(elements);
    const namesOf = (list) => list.map(name);
    const cases = [];
    const add = (of, text, by = [], more = {}) => cases.push({ elements: of, text, links: by, ...more });
    const isCall = (l) => l.way !== 'open' && !REPLIES.test(l.says);
    const lines = new Map(links.map((l) => [l.id, l.line]));   // there can be very many cases
    const placed = (by) => by.map((l) => ({ ...l, line: lines.get(l.id) || lineOf(src, l.start) }));
    if (form === 'round') {
      const linked = elements.filter((e) => !e.children.length && isLinked(e));
      const { rounds, isAll } = roundsIn(elements, ({ way }) => isApproved(way));
      for (const { words, links: by, way } of rounds) { const own = placed(by); add(way, `${words} goes round (${linesOf(own)}).`, own); }
      return { covered: namesOf(linked), cases, isAll, why: linked.length ? '' : 'there are no links in the diagram' };
    }
    if (form === 'fails') {
      const [whats, others, targets] = (third ? [first, second, third] : [first, null, second]).map((term) => term && kinds.of(term, true));
      if (!whats.length) return nothing(first);
      if (others && !others.length) return nothing(second);
      if (!targets.length) return nothing(third || second);
      const covered = [], between = `there is no arrow between ${first.said}${others ? ` and ${second.said}` : ''}`;
      for (const what of whats) for (const other of others || [null]) {
        if (other && (isIn(what, other) || isIn(other, what))) continue;
        const found = fallsOn(elements, src, what, other, targets);
        if (!found) continue;
        covered.push(other ? `${name(what)} – ${name(other)}` : name(what));
        for (const { target, words, links: by } of found) { const own = placed(by); add([what, ...(other ? [other] : []), target], `${words} (${linesOf(own)}).`, own); }
      }
      return { covered, cases, why: covered.length ? '' : between };
    }
    if (form === 'links') {
      const groups = elements.filter((e) => kinds.has(e, first.kind, true));
      const isOne = new Set(groups);
      const sideOf = (e) => { for (let g = e; g; g = g.parent) if (isOne.has(g)) return g; return null; };
      for (const l of links) {
        const [a, b] = [sideOf(l.from), sideOf(l.to)];
        if (a && b && a !== b && !isIn(a, b) && !isIn(b, a)) add([l.from, l.to], `${linkWords(l)} leads from ${name(a)} to ${name(b)} (line ${l.line}).`, [l]);
      }
      return { covered: groups.length > 1 ? namesOf(groups) : [], cases, why: groups.length > 1 ? '' : groups.length ? `only ${name(groups[0])} is of the kind “${first.kind}”` : nothing(first).why };
    }
    const subjects = kinds.of(first, true);
    if (!subjects.length) return nothing(first);
    if (form === 'catches') {
      // What the rule says counts before what the diagram does, so nobody gets around it by another goal.
      const rows = queuesIn(versionFrom(elements, src)).filter(({ queue, taker, takers }) => subjects.some((e) => [queue, ...(taker ? [taker] : takers)].some((one) => isIn(one, e))));
      const covered = [];
      for (const { queue, taker, takers, values } of rows) {
        const who = [queue, ...(taker ? [taker] : [])], title = who.map(name).join(' → ');
        const texts = textsIn(values), at = (...keys) => { const key = keys.find((k) => values[k]); return key ? { at: values[key].at } : {}; };
        if (within) { delete texts.recovery; texts['catch-up'] = within; }
        if (outage) texts.outage = outage;
        const got = workOut(texts), quoted = (keys) => inWords(keys.map((key) => `“${key}”`), 6);
        covered.push(title);
        for (const { key, text, why } of got.unclear) add(who, `${title} says “${key}: ${text}”, which isn’t clear: ${why}.`, [], { ...at(key), isUnclear: true });
        if (got.missing.length) add(who, `${title} doesn’t say its ${quoted(got.missing)}, so it can’t be worked out.`, [], { isUnclear: true });
        if (got.isSlow) add(who, `${title} never catches up: ${slowWords(got)}`, [], at('capacity', 'incoming'));
        else if (got.lost) add(who, `${title} loses messages: ${lostWords(got)}`, [], at('retention'));
        for (const one of got.goals) if (!one.isMet) add(who, `${title} doesn’t catch up in time: ${missedWords(one, got)}`, [], at('capacity', one.key));
        if (!got.goals.length && !got.isSlow && !got.missing.length && !got.unclear.length) add(who, `${title} doesn’t say how fast it has to catch up, as in “catch-up: 5 min”.`, [], { isUnclear: true });
      }
      return { covered, cases, why: covered.length ? '' : `nobody takes messages from ${first.said}` };
    }
    const covered = namesOf(subjects);
    if (form === 'declare') {
      const word = second.name;
      for (const e of subjects) {
        const value = e.props.get(word);
        if (test) {
          // One that says nothing, or nothing that is clear, breaks a rule, but doesn't say the opposite either.
          const says = `${name(e)} says “${word}: ${value}”`;
          const [a, b] = [numberIn(value || ''), numberIn(test.value)];
          const isAlike = a && b && (!a.unit || !b.unit || a.unit === b.unit);
          const at = e.propAt.get(word);
          const same = (one) => one.toLowerCase().replace(/\s+/g, ' ').trim();
          if (value === undefined) add([e], `${name(e)} doesn’t say its “${second.said}”.`, [], { isUnclear: true });
          else if (test.op === 'is') { if (!(isAlike ? a.n === b.n : same(value) === same(test.value))) add([e], `${says}, and not “${test.value}”.`, [], { at }); }
          else if (!isAlike) add([e], `${says}, which can’t be compared with “${test.value}”.`, [], { at, isUnclear: true });
          else if (!{ below: a.n < b.n, above: a.n > b.n, 'at least': a.n >= b.n, 'at most': a.n <= b.n }[test.op]) add([e], `${says}, which isn’t ${test.op} ${test.value}.`, [], { at });
          continue;
        }
        if (value === undefined ? !e.tags.has(word) : /^(?:false|no|none|0|null|)$/i.test(value)) add([e], value === undefined ? `${name(e)} doesn’t declare “${second.said}”.` : `${name(e)} says “${word}: ${value}”.`);
      }
      return { covered, cases };
    }
    const touches = (a, b) => isIn(a, b) || isIn(b, a);
    if (form === 'users') {
      for (const e of subjects) {
        const by = links.filter((l) => isCall(l) && (isIn(l.to, e) || (isIn(l.from, e) && (isStore(e) || l.way === 'both'))) && !(isIn(l.to, e) && isIn(l.from, e)));
        // A relay belongs to one of its users: it only reads the store, and hands on to a queue. That it only
        // reads has to be drawn, by an arrow from the store, or be in its name. Else it can be a service.
        const isCarrier = (one) => {
          const own = links.filter((l) => isCall(l) && (l.from === one || l.to === one));
          const isRead = own.filter((l) => isStore(l.to)).length === 0 || /\b(?:relay|cdc|change data capture|debezium|connector)\b/.test(plainWords(one));
          return isRead && own.some((l) => l.from === one && isQueue(l.to)) && own.every((l) => (l.from === one ? isQueue(l.to) || isStore(l.to) : isStore(l.from)));
        };
        const users = [...new Set(by.map((l) => (isIn(l.to, e) ? l.from : l.to)))].filter((one) => !isStore(one) && !isQueue(one) && !isCarrier(one));
        if (users.length > 1) { const own = by.filter((l) => users.includes(l.from) || users.includes(l.to)); add([e, ...users], `${inWords(namesOf(users))} use ${name(e)} (${linesOf(own)}).`, own); }
      }
      return { covered, cases };
    }
    const targets = kinds.of(second, form !== 'through');
    if (form === 'use') {
      if (!targets.length) return nothing(second);
      for (const e of subjects) for (const t of targets) {
        if (touches(e, t)) continue;
        const by = links.filter((l) => isCall(l) && ((touches(l.from, e) && touches(l.to, t)) || ((l.way === 'both' || isStore(t)) && touches(l.to, e) && touches(l.from, t))));
        if (by.length) add([e, t], `${name(e)} uses ${name(t)} directly (${linesOf(by)}).`, by);
      }
      return { covered, cases };
    }
    // The other two, for one subject after the other. A target that is in a subject is its own.
    const union = (list) => new Set(list.flatMap((e) => [...allIn(e)]));
    const goal = third ? kinds.of(third, true) : [];
    if (form === 'apart' ? !targets.length : third && !goal.length) return nothing(form === 'apart' ? second : third);
    const all = union(targets), others = union(subjects), goals = union(goal);
    const looked = subjects.filter((e) => !all.has(e));
    const still = new Set();   // those that nothing leads on from, so that there was nothing to look at
    const around = ` goes around ${second.said}`;
    const missing = form === 'through' && !targets.length ? ` There is no ${second.kind || `“${second.name}”`} in the diagram.` : '';
    const breaks = (e, to, words, by) => { const own = placed(by); add([e, to], `${words} (${linesOf(own)}).${missing}`, own); };
    for (const e of looked) {
      const inside = allIn(e);
      const notIn = (list) => list.filter((t) => !isIn(t, e));
      if (form === 'apart') {
        const own = notIn(targets);
        if (!own.length) still.add(e);
        for (const { to, words, links: by } of doorsTo(inside, own)) breaks(e, to, `${words} leads there`, by);
        continue;
      }
      // From one external element to another, nothing comes in yet.
      const from = new Set([...inside].filter((one) => !all.has(one)));
      const through = new Set([...all, ...[...others].filter((one) => !inside.has(one) && !goals.has(one))]);
      if (third) {
        const own = notIn(goal);
        const doors = doorsTo(from, own, through);
        const open = doors.length ? null : routesFrom(from);
        if (open && ![...union(own)].some((one) => open.has(one))) still.add(e);
        for (const { to, words, links: by } of doors) breaks(e, to, words + around, by);
        continue;
      }
      // One for each element that a link of its own leads to. The rules in a diagram have the ways that show more.
      const judged = { kind: form, names: ['', second.said], state: '', why: '', routes: [] };
      judge(judged, elements, [from, through], src);
      if (judged.why) throw new Error(judged.why);
      if (judged.state === 'idle') still.add(e);
      const done = new Set();
      const own = [...from].flatMap((x) => leaving(x, 'out', done).map((one) => ({ ...one, x }))).filter(({ on }) => !from.has(on.to) && !through.has(on.to));
      const told = new Set();
      for (const { words, links: by } of judged.routes) { const { on } = own.find((one) => one.on.id === by[0].id); told.add(on.to); breaks(e, on.to, words, by); }
      for (const { x, at, on } of own) if (!told.has(on.to)) { told.add(on.to); breaks(e, on.to, `${calledSo(x)}${at === x ? '' : ` (in ${calledSo(at)})`} → ${calledSo(on.to)}${around}`, [on.link]); }
    }
    const lookedAt = looked.filter((e) => !still.has(e));
    return { covered: namesOf(lookedAt), cases, why: lookedAt.length ? '' : looked.length ? `nothing leads from ${first.said}${third ? ` to ${third.said}` : ''}` : `all that it is about are ${second.said} themselves` };
  }

  const openCases = (result) => result.cases.filter((one) => !one.approval);
  // What some cases say, where only a few of many have room.
  const textsOf = (cases, most = 8, textOf = (c) => c.text) => `${cases.slice(0, most).map(textOf).join(' ')}${cases.length > most ? ` There ${cases.length === most + 1 ? 'is one more' : `are ${cases.length - most} more`}.` : ''}`;
  function standardsIn(version, without = null) { return given.ruleset && !given.ruleset.problem ? checkRuleset(given.ruleset, version, without) : null; }

  // What a broken variant says that it breaks, for a design that shows what its rules are for:
  //   %% breaks: ORD-001, ORD-007 because the event is sent without the order being saved
  // It changes nothing about the rules. The command line proves it, for what `--broken` names.
  function readBreaks(src) {
    return [...src.matchAll(/^[ \t]*(%%[ \t]*breaks:[ \t]*(.*?))[ \t]*$/gim)].map((m) => {
      const start = m.index + m[0].indexOf('%%');
      const [, names, because = ''] = /^(.*?)(?:\s+because\s+(.+))?$/i.exec(m[2]);
      const ids = names.split(',').map((one) => one.trim()).filter(Boolean);
      return { line: lineOf(src, start), start, ids, because, why: ids.length ? '' : 'write it as “ORD-001, ORD-007 because …”' };
    });
  }

  /* ---------- Decisions ---------- */
  // Architecture Decision Records are Markdown files in a folder. They are only read here, and a copy stays in this
  // browser. A diagram says what a decision is about, in a comment. It is a comment, and no property of the
  // element, so that it is still there when the element is gone:
  //   %% decision: ADR-014 for Broker, Orders to Broker
  // Prose can't be judged. An assumption can, when it is written as a check, as in a ruleset. All others are only
  // shown, to be read again when something changes, and nothing is claimed about them.

  // ADR-014, adr-0014 and 14 are the same one.
  const decisionKey = (id) => { const m = /^(?:adr)?[\s_#-]*0*(\d+)$/i.exec(id.trim()); return m ? `#${m[1]}` : id.trim().toLowerCase(); };
  const isPassed = (date) => !wrongDay(date) && date <= isoToday();
  // Markdown as plain words. The items of a list are set apart by semicolons.
  const plainLine = (text) => text.replace(/<!-{2}[^]*?-{2}>/g, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<(https?:[^>\s]+)>/g, '$1').replace(/(\*\*|__|`)/g, '').replace(/(^|[^\w\\])[*_]([^*_\\]+)[*_](?=\W|$)/g, '$1$2').replace(/\\([\\`*_{}[\]()#+.!|<>~=-])/g, '$1').replace(/\s+/g, ' ').trim();
  function plainMarkdown(text, most = 420) {
    let all = '', isListed = false;
    for (const line of text.replace(/<!-{2}[^]*?-{2}>/g, '').replace(/```[^]*?```/g, ' ').split('\n').map((one) => one.trim()).filter(Boolean)) {
      const [mark = ''] = /^(?:[-*+]|\d+[.)])\s+/.exec(line) || [];
      all += `${!all ? '' : mark && isListed && !/[.:;,!?]$/.test(all) ? '; ' : ' '}${line.slice(mark.length).replace(/^>\s*/, '')}`;
      isListed = isListed || !!mark;
    }
    all = plainLine(all);
    return all.length > most ? `${all.slice(0, most).replace(/\s+\S*$/, '')} …` : all;
  }
  // A decision from the text of its file, or null when it is another kind of file. The usual ways to write one are
  // understood: MADR, with its status at the top between ---, and the one of Michael Nygard, with a heading for it.
  // A status may be left out.
  function readDecision(text, file) {
    const base = file.replace(/^.*[\\/]/, '').replace(/\.\w+$/, '');
    const body = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const [whole = '', head = ''] = /^\s*---\n([^]*?)\n---[ \t]*(?:\n|$)/.exec(body) || [];
    let own = new Map(), problem = '';
    if (head.trim()) {
      try { const read = readYaml(head); if (read instanceof Map) own = read; }
      catch (err) { problem = `line ${err.line + body.slice(0, body.indexOf(head)).split('\n').length - 1} of ${file} can’t be read: ${err.message}`; }
    }
    const texts = (v) => (Array.isArray(v) ? v : v === undefined ? [] : [v]).map((one) => (one instanceof Map ? [...one].map(([key, { value }]) => `${key}: ${texts(value).join(', ')}`).join('; ') : String(one).replace(/\s+/g, ' ').trim())).filter(Boolean);
    const at = (...keys) => { for (const [key, { value }] of own) if (keys.includes(key.toLowerCase())) return texts(value); return []; };
    // What is under each heading, up to the next one.
    const under = new Map();
    let title = '', heading = '', isCode = false;
    for (const line of body.slice(whole.length).split('\n')) {
      if (/^\s*(?:```|~~~)/.test(line)) isCode = !isCode;
      const m = !isCode && /^(#{1,4})\s+(.+?)\s*#*$/.exec(line);
      if (m && m[1] === '#' && !title) { title = plainLine(m[2]); continue; }
      if (m) { heading = plainLine(m[2]).toLowerCase(); if (!under.has(heading)) under.set(heading, ''); } else under.set(heading, `${under.get(heading) || ''}${line}\n`);
    }
    if (!title) title = plainLine(at('title')[0] || '');
    title = title.replace(/^architecture decision record:\s*/i, '');
    // A template is no decision.
    if (/^[[{<]/.test(title) || /^(?:0+[-_ ])?(?:[a-z]+[-_ ])?template$/i.test(base)) return null;
    const part = (...names) => { for (const name of names) if ((under.get(name) || '').trim()) return plainMarkdown(under.get(name)); return ''; };
    // A number at the start of the name, but not the year of a date.
    const number = /^(?:adr[-_ ]?)?(?!\d{4}-?\d\d-?\d\d(?!\d))(\d+)/i.exec(base);
    const [, titled = '', rest = ''] = /^((?:adr[-_ #]*)?\d+)\s*[.:–—-]\s*(.+)$/i.exec(title) || [];
    // Also from what is at the top when that can't be read as a whole.
    const said = at('status')[0] || part('status') || (/^[ \t]*(?:[-*][ \t]+)?\**status\**[ \t]*:\**[ \t]*(\S.*)$/im.exec(own.size ? body.slice(whole.length) : body) || ['', ''])[1];
    const isRecord = ['decision', 'decision outcome', 'considered options', 'context and problem statement'].some((name) => under.has(name));
    if (!at('id').length && !said && !(isRecord && (number || titled))) return null;
    const [, numbered = ''] = /(?:^|[^a-z])adr[-_ ]?(\d+)$/i.exec(at('id')[0] || '') || [];
    // It is written into diagrams, where %%{ … }%% would be a directive.
    const id = (numbered ? `ADR-${numbered}` : (at('id')[0] || '').replace(/[\s{}%]+/g, '-')) || (/^adr/i.test(titled) ? titled.replace(/^adr[-_ #]*/i, 'ADR-') : number ? `ADR-${number[1]}` : titled ? `ADR-${titled}` : base);
    // One that supersedes another isn’t superseded itself.
    const status = /super[sc]eded/i.test(said) ? 'superseded' : /deprecat/i.test(said) ? 'deprecated' : /reject/i.test(said) ? 'rejected' : /propos|draft|pending|\b(?:un|not )/i.test(said) ? 'proposed' : /\b(?:accept|approv|adopt|decided|implement)/i.test(said) ? 'accepted' : '';
    const [, by = ''] = /super[sc]eded\s+by:?\s+(.+)$/i.exec(plainLine(said)) || [];
    // The file of the one that came after it, when there is a link to it.
    const [, next = ''] = /super[sc]eded\s+by[^\n]*?\]\((?:[^)\s]*\/)?([^)\s/#]+)/i.exec(at('status')[0] || under.get('status') || body) || [];
    const listed = (under.get('assumptions') || '').split('\n').filter((line) => /^\s*(?:[-*+]|\d+[.)])\s/.test(line)).map((line) => plainMarkdown(line, 1000));   // each is one item
    const assumes = [...at('assumes', 'assumptions'), ...(listed.length ? listed : [part('assumptions')].filter(Boolean))].map((one) => {
      const check = /^not so:/i.test(one) ? null : readCheck(one);
      return { text: one, check: check && !['round', 'links'].includes(check.form) ? check : null };
    });
    const options = ['considered options', 'alternatives', 'options', 'alternatives considered'].map((name) => (under.get(name) || '').split('\n').filter((line) => /^(?:[-*+]|\d+[.)])\s/.test(line))).find((list) => list.length) || [];
    return {
      options: at('alternatives').length ? at('alternatives') : options.map((line) => plainMarkdown(line, 160)), requirements: at('requirements', 'requirement', 'satisfies'),
      file, id, key: decisionKey(id), title: rest || title || base, status, said: plainMarkdown(said), by, next, problem, assumes, hasComparison: body.split('\n').some((line) => TABLE_HEAD.test(line)),
      rationale: at('rationale')[0] || part('rationale', 'decision outcome', 'decision'), alternatives: at('alternatives').join('; ') || part('considered options', 'alternatives', 'options', 'alternatives considered'),
      consequences: at('consequences').join('; ') || part('consequences', 'positive consequences'), revisit: at('revisit', 'revisit when', 'revisit-when').join('; ') || part('revisit when', 'revisit')
    };
  }
  // The requirements in a Markdown text. They are the rows of a table that has a column for their number, one for their
  // words and one for the decisions they led to, in any order and with others beside them:
  //   | No. | Requirement | Rule | Decision |
  // Each is { file, line, id, text, rules, decisions }, with the keys of its decisions. Other tables are left alone.
  const REQUIREMENT_COLUMNS = { id: /^(?:no|nr|id|number|#|req(?:uirement)?\.?[ -]?(?:id|no|number))\.?$/i, text: /^(?:requirements?|description|statement)$/i, rules: /^(?:rules?|checks?)$/i, decisions: /^(?:(?:architecture )?decisions?|adrs?)$/i };
  function readRequirements(text, file) {
    const all = [], lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
    const cellsOf = (line) => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((cell) => plainLine(cell.replace(/\\\|/g, '|')).trim());
    const wordsIn = (cell) => (cell || '').split(/[,;]|\s+and\s+/).map((word) => word.trim()).filter((word) => SAYS_SOMETHING.test(word));
    let isCode = false;
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*(?:```|~~~)/.test(lines[i])) isCode = !isCode;
      if (isCode || !lines[i].includes('|') || !/^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?\s*$/.test(lines[i + 1] || '')) continue;
      const head = cellsOf(lines[i]), at = Object.fromEntries(Object.entries(REQUIREMENT_COLUMNS).map(([key, is]) => [key, head.findIndex((cell) => is.test(cell))]));
      for (i += 2; i < lines.length && lines[i].includes('|'); i++) {
        if (at.id < 0 || at.text < 0 || at.decisions < 0) continue;
        const cells = cellsOf(lines[i]), id = cells[at.id], says = cells[at.text];
        if (id && says) all.push({ file, line: i + 1, id, text: says, rules: wordsIn(at.rules < 0 ? '' : cells[at.rules]), decisions: wordsIn(cells[at.decisions]).map((word) => decisionKey((/adr[-_ #]*\d+/i.exec(word) || [word])[0])) });
      }
      i--;
    }
    return all;
  }

  // The comments, each with what it is about: elements, and links as in "Orders to Broker". None is all of it.
  function readDecisionLinks({ src, elements, links }) {
    return [...src.matchAll(/^[ \t]*(%%[ \t]*decision:[ \t]*(.*?))[ \t]*$/gim)].map((m) => {
      const start = m.index + m[0].indexOf('%%');
      const [, id = '', names = ''] = /^((?:adr\s+)?\S+?):?(?:\s+for\s+(.+))?$/i.exec(m[2]) || [];
      const bare = (text) => text.trim().replace(/^"(.*)"$/, '$1');
      const targets = (names.match(/(?:"[^"]*"|[^,"])+/g) || []).map((part) => part.trim()).filter(Boolean).map((part) => {
        const element = meantBy(bare(part), elements);
        if (typeof element !== 'string') return { said: wordOf(element), element };
        const [, from, to] = /^("[^"]*"|.+?)\s+to\s+("[^"]*"|.+)$/i.exec(part) || [];
        if (!from) return { said: bare(part), why: element };
        const [a, b] = [from, to].map((one) => meantBy(bare(one), elements));
        const missing = [a, b].find((one) => typeof one === 'string');
        if (missing) return { said: `${bare(from)} to ${bare(to)}`, why: missing };
        const between = links.filter((l) => (l.from === a && l.to === b) || (l.way !== 'on' && l.from === b && l.to === a));
        return { said: `${wordOf(a)} to ${wordOf(b)}`, ends: [a, b], links: between, why: between.length ? '' : `no arrow leads from ${wordOf(a)} to ${wordOf(b)}` };
      });
      return { line: lineOf(src, start), start, id, key: decisionKey(id), targets, why: id && (names || !/\s/.test(m[2])) ? '' : 'write it as “ADR-014 for Broker”' };
    });
  }
  // The same results as from `checkRuleset`, for a sequence. It shows one scenario, so it says less than a flowchart:
  //   - a message sent straight to somebody it must not go to, or past the one it has to go through, breaks a check
  //   - a way over several messages can't be told for sure, even in their order: who passes something on may do it for
  //     another reason. So that is unclear, and never broken
  //   - what isn't in it, such as a participant or a property, says nothing, and neither does what a failure would do
  // Dotted messages are answers, and aren't followed.
  function checkSequence({ kinds, rules }, version) {
    const { elements, src } = version, messages = [...version.links, ...version.sends].sort((a, b) => a.start - b.start), name = namesIn(elements), known = kindsIn({ kinds }, elements, messages, src);
    const goesTo = (m, from, to) => (from.includes(m.from) && to.includes(m.to)) || (m.way === 'both' && from.includes(m.to) && to.includes(m.from));
    // Who can have heard of something that `starts` said, with the message by which: only later ones pass it on.
    const heard = (starts, closed = []) => {
      const by = new Map(starts.map((e) => [e, null]));
      for (const m of messages) for (const [a, b] of m.way === 'both' ? [[m.from, m.to], [m.to, m.from]] : [[m.from, m.to]]) if (by.has(a) && !closed.includes(a) && !by.has(b)) by.set(b, m);
      return by;
    };
    const wayTo = (by, e) => { const all = []; for (let at = e, m; (m = by.get(at)); at = m.to === at ? m.from : m.to) all.unshift(m); return all; };
    return {
      results: rules.map((rule) => {
        const result = { rule, state: 'unread', why: rule.why, covered: [], cases: [] };
        if (rule.why) return result;
        const { form, terms } = rule, [first, second, third] = terms;
        const idle = (why) => ({ ...result, state: 'idle', why });
        const told = (cases, covered) => ({ ...result, why: '', state: cases.length ? 'broken' : 'kept', covered: covered.map(name), cases: cases.map((c) => ({ ...c, lines: c.at === undefined ? c.links.map((m) => m.line) : [lineOf(src, c.at)] })) });
        const says = (m) => `${name(m.from)} ${POINTERS[m.way]} ${name(m.to)}${m.says ? ` “${m.says}”` : ''}`;
        if (form === 'fails') return idle('what a failure reaches, one scenario doesn’t tell');
        if (form === 'catches') return idle('how fast a queue catches up, a sequence doesn’t tell');
        const [a, b, c] = [known.of(first, true), form === 'declare' || !second ? [] : known.of(second, form !== 'through'), third ? known.of(third, true) : []];
        const missing = (term) => idle(term.kind ? `nobody of the kind “${term.kind}” takes part in it` : `“${term.name}” doesn’t take part in it`);
        if (!a.length) return missing(first);
        if (form === 'declare') {
          const own = a.filter((e) => e.props.has(second.name) || e.tags.has(second.name));
          if (!own.length) return idle(`nobody here says “${second.said}”`);
          const { cases } = casesOf({ ...rule, noDotted: false }, { elements, kinds: { ...known, of: () => own } }, messages, src, () => false);
          return told(cases.map((one) => ({ ...one, at: one.at === undefined && one.elements[0].propAt.has(second.name) ? one.elements[0].propAt.get(second.name) : one.at })), own);
        }
        if (form === 'users') {
          // Two who send to the same store. One that only hands on what is in it belongs to one of them.
          const cases = a.flatMap((store) => {
            const by = messages.filter((m) => m.to === store && !isStore(m.from) && !isQueue(m.from) && !/\b(?:relay|cdc|change data capture|debezium|connector)\b/.test(plainWords(m.from))), users = [...new Set(by.map((m) => m.from))];
            return users.length > 1 ? [{ elements: [store, ...users], text: `${inWords(users.map(name))} use ${name(store)} (${linesOf(by)}).`, links: by }] : [];
          });
          return cases.length ? told(cases, a) : idle('others who use it may not take part');
        }
        if (form === 'through' && !third) {
          const out = messages.filter((m) => a.includes(m.from) && !a.includes(m.to)), past = out.filter((m) => !b.includes(m.to));
          return !out.length ? idle(`${inWords(a.map(name))} sends nothing in it`) : told(past.map((m) => ({ elements: [m.from, m.to], text: `${says(m)} goes past ${second.said} (line ${m.line}).`, links: [m] })), a);
        }
        const goal = form === 'through' ? c : b, goalTerm = form === 'through' ? third : second;
        if (!goal.length) return missing(goalTerm);
        const direct = messages.filter((m) => goesTo(m, a, goal));
        if (direct.length) return told(direct.map((m) => ({ elements: [m.from, m.to], text: `${says(m)}${form === 'through' ? ` goes past ${second.said}` : ' leads there'} (line ${m.line}).`, links: [m] })), a);
        if (form === 'use') return told([], a);
        const by = heard(a, form === 'through' ? b : []), reached = goal.filter((e) => !a.includes(e) && by.has(e));
        if (reached.length) return told(reached.map((e) => { const way = wayTo(by, e); return { elements: [a.find((one) => way[0].from === one || way[0].to === one) || a[0], e], text: `Going by the order of the messages, something could get from ${name(way[0].from)} to ${name(e)}${form === 'through' ? ` past ${second.said}` : ''} (${linesOf(way)}). Whether these belong together, a sequence doesn’t tell.`, links: way, isUnclear: true }; }), a);
        if (form === 'through') { const all = heard(a); if (!goal.some((e) => all.has(e))) return idle(`nothing gets from ${first.said} to ${third.said} in it`); }
        return told([], a);
      })
    };
  }

  // How each decision of a diagram stands. `also` has keys of decisions to look at that it doesn't name itself. The
  // states, the worst first: 'reconsider' when an assumption doesn't hold or its date has come, 'outdated', 'reread'
  // when something it is about is gone, 'unknown', 'proposed', 'said' when nothing in it can be checked, and 'holds'.
  const DECISION_STATES = ['reconsider', 'outdated', 'reread', 'unknown', 'proposed', 'said', 'holds'];
  function decisionsIn(version, without = null, also = []) {
    const linked = readDecisionLinks(version.isSequence ? { ...version, links: [...version.links, ...version.sends] } : version);
    const keys = [...new Set([...linked.filter((l) => !l.why).map((l) => l.key), ...also])];
    const known = keys.map((key) => given.decisions.get(key)).filter(Boolean);
    // All assumptions that are checks, at once, as if they were a ruleset.
    const rules = known.flatMap((adr) => adr.assumes.map((one, i) => ({ id: `${adr.key} ${i}`, severity: 'error', check: one.text, why: one.check ? '' : 'prose', ...(one.check || {}) })));
    const checked = rules.length ? (version.isSequence ? checkSequence : checkRuleset)({ kinds: (given.ruleset && given.ruleset.kinds) || new Map(), rules }, version, without) : { results: [] };
    const results = new Map(checked.results.map((r) => [r.rule.id, r]));
    const all = keys.map((key) => {
      const adr = given.decisions.get(key) || null;
      const own = linked.filter((l) => l.key === key && !l.why);
      const targets = own.flatMap((l) => l.targets.map((t) => ({ ...t, line: l.line })));
      const says = [];
      const say = (state, text, lines = [], short = text) => says.push({ state, text, lines, short });
      const assumptions = !adr ? [] : adr.assumes.map((one, i) => {
        const r = results.get(`${adr.key} ${i}`);
        if (!one.check) return { ...one, state: 'prose', cases: [] };
        const [clear, unclear] = [r.cases.filter((c) => !c.isUnclear), r.cases.filter((c) => c.isUnclear)];
        // What a diagram doesn't show says nothing about the system, so that is no doubt either.
        const state = clear.length ? 'broken' : unclear.length || r.state === 'unread' ? 'unknown' : r.state === 'idle' ? 'absent' : 'holds';
        return { ...one, state, cases: clear.length ? clear : unclear, why: unclear.length ? textsOf(unclear) : r.why ? `${r.why[0].toUpperCase()}${r.why.slice(1)}.` : '' };
      });
      for (const a of assumptions) {
        if (a.state === 'broken') say('reconsider', `It assumes “${a.text}”. ${textsOf(a.cases, 8, (c) => `${c.text}${c.at !== undefined ? ` That is on line ${c.lines[0]}.` : ''}`)}`, a.cases.flatMap((c) => c.lines), a.cases[0].text);
        else if (a.state === 'unknown') say('unknown', `Whether “${a.text}” holds can’t be told. ${a.why}`, a.cases.flatMap((c) => c.lines), a.why);
      }
      if (adr && isPassed(adr.revisit)) say('reconsider', `The day to look at it again, ${adr.revisit}, has come.`);
      else if (adr && DAY.test(adr.revisit) && wrongDay(adr.revisit)) say('unknown', `When to look at it again can’t be told: ${wrongDay(adr.revisit)}.`);
      if (adr && ['superseded', 'deprecated', 'rejected'].includes(adr.status)) {
        // By the link to its file, or by the first number or name in the text that is one.
        const next = adr.by && ([...given.decisions.values()].find((one) => adr.next && one.file.replace(/^.*\//, '') === adr.next) || adr.by.split(/[\s:,.()]+/).map((word) => given.decisions.get(decisionKey(word))).find(Boolean));
        say('outdated', `It is ${adr.status}${adr.by ? ` by ${next && next !== adr ? `${next.id}: ${next.title}` : adr.by}` : ''}, and this diagram still names it.`);
      }
      for (const t of targets) if (t.why) say('reread', `It is about “${t.said}” (line ${t.line}), and ${t.why}.`, [t.line]);
      if (!adr) say('unknown', given.decisions.size ? `It isn’t among the decisions in “${given.decisionFolder.name}”.` : 'The folder with the decisions isn’t open, so nothing is known about it.');
      else if (adr.problem) say('unknown', `${adr.problem[0].toUpperCase()}${adr.problem.slice(1)}.`);
      else if (!adr.status && adr.said) say('unknown', `Its status is “${adr.said}”, which isn’t known here.`);
      if (adr && adr.status === 'proposed') say('proposed', 'It is only proposed, and not decided yet.');
      const state = says.length ? DECISION_STATES.find((one) => says.some((s) => s.state === one)) : assumptions.length && assumptions.every((a) => a.state === 'holds') ? 'holds' : 'said';
      return { key, id: adr ? adr.id : (own[0] || { id: key }).id, adr, own, targets, says, assumptions, state };
    });
    return { all, notes: linked.filter((l) => l.why).map((l) => `Line ${l.line} names no decision: ${l.why}.`) };
  }
  // What hangs on a decision `d`, as from `decisionsIn`, and has to be looked at again when it doesn't hold. When some of
  // its assumptions are broken, it is about these, and else about all of them. `joint` has the diagrams of the project
  // together, as from `projectOf`, with the open one among them. Gives
  //   parts         the elements it is about, and `core`, those that its assumptions are about
  //   decisions     others that rest on the same: { d, text, state }, those that don't hold either first
  //   diagrams      where the same components are drawn, or the decision is named: { diagram, isNamed, links, titles, isGuess }
  //   options       what was considered then. Which one was chosen, only the text says
  //   requirements  those that led to it, or to another one that doesn't hold either: { …, by, broken }, with the rules
  //                 of the ruleset that are broken now
  // That something is in here doesn't say that it is wrong. What isn't found may still be affected.
  function affectedBy(d, version, joint = null) {
    const { elements, links, src } = version, byShape = new Map(elements.map((e) => [drawnBy(e), e]));
    const here = (list) => [...new Set(list.map((e) => byShape.get(drawnBy(e))).filter(Boolean))];
    const kinds = kindsIn({ kinds: (given.ruleset && given.ruleset.kinds) || new Map() }, elements, links, src);
    const aboutOf = (a) => here(a.state === 'broken' ? a.cases.flatMap((c) => c.elements) : a.check ? (a.check.form === 'declare' ? a.check.terms.slice(0, 1) : a.check.terms).flatMap((term) => kinds.of(term, true)) : []);
    const broken = d.assumptions.filter((a) => a.state === 'broken'), asked = (broken.length ? broken : d.assumptions.filter((a) => a.check)).map((a) => ({ a, about: aboutOf(a) }));
    const core = [...new Set(asked.flatMap((one) => one.about))];
    const parts = [...new Set([...core, ...here(d.targets.flatMap((t) => (t.element ? [t.element] : t.ends || [])))])];

    // Others rest on the same when they say the same, ask for the same property of the same element, or are about two of
    // the same elements.
    const same = (text) => text.toLowerCase().replace(/["“”]/g, '').replace(/[.\s]+/g, ' ').trim();
    const isFigure = (a) => a.check.form === 'catches' || (a.check.form === 'declare' && Object.hasOwn(FIGURES, a.check.terms[1].name));
    const isAlike = (one, b, about) => {
      const { a } = one, shared = about.filter((e) => one.about.includes(e)).length;
      if (same(a.text) === same(b.text)) return true;
      if (isFigure(a) && isFigure(b) && (a.check.form === 'catches' || b.check.form === 'catches')) return shared > 0;
      if (a.check.form === 'declare' || b.check.form === 'declare') return a.check.form === b.check.form && a.check.terms[1].name === b.check.terms[1].name && shared > 0;
      return shared > 1;
    };
    const decisions = !asked.length ? [] : decisionsIn(version, null, [...given.decisions.keys()]).all.filter((o) => o.key !== d.key && o.adr && !['superseded', 'deprecated', 'rejected'].includes(o.adr.status)).flatMap((o) => {
      const alike = o.assumptions.filter((b) => b.check).filter((b) => { const about = aboutOf(b); return asked.some((one) => isAlike(one, b, about)); });
      return alike.length ? [{ d: o, text: alike[0].text, state: alike.some((b) => b.state === 'broken') ? 'broken' : alike.some((b) => b.state === 'unknown') ? 'unknown' : alike[0].state }] : [];
    }).sort((x, y) => (y.state === 'broken') - (x.state === 'broken') || x.d.id.localeCompare(y.d.id, 'en', { numeric: true }));

    // The same components elsewhere. Arrows between two of them come before others at those the assumptions are about.
    const diagrams = [];
    const own = joint && joint.diagrams.find((one) => one.isOpen);
    if (joint) {
      const componentsOf = (list) => new Set(!own ? [] : list.map((e) => joint.of.get(own.version.elements.find((one) => (one.id || drawnBy(one)) === (e.id || drawnBy(e))))).filter(Boolean));
      const inCore = componentsOf(core), all = componentsOf(parts);
      for (const diagram of joint.diagrams) {
        const isNamed = diagram.decisions.some((l) => l.key === d.key), of = (e) => joint.of.get(e);
        const lines = [...diagram.version.links, ...diagram.version.sends].filter((l) => l.from !== l.to);
        const between = lines.filter((l) => all.has(of(l.from)) && all.has(of(l.to)) && of(l.from) !== of(l.to) && (inCore.has(of(l.from)) || inCore.has(of(l.to)) || !inCore.size));
        const at = between.length ? between : lines.filter((l) => inCore.has(of(l.from)) || inCore.has(of(l.to)));
        const places = diagram.version.elements.filter((e) => all.has(of(e)));
        if (!isNamed && !at.length && !places.some((e) => inCore.has(of(e)))) continue;
        const isSaid = (e) => of(e).places.some((p) => p.element === e && p.isSaid);
        diagrams.push({ diagram, isNamed, links: at, titles: [...new Set(places.map((e) => of(e).title))], isGuess: !diagram.isOpen && places.some((e) => !isSaid(e)) });
      }
      diagrams.sort((a, b) => !!b.diagram.isOpen - !!a.diagram.isOpen || b.isNamed - a.isNamed || (b.links.length > 0) - (a.links.length > 0));
    }

    const standing = given.requirements.length && !version.isSequence ? standardsIn(version) : null, brokenRules = new Set(((standing && standing.results) || []).filter((r) => r.state === 'broken').map((r) => r.rule.id.toLowerCase()));
    const requirements = [];
    for (const o of [d, ...decisions.filter((one) => one.state === 'broken').map((one) => one.d)]) {
      if (!o.adr && o !== d) continue;
      const named = new Set(((o.adr && o.adr.requirements) || []).map((id) => id.toLowerCase()));
      const add = (r) => { if (!requirements.some((one) => one.id.toLowerCase() === r.id.toLowerCase() && one.file === r.file)) requirements.push({ ...r, by: o.id, isOwn: o === d, broken: r.rules.filter((id) => brokenRules.has(id.toLowerCase())) }); };
      for (const r of given.requirements) if (r.decisions.includes(o.key) || named.delete(r.id.toLowerCase())) { named.delete(r.id.toLowerCase()); add(r); }
      for (const id of (o.adr && o.adr.requirements) || []) if (named.has(id.toLowerCase())) add({ file: '', line: 0, id, text: '', rules: [] });
    }
    return { broken, core, parts, decisions, diagrams, options: (d.adr && d.adr.options) || [], requirements };
  }

  // What has to be read by somebody when what a decision is about was changed. Empty when all of it is checked.
  const proseOf = ({ adr, assumptions }) => (!adr ? '' : [
    ...assumptions.filter((a) => a.state === 'prose').map((a) => `It assumes: ${a.text.replace(/[.\s]+$/, '')}.`),
    adr.revisit && !DAY.test(adr.revisit) && `It is to be revisited when: ${adr.revisit.replace(/[.\s]+$/, '')}.`,
    !adr.assumes.length && 'It names no assumptions that could be checked.'
  ].filter(Boolean).join(' '));
  const DECIDED = {
    reconsider: ['Reconsider', 'broken'], outdated: ['Outdated', 'broken'], reread: ['Read again', 'likely'], unknown: ['Not certain', 'likely'],
    proposed: ['Proposed', 'waiting'], said: ['Linked', 'changed'], holds: ['Holds', 'added']
  };
  const TABLE_HEAD = /^\|\s*criterion\s*\|\s*better\s*\|\s*importance\s*\|/i;

  /* ---------- What an element is ---------- */
  // Whether an element is a queue or a store is told here and nowhere else. The rules, the review, the numbers, the
  // failures, the refactorings, the decisions, the project and the command line all ask `isQueue` and `isStore`, so
  // none of them can take it for something else than the others do. What it goes by, the most certain first:
  //   'confirmed'  a comment: %% confirmed: Bus is a queue because it is our Kafka
  //   'declared'   its class, its `type` or `kind`, or a ruleset that lists it
  //   'inferred'   a comment: %% inferred: Bus is a queue because the file says “kafka:4”. It is open until it is confirmed
  //   'shape'      a cylinder is a store, and one that lies is a queue
  //   'name'       it is called one, as in “Message broker”, “Order queue” or “Orders DB”
  //   'arrows'     it is called something that could be one, as “Bus”, and an arrow there says “publishes”
  // A reading is { is, from, how, isSaid, could }: `is` is 'queue', 'store' or '', `how` says in words why, and
  // `could` has what it could be as well. That is there when two things that weigh the same say something different,
  // or when there is only a hint. Then it is a question for the architect, and no rule that hangs on the answer is kept.
  const STORES = new Set(['cylinder', 'cyl', 'db', 'database', 'datastore', 'data-store', 'lin-cyl', 'lined-cylinder', 'disk', 'stored-data', 'bow-rect', 'bow-tie-rectangle']);
  // What hands messages on is no store, though it is often drawn as one. It has a shape of its own, or a name
  // that says so.
  const QUEUES = new Set(['h-cyl', 'das', 'horizontal-cylinder']);
  const QUEUE_WORDS = /\b(?:queue|broker|topic|(?:event|message|service) ?bus|kafka|rabbit ?mq)\b/i;
  const KIND_WORDS = { queue: 'a queue', store: 'a store', '': 'neither a queue nor a store' };
  const ANSWERS = Object.keys(KIND_WORDS);   // what the review offers when it asks: a rule has to hold with each of them
  const ORIGINS = { confirmed: 'Confirmed', declared: 'Declared', inferred: 'Inferred', shape: 'Shape', name: 'Name', arrows: 'Arrows' };
  // The words for a kind, as in a class, a type or a comment.
  const QUEUE_KIND = /^(?:(?:(?:message|event|service) ?)?(?:queue|broker|bus)|topic|event stream|kafka|rabbit ?mq|pub ?sub)$/;
  const STORE_KIND = /^(?:store|data ?store|data ?base|db|bucket)$/;
  const OTHER_KIND = /^(?:(?:micro ?)?service|gateway|api|client|app|application|worker|function|job|component|consumer|publisher|producer|subscriber|user|person|actor)$/;
  const kindOfWord = (word) => { const one = oneOfThem(word.replace(/[-_]+/g, ' ')); return QUEUE_KIND.test(one) ? 'queue' : STORE_KIND.test(one) ? 'store' : OTHER_KIND.test(one) ? '' : null; };
  // What something is called tells it at the end of the name: an “Order queue” is one, and a “Queue worker” isn't.
  // The A in A[Payment API] tells nothing, and neither does a second line, which says what it does.
  const QUEUE_NAME = /(?:^|\s)(?:queues?|(?:message|event|service) ?(?:bus|broker|hub)s?|kafka(?: (?:cluster|topic))?|rabbit ?mq|active ?mq|sqs|pub ?sub)$/;
  const STORE_NAME = /(?:^|\s)(?:data ?bases?|dbs?|data ?stores?|postgres|postgre ?sql|my ?sql|maria ?db|mongo ?db|sql server|dynamo ?db|cassandra)$/;
  const PERHAPS_QUEUE = /(?:^|\s)(?:bus|brokers?|topics?|streams?)$/;
  // A question, as in “Is it one database?”, is no name.
  const nameWords = (e) => (/\?$/.test(titleOf(e)) ? '' : wordsOf(titleOf(e).replace(/\([^)]*\)/g, ' ')).replace(COPY_WORDS, ' ').replace(/\s+/g, ' ').trim());
  // What is written on the arrows of a queue: messages are put into it, or come out of it.
  const PUTS = /\b(?:publish(?:es|ed)?|enqueues?|emits?|produces?)\b/i;
  const TAKES = /\b(?:deliver(?:s|ed)?|consum(?:es?|ed)|subscri(?:bes?|bed)|dequeues?|polls?)\b/i;

  // What is worked out once goes by the ruleset as well, as that can say what an element is.
  // While something is only assumed about an element, nothing is kept.
  // The same goes for `doubted`: which guesses about who can take over for whom don't count for now.
  let assumed = null, doubted = null, guesses = null;
  // Only while one and the same thing is assumed for many questions, `meanwhile` keeps the answers to them.
  let meanwhile = null;
  function keptFor(isAlways = false) {
    let of = null, kept = new WeakMap();
    const get = () => {
      if ((assumed || doubted) && !isAlways) {
        if (!meanwhile) return new WeakMap();
        if (!meanwhile.has(get)) meanwhile.set(get, new WeakMap());
        return meanwhile.get(get);
      }
      if (of !== given.ruleset) { of = given.ruleset; kept = new WeakMap(); }
      return kept;
    };
    return get;
  }
  const readings = keptFor(true);
  // Does something as if some elements were something else, to see whether the result hangs on it.
  function asIf(these, is, work) {
    assumed = { keys: new Set(these.map(drawnBy)), is };
    try { return work(); } finally { assumed = null; }
  }
  function readingOf(e) {
    const known = readings();
    if (!known.has(e)) known.set(e, readAs(e));
    return assumed && assumed.keys.has(drawnBy(e)) ? { ...known.get(e), is: assumed.is } : known.get(e);
  }
  // While it is asked what an element is, a rule that one of the answers would break isn't kept: that has to be said
  // first. All that the review offers count, and what the drawing speaks for comes first. A failure may only get
  // through two of them when neither is a queue, so the same answer for all is tried as well.
  // `look` gives what breaks it, as texts. Says on what it hangs, or nothing.
  function hangsOn(elements, look) {
    const open = elements.filter((e) => readingOf(e).could.length);
    const end = (text, is, one, it = 'it') => `this is broken: ${text.replace(/[.\s]+$/, '')}. Say what ${it} is, as in “%% confirmed: ${calledSo(one)} is ${is ? KIND_WORDS[is] : 'neither'}”`;
    const hangs = (work, more = '') => {
      for (const e of open) for (const is of answersTo(readingOf(e))) {
        const [text] = asIf([e], is, work);
        if (text) return `it hangs on what ${wordOf(e)} is, and that isn’t clear: ${readingOf(e).how}. If it is ${KIND_WORDS[is]}${more}, ${end(text, is, e)}`;
      }
      if (open.length > 1) for (const is of ANSWERS) {
        const [text] = asIf(open, is, work);
        if (text) return `it hangs on what ${inWords(open.map(wordOf), 4)} are, and that isn’t clear. If each of them is ${KIND_WORDS[is]}${more}, ${end(text, is, open[0], 'each of them')}`;
      }
      return '';
    };
    const own = guessedIn(look), others = [];
    const why = hangs(() => { const [found, all] = guessedIn(look, true); others.push(...all); return found; });
    if (why) return why;
    // That two do the same is a guess, if only their names say so. A rule that needs it isn't kept.
    const strictly = (isDoubted = () => true) => () => { doubted = isDoubted; try { return look(); } finally { doubted = null; } };
    if (own.length) {
      const [text] = strictly()();
      if (text) {
        const name = namesIn(elements), one = own.find((g) => strictly((x) => x.by === g.by && x.of === g.of)()[0]), { by, of, isAlone } = one || own[0];
        return `it hangs on whether ${isAlone ? `${name(of)} can do without ${name(by)}` : `${name(by)} can take over for ${name(of)}`}, and only ${isAlone ? 'its name says' : 'names say'} so. If it can’t, this is broken: ${text.replace(/[.\s]+$/, '')}. If it can, say so, as in “%% ${isAlone ? 'not essential' : 'substitute'}: ${calledSo(by)} for ${calledSo(of)} because …”`;
      }
    }
    return others.length ? hangs(strictly(), ', and nobody can take over only because of a name') : '';
  }
  // The guesses that what is worked out by `work` rests on: { by, of, isAlone }. With `isBoth`, its result as well.
  function guessedIn(work, isBoth) {
    const before = guesses, all = guesses = [];
    try { const found = work(); return isBoth ? [found, all] : all; } finally { guesses = before; }
  }
  const answersTo = ({ is, could }) => (could.length ? [...new Set([...could, ...ANSWERS])].filter((one) => one !== is) : []);
  const isQueue = (e) => readingOf(e).is === 'queue';
  const isStore = (e) => readingOf(e).is === 'store';

  function readAs(e) {
    const said = (list, from) => {
      const [first] = list, others = [...new Set(list.map((one) => one.is))].filter((is) => is !== first.is);
      return { is: first.is, from, how: inWords((others.length ? list : [first]).map((one) => one.how), 4), isSaid: true, could: others };
    };
    if (e.confirmed.length) return said(e.confirmed.map((c) => ({ is: c.is, how: `line ${c.line} says that it is ${KIND_WORDS[c.is]}` })), 'confirmed');
    const declared = [];
    for (const key of ['type', 'kind']) if (e.props.has(key)) { const is = kindOfWord(e.props.get(key)); if (is !== null) declared.push({ is, how: `its ${key} is “${e.props.get(key)}”` }); }
    for (const tag of e.tags) { const is = kindOfWord(tag); if (is) declared.push({ is, how: `its class is “${tag}”` }); }   // a class such as “service” is mostly for the colours
    const { ruleset } = given;
    if (ruleset && !ruleset.problem) for (const [kind, names] of ruleset.kinds) {
      const is = kindOfWord(kind);
      if (is && [calledSo(e), wordOf(e), headOf(e), ...e.tags].some((name) => names.includes(name.toLowerCase()))) declared.push({ is, how: `the ruleset lists it as “${kind}”` });
    }
    if (declared.length) return said(declared, 'declared');
    const drawn = drawnAsKind(e);
    // What somebody only inferred is a question, unless the drawing says the same without any doubt.
    const [guess] = e.inferred;
    if (!guess || (drawn.is === guess.is && !drawn.could.length)) return drawn;
    return { is: guess.is, from: 'inferred', how: `line ${guess.line} only infers that it is ${KIND_WORDS[guess.is]}${guess.because ? `, because ${guess.because.replace(/[.\s]+$/, '')}` : ''}`, isSaid: false, could: [...new Set([drawn.is, ...drawn.could, ...ANSWERS])].filter((is) => is !== guess.is) };
  }
  // The same by what is drawn alone: its shape, its name and its arrows.
  function drawnAsKind(e) {
    const nothing = { is: '', from: '', how: '', isSaid: false, could: [] };
    const reads = (is, from, how, could = []) => ({ is, from, how, isSaid: false, could });
    if (e.isGroup || e.children.length || NO_COMPONENT.has(e.shape)) return nothing;
    const words = nameWords(e), called = `it is called “${titleOf(e)}”`;
    const [puts, takes] = [e.told.in.find((says) => PUTS.test(says)), [...e.told.out, ...e.told.in].find((says) => TAKES.test(says))];
    const arrow = puts || takes, speaks = arrow && `an arrow there says “${arrow}”`;
    if (QUEUES.has(e.shape)) return STORE_NAME.test(words) ? reads('queue', 'shape', `it is drawn with Mermaid’s shape for a queue, but ${called}`, ['store']) : reads('queue', 'shape', 'it is drawn with Mermaid’s shape for a queue, a cylinder that lies');
    if (STORES.has(e.shape)) {
      if ([e.name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' '), e.label].some((one) => QUEUE_WORDS.test(one))) return reads('queue', 'name', `it is called “${[e.label, e.name].find((one) => QUEUE_WORDS.test(one)) || e.name}”, though it is drawn as a cylinder`);
      if (PERHAPS_QUEUE.test(words) && arrow) return reads('store', 'shape', `it is drawn as a cylinder, which mostly means a store, but ${called}, and ${speaks}`, ['queue']);
      return reads('store', 'shape', 'it is drawn as a cylinder, which mostly means a store');
    }
    if (QUEUE_NAME.test(words)) return reads('queue', 'name', called);
    if (STORE_NAME.test(words)) return reads('store', 'name', called);
    if (PERHAPS_QUEUE.test(words)) return arrow ? reads('queue', 'arrows', `${called}, and ${speaks}`) : e.told.in.length + e.told.out.length + e.in.length + e.out.length ? reads('', '', `${called}, which could be a queue, and nothing else says so`, ['queue']) : nothing;
    return puts && takes ? reads('', '', `arrows there say “${puts}” and “${takes}”, as at a queue, and nothing else says so`, ['queue']) : nothing;
  }

  // What an architect says an element is. It stands above all else, and one undo takes it back:
  //   %% confirmed: Bus is a queue because it is our Kafka
  //   %% confirmed: "Insurance broker" is neither
  // Each is { line, start, targets, is, because, why }, where `why` says what is wrong with it. Then it says nothing.
  const readConfirmed = (src, elements) => kindsSaid(src, elements, 'confirmed');
  function kindsSaid(src, elements, word) {
    return [...src.matchAll(new RegExp(`^[ \\t]*(%%[ \\t]*${word}:[ \\t]*(.*?))[ \\t]*$`, 'gim'))].map((m) => {
      const start = m.index + m[0].indexOf('%%');
      const [, words, because = ''] = /^((?:"[^"]*"|[^"])*?)(?:\s+because\s+(.+))?$/i.exec(m[2]) || [null, m[2]];
      const [, names = '', kind = ''] = /^((?:"[^"]*"|[^"])+?)\s+(?:is|are)\s+(.+?)[.\s]*$/i.exec(words) || [];
      const is = /^(?:neither|no|not)\b/i.test(kind) ? '' : kindOfWord(kind.replace(/^(?:an?|the)\s+/i, ''));
      const meant = (names.match(/"[^"]*"|[^,"]+/g) || []).map((n) => n.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean).map((n) => meantBy(n, elements));
      const why = !kind ? 'write it as “Bus is a queue because …”' : is === null ? `“${kind}” isn’t known: it can be “a queue”, “a store” or “neither”` : meant.find((one) => typeof one === 'string') || '';
      return { line: lineOf(src, start), start, targets: why ? [] : meant, is, because, why };
    });
  }
  function withConfirmed(src, elements) {
    if (/%%[ \t]*confirmed:/i.test(src)) for (const c of readConfirmed(src, elements)) for (const e of c.targets) e.confirmed.push(c);
    if (SAYS_INFERRED.test(src)) for (const c of readInferred(src, elements)) if (!c.ends) for (const e of c.targets) e.inferred.push(c);
    return elements;
  }

  /* ---------- What was only inferred ---------- */
  // A diagram that was made from another file can have lines and kinds that nobody has drawn or said. A comment tells
  // which, until an architect says what is right. Then the line is corrected or stays, and the comment goes:
  //   %% inferred: Worker to Queue because the file only says “depends on”
  //   %% inferred: Cache is a store because the file says “redis:7”
  // Each is as with `readConfirmed`. One about a line has its two `ends` as well, and is about each line between them,
  // also one without an arrow: whether it is there and which way it leads is open.
  const SAYS_INFERRED = /%%[ \t]*inferred:/i;
  const LINE_SAID = /^("[^"]*"|(?:(?!\s(?:is|are)\s)[^"])+?)\s+to\s+("[^"]*"|(?:(?!\s(?:is|are)\s)[^"])+?)(?:\s+because\s+(.+))?$/i;
  function readInferred(src, elements) {
    const bare = (name) => name.trim().replace(/^"(.*)"$/, '$1');
    return [...src.matchAll(/^[ \t]*(%%[ \t]*inferred:[ \t]*(.*?))[ \t]*$/gim)].map((m, i) => {
      const line = LINE_SAID.exec(m[2]);
      if (!line) return kindsSaid(src, elements, 'inferred')[i];
      const start = m.index + m[0].indexOf('%%'), ends = [line[1], line[2]].map((name) => meantBy(bare(name), elements));
      return { line: lineOf(src, start), start, targets: [], ends, because: line[3] || '', why: ends.find((one) => typeof one === 'string') || (ends[0] === ends[1] ? 'it needs two different ends' : '') };
    });
  }
  // The lines that such comments are about, as { id, link, way, said }, where `way` is as in the text. A line without
  // an arrow is one of them as well.
  function guessedLines(version, without = null) {
    const ways = new Map(((version.parsed.model && version.parsed.model.edges) || []).map((e) => [e.ast, wayOfEdge(e) ?? 'on'])), found = new Map();
    for (const said of readInferred(version.src, version.elements)) {
      if (!said.ends || said.why) continue;
      for (const link of version.links) if (!(without && without.has(link.id)) && [link.from, link.to].every((e) => said.ends.includes(e)) && link.from !== link.to) found.set(link.id, { id: link.id, link, way: ways.get(link.id), said });
    }
    return [...found.values()];
  }
  // No rule is kept by a line that was only inferred. Each that nothing breaks is judged again as if these lines
  // weren't there, led the other way, or led both ways: first all of them together, then each by itself, and the few
  // there may be in every combination, as something about a failure can hang on two of them. One that is broken stays
  // broken, so that such a comment is never a way round a rule, but it says on what it rests.
  // `told` gives of a result { is, isLoose, texts, links, add, at }. One that is `isLoose` can also break when a line is
  // missing, so all alike don't tell everything about it.
  const MOST_ALONE = 12, MOST_COMBINED = 3;
  function weighGuesses(results, guessed, judgeAgain, told) {
    if (!guessed.length) return;
    const ids = new Set(guessed.map((g) => g.id)), names = (g) => `“${calledSo(g.link.from)} ${g.way === 'both' ? '<-->' : g.way === 'open' ? '---' : '-->'} ${calledSo(g.link.to)}” (line ${g.link.line})`;
    for (const result of results) {
      const { is, texts, at, add } = told(result);
      if (is !== 'broken') continue;
      texts.forEach((_, i) => { const own = guessed.filter((g) => at(i).some((l) => l.id === g.id)); if (own.length) add(i, `, by ${own.length === 1 ? 'a line that was' : 'lines that were'} only inferred: ${inWords(own.map((g) => names(g).replace(/ \(line \d+\)$/, '')), 3)}`); });
    }
    const due = new Set(results.map((_, i) => i).filter((i) => !['broken', 'unread'].includes(told(results[i]).is)));
    if (!due.size) return;
    const others = (g) => ['back', 'on', 'both', ''].filter((way) => way !== g.way && (way || g.way !== 'open'));
    const turned = (g) => (g.way === 'back' ? 'on' : 'back');
    const judge = (as) => { asThough = new Map(as); try { return judgeAgain(); } finally { asThough = null; } };
    const say = (g, way) => { const [a, b] = g.way === 'back' ? [g.link.to, g.link.from] : [g.link.from, g.link.to]; return !way ? 'it isn’t there' : way === 'both' ? 'it leads both ways' : `it leads from ${wordOf(way === 'back' ? b : a)} to ${wordOf(way === 'back' ? a : b)}`; };
    const doubt = (i, again, what) => {
      const now = told(again[i]);
      const then = now.is === 'broken' ? `this is broken: ${now.texts[0].replace(/[.\s]+$/, '')}` : 'it can’t be told';
      Object.assign(results[i], { state: 'unread', isDoubted: true, why: `it hangs on ${what}, ${then}. Correct the line, or take the comment out if it is right` });
      due.delete(i);
    };
    const differs = (again) => [...due].filter((i) => ['broken', 'unread'].includes(told(again[i]).is));
    // All alike, which finds everything about what leads where.
    const alike = [turned, () => 'both', (g) => (g.way === 'open' ? 'on' : '')].map((way) => judge(guessed.map((g) => [g.id, way(g)])));
    const hanging = new Map(alike.flatMap((again) => differs(again).map((i) => [i, again])));
    const isAnyLoose = [...due].some((i) => told(results[i]).isLoose);
    if (!hanging.size && !isAnyLoose) return;
    // Each by itself, so that the one that matters can be named. Those on a way that was found come first.
    const seen = new Set([...hanging].flatMap(([i, again]) => told(again[i]).links.map((l) => l.id)));
    const alone = [...guessed.filter((g) => seen.has(g.id)), ...guessed.filter((g) => !seen.has(g.id))].slice(0, MOST_ALONE);
    for (const g of alone) for (const way of others(g)) {
      if (!due.size || (!isAnyLoose && ![...due].some((i) => hanging.has(i)))) break;
      const again = judge([[g.id, way]]);
      for (const i of differs(again)) doubt(i, again, `a line that was only inferred, ${names(g)}. If ${say(g, way)}`);
    }
    if (isAnyLoose && guessed.length > 1 && guessed.length <= MOST_COMBINED) {
      const all = guessed.reduce((some, g) => some.flatMap((as) => [g.way, ...others(g)].map((way) => [...as, [g.id, way]])), [[]]);
      for (const as of all) {
        if (![...due].some((i) => told(results[i]).isLoose)) break;
        const again = judge(as);
        for (const i of differs(again)) doubt(i, again, `${guessed.length} lines that were only inferred, ${inWords(guessed.map(names), 3)}. If ${inWords(guessed.map((g, n) => (as[n][1] === g.way ? '' : `${say(g, as[n][1]).replace(/^it /, `${names(g)} `)}`)).filter(Boolean), 3)}`);
      }
    }
    for (const [i, again] of hanging) if (due.has(i)) doubt(i, again, `${guessed.length} lines that were only inferred, such as ${names(guessed.find((g) => ids.has(g.id) && seen.has(g.id)) || guessed[0])}. If they lead another way`);
    if (guessed.length > MOST_COMBINED) for (const i of [...due]) {
      if (told(results[i]).isLoose && guessed.length > MOST_ALONE) { Object.assign(results[i], { state: 'unread', isDoubted: true, why: `${guessed.length} lines were only inferred, which is more than can be weighed for a rule like this one` }); due.delete(i); }
    }
  }
  // All that counts as a queue or a store in a version, or could: { element, is, from, how, … }.
  const readingsIn = ({ elements }) => elements.map((element) => ({ element, ...readingOf(element) })).filter((r) => r.is || r.isSaid || r.could.length);
  const asKnown = (r) => `counts as ${KIND_WORDS[r.is]}${!r.how ? '' : r.could.length ? ` until somebody says what it is: ${r.how}` : `, as ${r.how}`}`;

  /* ---------- What stands out ---------- */
  // A pilot, for flowcharts, that looks only when it is asked to. Each finding says what it rests on: a fact
  // that the arrows show, or a reading of a shape. What a diagram leaves out isn't a finding: that something
  // isn't drawn doesn't mean that it isn't there. A finding can be accepted with a reason, in a comment:
  //   %% accepted: cycle Orders, Payments because they settle each order together
  //   %% accepted: shared DB by Orders, Payments because it is one team
  //   %% accepted: single point Gateway because it runs as three copies
  const DECISIONS = new Set(['diamond', 'diam', 'decision', 'question']);
  const SEVERAL = new Set(['procs', 'processes', 'st-rect', 'stacked-rectangle']);   // Mermaid's shape for several of a kind
  // What is written on an arrow counts: a reply is no dependency, and who only reads a store doesn't share it.
  const REPLIES = /^(?:\d+\W+)?(?:repl(?:y|ies)|respon(?:se|ses|ds)|returns?|results?|answers?|acks?|acknowledge[sd]?)\b/i;
  const READS = /^(?:\d+\W+)?(?:only\s+)?(?:reads?|reading|read-only|quer(?:y|ies)|looks?\s+up|selects?|loads?|fetch(?:es)?)\b(?!\s*(?:and|\/|&|\+)\s*writes?)/i;
  const inWords = (names, most = 6) => {
    const some = names.length > most ? [...names.slice(0, most - 1), `${names.length - most + 1} more`] : names;
    return some.length < 2 ? some.join('') : `${some.slice(0, -1).join(', ')} and ${some[some.length - 1]}`;
  };

  // What each kind says, and the patterns in the library that change it.
  const FINDINGS = {
    cycle: {
      title: 'Circular dependency', basis: 'Fact',
      means: 'A change or a failure in one of them can come back to it through the others, and they are hard to release or test one by one.',
      fine: 'the arrows show data or replies, or these are parts of one thing that is released as a whole.',
      patterns: [['event-bus', 'one of them announces what happened, instead of calling the other'], ['saga', 'the steps are coordinated in one place'], ['modular-monolith', 'what always changes together is one part']]
    },
    shared: {
      title: 'Shared store', basis: 'Reading',
      means: 'A change of its tables can break each of them, and it isn’t clear who may change what.',
      fine: 'they are parts of one service, or only one of them writes.',
      patterns: [['database-per-service', 'each has data of its own, and the others ask it'], ['outbox', 'changes are passed on as messages'], ['cdc', 'others follow the changes, without touching the tables']]
    },
    point: {
      title: 'Single point', basis: 'Fact',
      means: 'When it stops, they can’t be reached any more. That can be just what it is for, as with a gateway: then it has to be the most dependable part.',
      fine: 'it runs as several copies. The diagram says so when it is drawn as a stack.',
      patterns: [['active-active', 'several copies serve at the same time'], ['bff', 'each kind of client has an entrance of its own'], ['bulkhead', 'one failure can’t use up what the others need']]
    },
    monolith: {
      title: 'Reads like a distributed monolith', basis: 'Reading',
      means: 'They run apart, but can only be changed, released and repaired together: the trouble of a network, without the freedom it was meant to bring.',
      fine: 'they are parts of one program that only look like services here, or this is a step on the way to something else.',
      patterns: [['modular-monolith', 'what can only be released together is one program'], ['event-bus', 'one announces what happened, and nobody waits'], ['database-per-service', 'each has data of its own, and the others ask it']]
    },
    chatty: {
      title: 'Chatty calls', basis: 'Reading',
      means: 'Each call is a trip over the network, so the answer takes longer with every one, and each of them can fail.',
      fine: 'both run in one program, or the calls are for different things that are never needed together.',
      patterns: [['remote-facade', 'one call brings all that is needed'], ['dto', 'what travels together is one object'], ['api-composition', 'one place close to the services asks for all of it']]
    },
    centre: {
      title: 'In the centre of the others', basis: 'Question',
      means: 'When it decides as well, nearly every change ends up in it, and everybody waits for one team. When it only passes things on, that is what it is for.',
      fine: 'it decides nothing, as a gateway, a bus or a registry.',
      patterns: [['bounded-context', 'finds the parts of the business that are in it'], ['event-bus', 'others react by themselves, instead of being told'], ['process-manager', 'keeps only the flow, and the decisions go to where the data is']]
    }
  };
  // These are often just what is meant, so they aren't among what stands out.
  const isAside = (f) => f.kind === 'point' || f.kind === 'centre';
  const BY_ITEM = /\b(?:(?:for|per) (?:each|every)|per (?:item|line|row|record|product|entry)|one by one|n ?\+ ?1)\b/i;
  // What is in the centre because that is its job, going by its name.
  const PASSES_ON = /\b(?:gateway|bus|broker|proxy|router|registry|(?:load )?balancer|facade|mesh|hub|bridge|dispatcher|mediator|exchange|switch|bff|ingress|platform)\b/i;
  // One program, going by the name of the group that all are in.
  const ONE_PROGRAM = /\b(?:app|application|program|process|monolith|module|modules|deployable|binary)\b/i;
  // The calls that wait for an answer, as far as a drawing tells: solid arrows, not at a queue, that don't speak of events.
  const waitingIn = ({ links }) => links.filter((l) => l.way !== 'open' && l.from !== l.to && l.stroke !== 'dotted' && !REPLIES.test(l.says) && !isQueue(l.from) && !isQueue(l.to) && !BY_EVENT.test(l.says));

  // Three more shapes that take more than one arrow to see. `found` has the circles and shared stores.
  function shapesIn(version, found) {
    const { elements, links } = version;
    const name = namesIn(elements);
    const units = elements.filter((e) => !e.children.length);
    const isWorker = (e) => !isStore(e) && !isQueue(e) && !DECISIONS.has(e.shape);
    const waits = waitingIn(version);
    const arrows = links.filter((l) => l.way !== 'open' && l.from !== l.to && !REPLIES.test(l.says));
    const once = (list) => [...new Map(list.map((l) => [l.id, l])).values()];
    const all = [];

    // A distributed monolith: at least three services that are tied by their calls and by their data, with nothing
    // asynchronous between them. All of it is needed, as a circle alone is no more than a circle. Services are those
    // that others call. Who only calls is a client, and a gateway only passes things on.
    const called = new Set();
    for (const l of waits) for (const [a, b] of l.way === 'both' ? [[l.from, l.to], [l.to, l.from]] : [[l.from, l.to]]) if (unitsIn(a).some(isWorker)) for (const e of unitsIn(b)) if (isWorker(e)) called.add(e);
    const services = [...called].filter((e) => !PASSES_ON.test(`${plainWords(e)} ${e.name}`));
    const held = new Set(services.map((e) => `${drawnBy(e)}`));
    const among = (list) => list.flatMap(unitsIn).filter((e) => held.has(drawnBy(e)));
    const home = services.length ? services.map((e) => { const own = []; for (let g = e.parent; g; g = g.parent) own.push(g); return own; }).reduce((a, b) => a.filter((g) => b.includes(g))) : [];
    if (services.length > 2 && !home.some((g) => ONE_PROGRAM.test(`${plainWords(g)} ${g.name}`))) {
      const circle = found.find((f) => f.kind === 'cycle' && among(f.elements).length > 1);
      const store = found.find((f) => f.kind === 'shared' && among(f.elements.slice(1)).length > 1);
      const isWaiting = new Set(waits), own = new Set(services);
      const isDirect = !units.some(isQueue) && arrows.every((l) => isWaiting.has(l));
      // On average, one that fails affects half of the others or more.
      const isTied = () => {
        const marks = readMarks(version);
        const hit = services.map((e) => reachOf(version, new Set([e]), new Set(), marks, name, true).filter((u) => own.has(u)).length);
        return hit.reduce((a, b) => a + b, 0) >= services.length * (services.length - 1) / 2;
      };
      if (store && isDirect && (circle || isTied())) {
        const ties = once([...(circle ? circle.links : waits.filter((l) => [l.from, l.to].every((e) => among([e]).length))), ...store.links]);
        all.push({ kind: 'monolith', names: services.map(calledSo), elements: services, links: ties,
          about: `Three signs come together: ${circle ? `${inWords(circle.names)} call each other in a circle` : 'when one fails, most of the others are affected'}, ${inWords(store.by)} share ${store.names[0]}, and nothing between them is asynchronous (${linesOf(ties)}).`,
          basis: 'they are tied by their calls and by their data, and nothing loosens it. Whether they have to be released together, the diagram doesn’t say.' });
      }
    }

    // Several calls from one to the same other one, or one that says that it is made for each item.
    const pairs = new Map();
    for (const l of waits) if (isWorker(l.from) && (isWorker(l.to) || BY_ITEM.test(l.says)) && l.way === 'on') { const key = JSON.stringify([drawnBy(l.from), drawnBy(l.to)]); pairs.set(key, [...(pairs.get(key) || []), l]); }
    for (const own of pairs.values()) {
      const byItem = own.find((l) => BY_ITEM.test(l.says));
      if (own.length < 3 && !byItem) continue;
      const [{ from, to }] = own;
      const says = own.filter((l) => l.says).map((l) => `“${l.says}”`);
      all.push({ kind: 'chatty', names: [from, to].map(calledSo), elements: [from, to], links: own,
        about: own.length > 2 ? `${name(from)} calls ${name(to)} by ${own.length} arrows${says.length ? `: ${inWords(says, 5)}` : ''} (${linesOf(own)}).` : `${name(from)} calls ${name(to)} “${byItem.says}” (${linesOf([byItem])}).`,
        basis: own.length > 2 ? 'three or more arrows for calls lead from one to the other. Whether they are made for the same request, the diagram doesn’t say.' : 'the words on the arrow. How many items there are, the diagram doesn’t say.' });
    }

    // One that is connected to at least five others, and to half of all.
    const near = new Map(units.filter(isWorker).map((e) => [e, new Set()]));
    for (const l of arrows) { if (near.has(l.from)) near.get(l.from).add(l.to); if (near.has(l.to)) near.get(l.to).add(l.from); }
    const central = [...near].filter(([e, to]) => to.size >= 5 && to.size * 2 >= units.length - 1 && arrows.some((l) => l.to === e) && !PASSES_ON.test(`${plainWords(e)} ${e.name}`)).sort((a, b) => b[1].size - a[1].size);
    for (const [e, others] of central.slice(0, 3)) {
      const own = arrows.filter((l) => l.from === e || l.to === e);
      const stores = [...others].filter(isStore);
      all.push({ kind: 'centre', names: [calledSo(e)], elements: [e], links: own,
        about: `${name(e)} is connected to ${others.size >= units.length - 1 ? 'all' : `${others.size} of the`} ${others.size >= units.length - 1 ? others.size : units.length - 1} others${stores.length ? `, and uses ${inWords(stores.map(name))} as well` : ''}. Does it only pass things on, or does it also decide?`,
        basis: 'a gateway and a service that does everything have the same shape, so a drawing can’t tell them apart.' });
    }
    return all;
  }

  // The elements without which others can't be reached from where the arrows begin: dominators, by the method
  // of Cooper, Harvey and Kennedy. A group is two more points, one that leads into it and one that leads out,
  // so that a link of the group counts for all in it.
  function singlePoints(elements) {
    const next = new Map();   // point: the points it leads to
    const point = (key) => { if (!next.has(key)) next.set(key, new Set()); return next.get(key); };
    const [into, outOf] = [new Map(), new Map()];
    for (const e of elements) if (e.isGroup) { into.set(e, { group: e }); outOf.set(e, { group: e }); }
    const start = (e) => outOf.get(e) || e, end = (e) => into.get(e) || e;
    for (const e of elements) {
      point(start(e)); point(end(e));
      if (e.parent) { point(start(e)).add(outOf.get(e.parent)); point(into.get(e.parent)).add(end(e)); }
      if (e.isGroup && !e.children.length) point(into.get(e)).add(outOf.get(e));
    }
    for (const e of elements) for (const { to } of e.out) if (to !== e) point(start(e)).add(end(to));
    // Where the arrows begin: what nothing leads to, itself or by its group. In a ring without a beginning, the first.
    const isLedTo = (e) => { for (let g = e; g; g = g.parent) if (g.in.some(({ to }) => to !== e)) return true; return false; };
    const single = elements.filter((e) => !e.isGroup);
    const linked = single.filter(isLinked);
    const beginnings = linked.filter((e) => !isLedTo(e));
    const order = [];   // each point after all it leads to
    const seen = new Set();
    const visit = (from) => {
      if (seen.has(from)) return;
      seen.add(from);
      const path = [[from, point(from).values()]];
      while (path.length) {
        const [at, ways] = path[path.length - 1];
        const { value, done } = ways.next();
        if (done) { order.push(at); path.pop(); } else if (!seen.has(value)) { seen.add(value); path.push([value, point(value).values()]); }
      }
    };
    for (const e of beginnings) visit(e);
    for (const e of linked) if (!seen.has(e)) { beginnings.push(e); visit(e); }
    const root = {};
    next.set(root, new Set(beginnings));
    order.push(root);
    const rank = new Map(order.map((p, i) => [p, i]));
    const before = new Map(order.map((p) => [p, []]));
    for (const p of order) for (const q of point(p)) before.get(q).push(p);
    const over = new Map([[root, root]]);   // point: the nearest one that every way to it goes through
    const meet = (a, b) => { while (a !== b) { while (rank.get(a) < rank.get(b)) a = over.get(a); while (rank.get(b) < rank.get(a)) b = over.get(b); } return a; };
    for (let isChanged = true; isChanged;) {
      isChanged = false;
      for (let i = order.length - 2; i >= 0; i--) {
        const p = order[i];
        const nearest = before.get(p).filter((q) => over.has(q)).reduce((a, b) => (a ? meet(a, b) : b), null);
        if (over.get(p) !== nearest) { over.set(p, nearest); isChanged = true; }
      }
    }
    // The elements each one cuts off, and how many ways part there: in a mere chain, each one cuts off the rest.
    const cut = new Map(linked.map((e) => [e, { all: [], parts: 0 }]));
    for (const e of linked) {
      let isNearest = true;
      for (let p = over.get(e); p && p !== root; p = over.get(p)) {
        if (!cut.has(p)) continue;
        cut.get(p).all.push(e);
        if (isNearest) cut.get(p).parts++;
        isNearest = false;
      }
    }
    const first = new Set(beginnings);
    return linked.filter((e) => !first.has(e) && !DECISIONS.has(e.shape) && !SEVERAL.has(e.shape) && cut.get(e).all.length > 2 && cut.get(e).parts > 1)
      .map((e) => ({ element: e, all: cut.get(e).all, beginnings }))
      .sort((a, b) => b.all.length - a.all.length);
  }
  const ACCEPTED_AS = { cycle: 'cycle', shared: 'shared', point: 'single point', monolith: 'distributed monolith', chatty: 'chatty', centre: 'centre' };
  function readAccepted(src) {
    const names = (text) => (text.match(/"[^"]*"|[^,"]+/g) || []).map((n) => n.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean);
    return [...src.matchAll(/^[ \t]*(%%[ \t]*accepted:[ \t]*(.*?))[ \t]*$/gim)].map((m) => {
      const start = m.index + m[0].indexOf('%%');
      const [, said, because = ''] = /^((?:"[^"]*"|[^"])*?)(?:\s+because\s+(.+))?$/i.exec(m[2]) || [null, m[2]];
      const [, word = '', rest = ''] = /^(cycle|shared|single point|distributed monolith|chatty|centre)\s+(.+)$/i.exec(said) || [];
      const kind = Object.keys(ACCEPTED_AS).find((k) => ACCEPTED_AS[k] === word.toLowerCase()) || '';
      const [, what, by = ''] = kind === 'shared' ? /^((?:"[^"]*"|[^"])*?)(?:\s+by\s+(.+))?$/i.exec(rest) || [null, rest] : [null, rest];
      return { line: lineOf(src, start), start, end: start + m[1].length, kind, said, because, key: kind && keyOf(kind, names(what), names(by)) };
    });
  }
  // A finding is the same as long as it is about the same elements: when one more joins a circle or uses a
  // store, that hasn't been accepted.
  const keyOf = (kind, names, by = []) => JSON.stringify([kind, [...names].sort(), [...by].sort()]);

  // The same elements without the links of some of them, so that no way leads through these. `of` is the one it was.
  function lessLinks(elements, isOut) {
    if (!elements.some(isOut)) return elements;
    const own = new Map(elements.map((e) => [e, { ...e, of: e }]));
    const kept = (e, list) => (isOut(e) ? [] : list.filter(({ to }) => !isOut(to)).map((on) => ({ ...on, to: own.get(on.to) })));
    for (const [e, one] of own) Object.assign(one, { parent: e.parent && own.get(e.parent), children: e.children.map((m) => own.get(m)), out: kept(e, e.out), in: kept(e, e.in) });
    return [...own.values()];
  }

  // `version` is the same one from `versionOf`, when it is there already. Of the circles, `findings` has the
  // accepted ones and enough of the others to see each element in one: `circles` has all of them, how many aren't
  // listed, and whether that is certain, as in `allRounds`.
  function reviewOf(src, parsed, without = null, version = null) {
    const elements = architectureOf(parsed, src, false, without);
    for (const e of elements) for (const way of ['in', 'out']) e[way] = e[way].filter(({ link }) => !REPLIES.test(link.says));
    const place = (l) => ({ ...l, line: lineOf(src, l.start) });
    const findings = [];
    const accepted = readAccepted(src);
    const acceptedAs = new Map([...accepted].reverse().map((a) => [a.key, a]));
    // Through a decision, it reads as a loop of a process, such as trying again. A store calls nobody, so that is
    // writing and reading back. Not when a message goes round, though.
    const isDecision = (e) => DECISIONS.has(e.shape);
    const loops = elements.some(isDecision) ? waysRound(elements, 20).filter(({ way }) => way.some(isDecision)).length : 0;
    const hasQueue = elements.some(isQueue);
    const isReadBack = ({ way }) => way.some(isStore) && !way.some(isQueue);
    const keyOfRound = ({ way }) => keyOf('cycle', way.map(calledSo));
    const { rounds, isAll } = roundsIn(lessLinks(elements, (e) => isDecision(e) || (!hasQueue && isStore(e))), (round) => isReadBack(round) || acceptedAs.has(keyOfRound(round)));
    const circles = { all: [], more: 0, isAll };
    const covered = new Set();
    let shownOpen = 0;
    for (const round of rounds) {
      if (isReadBack(round)) continue;
      const { words, way, byGroup, isExample } = round;
      const around = round.links.map(place);
      const own = { kind: 'cycle', names: way.map(calledSo), elements: way.map((e) => e.of || e), links: around, byGroup, about: `${words} (${linesOf(around)}).`, basis: 'the arrows lead back to where they start. Arrows labelled as replies aren’t followed.' + (byGroup ? ' An arrow at a group counts for all in it.' : '') };
      circles.all.push(own);
      if (!acceptedAs.has(keyOfRound(round))) {
        const all = way.flatMap((e) => [...allIn(e)]);
        if (shownOpen > 20 || (!isExample && all.every((e) => covered.has(e)))) { circles.more++; continue; }
        for (const e of all) covered.add(e);
        shownOpen++;
      }
      findings.push(own);
    }
    for (const store of elements) {
      if (!isStore(store)) continue;
      const all = store.in.filter(({ to }) => !isStore(to) && !isQueue(to) && to !== store);
      const ways = all.filter(({ link }) => !READS.test(link.says));
      const users = [...new Set(ways.map(({ to }) => to))];
      if (users.length < 2) continue;
      const links = ways.map(({ link }) => place(link));
      findings.push({ kind: 'shared', names: [calledSo(store)], by: users.map(calledSo), elements: [store, ...users], links, about: `${inWords(users.map(calledSo))} lead to ${calledSo(store)} (${linesOf(links)}).`, basis: `${readingOf(store).from === 'shape' ? `${calledSo(store)} is drawn as a cylinder, which mostly means a store. Whether it is one, and who writes to it, the diagram doesn’t say.` : `${calledSo(store)} ${asKnown(readingOf(store))}. Who writes to it, the diagram doesn’t say.`}${ways.length < all.length ? ' Those whose arrows say that they read aren’t counted.' : ''}` });
    }
    const points = singlePoints(elements);
    const others = points.slice(1).map(({ element }) => calledSo(element));
    for (const { element, all, beginnings } of points.slice(0, 1)) {
      const links = [...element.in, ...element.out].map(({ link }) => place(link));
      findings.push({ kind: 'point', names: [calledSo(element)], elements: [element], links: [...new Map(links.map((l) => [l.id, l])).values()], cut: all.map(calledSo),
        about: `Without ${calledSo(element)}, no arrow leads from ${inWords(beginnings.map(calledSo), 3)} to ${inWords(all.map(calledSo))}.${others.length ? ` ${inWords(others)} cut${others.length === 1 ? 's' : ''} others off as well.` : ''}`, basis: 'every way to them goes through it.' });
    }
    const shapes = shapesIn(version || versionWithout(versionOf(src, parsed), without), findings);
    findings.unshift(...shapes.filter((f) => f.kind === 'monolith'));
    findings.push(...shapes.filter((f) => f.kind !== 'monolith'));
    for (const f of new Set([...circles.all, ...findings])) {
      f.key = keyOf(f.kind, f.names, f.by);
      f.accepted = acceptedAs.get(f.key) || null;
    }
    return { findings, circles, loops, points, left: accepted.filter((a) => !findings.some((f) => f.accepted === a) && (isAll || a.kind !== 'cycle')) };
  }
  // All that stands out, with every circle. What isn't among these isn't there, unless `circles.isAll` is false.
  const allOutIn = ({ findings, circles }) => {
    const others = findings.filter((f) => !isAside(f) && f.kind !== 'cycle');
    return [...others.filter((f) => f.kind === 'monolith'), ...circles.all, ...others.filter((f) => f.kind !== 'monolith')];
  };

  /* ---------- In numbers ---------- */
  // What can be counted in an architecture. Each number comes with what was counted, what that takes for granted, and
  // the parts behind it. There is no total and no good or bad: a gateway is meant to lead to many. What the diagram
  // says nothing about is “not said”, as a 0 would read as if there was none.
  //   { id, title, value, of, shown, short, how, parts: [{ text, elements, links }], mark: { elements, links } }
  // `value` is null when there is no number, and `of` is there when it is a part of something, such as 3 of 7.
  const NOT_SAID = 'not said';
  const BY_EVENT = /\b(?:async(?:hronous(?:ly)?)?|events?|publish(?:es)?|emits?|notif(?:y|ies|ications?)|enqueues?|subscribes?|streams?|fire and forget)\b/i;
  const HANDLES = /\b(?:time-?outs?|retr(?:y|ies)|circuit.?breaker|fallback|bulkheads?|back-?off|deadline|while it is open)\b/i;
  const HANDLING = new Set(['timeout', 'timeouts', 'retry', 'retries', 'fallback', 'bulkhead', 'backoff', 'deadline', 'circuitbreaker', 'circuit-breaker', 'circuit_breaker']);
  // Those that are also words are only known in capitals.
  const PROTOCOLS = [['HTTP', /\bhttps?\b/i], ['REST', /\bREST(?:ful)?\b/], ['gRPC', /\bgrpc\b/i], ['RPC', /\bRPC\b/], ['GraphQL', /\bgraphql\b/i], ['SOAP', /\bSOAP\b/], ['OData', /\bodata\b/i], ['WebSocket', /\bweb ?sockets?\b/i], ['SSE', /\bSSE\b/], ['webhook', /\bweb ?hooks?\b/i],
    ['AMQP', /\bamqp\b/i], ['MQTT', /\bmqtt\b/i], ['Kafka', /\bkafka\b/i], ['JMS', /\bJMS\b/], ['NATS', /\bNATS\b/], ['STOMP', /\bSTOMP\b/], ['SQL', /\b(?:sql|jdbc|odbc)\b/i], ['FTP', /\bs?ftps?\b/i], ['SMTP', /\bsmtp\b/i], ['LDAP', /\bldaps?\b/i], ['SSH', /\bssh\b/i], ['TCP', /\bTCP\b/], ['UDP', /\bUDP\b/]];

  // A version as it would be without some links, by their ids.
  function versionWithout(version, without) {
    if (!without || !without.size) return version;
    const elements = architectureOf(version.parsed, version.src, false, without);
    const own = new Map(elements.map((e) => [drawnBy(e), e]));
    for (const e of elements) e.line = e.start < 0 ? 0 : lineOf(version.src, e.start);
    return { ...version, elements, without, links: version.links.filter((l) => !without.has(l.id)).map((l) => ({ ...l, from: own.get(drawnBy(l.from)) || l.from, to: own.get(drawnBy(l.to)) || l.to })) };
  }
  // The longest way through the links in `waiting`, each a call that waits for the next one: { steps }, or `isRound`
  // when they lead back. A link with two arrows is only used once on a way. `isCut` tells that not all were tried.
  function longestChain(version, waiting) {
    const own = new Set(waiting.map((l) => l.id));
    const elements = architectureOf(version.parsed, version.src, false, new Set(version.links.filter((l) => !own.has(l.id)).map((l) => l.id).concat([...(version.without || [])])));
    if (waysRound(elements, 0).length) return { isRound: true, steps: [] };
    const units = elements.filter((e) => !e.children.length);
    const number = new Map(units.map((e, i) => [e, i]));
    const nextOf = (u) => {
      const all = [];
      for (let g = u; g; g = g.parent) for (const on of g.out) if (!isIn(on.to, g) && !isIn(g, on.to)) for (const to of unitsIn(on.to)) if (to !== u) all.push({ id: on.id, to, isBoth: on.way === 'both' });
      return all;
    };
    const known = new Map(), onWay = new Set();
    let tried = 0, isRound = false, isCut = false;
    const from = (u, used) => {
      const key = `${number.get(u)} ${used.join()}`;
      if (known.has(key)) return known.get(key);
      if (onWay.has(u)) { isRound = true; return null; }
      if (++tried > 20000) { isCut = true; return null; }
      onWay.add(u);
      let best = null;
      for (const { id, to, isBoth } of nextOf(u)) {
        if (used.includes(id)) continue;
        const rest = from(to, isBoth ? [...used, id].sort() : used);
        const n = 1 + (rest ? rest.n : 0);
        if (!best || n > best.n) best = { n, u, id, to, rest };
      }
      onWay.delete(u);
      known.set(key, best);
      return best;
    };
    let best = null;
    for (const u of units) { const one = from(u, []); if (one && (!best || one.n > best.n)) best = one; }
    const steps = [];
    for (let one = best; one; one = one.rest) steps.push(one);
    return { isRound, isCut, steps: isRound ? [] : steps };
  }
  const measured = new WeakMap();
  function measuresOf(version) {
    const kept = measured.get(version);
    if (kept && kept.decisions === given.decisions && kept.ruleset === given.ruleset) return kept.all;
    const { elements, links, src, parsed, without = null } = version;
    const name = namesIn(elements);
    const units = elements.filter((e) => !e.children.length);
    const { findings, circles, loops, points } = reviewOf(src, parsed, without, version);
    const byKey = new Map(elements.map((e) => [drawnBy(e), e]));
    const here = (e) => byKey.get(drawnBy(e)) || e;      // the review has its own
    const arrows = links.filter((l) => l.way !== 'open' && !REPLIES.test(l.says) && l.from !== l.to);
    const says = (l) => `${name(l.from)} ${POINTERS[l.way]} ${name(l.to)}`;
    const some = (list, most = 3) => inWords(list, most);
    const count = (id, title, n, more) => ({ id, title, value: n, shown: n ? String(n) : 'none', short: '', parts: [], mark: { elements: [], links: [] }, ...more });
    const unsaid = (id, title, short, how) => ({ ...count(id, title, 0, { short, how }), value: null, shown: NOT_SAID });
    const covered = (id, title, n, of, more) => ({ ...count(id, title, n, more), of, shown: of ? `${n} of ${of}` : 'none' });
    const all = [];

    // Who leads to how many, and who is led to by how many.
    for (const [id, title, side, word, how] of [['in', 'Highest fan-in', 'in', 'from', 'How many others have an arrow to it.'], ['out', 'Highest fan-out', 'out', 'to', 'To how many others it has an arrow.']]) {
      const ends = new Map();
      for (const l of arrows) for (const [a, b] of l.way === 'both' ? [[l.from, l.to], [l.to, l.from]] : [[l.from, l.to]]) {
        const [one, other] = side === 'in' ? [b, a] : [a, b];
        if (!ends.has(one)) ends.set(one, { others: new Set(), links: [] });
        ends.get(one).others.add(other);
        ends.get(one).links.push(l);
      }
      const ranked = elements.filter((e) => ends.has(e)).map((e) => ({ e, ...ends.get(e) })).sort((a, b) => b.others.size - a.others.size);
      const most = ranked.length ? ranked[0].others.size : 0;
      const top = ranked.filter((r) => r.others.size === most);
      all.push(count(id, title, most, {
        short: !most ? 'There are no arrows' : top.length === 1 ? `${name(top[0].e)}, ${word} ${some([...top[0].others].map(name))}` : some(top.map((r) => name(r.e))),
        how: `${how} An arrow at a group counts for the group, and several between the same two count once. Replies and lines without an arrow aren’t counted.`,
        parts: ranked.slice(0, Math.max(5, Math.min(top.length, 8))).map((r) => ({ text: `${name(r.e)}: ${r.others.size}, ${word} ${some([...r.others].map(name), 8)}`, elements: [r.e], links: r.links })),
        mark: { elements: top.map((r) => r.e), links: top.flatMap((r) => r.links) }
      }));
    }

    const cycles = circles.all;
    const okay = (list, isAll = true) => { const n = list.filter((f) => f.accepted).length; return n ? ` ${n === list.length && isAll ? (n === 1 ? 'It is' : 'All are') : `${n} of them ${n === 1 ? 'is' : 'are'}`} accepted in the diagram.` : ''; };
    all.push(count('cycles', 'Cycles', cycles.length, {
      ...(circles.isAll ? {} : { shown: `${cycles.length} or more` }),
      short: cycles.length ? some(cycles.map((f) => f.names.join(', ')), 2) : 'No arrows lead back',
      how: `Every way that leads back to where it starts, once for the elements it goes through. The review lists the shortest ones.${circles.isAll ? '' : ' There are more than can be counted.'}${loops ? ' Those through a decision aren’t counted.' : ''}${okay(cycles, circles.isAll)}`,
      parts: cycles.slice(0, 20).map((f) => ({ text: f.about.replace(/ \(lines? [^)]*\)\.$/, ''), elements: f.elements.map(here), links: f.links })).concat(cycles.length > 20 ? [{ text: `And ${cycles.length - 20} more`, elements: [], links: [] }] : [])
    }));

    const waiting = waitingIn(version);
    const chain = longestChain(version, waiting);
    const way = chain.steps.map(({ u, id, to }) => ({ u: here(u), to: here(to), link: links.find((l) => l.id === id) }));
    const onWay = way.length ? [name(way[0].u), ...way.map((s) => name(s.to))] : [];
    const wayIn = (most) => (onWay.length > most ? [...onWay.slice(0, most - 2), '…', onWay[onWay.length - 1]] : onWay).join(' → ');
    all.push(count('chain', 'Longest chain of calls', way.length, {
      ...(chain.isRound ? { value: null, shown: 'goes round' } : chain.isCut ? { shown: `${way.length} or more` } : {}),
      short: chain.isRound ? 'Calls lead back, so there is no longest one' : wayIn(7) || 'No call that waits is drawn',
      how: 'Calls one after the other, as if each solid arrow waited for an answer. That is taken for granted, as the diagram doesn’t say it. Dotted arrows, those at queues, and those that speak of events or publishing aren’t counted. How long one takes, a drawing can’t tell.',
      parts: way.length ? [{ text: wayIn(30), elements: [way[0].u, ...way.map((s) => s.to)], links: way.map((s) => s.link).filter(Boolean) }] : []
    }));

    const marks = readMarks(version);
    const falls = [...fallsIn(version)].map(([e, hit]) => ({ e, hit })).filter((r) => r.hit.length).sort((a, b) => b.hit.length - a.hit.length);
    const worst = falls.length ? falls[0].hit.length : 0;
    all.push(count('blast', 'Largest blast radius', worst, {
      short: worst ? `${some(falls.filter((r) => r.hit.length === worst).map((r) => name(r.e)))}, for ${worst} of ${units.length - 1} other${units.length === 2 ? '' : 's'}` : 'No failure is passed on',
      how: 'How many others are affected when one element fails, as in “What if this fails?”. Those that wait, or go on with a fallback, a cache or a copy, aren’t counted. That something is a copy can be a guess by its name. Dotted arrows are followed as well.',
      parts: falls.slice(0, 5).map(({ e, hit }) => ({ text: `${name(e)}: ${hit.length}, ${some(hit.map(name), 8)}`, elements: [e, ...hit], links: [] })),
      mark: worst ? { elements: [falls[0].e, ...falls[0].hit], links: [] } : { elements: [], links: [] }
    }));

    all.push(count('points', 'Single points', points.length, {
      short: points.length ? some(points.map(({ element }) => name(here(element)))) : 'None cuts others off',
      how: 'Elements that every way to three or more others goes through, seen from where the arrows begin, as in the review. Those in a mere chain aren’t counted, and neither is one that is drawn as a stack of copies.',
      parts: points.map(({ element, all: cut }) => ({ text: `${name(here(element))}: the only way to ${some(cut.map((e) => name(here(e))), 8)}`, elements: [here(element)], links: [] }))
    }));

    const stores = units.filter(isStore);
    const shared = findings.filter((f) => f.kind === 'shared');
    all.push(!stores.length ? unsaid('shared', 'Shared stores', 'No store is drawn', 'Stores are drawn as cylinders.') : covered('shared', 'Shared stores', shared.length, stores.length, {
      short: shared.length ? some(shared.map((f) => f.names[0])) : 'None is used by several',
      how: `Stores that several others use, other than to read, as in the review. What counts as a store is in the review, under “What is a queue or a store”.${okay(shared)}`,
      parts: shared.map((f) => ({ text: `${f.names[0]}: used by ${some(f.by, 8)}`, elements: f.elements.map(here), links: f.links }))
    }));

    // Between groups, or in or out of one. A line between a group and what is in it crosses nothing.
    const groupsOf = (e) => { const own = []; for (let g = e.isGroup ? e : e.parent; g; g = g.parent) own.push(g); return own; };
    const across = links.filter((l) => !REPLIES.test(l.says)).map((l) => { const [a, b] = [groupsOf(l.from), groupsOf(l.to)]; return { l, a: a.find((g) => !b.includes(g)), b: b.find((g) => !a.includes(g)), isIn: isIn(l.from, l.to) || isIn(l.to, l.from) }; }).filter((one) => (one.a || one.b) && !one.isIn);
    if (!elements.some((e) => e.isGroup)) all.push(unsaid('across', 'Lines across boundaries', 'No groups are drawn', 'The boundaries are the groups of the diagram.'));
    else {
      const pairs = new Map();
      for (const one of across) { const key = `${one.a ? name(one.a) : 'outside'} → ${one.b ? name(one.b) : 'outside'}`; pairs.set(key, [...(pairs.get(key) || []), one.l]); }
      const ranked = [...pairs].sort((a, b) => b[1].length - a[1].length);
      all.push(covered('across', 'Lines across boundaries', across.length, links.filter((l) => !REPLIES.test(l.says)).length, {
        short: ranked.length ? some(ranked.map(([key, own]) => `${key}: ${own.length}`)) : 'None leaves its group',
        how: 'Lines from one group to another, or in or out of one. The groups are taken for the boundaries. Replies aren’t counted.',
        parts: ranked.slice(0, 12).map(([key, own]) => ({ text: `${key}: ${some(own.map(says), 6)}`, elements: [], links: own })),
        mark: { elements: [], links: across.map(({ l }) => l) }
      }));
    }

    const spoken = links.map((l) => ({ l, named: PROTOCOLS.filter(([, is]) => is.test(l.says)).map(([word]) => word) })).filter((one) => one.named.length);
    const kinds = [...new Set(spoken.flatMap((one) => one.named))];
    const howNamed = 'Protocols that are written on the lines, such as HTTP, gRPC or AMQP. Those that aren’t written can’t be counted, so this is at least how many there are.';
    all.push(!kinds.length ? unsaid('protocols', 'Protocols named', 'No line names one', howNamed) : count('protocols', 'Protocols named', kinds.length, {
      short: `${some(kinds, 5)}, on ${spoken.length} of ${links.length} line${links.length === 1 ? '' : 's'}`, how: howNamed,
      parts: kinds.map((word) => { const own = spoken.filter((one) => one.named.includes(word)).map(({ l }) => l); return { text: `${word}: ${some(own.map(says), 6)}`, elements: [], links: own }; })
    }));

    const silent = links.filter((l) => !l.says);
    all.push(covered('silent', 'Lines without words', silent.length, links.length, {
      short: silent.length ? some(silent.map(says), 2) : links.length ? 'All lines say something' : 'There are no lines',
      how: 'Lines with nothing written on them, so the diagram doesn’t say what goes over them.',
      parts: silent.slice(0, 12).map((l) => ({ text: says(l), elements: [], links: [l] })).concat(silent.length > 12 ? [{ text: `And ${silent.length - 12} more`, elements: [], links: [] }] : []),
      mark: { elements: [], links: silent }
    }));

    const linked = decisionsIn(version, without).all;
    const old = linked.filter((d) => d.state === 'outdated');
    const held = new Map();   // element: the decisions about it
    for (const d of linked) if (d.state !== 'outdated') for (const t of d.targets) if (t.element) for (const e of unitsIn(t.element)) held.set(e, [...(held.get(e) || []), d.id]);
    const howDecided = `Elements that a decision is linked to, or their group.${old.length ? ` ${some(old.map((d) => d.id))} ${old.length === 1 ? 'is' : 'are'} outdated, and not counted.` : ''} One for an arrow counts for the arrow, and one for the whole diagram for no element.`;
    const bare = units.filter((e) => !held.has(e));
    all.push(!linked.length ? unsaid('decided', 'Elements with a decision', 'The diagram names no decision', howDecided) : covered('decided', 'Elements with a decision', held.size, units.length, {
      short: bare.length ? `Without: ${some(bare.map(name), 4)}` : 'All have one', how: howDecided,
      parts: [...held].map(([e, ids]) => ({ text: `${name(e)}: ${inWords([...new Set(ids)])}`, elements: [e], links: [] })).concat(bare.length ? [{ text: `Without: ${some(bare.map(name), 12)}`, elements: [], links: [] }] : []),
      mark: { elements: [...held.keys()], links: [] }
    }));

    // A call that says what happens when no answer comes: on its arrow, at who calls, or by another arrow to fall back on.
    const isHandled = (l) => {
      if (HANDLES.test(l.says)) return `“${l.says}”`;
      for (let e = l.from; e; e = e.parent) for (const [key, value] of e.props) if (HANDLING.has(key) && !/^(?:false|no|none|0|null|)$/i.test(value)) return `${name(e)} has “${key}: ${value}”`;
      const mark = marks.find((m) => !m.why && m.kind === 'not essential' && m.what === l.to && m.whom === l.from);
      if (mark) return `it isn’t essential, says line ${mark.line}`;
      const swap = arrows.filter((o) => o !== l && o.from === l.from).map((o) => ({ o, said: saidOf(marks, o.to, l.to) })).find(({ said }) => said && said.kind === 'substitute');
      if (swap) return `${name(swap.o.to)} can take over, says line ${swap.said.line}`;
      const other = arrows.find((o) => o !== l && o.from === l.from && FALLS_BACK.test(o.says));
      return other ? `it can fall back on ${name(other.to)}` : '';
    };
    const handled = waiting.map((l) => ({ l, how: isHandled(l) }));
    const [safe, open] = [handled.filter((one) => one.how), handled.filter((one) => !one.how)];
    const howHandled = 'Calls that say what happens when no answer comes: a timeout, a retry, a circuit breaker, a fallback or a bulkhead, on the arrow or as a property of who calls, or a mark that it isn’t essential. The calls are those of the longest chain. Whether the code does so, a drawing can’t tell.';
    all.push(!waiting.length ? unsaid('handled', 'Calls with failure handling', 'No call that waits is drawn', howHandled) : !safe.length ? unsaid('handled', 'Calls with failure handling', `None of ${waiting.length} says how`, howHandled) : covered('handled', 'Calls with failure handling', safe.length, waiting.length, {
      short: open.length ? `Without: ${some(open.map(({ l }) => says(l)), 3)}` : 'All say how', how: howHandled,
      parts: safe.slice(0, 12).map(({ l, how }) => ({ text: `${says(l)}: ${how}`, elements: [], links: [l] })).concat(open.length ? [{ text: `Without: ${some(open.map(({ l }) => says(l)), 12)}`, elements: [], links: [] }] : []),
      mark: { elements: [], links: safe.map(({ l }) => l) }
    }));

    for (const m of all) if (!m.mark.elements.length && !m.mark.links.length) m.mark = { elements: [...new Set(m.parts.flatMap((p) => p.elements))], links: m.parts.flatMap((p) => p.links) };
    measured.set(version, { decisions: given.decisions, ruleset: given.ruleset, all });
    return all;
  }
  // Two versions side by side: [{ title, was, now, change, at }].
  function measureChanges(was, now) {
    const before = new Map(measuresOf(was).map((m) => [m.id, m]));
    return measuresOf(now).map((m) => {
      const old = before.get(m.id);
      return { title: m.title, was: old.shown, now: m.shown, at: m.short, isSame: old.shown === m.shown, change: m.value === null || old.value === null ? '' : change(old.value, m.value) };
    });
  }
  // What could be drawn instead, for each kind of finding. A change is only offered once Mermaid reads it as it
  // is meant: the links that go and come are just those, and all else is as it was. Which one is right, the
  // drawing can't tell, so each says what it costs. `ways` gives the choices it leaves, and `plan` what to do:
  // the links to take out, the elements to `make`, the lines to `add`, and which links these are.
  // What an element says, without the tags that only say how it looks. `headOf` is its first line: what comes after it
  // is mostly a description, as in <b>Cloud broker</b><br>keeps events for 7 days.
  const LOOK_TAGS = /<\/?(?:b|i|u|s|em|strong|small|big|sub|sup|code|span|font|p|div)(?:\s[^<>]*)?>/gi;
  const cleaned = (text) => text.replace(LOOK_TAGS, '').replace(/\s+/g, ' ').trim();
  const wordOf = (e) => cleaned((e.label && !e.isGroup ? e.label : calledSo(e)).replace(/\s*<br\s*\/?>\s*/gi, ' '));
  const headOf = (e) => (e.label && !e.isGroup && e.label.split(/<br\s*\/?>/i).map(cleaned).find((line) => SAYS_SOMETHING.test(line))) || wordOf(e);

  /* ---------- What changed since another version ---------- */
  // For flowcharts. The version before is a text: the diagram as it was last saved, or another file. Its rules
  // are checked against both versions. The rules of the new one alone would not do, as a change could take out
  // the rule that it breaks. What is said here is what the drawings show. That an element was renamed is only
  // likely, so that is said, and can be taken back.

  // What stands for an element in both versions. A group without a name of its own gets a number from Mermaid,
  // which can be another one in the next version, so that one goes by its title.
  const standsFor = (e) => (e.isGroup ? `s:${/^subGraph\d+$/.test(e.name) ? e.label : e.name}` : `n:${e.name}`);
  const drawnBy = (e) => (e.isGroup ? 's:' : 'n:') + e.name;
  const wholeName = (e) => (e.isGroup || !e.label || e.label === e.name ? calledSo(e) : `${e.name} “${e.label.replace(/\s*<br\s*\/?>\s*/gi, ' ')}”`);
  const POINTERS = { on: '→', both: '↔', open: '—' };
  const linkWords = (l) => `${calledSo(l.from)} ${POINTERS[l.way]} ${calledSo(l.to)}`;
  const STROKES = { dotted: 'dotted', thick: 'thick', normal: 'plain' };

  // A version: its elements, and all links between them, also those without an arrow. `key` stands for a link
  // while the text is edited: between which two it is, which way, and the how-manyth.
  function versionOf(src, parsed) {
    const elements = architectureOf(parsed, src, false);
    const byName = new Map(elements.map((e) => [e.name, e]));
    const at = new Map(syntaxNodes(parsed.ast).filter((n) => n.type === 'Edge').map((n) => [n.id, n.range]));
    const count = new Map();
    const links = [];
    for (const e of (parsed.model && parsed.model.edges) || []) {
      const way = wayNow(e), range = at.get(e.ast);
      const ends = [byName.get(e.start), byName.get(e.end)];
      if (!way || !range || ends.includes(undefined)) continue;
      const [from, to] = way === 'back' ? ends.reverse() : ends;
      const isOneWay = way === 'on' || way === 'back';
      const same = JSON.stringify([isOneWay ? 'on' : way, standsFor(from), standsFor(to)]);
      count.set(same, (count.get(same) || 0) + 1);
      links.push({ id: e.ast, key: `${same}${count.get(same)}`, from, to, way: isOneWay ? 'on' : way, stroke: e.stroke || 'normal', says: String(e.text || '').trim(), start: range.start, line: lineOf(src, range.start), text: src.slice(range.start, range.end).trim() });
    }
    for (const e of elements) e.line = e.start < 0 ? 0 : lineOf(src, e.start);
    return { src, parsed, elements, links };
  }

  // Which element of the version before is which now: `twins`, and those of them that are only likely to be
  // the same, `renamed`. `apart` has the pairs that the user says are two different ones.
  function twinsOf(was, now, apart) {
    const after = new Map(now.elements.map((e) => [standsFor(e), e]));
    const twins = new Map();
    for (const e of was.elements) if (after.has(standsFor(e))) twins.set(e, after.get(standsFor(e)));
    const taken = new Set(twins.values());
    const gone = was.elements.filter((e) => !twins.has(e)), come = now.elements.filter((e) => !taken.has(e));
    const said = (e) => (e.label || e.name).trim().toLowerCase();
    // The links of an element, as long as they all lead to elements that are known in both.
    const around = (links, e, known) => {
      const all = links.filter((l) => l.from === e || l.to === e);
      const others = all.map((l) => [l.way === 'on' ? (l.from === e ? 'to' : 'from') : l.way, known(l.from === e ? l.to : l.from)]);
      return all.length > 1 && others.every(([, one]) => one) ? JSON.stringify(others.map(([way, one]) => `${way} ${standsFor(one)}`).sort()) : '';
    };
    const back = new Map([...twins].map(([a, b]) => [b, a]));
    const renamed = [];
    for (const [why, before, later] of [
      ['label', said, said],
      ['links', (e) => around(was.links, e, (one) => twins.get(one)), (e) => around(now.links, e, (one) => (back.has(one) ? one : null))]
    ]) {
      const signs = (list, sign) => list.reduce((all, e) => { const s = sign(e); if (s) all.set(`${e.isGroup} ${s}`, [...(all.get(`${e.isGroup} ${s}`) || []), e]); return all; }, new Map());
      const [a, b] = [signs(gone.filter((e) => !twins.has(e)), before), signs(come.filter((e) => !taken.has(e)), later)];
      for (const [sign, [one, ...more]] of a) {
        const [other, ...others] = b.get(sign) || [];
        const pair = other && `${standsFor(one)} ${standsFor(other)}`;
        if (!other || more.length || others.length || apart.has(pair)) continue;
        twins.set(one, other);
        taken.add(other);
        renamed.push({ was: one, now: other, why, pair });
      }
    }
    return { twins, renamed, gone: gone.filter((e) => !twins.has(e)), come: come.filter((e) => !taken.has(e)) };
  }

  // Each link of the version before with the one it is now, or null. Those that are the same in more are
  // found first: also as to their text and line, then without these, then turned around, then any other way.
  function linkPairs(was, now, twins) {
    const place = new Map(now.elements.map((e, i) => [e, i]));
    const between = (a, b) => [place.get(a), place.get(b)].sort((x, y) => x - y).join();
    const free = new Map();
    for (const l of now.links) { const k = between(l.from, l.to); free.set(k, [...(free.get(k) || []), l]); }
    const pairs = new Map();
    const isSame = (l, m) => l.way === m.way && ((twins.get(l.from) === m.from && twins.get(l.to) === m.to) || (l.way !== 'on' && twins.get(l.from) === m.to && twins.get(l.to) === m.from));
    for (const fits of [(l, m) => isSame(l, m) && l.says === m.says && l.stroke === m.stroke, (l, m) => isSame(l, m) && l.says === m.says, isSame, (l, m) => l.way === m.way, () => true]) {
      for (const l of was.links) {
        if (pairs.has(l) || !twins.has(l.from) || !twins.has(l.to)) continue;
        const list = free.get(between(twins.get(l.from), twins.get(l.to))) || [];
        const i = list.findIndex((m) => fits(l, m));
        if (i >= 0) pairs.set(l, list.splice(i, 1)[0]);
      }
    }
    return { pairs, added: now.links.filter((m) => (free.get(between(m.from, m.to)) || []).includes(m)), removed: was.links.filter((l) => !pairs.has(l)) };
  }

  // The rules of the version before: how they were, how they are now, and whether this version still has them.
  function ruleChanges(was, now, twins, renamed, without) {
    const plain = (text) => text.replace(/\s+/g, ' ').trim().toLowerCase();
    const free = new Set(checkRules(now.src, now.parsed, 'flowchart-v2', without));
    const written = new Map();
    const pairUp = (fits) => { for (const r of was.rules) if (!written.has(r)) for (const own of free) if (fits(r, own)) { written.set(r, own); free.delete(own); break; } };
    pairUp((r, own) => plain(r.said) === plain(own.said));
    pairUp((r, own) => !!r.kind && r.kind === own.kind && plain(r.names[0] || '') === plain(own.names[0] || ''));
    const drawn = new Map();
    const drawing = (which, noDotted) => {
      const key = `${which === was} ${noDotted}`;
      if (!drawn.has(key)) drawn.set(key, architectureOf(which.parsed, which.src, noDotted, which === now ? without : null));
      return drawn.get(key);
    };
    const nowFor = new Map([...twins].map(([a, b]) => [standsFor(a), standsFor(b)]));
    const all = was.rules.map((before) => {
      const rule = { ...before, state: 'unread', why: before.why, routes: [] };
      const own = written.get(before) || null;
      if (before.state !== 'unread') {
        // Its names say which elements were meant then. A name can be another element's by now.
        const elements = drawing(now, rule.noDotted);
        const then = rule.names.map((name) => meantBy(name, drawing(was, rule.noDotted)));
        const meant = then.map((e) => (typeof e === 'string' ? e : elements.find((one) => standsFor(one) === nowFor.get(standsFor(e))) || null));
        judge(rule, elements, meant, now.src);
        rule.gone = rule.names.filter((_, i) => meant[i] === null);
        rule.taken = renamed.filter((r) => then.some((e) => typeof e === 'object' && standsFor(e) === standsFor(r.was)));
      }
      return { before, rule, own, isSame: !!own && plain(own.said) === plain(before.said), hasReason: !own || plain(own.because) === plain(before.because) };
    });
    return { all, fresh: [...free] };
  }

  // All that is different. Each change is a row for the panel: { key, chip, tone, title, sub, about, … }, with
  // the lines and the parts it is about in this version, and what it was in the one before.
  function changesOf(was, now, apart, without) {
    const { twins, renamed, gone, come } = twinsOf(was, now, apart);
    const { pairs, added, removed } = linkPairs(was, now, twins);
    const there = (one) => ({ line: one.line, text: one.text || lineText(was.src, one.line) });
    const places = (list) => [...new Set(list.map((one) => one.line).filter(Boolean))].sort((a, b) => a - b);
    const styled = (l) => [l.stroke !== 'normal' && STROKES[l.stroke], l.says && `“${l.says}”`].filter(Boolean).join(', ');
    const what = (e) => (e.isGroup ? 'Group' : 'Element');
    const rows = { added: [], removed: [], changed: [] };
    // What isn't as it was, in the one version and in the other: links by their ids, and elements.
    const [unlikeWas, unlikeNow] = [new Set([...removed.map((l) => l.id), ...gone]), new Set([...added.map((l) => l.id), ...come])];
    // `parts` is what stands out in the drawing now. `was` is for the version before, where that isn't just the same.
    const back = new Map([...twins].map(([a, b]) => [b, a]));
    for (const l of added) rows.added.push({ key: `+${l.key}`, chip: 'Added', tone: 'added', title: linkWords(l), sub: styled(l) || 'Link', about: '', lines: [l.line], parts: [l.id], was: [l.from, l.to].filter((e) => back.has(e)).map((e) => drawnBy(back.get(e))), link: l });
    for (const e of come) rows.added.push({ key: `+${standsFor(e)}`, chip: 'Added', tone: 'added', title: wholeName(e), sub: e.parent ? `${what(e)} in ${calledSo(e.parent)}` : what(e), about: '', lines: places([e]), parts: [drawnBy(e)] });
    for (const l of removed) rows.removed.push({ key: `-${l.key}`, chip: 'Removed', tone: 'removed', title: linkWords(l), sub: styled(l) || 'Link', about: '', lines: [], parts: [l.from, l.to].filter((e) => twins.has(e)).map((e) => drawnBy(twins.get(e))), was: [l.id], there: there(l) });
    for (const e of gone) rows.removed.push({ key: `-${standsFor(e)}`, chip: 'Removed', tone: 'removed', title: wholeName(e), sub: e.parent ? `${what(e)} in ${calledSo(e.parent)}` : what(e), about: '', lines: [], parts: [], was: [drawnBy(e)], there: there({ line: e.line }) });
    for (const { was: a, now: b, why, pair } of renamed) {
      rows.changed.push({ key: `=${pair}`, chip: 'Likely', tone: 'likely', title: `${calledSo(a)} is now ${calledSo(b)}`, sub: 'Renamed', about: why === 'label' ? 'Both have the same label, so they are taken for one element.' : 'Both have the same links, so they are taken for one element.', lines: places([b]), parts: [drawnBy(b)], there: there({ line: a.line }), pair });
    }
    for (const [l, m] of pairs) {
      const isTurned = l.way === 'on' && m.way === 'on' && twins.get(l.from) !== m.from;
      const said = [
        isTurned && `turned around: it was ${linkWords(l)}`,
        l.way !== m.way && (m.way === 'both' ? `goes both ways now: it was ${linkWords(l)}` : m.way === 'open' ? `has no arrow now: it was ${linkWords(l)}` : `goes one way now: it was ${linkWords(l)}`),
        l.stroke !== m.stroke && `${STROKES[m.stroke] || m.stroke} now, was ${STROKES[l.stroke] || l.stroke}`,
        l.says !== m.says && (!l.says ? `says “${m.says}” now` : !m.says ? `no longer says “${l.says}”` : `says “${m.says}” now, was “${l.says}”`)
      ].filter(Boolean);
      if (said.length) { unlikeWas.add(l.id); unlikeNow.add(m.id); }
      if (said.length) rows.changed.push({ key: `~${m.key}`, chip: 'Changed', tone: 'changed', title: linkWords(m), sub: isTurned ? 'Turned around' : l.way !== m.way ? 'Another direction' : 'Link', about: `It ${said.map((one) => (/^(?:turned|dotted|thick|plain)/.test(one) ? (one.startsWith('turned') ? `was ${one}` : `is ${one}`) : one)).join(', and ')}.`, lines: [m.line], parts: [m.id], there: there(l) });
    }
    // Those that moved the same way together. When a group is gone, what was in it doesn't count as moved.
    const moves = new Map();
    for (const [a, b] of twins) {
      const from = a.parent, to = b.parent;
      if ((from ? twins.get(from) : null) !== to || (from && !twins.has(from) && to)) {
        for (const e of [a, from]) if (e) unlikeWas.add(e);
        for (const e of [b, to]) if (e) unlikeNow.add(e);
        let up = from;
        while (up && !twins.has(up)) up = up.parent;
        if (from && !twins.has(from) && (up ? twins.get(up) : null) === to) continue;
        const way = [from ? calledSo(from) : '', to ? calledSo(to) : ''];
        moves.set(way.join('\n'), [...(moves.get(way.join('\n')) || []), b]);
      }
      const [readWas, readNow] = [a, b].map(readingOf), isOther = readWas.is !== readNow.is;
      if (a.shape !== b.shape || isOther) { unlikeWas.add(a); unlikeNow.add(b); }
      const isRenamed = renamed.some((r) => r.now === b);
      // The rules, the review and the failures go by what it counts as, so a change there is never without a word.
      // Another shape has a row of its own, which says it.
      const isByShape = a.shape !== b.shape && !a.isGroup && !isRenamed && [readWas, readNow].every((r) => !r.isSaid && ['shape', ''].includes(r.from));
      if (isOther && !isByShape) {
        const saidAt = readNow.from === 'confirmed' ? b.confirmed.map((c) => c.line) : [];
        rows.changed.push({ key: `k${standsFor(b)}`, chip: 'Changed', tone: saidAt.length ? 'likely' : 'changed', title: wholeName(b), sub: readNow.is ? `Counts as ${KIND_WORDS[readNow.is]} now` : `No longer counts as ${KIND_WORDS[readWas.is]}`, about: `It ${asKnown(readNow)}. Before, it ${asKnown(readWas).replace(/^counts/, 'counted')}. The rules, the review and what a failure reaches go by that.`, lines: saidAt.length ? saidAt : places([b]), parts: [drawnBy(b)], there: there({ line: a.line }) });
      }
      if (!a.isGroup && a.shape !== b.shape && !isRenamed) rows.changed.push({ key: `o${standsFor(b)}`, chip: 'Changed', tone: 'changed', title: wholeName(b), sub: 'Another shape', about: 'It is drawn as another shape. For the review, a cylinder is a store, one that lies is a queue, and a diamond a decision.', lines: places([b]), parts: [drawnBy(b)], there: there({ line: a.line }) });
      // Its properties, apart from those that say how it is drawn.
      const own = [...new Set([...a.props.keys(), ...b.props.keys()])].filter((key) => !LOOK_PROPS.has(key) && a.props.get(key) !== b.props.get(key));
      if (own.length) {
        unlikeWas.add(a); unlikeNow.add(b);
        rows.changed.push({ key: `@${standsFor(b)}`, chip: 'Changed', tone: 'changed', title: wholeName(b), sub: own.length === 1 ? 'Another property' : 'Other properties', about: `${own.map((key) => (!a.props.has(key) ? `“${key}” is new: ${b.props.get(key)}` : !b.props.has(key) ? `“${key}” is gone, and was ${a.props.get(key)}` : `“${key}” is ${b.props.get(key)} now, and was ${a.props.get(key)}`)).join('. ')}.`, lines: [...new Set(own.filter((key) => b.propAt.has(key)).map((key) => lineOf(now.src, b.propAt.get(key))))].sort((x, y) => x - y), parts: [drawnBy(b)], there: there({ line: a.line }) });
      }
      const [before, after] = [a, b].map((e) => (e.label || e.name).trim());
      if (before !== after && (a.label || b.label || !isRenamed) && !(a.isGroup && standsFor(a) !== standsFor(b))) rows.changed.push({ key: `"${standsFor(b)}`, chip: 'Changed', tone: 'changed', title: calledSo(b), sub: 'Another label', about: `It says “${after}” now, and was “${before}”.`, lines: places([b]), parts: [drawnBy(b)], there: there({ line: a.line }) });
    }
    for (const [way, all] of moves) {
      const [from, to] = way.split('\n');
      const isOne = all.length === 1;
      rows.changed.push({ key: `>${way}`, chip: 'Moved', tone: 'changed', title: inWords(all.map(calledSo)), sub: from && to ? `From ${from} to ${to}` : to ? `Into ${to}` : `Out of ${from}`, about: `${isOne ? 'It is' : 'They are'} ${to ? `in the group ${to}` : 'in no group'} now, and ${isOne ? 'was' : 'were'} ${from ? `in ${from}` : 'in none'}.`, lines: places(all), parts: all.map(drawnBy) });
    }

    const rules = ruleChanges(was, now, twins, renamed, without);
    const nowCalled = new Map([...twins].map(([a, b]) => [calledSo(a), calledSo(b)]));
    const called = (names) => names && names.map((name) => nowCalled.get(name) || name);
    const reviews = [was.review, reviewOf(now.src, now.parsed, without, versionWithout(now, without))];
    const [findingsWas, findingsNow] = reviews.map(allOutIn);
    const known = new Set(findingsWas.map((f) => keyOf(f.kind, called(f.names), called(f.by))));
    const still = new Set(findingsNow.map((f) => f.key));
    // One is only new, or gone, when something that it rests on isn't as it was: with too many circles to look at,
    // which ones were found hangs on the order of the lines.
    for (const id of without) for (const [l, m] of pairs) if (m.id === id) unlikeWas.add(l.id);
    const [namesWas, namesNow] = [unlikeWas, unlikeNow].map((all) => new Set([...all].filter((one) => typeof one === 'object').map(standsFor)));
    const rests = (f, ids, names) => f.links.some((l) => ids.has(l.id)) || f.elements.some((e) => names.has(standsFor(e)));
    // One new link can close many circles. Told are those that the review lists, and enough of the others to see
    // each thing that isn't as it was in one. `more` is how many are left out.
    const toTell = (list, { findings: listed }, ids, names) => {
      const seen = new Set();
      const told = [];
      let more = 0;
      for (const f of list) {
        const own = [...f.links.map((l) => l.id).filter((id) => ids.has(id)), ...f.elements.map(standsFor).filter((e) => names.has(e))];
        if (f.kind === 'cycle' && !listed.includes(f) && own.every((one) => seen.has(one))) { more++; continue; }
        if (f.kind === 'cycle') for (const one of own) seen.add(one);
        told.push(f);
      }
      return [told, more];
    };
    const [fresh, moreFresh] = toTell(findingsNow.filter((f) => !known.has(f.key) && rests(f, unlikeNow, namesNow)), reviews[1], unlikeNow, namesNow);
    const [over, moreOver] = toTell(findingsWas.filter((f) => !still.has(keyOf(f.kind, called(f.names), called(f.by))) && rests(f, unlikeWas, namesWas)), reviews[0], unlikeWas, namesWas);
    const findings = { fresh, over, moreFresh, moreOver, isAll: reviews.every((r) => r.circles.isAll) };
    const [acceptedWas, acceptedNow] = [was.src, now.src].map(readAccepted);
    const accepted = acceptedNow.filter((a) => !acceptedWas.some((b) => b.said === a.said && b.because === a.because));
    // A mark that stops a failure can keep a rule about one, so a new one is told as well.
    const [markedWas, markedNow] = [was, now].map((v) => readMarks(v).filter((m) => !m.why && m.kind !== 'no substitute'));
    const marked = markedNow.filter((m) => !markedWas.some((o) => o.kind === m.kind && standsFor(o.what) === standsFor(m.what) && standsFor(o.whom) === standsFor(m.whom)));
    const broken = (list) => list.filter((r) => r.state === 'broken').length;
    const size = (v, isGroup) => v.elements.filter((e) => e.isGroup === isGroup).length;
    const standards = standardChanges(was, now, without, twins);
    const decided = decisionChanges(was, now, without, twins, unlikeWas, unlikeNow);
    return {
      rows, rules, findings, accepted, marked, standards, decided, twins,
      counts: [
        ['Elements', size(was, false), size(now, false)], ['Groups', size(was, true), size(now, true)],
        ['Links', was.links.length, now.links.filter((l) => !without.has(l.id)).length],
        ['Broken rules', broken(was.rules), broken(rules.all.map((r) => r.rule))],
        ...(standards ? [['Ruleset cases', standards.before, standards.after, standards.isAll]] : []),
        ...(decided ? [['Decisions to reconsider', decided.before, decided.after]] : [])
      ]
    };
  }
  const LOOK_PROPS = new Set(['shape', 'label', 'w', 'h', 'icon', 'form', 'pos', 'img', 'constraint', 'animate', 'animation', 'curve']);
  // The decisions of both versions, all judged in the new one, also those that it doesn't name any more: taking out
  // the comment doesn't make an assumption hold. Null when neither names one. `isTouched` is for those that are
  // about something that was changed, and `isTold` for those that somebody has to read again because of it.
  function decisionChanges(was, now, without, twins, unlikeWas, unlikeNow) {
    const before = decisionsIn(was);
    const after = decisionsIn(now, without, before.all.map((d) => d.key));
    if (!after.all.length) return null;
    const own = new Map(before.all.map((d) => [d.key, d]));
    const isUnlike = (e) => { const twin = twins.get(e); return !twin || unlikeNow.has(twin) || unlikeWas.has(e) || now.links.some((l) => unlikeNow.has(l.id) && (l.from === twin || l.to === twin)) || was.links.some((l) => unlikeWas.has(l.id) && (l.from === e || l.to === e)); };
    const count = (list) => list.filter((d) => d.state === 'reconsider').length;
    return {
      before: count(before.all), after: count(after.all),
      all: after.all.map((d) => {
        const had = own.get(d.key) || null;
        const touched = !had ? [] : had.targets.filter((t) => !t.why && (t.element ? isUnlike(t.element) : t.links.some((l) => unlikeWas.has(l.id)) || t.ends.some((e) => !twins.has(e))));
        // What could be checked before, and can't be now.
        if (had) d.assumptions.forEach((a, i) => { if (a.state === 'absent' && had.assumptions[i] && ['holds', 'broken'].includes(had.assumptions[i].state)) d.says.push({ state: 'reread', text: `Whether “${a.text}” holds can’t be told any more. ${a.why}`, lines: [] }); });
        if (d.says.length) d.state = DECISION_STATES.find((one) => d.says.some((s) => s.state === one));
        const news = d.says.filter((s) => !had || !had.says.some((h) => h.text.replace(/\(?lines? [\d, and]+\)?/g, '') === s.text.replace(/\(?lines? [\d, and]+\)?/g, '')));
        return { ...d, had, isNew: !had, isUnlinked: !!had && !d.own.length, touched, news, prose: touched.length ? proseOf(d) : '' };
      })
    };
  }
  // The same ruleset in both versions: the cases that are new in each rule, those that are over, and new approvals.
  function standardChanges(was, now, without, twins) {
    const [before, after] = [standardsIn(was), standardsIn(now, without)];
    if (!before || !after) return null;
    const nowFor = new Map([...twins].map(([a, b]) => [standsFor(a), standsFor(b)]));
    const keyNow = (r, c) => JSON.stringify([r.rule.id.toLowerCase(), [...new Set(c.elements.map((e) => nowFor.get(standsFor(e)) || standsFor(e)))].sort()]);
    const count = (all) => all.results.reduce((n, r) => n + openCases(r).length, 0);
    const known = new Set(before.approvals.map((a) => a.key));
    return {
      before: count(before), after: count(after), isAll: [before, after].every((all) => all.results.every((r) => r.isAll !== false)), approvals: after.approvals.filter((a) => !known.has(a.key)),
      all: after.results.map((r, i) => {
        const had = new Set(openCases(before.results[i]).map((c) => keyNow(before.results[i], c)));
        const has = new Set(openCases(r).map((c) => c.key));
        return { rule: r.rule, state: r.state, why: r.why, was: before.results[i].state, isAll: r.isAll !== false && before.results[i].isAll !== false, fresh: openCases(r).filter((c) => !had.has(c.key)), still: openCases(r).filter((c) => had.has(c.key)), over: [...had].filter((key) => !has.has(key)).length };
      })
    };
  }
  const lineText = (src, line) => (line ? src.split('\n')[line - 1].trim() : '');

  // The rules as rows. One that is as it was, in both versions, is only counted.
  function ruleRow({ before, rule, own, isSame, hasReason }) {
    const was = before.state, is = rule.state;
    const isKept = is === 'kept' || is === 'idle';
    const text = !own ? 'This version doesn’t have the rule any more.' : !isSame ? `This version has another rule instead: “${own.said}” (line ${own.line}).` : !hasReason ? 'This version gives another reason for it.' : '';
    const taken = (rule.taken || []).map((r) => `${calledSo(r.now)} is taken for ${calledSo(r.was)} here, as it is likely the same.`).join(' ');
    const missing = rule.gone && rule.gone.length ? `${inWords(rule.gone.map((name) => `“${name}”`))} ${rule.gone.length === 1 ? 'isn’t' : 'aren’t'} there any more.` : '';
    if (isKept && was !== 'broken' && !text && !missing) return null;
    const chip = is === 'broken' ? 'Broken' : is === 'unread' ? 'Not checked' : was === 'broken' ? 'Kept again' : !own ? 'Taken out' : !isSame || !hasReason ? 'Rewritten' : 'No case';
    const says = is === 'broken' ? `${was === 'broken' ? 'It was broken before as well.' : 'This change breaks it.'} ${aboutRoutes(rule)}` : is === 'unread' ? `${was === 'unread' ? 'It couldn’t be checked in the version before' : 'It can’t be told any more'}: ${rule.why}.` : was === 'broken' ? 'It was broken, and holds now.' : is === 'idle' ? 'Nothing leads where it is about now.' : 'It still holds.';
    const links = rule.routes.flatMap((r) => r.links);
    return {
      key: `r${before.line}`, chip, tone: is === 'broken' ? 'broken' : is === 'unread' || (isKept && was !== 'broken') ? 'likely' : 'added', title: before.said,
      sub: is === 'broken' ? (was === 'broken' ? 'Broken before as well' : 'Broken by this change') : !own ? 'Rule taken out' : !isSame ? 'Rule changed' : 'Rule',
      about: [says, missing, taken, text].filter(Boolean).join(' '), lines: [...new Set(links.map((l) => l.line))].sort((a, b) => a - b), parts: links.map((l) => l.id), was: before.routes.flatMap((r) => r.links).map((l) => l.id), there: { line: before.line, text: before.text }, isBreach: is === 'broken' && was !== 'broken'
    };
  }

  // What a failure reaches: the elements that don't affect the same others as before when they fail, as rows.
  const MOST_FALLS = 12;
  function fallRows(was, now, twins) {
    const nowFor = new Map([...twins].map(([a, b]) => [standsFor(a), standsFor(b)]));
    const known = new Set(nowFor.values());
    const [nameWas, nameNow] = [was, now].map((v) => namesIn(v.elements));
    const before = new Map();   // by what stands for the element now, or for one that is gone, by itself
    for (const [e, hit] of fallsIn(was)) before.set(nowFor.get(standsFor(e)) || `gone ${standsFor(e)}`, { e, hit });
    const listed = (e, hit) => [drawnBy(e), ...hit.map(drawnBy)];
    const rows = [];
    for (const [e, hit] of fallsIn(now)) {
      const key = standsFor(e), had = before.get(key);
      before.delete(key);
      const has = new Set(hit.map(standsFor)), hadThem = new Set(had ? had.hit.map((one) => nowFor.get(standsFor(one))) : []);
      const come = hit.filter((one) => !hadThem.has(standsFor(one))), gone = had ? had.hit.filter((one) => !has.has(nowFor.get(standsFor(one)))) : [];
      if (!come.length && !gone.length) continue;
      const told = [
        come.length && `${had ? 'Only now: ' : 'It affects '}${inWords(come.map((one) => `${nameNow(one)}${had && !known.has(standsFor(one)) ? ' (new)' : ''}`), 8)}.`,
        gone.length && `No longer: ${inWords(gone.map((one) => `${nameWas(one)}${nowFor.has(standsFor(one)) ? '' : ' (taken out)'}`), 8)}.`
      ].filter(Boolean).join(' ');
      rows.push({
        key: `x${key}`, chip: !had ? 'New' : !gone.length ? 'More' : !come.length ? 'Fewer' : 'Others', tone: come.length ? 'likely' : 'changed', title: `If ${nameNow(e)} fails`,
        sub: had ? `Affects ${hit.length || 'none'} now, ${had.hit.length || 'none'} before` : `New, and affects ${hit.length}`, about: told, lines: [], parts: listed(e, hit), was: had ? listed(had.e, had.hit) : [],
        fails: { key, was: had ? standsFor(had.e) : '' }, size: come.length * 2 + gone.length
      });
    }
    for (const [key, { e, hit }] of before) {
      if (hit.length && key.startsWith('gone ')) rows.push({ key: `x${key}`, chip: 'Gone', tone: 'changed', title: `If ${nameWas(e)} fails`, sub: `Taken out, and affected ${hit.length}`, about: `It affected ${inWords(hit.map(nameWas), 8)}.`, lines: [], parts: [], was: listed(e, hit), fails: { key: '', was: standsFor(e) }, size: hit.length });
    }
    rows.sort((a, b) => b.size - a.size);
    const left = rows.length - MOST_FALLS;
    return left <= 1 ? rows : [...rows.slice(0, MOST_FALLS), { key: 'x more', chip: 'More', tone: 'changed', title: `${left} other elements`, sub: 'With smaller differences', about: 'Pick one of them in the diagram, and ask what happens if it fails.', lines: [], parts: [], was: [] }];
  }

  // What is different in `now`, a version, since `was`, one with its rules and its review: rows in parts, for the panel, the
  // report and the command line. `apart` has pairs that only look like one element renamed, and `left` the ids of links
  // that are left out. A drawing that lacks a line is `isPartial`.
  // `others` has the other diagrams of the project, when there is one.
  const ELSEWHERE = 'In the other diagrams';
  function differencesOf(was, now, { apart = new Set(), left = new Set(), others = null, isPartial = false } = {}) {
    const found = changesOf(was, now, apart, left);
    const ruleRows = found.rules.all.map(ruleRow).filter(Boolean);
    const fresh = found.rules.fresh.map((r) => ({ key: `R${r.line}`, chip: 'New rule', tone: r.state === 'broken' ? 'broken' : r.state === 'unread' ? 'likely' : 'added', title: r.said, sub: { kept: 'It holds', idle: 'Nothing leads where it is about', broken: 'It is broken', unread: 'It isn’t checked' }[r.state], about: r.state === 'broken' ? aboutRoutes(r) : r.state === 'unread' ? `${r.why[0].toUpperCase()}${r.why.slice(1)}.` : 'The version before doesn’t have this rule.', lines: [r.line], parts: r.routes.flatMap((one) => one.links.map((l) => l.id)) }));
    const stands = [
      ...found.findings.fresh.map((f) => ({ key: `f${f.key}`, chip: FINDINGS[f.kind].basis, tone: FINDINGS[f.kind].basis === 'Fact' ? 'added' : 'likely', title: `New: ${FINDINGS[f.kind].title.toLowerCase()}`, sub: f.names.join(', '), isNames: true, about: `${f.about}${f.accepted ? ` It is accepted: ${f.accepted.because || 'without a reason'}.` : ''}`, lines: [...new Set(f.links.map((l) => l.line))], parts: [...f.elements.map(drawnBy), ...f.links.map((l) => l.id)] })),
      ...found.findings.over.map((f) => ({ key: `F${f.key}`, chip: 'Gone', tone: 'changed', title: `No longer: ${FINDINGS[f.kind].title.toLowerCase()}`, sub: f.names.join(', '), isNames: true, about: `In the version before: ${f.about}`, lines: [], parts: [], was: [...f.elements.map(drawnBy), ...f.links.map((l) => l.id)] })),
      ...[[found.findings.moreFresh, 'New', 'likely'], [found.findings.moreOver, 'Gone', 'changed']].filter(([n]) => n).map(([n, chip, tone]) => ({ key: `more ${chip}`, chip, tone, title: `${n} more circular ${n === 1 ? 'dependency' : 'dependencies'}`, sub: 'By the same changes', about: 'Every change that takes part is in one of those above as well.', lines: [], parts: [] })),
      ...found.marked.map((m) => ({ key: `m${m.line}`, chip: 'Marked', tone: 'likely', title: markWords(m), sub: 'A new exception', about: `${m.kind === 'substitute' ? `So a failure of ${wordOf(m.whom)} doesn’t reach those that have an arrow to both` : `So a failure of ${wordOf(m.what)} doesn’t reach ${wordOf(m.whom)}, nor who depends on it`}. ${m.because ? `The reason given: ${m.because}` : 'No reason is given.'}`, lines: [m.line], parts: [drawnBy(m.what), drawnBy(m.whom)] })),
      ...found.accepted.map((a) => ({ key: `a${a.line}`, chip: 'Accepted', tone: 'likely', title: a.said, sub: 'A new exception', about: a.because ? `The reason given: ${a.because}` : 'No reason is given.', lines: [a.line], parts: [] }))
    ];
    const { standards } = found;
    const standardRows = !standards ? [] : [
      // One that can't be checked is only left out when that was so before, and then it is counted at the end.
      ...standards.all.filter((s) => s.fresh.length || s.still.length || s.over || (s.state === 'unread' && s.was !== 'unread')).map(({ rule, state: is, why, isAll, fresh: news, still, over }) => ({
        key: `S${rule.id}`, chip: is === 'unread' ? 'Not certain' : !news.length && !still.length ? 'Kept again' : rule.severity === 'error' ? 'Error' : 'Warning', tone: is === 'unread' ? 'likely' : !news.length && !still.length ? 'added' : rule.severity === 'error' ? 'broken' : 'likely',
        title: [rule.id, rule.description].filter(Boolean).join(': '), sub: is === 'unread' ? 'It can’t be told any more' : news.length ? 'Broken by this change' : still.length ? 'Broken before as well' : 'It was broken before',
        about: [is === 'unread' && `${why[0].toUpperCase()}${why.slice(1)}.`, news.length && textsOf(news), still.length && `${news.length ? 'Before as well' : 'As before'}: ${textsOf(still)}`, over && `${over} case${over === 1 ? ' is' : 's are'} over or approved now.`, !isAll && is !== 'unread' && 'There are more ways round than can be looked at, so these aren’t all, and which ones are new isn’t certain.'].filter(Boolean).join(' '),
        lines: [...new Set([...(news.length ? news : still)].flatMap((c) => c.lines))].sort((a, b) => a - b), parts: [...new Set((news.length ? news : still).flatMap((c) => [...c.elements.map(drawnBy), ...c.links.map((l) => l.id)]))], isBreach: news.length > 0
      })),
      ...standards.approvals.map((a) => ({ key: `P${a.line}`, chip: 'Approved', tone: 'likely', title: a.id, sub: 'A new approval', about: `By ${a.owner} until ${a.until}: ${a.because}`, lines: [a.line], parts: [] }))
    ];
    const version = versionWithout(now, left);
    // A decision that is as it was, or that is checked and holds, is left out.
    const decidedRows = (found.decided ? found.decided.all : []).map((d) => {
      const isWorse = ['reconsider', 'outdated'].includes(d.state) && (!d.had || d.had.state !== d.state);
      const isOver = d.had && d.had.state === 'reconsider' && d.state !== 'reconsider';
      const about = [...d.says.map((s) => s.text), d.touched.length && `${inWords(d.touched.map((t) => t.said))} ${d.touched.length === 1 ? 'was' : 'were'} changed.`, d.prose, d.isUnlinked && 'This version doesn’t name the decision any more.', d.isNew && !d.says.length && 'This version names it, and the one before didn’t.', isOver && 'It had to be reconsidered before.'].filter(Boolean).join(' ');
      if (!d.says.length && !d.prose && !d.isUnlinked && !d.isNew && !isOver) return null;
      const toRead = !d.says.length && d.prose;
      const [chip, tone] = toRead ? DECIDED.reread : DECIDED[d.state];
      return {
        key: `D${d.key}`, chip, tone, title: d.adr ? `${d.id}: ${d.adr.title}` : d.id, sub: isWorse ? 'Because of this change' : isOver ? 'Holds again' : d.isUnlinked ? 'No longer named' : toRead ? 'What it is about was changed' : d.isNew ? 'Named for the first time' : 'As before',
        about, lines: [...new Set([...d.says.flatMap((s) => s.lines), ...d.own.map((l) => l.line)])].sort((a, b) => a - b), parts: d.targets.flatMap((t) => (t.element ? [drawnBy(t.element)] : (t.links || []).map((l) => l.id))), isBreach: isWorse && d.state === 'reconsider'
      };
    }).filter(Boolean).sort((a, b) => b.isBreach - a.isBreach);
    const parts = [
      [given.ruleset ? `Ruleset ${given.ruleset.name}` : '', standardRows], ['Decisions', decidedRows], ['Rules of the version before', ruleRows], ['New rules', fresh], ['What stands out', stands],
      [ELSEWHERE, others && others.length ? elsewhereRows(was, version, others, apart) : []], ['Added', found.rows.added], ['Removed', found.rows.removed], ['Changed', found.rows.changed], ['What a failure reaches', fallRows(was, version, found.twins)]
    ].filter(([, rows]) => rows.length);
    const numbers = measureChanges(was, version);
    const unread = { rules: found.rules.all.filter((r) => r.rule.state === 'unread').length, standards: standards ? standards.all.filter((s) => s.state === 'unread').map((s) => s.rule.id) : [] };
    const isAll = found.findings.isAll && (!standards || standards.isAll);
    return { ...found, now, left, hadRules: was.rules.length, parts, numbers, ruleRows, standardRows, decidedRows, isPartial, isAll, unread, all: new Map(parts.flatMap(([, rows]) => rows.map((r) => [r.key, r]))) };
  }
  const change = (a, b) => (b > a ? `+${b - a}` : b < a ? `−${a - b}` : '0');
  const notChecked = (ids, name) => `${inWords(ids, 8)} of the ruleset ${name} ${ids.length === 1 ? 'isn’t' : 'aren’t'} checked in this version: the review says why.`;

  // The same as a report, for a pull request or a review.
  function reportOf({ name, hadRules, parts, counts, numbers, now, left, ruleRows, standardRows, decidedRows, isPartial, isAll, unread }, label) {
    const plain = (text) => String(text).replace(/\s+/g, ' ').trim().replace(/[\\`*_[\]<>|#~]/g, '\\$&');
    const at = (r) => (r.lines.length ? ` (${r.lines.length === 1 ? 'line' : 'lines'} ${r.lines.join(', ')})` : r.there && r.there.line ? ` (line ${r.there.line} before)` : '');
    const tried = now.links.filter((l) => left.has(l.id));
    const breaches = ruleRows.filter((r) => r.isBreach);
    const broken = standardRows.filter((r) => r.isBreach);
    const doubted = decidedRows.filter((r) => r.isBreach);
    const nameOf = () => `the ruleset ${plain(given.ruleset.name)}${given.ruleset.version ? `, version ${plain(given.ruleset.version)}` : ''}`;
    // That nothing is broken is only said of what was checked to the end, and of drawings that have all lines.
    const unsure = [isPartial && 'A line is missing from one of the drawings', !isAll && 'There are more ways round than can be looked at'].filter(Boolean);
    return [
      `# Changes in ${plain(label)}`, '',
      `Compared with ${plain(name)}, on ${isoToday()}.`, '',
      ...(tried.length ? [`**Only a trial:** as if ${plain(inWords(tried.map(linkWords)))} ${tried.length === 1 ? 'wasn’t' : 'weren’t'} there. The diagram still has ${tried.length === 1 ? 'it' : 'them'}.`, ''] : []),
      breaches.length ? `**This change breaks ${breaches.length === 1 ? 'a rule' : `${breaches.length} rules`} of the version before.**` : !hadRules ? 'The version before has no rules to check.' : isPartial ? 'No rule of the version before was found to be broken by this change.' : `This change breaks no rule of the version before${unread.rules ? ' that could be checked' : ''}.`, '',
      ...(unread.rules ? [`**${unread.rules === 1 ? 'A rule' : `${unread.rules} rules`} of the version before couldn’t be checked.**`, ''] : []),
      ...(given.ruleset && !given.ruleset.problem ? [broken.length ? `**This change breaks ${broken.length === 1 ? 'a rule' : `${broken.length} rules`} of ${nameOf()}.**` : unsure.length ? `No rule of ${nameOf()} was found to be broken by this change.` : `This change breaks no rule of ${nameOf()}${unread.standards.length ? ' that could be checked' : ''}.`, ''] : []),
      ...(unread.standards.length ? [`**Not checked:** ${plain(notChecked(unread.standards, given.ruleset.name).replace(/: the review says why\.$/, '.'))}`, ''] : []),
      ...(unsure.length ? [`**Not certain:** ${unsure.join(', and ').replace(', and T', ', and t')}, so there can be more than this report says.`, ''] : []),
      ...(doubted.length ? [`**${doubted.length === 1 ? 'A decision has' : `${doubted.length} decisions have`} to be reconsidered because of it: ${plain(inWords(doubted.map((r) => r.title)))}.**`, ''] : []),
      '| | Before | Now | Change |', '| --- | ---: | ---: | ---: |', ...counts.map(([what, a, b, isAll = true]) => `| ${what}${isAll ? '' : ', at least'} | ${a} | ${b} | ${isAll ? change(a, b) : ''} |`), '',
      ...parts.flatMap(([title, rows]) => [`## ${title}`, '', ...rows.map((r) => `- **${r.chip}:** ${plain(r.title)}${at(r)}${r.sub && !r.isNames && !['Link', 'Element', 'Group', 'Rule'].includes(r.sub) ? `, ${plain(r.sub[0].toLowerCase() + r.sub.slice(1))}` : ''}.${r.about ? ` ${plain(r.about)}` : ''}`), '']),
      ...(parts.length ? [] : ['Nothing is different, apart from styles and comments.', '']),
      '## In numbers', '', '| | Before | Now | Change | Now at |', '| --- | ---: | ---: | ---: | --- |', ...numbers.map((m) => `| ${m.title} | ${m.was} | ${m.now} | ${m.change} | ${plain(m.at)} |`), '',
      'The longest chain takes for granted that each solid arrow waits for an answer. “Not said” means that the diagram says nothing about it, and not that there is none.', '',
      'This compares two drawings. It can’t tell whether the system is built that way.', ''
    ].join('\n');
  }

  /* ---------- What a failure can reach ---------- */
  // For flowcharts. This follows the arrows. It doesn't know how a system behaves: how likely a failure is, how
  // long it takes, or what the code does about it. An arrow is read as a call, and who calls depends on what is
  // called. Stores and queues depend on nobody. Who reads a store depends on it. What comes out of a queue is
  // waited for, so a failure doesn't go through one. A call can be marked as one that the caller can do without:
  //   %% not essential: Notification for Orders because an order is valid without it
  const SUBSCRIBES = /^(?:\d+\W+)?(?:subscrib|consum|listen|poll|receiv|reads?\b|gets?\b|watch)/i;
  const ON_A_MISS = /\bon a (?:cache )?miss\b/i;
  const FALLS_BACK = /\bfallback\b|\bwhile it is open\b/i;
  const BREAKS = /\bcircuit.?breaker\b|\bfallback\b/i;

  // Copies of one thing differ only in the words that tell copies apart, as in "Gateway 2" or "EU database". That
  // is a reading of their names. In "Service A" and "Receiver B" the letters are the names, so these aren't, but
  // a place can be told by one, as in "Region A". A number has to be at the end: "Piece 1 of 3" is a part.
  const PLACE = /^((?:region|zone|availability zone|site|data ?cent(?:re|er)|cluster|rack|node|instance|replica)) [a-z]$/;
  const COPY_WORDS = /\b(?:\d+$|first|second|third|primary|secondary|main|standby|spare|recovery|backup|replica|copy|mirror|failover|active|passive|eu|us|uk|ap|europe|asia|america|north|south|east|west|central)\b/g;
  const ANY_NAME = /^(?:|service|app|application|system|module|component|function|task|process|team|user|client|table)$|(?:^|\s)(?:item|part|piece|line|message|request|step|shard|partition|topic|queue|channel)$/;
  // What is made of the label of an element, once for each.
  const onceFor = (make) => { const made = new WeakMap(); return (e) => { if (!made.has(e)) made.set(e, make(e)); return made.get(e); }; };
  const plainWords = onceFor((e) => wordOf(e).replace(/\([^)]*\)/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Za-z]{3,})(\d)/g, '$1 $2').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim());
  const kindWords = onceFor((e) => plainWords(e).replace(PLACE, '$1').replace(COPY_WORDS, ' ').replace(/\s+/g, ' ').trim());
  const unitsIn = (e) => [...allIn(e)].filter((one) => !one.children.length);
  // How to call an element: by its label. When several have the same, its group says which one, with as many of the
  // groups around that as it takes, or else its name.
  function namesIn(elements) {
    const labels = new Map(elements.map((e) => [e, headOf(e)]));
    const alike = new Map();
    for (const e of elements) if (!e.children.length) alike.set(labels.get(e), [...(alike.get(labels.get(e)) || []), e]);
    const within = (e, depth) => { const all = []; for (let g = e.parent; g && all.length < depth; g = g.parent) all.unshift(labels.get(g)); return all.join(' \u203a '); };
    return (e) => {
      const word = labels.get(e), all = (!e.isGroup && alike.get(word)) || [];
      if (all.length < 2) return word;
      for (let g = e.parent, depth = 1; g; g = g.parent, depth++) {
        const own = within(e, depth);
        if (all.filter((one) => within(one, depth) === own).length === 1) return `${word} in ${own}`;
      }
      return `${word} (${e.name})`;
    };
  }
  function isCopy(a, b) {
    if (a === b || a.isGroup !== b.isGroup) return false;
    if (plainWords(a) && plainWords(a) === plainWords(b)) return true;
    // A numbered queue has messages of its own, but a second broker takes the same.
    const isOwnQueue = isQueue(a) && !/\b(?:broker|bus|kafka|rabbit ?mq)\b/.test(kindWords(a));
    if (kindWords(a) === kindWords(b) && !ANY_NAME.test(kindWords(a)) && !isOwnQueue) return true;
    if (!a.isGroup) return false;
    const [x, y] = [a, b].map((g) => [...new Set(unitsIn(g).map(kindWords))].sort());   // the same things in both
    return x.join('\n') === y.join('\n') && x.some((words) => !ANY_NAME.test(words));
  }

  // What somebody has said about a failure: { kind, what, whom, because, line, start }, or `why` it isn't understood.
  //   'not essential'  `whom` goes on without `what`
  //   'substitute'     `what` can take over for `whom`, when that fails, and 'no substitute' that it can't
  const MARK_FORM = /^("[^"]+"|\S.*?)\s+for\s+("[^"]+"|\S.*?)$/i;
  function readMarks({ src, elements, links }) {
    if (!/%%[ \t]*(?:not essential|(?:no )?substitute):/i.test(src)) return [];
    return [...src.matchAll(/^[ \t]*(%%[ \t]*(not essential|(?:no )?substitute):[ \t]*(.*?))[ \t]*$/gim)].map((m) => {
      const start = m.index + m[0].indexOf('%%'), kind = m[2].toLowerCase();
      const [, said, because = ''] = /^((?:"[^"]*"|[^"])*?)(?:\s+because\s+(.+))?$/i.exec(m[3]) || [null, m[3]];
      const parts = MARK_FORM.exec(said);
      const [what, whom] = parts ? parts.slice(1).map((part) => meantBy(part.replace(/^"(.*)"$/, '$1'), elements)) : [];
      // To change over, somebody needs a way to both.
      const leadsTo = (e) => links.filter((l) => l.way !== 'open' && isIn(l.to, e)).map((l) => l.from);
      const why = !parts ? 'write it as “B for A because …”' : [what, whom].find((one) => typeof one === 'string')
        || (kind === 'not essential' ? (links.some((l) => (l.from === whom && l.to === what) || (l.from === what && l.to === whom)) ? '' : 'there is no arrow between these two')
          : isIn(what, whom) || isIn(whom, what) ? 'nothing can take over for itself'
            : kind === 'no substitute' || leadsTo(whom).some((a) => leadsTo(what).some((b) => isIn(a, b) || isIn(b, a))) ? '' : 'nothing has an arrow to both, so nobody could change over');
      return { kind, line: lineOf(src, start), start, because, what, whom, why };
    });
  }
  const markWords = (m, says = '') => (m.kind === 'substitute' ? `${wordOf(m.what)} ${says ? 'is said to be able to' : 'can'} take over for ${wordOf(m.whom)}` : `${wordOf(m.whom)} ${says ? 'is said to go' : 'goes'} on without ${wordOf(m.what)}`);
  // What was said about whether one can take over for the other, or null. That of a group counts for those that are
  // alike in it. When it was said both ways, it isn't one.
  function saidOf(marks, by, of) {
    const own = marks.filter((m) => !m.why && m.kind !== 'not essential' && isIn(by, m.what) && isIn(of, m.whom));
    return own.find((m) => m.kind === 'no substitute') || own.find((m) => (m.what === by && m.whom === of) || isCopy(by, of)) || null;
  }
  // What the drawing can tell about one that is to take over for another, and what it can't.
  function aboutSubstitute({ by, of, version }) {
    const name = namesIn(version.elements), hits = (e, hit) => unitsIn(e).some((unit) => hit.includes(unit));
    const shared = [...fallsIn(version)].filter(([e, hit]) => !isIn(e, by) && !isIn(e, of) && hits(by, hit) && hits(of, hit)).map(([e]) => e);
    return [shared.length ? `Both go down with ${inWords(shared.map(name), 4)}, so then neither is left.` : 'There is nothing in the diagram that both need.',
      `What a drawing can’t tell: whether ${name(by)} does the same, how fresh its data is, whether it can carry both loads, and who changes over. A ruleset can ask for that, as in “every substitute must declare capacity”.`];
  }

  // Who is affected when one element fails, for each of them: a map from the element to the others.
  const fallsOf = keptFor();
  function fallsIn(version) {
    const kept = fallsOf();
    if (!kept.has(version)) {
      const marks = readMarks(version), name = namesIn(version.elements);
      kept.set(version, new Map(version.elements.filter((e) => !e.children.length).map((e) => [e, reachOf(version, new Set([e]), new Set(), marks, name, true)])));
    }
    return kept.get(version);
  }

  // For a rule about a failure: whom it affects of `targets`, when all in `what` fails, or all lines between `what`
  // and `other`: [{ target, words, links }]. Null when there is no line between them. Who only waits for messages, or
  // goes on with a fallback, a cache or a copy, isn't affected, as in “What if this fails?”.
  const versionsOf = new WeakMap();
  function versionFrom(elements, src) {
    if (!versionsOf.has(elements)) {
      const links = new Map();
      for (const from of elements) for (const { id, to, way, link } of from.out) if (!links.has(id)) links.set(id, { ...link, id, from, to, way: way === 'both' ? 'both' : 'on', get line() { return lineOf(src, link.start); } });
      versionsOf.set(elements, { src, elements, links: [...links.values()] });
    }
    return versionsOf.get(elements);
  }
  function fallsOn(elements, src, what, other, targets) {
    const version = versionFrom(elements, src), name = namesIn(elements);
    const joins = (a, b) => (isIn(a, what) && isIn(b, other)) || (isIn(a, other) && isIn(b, what));
    const cut = new Set(other ? version.links.filter((l) => joins(l.from, l.to)) : []);
    if (other && !cut.size) return null;
    const { states } = reachOf(version, new Set(other ? [] : unitsIn(what)), cut, readMarks(version), name);
    return targets.flatMap((target) => {
      if (!other && isIn(target, what)) return [];
      const hit = unitsIn(target).map((unit) => states.get(unit)).find((s) => s && s.state === 'affected');
      return hit ? [{ target, links: hit.links, words: `A failure ${other ? `between ${name(what)} and ${name(other)}` : `of ${name(what)}`} reaches ${name(target)}: ${hit.text.replace(/ \(lines? [^()]*\)\.$/, '')}` }] : [];
    });
  }

  // Who needs whom in a version. It is asked for once for each element when their failures are compared.
  const neededIn = keptFor();
  function needsIn(version) {
    const kept = neededIn();
    if (kept.has(version)) return kept.get(version);
    const { elements, links } = version;
    const units = elements.filter((e) => !e.children.length);
    const within = new Map();
    const membersOf = (e) => { if (!within.has(e)) within.set(e, unitsIn(e)); return within.get(e); };
    const isReply = new Set(links.filter((l) => REPLIES.test(l.says)).map((l) => l.id));

    // Who depends on what, by which link. A 'take' waits for messages or changes, and the others need an answer.
    const needs = [], gives = [];
    for (const l of links) {
      if (l.way === 'open' || isReply.has(l.id)) continue;
      for (const [a, b] of l.way === 'both' ? [[l.from, l.to], [l.to, l.from]] : [[l.from, l.to]]) {
        if (isQueue(b) && isStore(a)) gives.push({ who: a, on: b, link: l });
        if (isQueue(b) && (isQueue(a) || isStore(a))) continue;   // it depends on nobody
        const [kind, who, on] = isQueue(a) ? ['take', b, a] : isStore(a) ? [isStore(b) ? 'take' : 'read', b, a] : isQueue(b) ? [SUBSCRIBES.test(l.says) ? 'take' : 'give', a, b] : ['call', a, b];
        if (isQueue(b) && kind !== 'take') gives.push({ who: a, on: b, link: l });
        for (const unit of membersOf(who)) if (!isIn(unit, on)) needs.push({ kind, unit, who, on, link: l });
      }
    }
    const own = new Map();
    for (const d of needs) own.set(d.unit, [...(own.get(d.unit) || []), d]);
    // Those that need an answer, by what they need it from.
    const needing = new Map();
    needs.forEach((d, i) => { d.at = i; if (d.kind !== 'take') { if (!needing.has(d.on)) needing.set(d.on, []); needing.get(d.on).push(d); } });
    kept.set(version, { units, needs, gives, own, isReply, membersOf, needing, firm: null });
    return kept.get(version);
  }
  // What is reached when the elements in `failed` fail and the links in `cut` lead nowhere. Gives a `state` for
  // each element that is: 'affected', 'waiting', 'limited' or 'idle', with the reason in words and its links.
  // With `isShort`, it only gives the elements that are affected. Either way, `spared` has those that lost something
  // and can go on without it.
  function reachOf(version, failed, cut, marks, name, isShort = false) {
    const known = needsIn(version);
    const { units, needs, gives, own, isReply, membersOf, needing } = known;
    const down = new Map();      // what fails or is affected, with its step towards the failure: { need, next }
    const downIn = new Map();    // the nearest of these in an element or a group
    const goesDown = (unit, step) => { down.set(unit, step); for (let g = unit; g; g = g.parent) if (!downIn.has(g)) downIn.set(g, unit); };
    const isLost = (d) => cut.has(d.link) || downIn.has(d.on);
    const isCache = (e) => /\bcache\b/i.test(`${plainWords(e)} ${e.name}`);
    // What is written on an arrow says where somebody goes then. A name only lets one guess it, and so does a second
    // one that is called the same. What rests on such a guess is told, and no rule counts on it.
    const saysFallback = (d) => FALLS_BACK.test(d.link.says);
    const isFallback = (d) => saysFallback(d) || /\bfallback\b/i.test(plainWords(d.on));
    const mayGuess = (guess) => { if (guesses) guesses.push(guess); return !doubted || !doubted(guess); };
    // Why somebody goes on although it lost what it needs, or null: { short, text }.
    const goesOn = (d) => {
      const mark = marks.find((m) => !m.why && m.kind === 'not essential' && m.what === d.on && m.whom === d.who);
      if (mark) return { short: 'Goes on without it', text: `Line ${mark.line} says that ${name(d.on)} isn’t essential for ${name(d.who)}${mark.because ? `: ${mark.because.replace(/[.\s]+$/, '')}` : ''}.`, mark };
      const others = own.get(d.unit).filter((o) => o !== d && o.kind !== 'take' && o.on !== d.on);
      const standing = others.filter((o) => !isLost(o));
      if (ON_A_MISS.test(d.link.says) && (isCache(d.unit) || standing.some((o) => isCache(o.on)))) return { short: 'Has a cache', text: `What is in the cache can still be answered. What isn’t needs ${name(d.on)}.` };
      const source = isCache(d.on) && standing.find((o) => ON_A_MISS.test(o.link.says));
      if (source) return { short: 'Goes on without the cache', text: `It asks ${name(source.on)} for everything then, which gets more calls.` };
      const saidFor = (o) => saidOf(marks, o.on, d.on), isDenied = (o) => (saidFor(o) || { kind: '' }).kind === 'no substitute';
      const swap = standing.find((o) => (saidFor(o) || { kind: '' }).kind === 'substitute');
      if (swap) { const said = saidFor(swap); return { short: 'Has a substitute', text: `It can go on with ${name(swap.on)}, as line ${said.line} says${said.because ? `: ${said.because.replace(/[.\s]+$/, '')}` : ''}.`, mark: said, swap: { by: swap.on, of: d.on } }; }
      if (isFallback(d)) {
        const usual = standing.find((o) => !isFallback(o) && (BREAKS.test(o.link.says) || others.length === 1));
        if (usual && (saysFallback(d) || mayGuess({ by: d.on, of: d.who, isAlone: true }))) return { short: 'Loses its fallback', text: `It works for as long as ${name(usual.on)} does.` };
      }
      if (!isFallback(d) && (BREAKS.test(d.link.says) || others.length === 1)) {
        const said = standing.find(saysFallback);
        if (said) return { short: 'Has a fallback', text: `It can go on with ${name(said.on)}.` };
        const called = standing.find((o) => isFallback(o) && !isDenied(o) && mayGuess({ by: o.on, of: d.on }));
        if (called) return { short: 'May have a fallback', text: `It can go on with ${name(called.on)}, going by its name. Nobody has said so, and no rule counts on it.`, swap: { by: called.on, of: d.on, isGuess: true } };
      }
      const copy = standing.find((o) => isCopy(o.on, d.on) && !isDenied(o) && mayGuess({ by: o.on, of: d.on }));
      return copy ? { short: 'May have another way', text: `It can go on with ${name(copy.on)}, if the two do the same. Only their names say so, and no rule counts on it.`, swap: { by: copy.on, of: d.on, isGuess: true } } : null;
    };
    // The needs that nobody can do without, whatever else fails: those without a way to go on while all works.
    if (!known.firm && !cut.size) { const before = guesses; guesses = null; known.firm = new Set(needs.filter((d) => d.kind !== 'take' && !goesOn(d))); guesses = before; }
    const isFirm = (d) => !!known.firm && known.firm.has(d);

    // Outwards from the failure, so that each gets its shortest way to it. In each round, those are looked at that
    // need what went down in the last one, and again those that could go on so far, as their other way can go down.
    for (const unit of failed) goesDown(unit, null);
    const lost = new Set(cut.size ? needs.filter((d) => d.kind !== 'take' && cut.has(d.link)) : []);
    const seen = new Set();
    for (let news = [...failed]; ;) {
      for (const unit of news) for (let g = unit; g && !seen.has(g); g = g.parent) { seen.add(g); for (const d of needing.get(g) || []) lost.add(d); }
      const found = [];
      for (const d of lost) if (down.has(d.unit)) lost.delete(d); else if (isFirm(d) || !goesOn(d)) found.push(d);
      if (!found.length) break;
      if (!isShort) found.sort((x, y) => x.at - y.at);
      const steps = found.map((d) => [d.unit, { need: d, next: cut.has(d.link) ? null : downIn.get(d.on) }]);
      news = [];
      for (const [unit, step] of steps) if (!down.has(unit)) { goesDown(unit, step); news.push(unit); }
    }
    const spared = new Set([...lost].map((d) => d.unit));
    if (isShort) return Object.assign([...down].filter(([, step]) => step).map(([unit]) => unit), { spared });

    const states = new Map();
    const is = (unit, state, short, text, more = {}) => { if (!failed.has(unit) && !states.has(unit)) states.set(unit, { unit, state, short, text, links: [], ...more }); };
    for (const [unit, step] of down) {
      if (!step) continue;
      const parts = [], way = [];
      for (let at = unit, one = step; one; at = one.next, one = one.next ? down.get(one.next) : null) {
        const { need: { on, link }, next } = one;
        way.push(link);
        parts.push(`${name(at)} ${parts.length ? '' : 'depends '}on ${next && next !== on ? `${name(next)} (in ${name(on)})` : name(on)}`);
      }
      const { need, next } = step;
      const isDirect = !next || failed.has(next);
      const does = { call: isStore(need.on) ? 'Uses' : 'Calls', read: 'Reads from', give: 'Publishes to' }[need.kind];
      is(unit, 'affected', isDirect ? `${does} ${name(need.on)}` : `Through ${name(next)}`, `${inWords(parts)} (${linesOf(way)}).`, { need, links: way });
    }
    // One that nobody calls and that only reads stores, such as a relay, has nothing to pass on without them.
    const isDry = (unit) => {
      if (failed.has(unit)) return true;
      const uses = (own.get(unit) || []).filter((d) => d.kind !== 'give');
      return down.has(unit) && uses.length > 0 && uses.every((d) => isStore(d.on) && isLost(d)) && !needs.some((d) => d.kind === 'call' && isIn(unit, d.on));
    };
    for (const d of needs) {
      if (d.kind !== 'take') continue;
      const { unit, on: queue, link } = d;
      const things = isStore(unit) ? 'changes' : 'messages';
      if (cut.has(link) || failed.has(queue)) is(unit, 'waiting', `Gets no more ${things}`, `Nothing comes from ${name(queue)} (${linesOf([link])}).`, { links: [link] });
      const giver = gives.find((g) => g.on === queue && g.who !== d.who && (cut.has(g.link) || membersOf(g.who).some(isDry)));
      if (giver && !failed.has(queue)) is(unit, 'waiting', `Gets nothing from ${name(giver.who)}`, `${isStore(unit) ? 'Changes' : 'Messages'} of ${name(giver.who)} through ${name(queue)} stop coming (${linesOf([giver.link, link])}). Those that are in it already still come.`, { links: [giver.link, link] });
      if (!isQueue(queue) || (!cut.has(link) && !down.has(unit))) continue;
      const other = needs.find((o) => o.kind === 'take' && o.on === queue && !down.has(o.unit) && !cut.has(o.link) && isCopy(o.unit, unit));
      if (other) is(queue, 'limited', 'Has another consumer', `${name(other.unit)} can take what is for ${name(unit)}. That the two do the same is a reading of their names.`, { links: [link] });
      else is(queue, 'waiting', 'Messages pile up', `What is for ${name(unit)} waits in it, for as long as it keeps messages (${linesOf([link])}).`, { links: [link] });
    }
    for (const d of needs) {
      const other = d.kind !== 'take' && !down.has(d.unit) && isLost(d) && goesOn(d);
      if (other) is(d.unit, 'limited', other.short, other.text, { need: d, mark: other.mark || null, swap: other.swap ? { ...other.swap, version } : null, links: [d.link] });
    }
    // What was reached from where the arrows begin, and isn't any more.
    const isLedTo = (unit) => leaving(unit, 'in').some(({ on }) => on.to !== unit && !isReply.has(on.id));
    const starts = units.filter((unit) => isLinked(unit) && !isLedTo(unit));
    const before = routesFrom(starts, { isShut: (on) => isReply.has(on.id) });
    const cutIds = new Set([...cut].map((l) => l.id));
    const after = routesFrom(starts.filter((unit) => !failed.has(unit)), { closed: failed, isShut: (on) => isReply.has(on.id) || cutIds.has(on.id) });
    for (const unit of units) {
      if (!before.has(unit) || after.has(unit)) continue;
      const taken = needs.find((d) => d.unit === unit && d.kind === 'take');
      const text = 'Every way to it goes through what fails.';
      if (taken) is(unit, 'waiting', `Gets no more ${isStore(unit) ? 'changes' : 'messages'}`, isQueue(taken.on) ? `Nobody publishes to ${name(taken.on)} any more. What is in it already still comes.` : `Nothing changes ${name(taken.on)} any more.`, { links: [taken.link] });
      else is(unit, 'idle', isQueue(unit) ? 'Nobody publishes to it' : isStore(unit) ? 'Nothing uses it' : 'Nothing calls it', `${text} It works, but has nothing to do.`);
    }
    // Who asks a store that gets no more changes, gets older and older answers.
    for (const d of needs) {
      const of = d.kind !== 'take' && isStore(d.on) && states.get(d.on);
      if (of && of.state === 'waiting') is(d.unit, 'limited', `Gets old answers of ${name(d.on)}`, `${name(d.on)} gets no more changes, so what it answers gets older (${linesOf([d.link])}).`, { need: d, links: [d.link] });
    }
    return { states, spared, rest: units.filter((unit) => !failed.has(unit) && !states.has(unit)) };
  }

  /* ---------- What would break it? ---------- */
  // The question the other way round: which failures affect `target`, an element or a group. It looks for the
  // smallest: one part, a whole group of which no part does it alone, then two and three parts of which none can be
  // left out. After that, it takes back one by one what this rests on: what somebody has said, what only a name says,
  // and what an element is where that isn't clear.
  //
  // Several parts can only do together what none of them does alone where somebody goes on without one, because of
  // another. So only those are put together whose failure is survived by somebody on whom the target depends. For the
  // same reason, only those can begin to matter when something that was said isn't so. That leaves nothing out, as
  // another failure never helps anybody; a test compares it with trying all.
  //
  // A line that is cut never does more than the failure of the part at one of its ends, so lines aren't tried.
  const MOST_AT_ONCE = 3, MOST_TRIED = 2500;
  const NOTHING_CUT = new Set();
  function breaksOf(version, target) {
    const { elements } = version, name = namesIn(elements), marks = readMarks(version);
    const inside = new Set(unitsIn(target));
    const parts = elements.filter((e) => !e.children.length && !inside.has(e) && isLinked(e));
    const groups = elements.filter((g) => g.children.length && !isIn(g, target) && !isIn(target, g)).sort((a, b) => unitsIn(a).length - unitsIn(b).length);
    const holds = (all, some) => some.every((unit) => all.includes(unit));
    const isTold = (list, all) => list.some(({ failed }) => holds(all, failed));
    const reach = (failed, own = marks) => reachOf(version, new Set(failed), NOTHING_CUT, own, name);
    const affected = (failed, own) => reachOf(version, new Set(failed), NOTHING_CUT, own, name, true);
    const isHit = (list) => list.some((unit) => inside.has(unit));

    // Those that the target depends on, and itself.
    const counting = () => {
      const { own } = needsIn(version), counts = new Set(inside);
      for (const unit of counts) for (const d of own.get(unit) || []) if (d.kind !== 'take') for (const one of unitsIn(d.on)) counts.add(one);
      return counts;
    };
    // Adds what several do together to `found`, up to `atOnce` of those in `spare`. Gives how many at once were tried.
    const together = (found, spare, own, atOnce, budget) => {
      for (let size = 2; size <= atOnce; size++) {
        let ways = 1;
        for (let i = 0; i < size; i++) ways = ways * Math.max(0, spare.length - i) / (i + 1);
        if ((budget.left -= ways) < 0) return size - 1;
        const less = found.filter((one) => !one.group);
        const go = (from, failed) => {
          if (failed.length === size) { if (isHit(affected(failed, own))) found.push({ failed, group: null }); return; }
          for (let i = from; i < spare.length; i++) { const next = [...failed, spare[i]]; if (!isTold(less, next)) go(i + 1, next); }
        };
        go(0, []);
      }
      return atOnce;
    };

    // One at a time, with the way that each takes. A group is only told when no part of it, and no smaller group in
    // it, does the same alone.
    const found = [], waits = [], spare = [];
    let most = 1;
    const guessed = guessedIn(() => {
      const counts = counting();
      for (const one of [...parts, ...groups]) {
        const group = one.children.length ? one : null, failed = group ? unitsIn(group) : [one];
        if (group && isTold(found, failed)) continue;
        const { states, spared } = reach(failed);
        const mine = [...inside].map((unit) => states.get(unit)).filter(Boolean);
        const hit = mine.filter((s) => s.state === 'affected').sort((a, b) => a.links.length - b.links.length)[0], wait = mine.find((s) => s.state === 'waiting');
        if (hit) found.push({ failed, group, s: hit });
        else if (wait && !(group && isTold(waits, failed))) waits.push({ failed, group, s: wait });
        if (!group && [...spared].some((unit) => counts.has(unit))) spare.push(one);
      }
      most = together(found, spare, marks, MOST_AT_ONCE, { left: MOST_TRIED });
    });
    const alone = found.filter((one) => one.s);

    // As if one thing wasn't so: what breaks it then, and didn't before. When it is about what an element is, also
    // what doesn't break it any more. `reach` says whom a failure reaches in that case.
    const rests = [], budget = { left: MOST_TRIED };
    let isShort = false;
    const without = (what, own, among, suppose = (work) => work()) => {
      if ((budget.left -= among.length) < 0) { isShort = true; return; }
      const under = (work) => { const before = meanwhile; meanwhile = new Map(); try { return suppose(work); } finally { meanwhile = before; } };
      const then = [];
      under(() => {
        const counts = counting(), survived = [];
        for (const part of among) { const list = affected([part], own); if (isHit(list)) then.push({ failed: [part], group: null }); else if ([...list.spared].some((unit) => counts.has(unit))) survived.push(part); }
        for (const group of groups) { const all = unitsIn(group); if (all.some((unit) => among.includes(unit)) && !isTold(then, all) && isHit(affected(all, own))) then.push({ failed: all, group }); }
        if (together(then, survived, own, 2, budget) < 2) isShort = true;
      });
      const more = then.filter((one) => !isTold(found, one.failed));
      const less = what.is === 'unclear' ? found.filter((one) => one.failed.length < 3 && !isTold(then, one.failed)) : [];
      if (more.length || less.length) rests.push({ ...what, found: more, less, reach: (failed) => under(() => reach(failed, own)) });
    };
    for (const g of guessed.filter((g, i) => guessed.findIndex((one) => one.by === g.by && one.of === g.of) === i)) {
      without({ is: 'guess', by: g.by, of: g.of, isAlone: !!g.isAlone }, marks, spare, (work) => { doubted = (one) => one.by === g.by && one.of === g.of; try { return work(); } finally { doubted = null; } });
    }
    for (const e of elements) if (!e.children.length && isLinked(e)) for (const is of answersTo(readingOf(e))) without({ is: 'unclear', element: e, as: is }, marks, parts, (work) => asIf([e], is, work));
    for (const m of marks) if (!m.why && m.kind !== 'no substitute') without({ is: 'said', mark: m }, m.kind === 'substitute' ? marks.map((one) => (one === m ? { ...m, kind: 'no substitute' } : one)) : marks.filter((one) => one !== m), spare);

    return { version, target, name, marks, parts, groups, found, alone, waits, rests, most, isShort, reach };
  }

  /* ---------- Queues in figures ---------- */
  // How long a queue takes to catch up after its messages weren't processed for a while, from what the diagram says:
  //   Broker@{ incoming: 200/s, outage: 10 min, catch-up: 5 min }
  //   Payments@{ capacity: 500/s }
  //
  //   incoming    how fast messages come, all the time
  //   capacity    how fast they can be processed: by all together when it is at the queue, else by the one that says it
  //   outage      how long nothing is processed
  //   catch-up    a goal: the time to work off what has piled up, from when processing is back
  //   recovery    a goal: the time until that is done, from the start of the outage
  //   retention   how long the queue keeps a message
  //
  // A value that isn't there is never taken for 0, and one that isn't clear is never guessed.
  const FIGURES = { incoming: 'rate', capacity: 'rate', outage: 'time', 'catch-up': 'time', recovery: 'time', retention: 'time' };
  const TIMES = [['ms', .001, /^(?:ms|milliseconds?)$/], ['s', 1, /^(?:s|secs?|seconds?)$/], ['min', 60, /^(?:m|mins?|minutes?)$/], ['h', 3600, /^(?:h|hrs?|hours?)$/], ['day', 86400, /^(?:d|days?)$/], ['week', 604800, /^(?:w|weeks?)$/]];
  const timeUnit = (word) => (word === 'M' ? null : TIMES.find(([, , is]) => is.test(word.toLowerCase())) || null);   // M can be a month, or a million
  // "10 min" or "1 h 30 min" in seconds, as { n }, or { why } it isn't clear.
  function timeIn(text) {
    const parts = [...text.trim().matchAll(/(\d[\d,.]*)\s*(\p{L}+)|(\S)/gu)].map(([, n, unit]) => [n && numberIn(n), unit && timeUnit(unit)]);
    if (parts.length && parts.every(([n, unit]) => n && unit)) return { n: parts.reduce((sum, [{ n }, [, seconds]]) => sum + n * seconds, 0) };
    return { why: /^[\d,.\s]+$/.test(text) ? 'it has no unit, as in “10 min”' : 'write it as “10 min” or “1 h 30 min”' };
  }
  // "200/s", "200 events/s" or "4.5M a day" for each second, as { n, per, what }, or { why } it isn't clear.
  function rateIn(text) {
    const [, left = '', unit = ''] = /^(.*?)\s*(?:\/|\bper\b|\ban?\b)\s*(\p{L}+)$/iu.exec(text.trim()) || [];
    const n = numberIn(left), per = unit && timeUnit(unit);
    if (n && per && n.n >= 0) return { n: n.n / per[1], per, what: oneOfThem(n.unit).replace(/^msg$/, 'message') };
    return { why: numberIn(text) && !numberIn(text).unit ? `it has no unit, as in “${text.trim()}/s”` : 'write it as “200/s” or “12,000 a minute”' };
  }
  // A number as it is read, with up to two decimals when it is small. `way` is 1 to round up and -1 to round down, so
  // that a capacity that is asked for is always enough, and an outage that is allowed is never too long.
  function numberOut(n, way = 0) {
    const scale = Math.abs(n) >= 100 ? 1 : Math.abs(n) >= 10 ? 10 : 100, x = n * scale;
    const near = Math.round(x), whole = Math.abs(x - near) < 1e-12 * Math.max(1, Math.abs(x)) ? near : way > 0 ? Math.ceil(x) : way < 0 ? Math.floor(x) : near;
    const [front, back] = String(whole / scale).split('.');
    return front.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (back ? `.${back}` : '');
  }
  const rateOut = (n, per, way) => `${numberOut(n * per[1], way)}/${per[0]}`;
  // A time in its two largest units, as in "6 min 40 s". It can be read again by `timeIn`.
  function timeOut(seconds, way = 1) {
    if (seconds < 1) return seconds > 0 ? `${numberOut(seconds * 1000, way)} ms` : '0 s';
    if (seconds < 60) return `${numberOut(seconds, way)} s`;
    const [big, small] = seconds >= 172800 ? [[86400, 'day'], [3600, 'h']] : seconds >= 3600 ? [[3600, 'h'], [60, 'min']] : [[60, 'min'], [1, 's']];
    const x = seconds / small[0], near = Math.round(x), all = Math.abs(x - near) < 1e-12 * Math.max(1, x) ? near : way > 0 ? Math.ceil(x) : Math.floor(x);
    const rest = all % (big[0] / small[0]), n = (all - rest) * small[0] / big[0];
    return `${numberOut(n)} ${big[1]}${big[1] === 'day' && n !== 1 ? 's' : ''}${rest ? ` ${rest} ${small[1]}` : ''}`;
  }

  // Works it out from the texts of the values, by their names. Gives
  //   missing, unclear   what is needed and isn't there, and { key, text, why } for what can't be read
  //   backlog, net, time, total, busy   as far as the values go: messages, messages a second, seconds, and a share
  //   goals              { key, allowed, isMet, least, longest }: the least capacity and the longest outage that meet it
  //   lost               the messages that the queue drops before anybody is back
  //   state              'slow' when more comes in than can be processed, 'lost', 'missed', 'met', 'done' without a goal,
  //                      'unclear' or 'unsaid'
  function workOut(texts) {
    const read = {}, unclear = [];
    for (const [key, kind] of Object.entries(FIGURES)) {
      if (texts[key] === undefined || !String(texts[key]).trim()) continue;
      const got = (kind === 'rate' ? rateIn : timeIn)(String(texts[key]));
      if (got.why) unclear.push({ key, text: String(texts[key]).trim(), why: got.why }); else read[key] = got;
    }
    const { incoming, capacity, outage, retention } = read;
    if (incoming && capacity && incoming.what && capacity.what && incoming.what !== capacity.what) {
      unclear.push({ key: 'capacity', text: String(texts.capacity).trim(), why: `it counts something else than “${String(texts.incoming).trim()}”` });
      delete read.capacity;
    }
    const isUnclear = (key) => unclear.some((one) => one.key === key);
    const missing = ['incoming', 'capacity', 'outage'].filter((key) => !read[key] && !isUnclear(key));
    const all = { read, unclear, missing, per: incoming ? incoming.per : capacity ? capacity.per : TIMES[1], goals: [], state: unclear.length ? 'unclear' : 'unsaid' };
    if (incoming && outage) all.backlog = incoming.n * outage.n;
    if (incoming && outage && retention && retention.n < outage.n * (1 - 1e-9)) all.lost = incoming.n * (outage.n - retention.n);
    if (!incoming || !read.capacity) return all;
    all.net = capacity.n - incoming.n;
    all.busy = incoming.n ? incoming.n / capacity.n : 0;
    if (incoming.n && all.net <= 1e-9 * incoming.n) { all.isSlow = true; if (!unclear.length) all.state = 'slow'; return all; }
    if (!outage) return all;
    all.time = all.backlog ? all.backlog / all.net : 0;
    all.total = outage.n + all.time;
    for (const key of ['catch-up', 'recovery']) {
      if (!read[key]) continue;
      const allowed = read[key].n, left = key === 'recovery' ? allowed - outage.n : allowed;
      all.goals.push({
        key, allowed, takes: key === 'recovery' ? all.total : all.time, isMet: all.time <= left * (1 + 1e-9),
        least: left > 0 ? incoming.n + all.backlog / left : null, longest: !incoming.n ? null : key === 'recovery' ? allowed * all.net / capacity.n : allowed * all.net / incoming.n
      });
    }
    if (!unclear.length) all.state = all.lost ? 'lost' : all.goals.some((g) => !g.isMet) ? 'missed' : all.goals.length ? 'met' : 'done';
    return all;
  }
  const GOAL_WORDS = { 'catch-up': 'once processing is back', recovery: 'since the outage began' };
  // Why a goal isn't met, and what would do.
  function missedWords({ key, allowed, takes, least, longest }, { per, read }) {
    const over = `It takes ${timeOut(takes)} ${GOAL_WORDS[key]}, and ${timeOut(allowed)} ${allowed === 1 ? 'is' : 'are'} allowed.`;
    if (least === null) return `${over} No capacity can meet that, as the outage alone takes ${timeOut(read.outage.n)}.`;
    return `${over} It would need a capacity of ${rateOut(least, per, 1)}, or an outage of at most ${timeOut(longest, -1)}.`;
  }
  const slowWords = ({ read, per, net }) => `${rateOut(read.incoming.n, per)} come in, and no more than ${rateOut(read.capacity.n, per, -1)} can be processed, so ${net < -1e-9 * read.incoming.n ? 'the queue grows even without an outage' : 'nothing is left for what has piled up'}.`;
  const lostWords = ({ read, lost }) => `Messages are kept for ${timeOut(read.retention.n, -1)}, and the outage takes ${timeOut(read.outage.n)}. So ${numberOut(lost, 1)} are gone before anybody is back.`;

  // The queues of a version, each with whom it is worked out for: { queue, taker, takers, values }. `taker` is null when
  // it is for all who take from it. A value is { text, element, at }: that of the taker counts before that of the queue.
  function queuesIn(version) {
    const { needs } = needsIn(version), rows = [];
    for (const queue of version.elements) {
      if (queue.isGroup || queue.children.length || !isQueue(queue)) continue;
      const takers = [...new Set(needs.filter((d) => d.kind === 'take' && d.on === queue && !isStore(d.unit) && !isQueue(d.unit)).map((d) => d.unit))];
      const speaking = takers.filter((e) => e.props.has('capacity')), isWhole = queue.props.has('capacity') || !speaking.length;
      const valuesOf = (...from) => Object.fromEntries(Object.keys(FIGURES).map((key) => [key, from.find((e) => e.props.has(key))]).filter(([, e]) => e).map(([key, e]) => [key, { text: e.props.get(key), element: e, at: e.propAt.get(key) }]));
      const add = (taker, from) => { const values = valuesOf(...from); if (takers.length || Object.keys(values).length) rows.push({ queue, taker, takers, values }); };
      if (isWhole) add(null, takers.length === 1 ? [queue, takers[0]] : [queue]);
      for (const one of isWhole ? (takers.length > 1 || !queue.props.has('capacity') ? speaking : []) : takers) add(one, [one, queue]);
    }
    return rows;
  }
  const textsIn = (values) => Object.fromEntries(Object.entries(values).map(([key, { text }]) => [key, text]));

  /* ---------- Questions about a queue ---------- */
  // Questions whose answers change the design. An answer is a property of the queue, such as
  //   Broker@{ durable: yes, delivery: at least once, order: by customer, on-failure: set aside, caller-needs: accepted }
  // so that a rule can ask for it. What isn't answered is “open”, and never a finding. Once it is answered, the drawing
  // can lack something for it, or say something else. That is still to do. Nothing here is guessed or weighed: the same
  // diagram always gets the same.
  //
  // `answers` has what a value can be: { value, is }, where `is` also knows other words for it.
  const ASKED = [
    { id: 'durable', key: 'durable', answers: [{ value: 'yes', is: /^(?:yes|true)$/ }, { value: 'no', is: /^(?:no|false)$/ }] },
    { id: 'twice', key: 'delivery', answers: [{ value: 'at least once', is: /^at.?least.?once$/ }, { value: 'at most once', is: /^at.?most.?once$/ }] },
    { id: 'order', key: 'order', answers: [{ value: 'none', is: /^(?:none|no|false)$/ }, { value: 'by', is: /^(?:by|per|within)\s+\S/ }, { value: 'all', is: /^(?:all|total|global|yes|true)$/ }] },
    { id: 'fails', key: 'on-failure', answers: [{ value: 'set aside', is: /set.?aside|dead.?letter/ }, { value: 'drop', is: /^(?:drop|discard|ignore)/ }, { value: 'wait', is: /^(?:wait|block|stop|retry)/ }] },
    { id: 'still', key: 'outage', answers: [] },
    { id: 'caller', key: 'caller-needs', answers: [{ value: 'accepted', is: /^(?:accept|receipt|received)/ }, { value: 'completed', is: /^(?:complet|done|result|finish)/ }] }
  ];
  const SETS_ASIDE = /dead.?letter|\bdlq\b|set.?aside|poison|\bfailed\b/i;
  const isSetAside = (e) => isQueue(e) && SETS_ASIDE.test(`${e.name} ${e.label}`);
  const declares = (e, key) => e.tags.has(key) || (e.props.has(key) && !/^(?:false|no|none|0|null|)$/i.test(e.props.get(key)));

  // The questions about each queue that somebody takes messages from: { queue, takers, givers, senders, aside, asked }.
  // `givers` hand messages to it, and `senders` are those they come from. Each of
  // `asked` is { id, key, text, answer, state, todo, notes }: `answer` is the value that is known, `text` what is
  // written, and `state` is 'open', 'unclear', 'todo' or 'done'. `todo` has { what, text, element }, with what could be
  // drawn or said for it, and `notes` has what to know about it.
  function askedIn(version) {
    const { needs, gives } = needsIn(version), name = namesIn(version.elements), all = [];
    const figures = queuesIn(version);
    for (const queue of version.elements) {
      if (queue.isGroup || !isQueue(queue) || isSetAside(queue)) continue;
      const takers = [...new Set(needs.filter((d) => d.kind === 'take' && d.on === queue && !isStore(d.unit) && !isQueue(d.unit)).map((d) => d.unit))];
      if (!takers.length) continue;
      const givers = [...new Set(gives.filter((g) => g.on === queue && !isQueue(g.who)).map((g) => g.who))];
      // Who has something to say: behind a relay, or a store whose changes are read, it is whoever writes there.
      const isRelay = (e) => /\b(?:relay|cdc|change data capture|debezium|connector|outbox)\b/.test(plainWords(e));
      const senders = new Set();
      for (const todo = [...givers], seen = new Set(todo); todo.length;) {
        const e = todo.shift(), stores = isStore(e) ? [e] : isRelay(e) ? version.links.filter((l) => l.way !== 'open' && (l.from === e || l.to === e)).map((l) => (l.from === e ? l.to : l.from)).filter(isStore) : [];
        const behind = version.links.filter((l) => l.way !== 'open' && stores.includes(l.to) && l.from !== e).map((l) => l.from);
        if (!behind.length) { if (!isStore(e)) senders.add(e); continue; }
        for (const one of behind) if (!seen.has(one)) { seen.add(one); todo.push(one); }
      }
      const leads = (from, to) => version.links.some((l) => l.way !== 'open' && ((l.from === from && l.to === to) || (l.way === 'both' && l.to === from && l.from === to)));
      const aside = version.elements.filter((e) => isSetAside(e) && [queue, ...takers].some((one) => leads(one, e)));
      const own = {};
      const asked = ASKED.map(({ id, key, answers }) => {
        const text = (queue.props.get(key) || '').trim(), known = text && answers.find((a) => a.is.test(text.toLowerCase()));
        return (own[id] = { id, key, text, answer: known ? known.value : '', state: !text ? 'open' : known ? 'done' : 'unclear', todo: [], notes: [], isSaid: queue.props.has(key) });
      });
      const { durable, twice, order, fails, still, caller } = own;
      const todo = (one, what, text, element = null) => { one.todo.push({ what, text, element }); one.state = 'todo'; };

      // How long it may stand still is told by the figures.
      const rows = figures.filter((r) => r.queue === queue), worked = rows.map((r) => ({ ...r, got: workOut(textsIn(r.values)) }));
      const said = worked.filter(({ got }) => got.read.outage || got.unclear.length);
      still.figures = worked;
      still.state = !said.length ? 'open' : said.some(({ got }) => got.state === 'unclear') ? 'unclear' : 'done';
      for (const { got, taker } of said) {
        const who = taker && worked.length > 1 ? `${name(taker)}: ` : '';
        if (got.isSlow) todo(still, 'figures', `${who}It never catches up. ${slowWords(got)}`);
        else if (got.lost) todo(still, 'figures', `${who}${lostWords(got)}`);
        else if (got.missing.length) todo(still, 'figures', `${who}${inWords(got.missing.map((key) => `“${key}”`))} ${got.missing.length === 1 ? 'isn’t' : 'aren’t'} said, so nobody knows how long it takes to catch up.`);
        for (const goal of got.goals) if (!goal.isMet) todo(still, 'figures', `${who}${missedWords(goal, got)}`);
        if (!got.goals.length && got.time !== undefined) still.notes.push(`${who}It takes ${timeOut(got.time)} to catch up. How long it may take isn’t said.`);
      }
      const waits = Math.max(0, ...said.map(({ got }) => got.backlog || 0));

      if (durable.answer === 'yes') {
        const bare = givers.filter((e) => !isStore(e) && !isRelay(e));
        for (const e of bare) durable.notes.push(`Between saving its own data and sending, ${name(e)} can still lose a message when it stops. An outbox closes that gap.`);
        durable.bare = bare;
      }
      if (durable.answer === 'no') {
        if (waits) todo(durable, '', `${numberOut(waits, 1)} messages would wait after an outage of ${timeOut(Math.max(...said.map(({ got }) => (got.read.outage ? got.read.outage.n : 0))))}, and a restart loses all of them.`);
        if (aside.length) durable.notes.push(`What is set aside in ${inWords(aside.map(name))} can be lost as well, unless that one keeps it.`);
      }
      if (/exactly.?once/i.test(twice.text)) Object.assign(twice, { state: 'unclear', isExactly: true });
      if (twice.answer === 'at least once') for (const e of takers) if (!declares(e, 'idempotent')) todo(twice, 'repeats', `${name(e)} doesn’t say how it copes with a message that comes again.`, e);
      if (twice.answer === 'at most once') {
        if (aside.length || fails.answer === 'set aside') todo(twice, '', `A message counts as done before the work on it begins. So what fails is lost, and nothing is ever set aside${aside.length ? ` in ${inWords(aside.map(name))}` : ''}.`);
        if (durable.answer === 'yes') twice.notes.push('That messages survive a restart helps while they wait. The one that is being worked on is lost when its consumer stops.');
      }
      const several = takers.filter((e) => SEVERAL.has(e.shape)), alike = takers.filter((e) => takers.some((o) => o !== e && isCopy(o, e)));
      if (order.answer === 'all') {
        for (const e of several) todo(order, '', `${name(e)} is drawn as several copies. When they work at the same time, a later message can be done first.`, e);
        if (alike.length) todo(order, '', `${inWords(alike.map(name))} go by the same name. If they share the messages, a later one can be done first.`);
      }
      if (order.answer === 'by' || order.answer === 'all') {
        if (fails.answer === 'set aside') order.notes.push(`When a message is set aside, those after it${order.answer === 'by' ? ` ${order.text}` : ''} overtake it. Decide whether they have to wait, or whether each has a version, so that an old one can be noticed.`);
        if (twice.answer === 'at least once') order.notes.push('A message that comes again can come after later ones. With a version in each, a consumer can leave the older one out.');
      }
      if (fails.answer === 'set aside') {
        if (!aside.length) todo(fails, 'dead', 'There is no queue in the diagram where such messages go.');
        for (const e of aside) if (!version.links.some((l) => l.way !== 'open' && (l.from === e || l.to === e) && ![queue, ...takers].includes(l.from === e ? l.to : l.from))) todo(fails, '', `Nobody is drawn who looks at ${name(e)}. What is set aside there stays there.`, e);
      }
      if (fails.answer && fails.answer !== 'set aside' && aside.length) todo(fails, '', `The diagram has ${inWords(aside.map(name))} for them, so it says something else.`);
      if (caller.answer === 'completed') {
        // Whoever sends has to hear from those who take the message, or whoever asks it, by arrows that lead back.
        const back = routesFrom(new Set(takers), { closed: new Set([queue]) });
        const isAnswered = [...senders].some((g) => [g, ...needs.filter((d) => d.on === g).map((d) => d.unit)].some((e) => back.has(e)));
        if (!isAnswered) todo(caller, 'reply', `With the queue in between, ${senders.size ? inWords([...senders].map(name)) : 'whoever sends'} can only say that a message was accepted. Nothing leads back that says it is done.`);
      }
      all.push({ queue, takers, givers, senders: [...senders], aside, asked });
    }
    return all;
  }

  // The rules that hold these answers, as the text of a ruleset. Only what a rule can check is in it.
  function rulesFor({ queue, takers, asked }, title) {
    const called = (e) => { const words = calledSo(e); return /^[\w-]+$/.test(words) ? words : `"${words.replace(/"/g, '’')}"`; };
    const of = Object.fromEntries(asked.map((one) => [one.id, one])), rules = [];
    const add = (description, check) => rules.push({ description, check });
    const says = (one, description) => { if (one.answer) add(description, `${called(queue)} must declare ${one.key} = ${/^[\w -]+$/.test(one.text) ? one.text : `"${one.text.replace(/"/g, '’')}"`}`); };
    says(of.durable, of.durable.answer === 'yes' ? 'Messages survive a restart' : 'Messages may be lost in a restart');
    says(of.twice, of.twice.answer === 'at least once' ? 'No message is lost, and one can come twice' : 'A message can be lost, and none comes twice');
    if (of.twice.answer === 'at least once') for (const e of takers) add(`${titleOf(e)} copes with a message that comes again`, `${called(e)} must declare idempotent`);
    says(of.order, 'The order of messages');
    says(of.fails, 'What happens to a message that fails again and again');
    says(of.caller, 'What the caller is told');
    for (const { values, taker } of of.still.figures) {
      const { read, unclear } = workOut(textsIn(values));
      if (!unclear.length && read.outage && read['catch-up']) add('An outage is caught up in time', `${called(taker || queue)} must catch up within ${values['catch-up'].text} after an outage of ${values.outage.text}`);
    }
    if (!rules.length) return '';
    const id = (calledSo(queue).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'QUEUE').toUpperCase(), plain = (text) => `'${text.replace(/\s+/g, ' ').replace(/'/g, "''")}'`;
    return ['architecture:', `  name: ${plain(title)}`, '  rules:', ...rules.flatMap((r, i) => [`    - id: ${id}-${i + 1}`, `      description: ${plain(r.description)}`, `      check: ${plain(r.check)}`, '      severity: error'])].join('\n') + '\n';
  }

  /* ---------- One component in many diagrams ---------- */
  // A project is a list of diagrams. Which of their shapes stand for one component is told by a comment, which is
  // certain, or else by their name, which is a reading:
  //   %% component: payment-service for Pay
  // The name is the first line of a label: what comes after it is a description, and differs from one diagram to
  // the next. The A in A[Payment API] tells nothing, as each diagram has its own letters. A name that many things
  // have, such as "Database", tells nothing either.
  function titleOf(e) {
    const lines = (e.label || e.name).split(/<br\s*\/?>|\\n|\n/i).map((line) => line.replace(/<[^>]*>|[*`]+/g, ' ').replace(/\s+/g, ' ').trim());
    return lines.find((line) => SAYS_SOMETHING.test(line)) || calledSo(e);
  }
  const wordsOf = (title) => title.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Za-z]{3,})(\d)/g, '$1 $2').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const GENERAL = new Set(('api app application service server system platform module component function lambda process program task job step worker handler controller repository model view '
    + 'page screen form backend frontend ui web website site database db datastore store storage disk bucket cache queue topic stream table index file folder log data event message request '
    + 'response result error node host machine vm container pod instance replica cluster proxy load balancer adapter client consumer producer publisher subscriber listener region zone network '
    + 'start end begin stop finish done yes no ok the a an my our new old main external internal other another back front').split(' '));
  function isGeneral(words) {
    const own = words.replace(COPY_WORDS, ' ').split(/\s+/).filter((word) => word && !/^(?:\p{L}|\d+)$/u.test(word));
    return PLACE.test(words) || own.every((word) => GENERAL.has(word) || GENERAL.has(oneOfThem(word)));
  }
  // Shapes that say something about the drawing, or ask something, and stand for nothing that is built.
  const NO_COMPONENT = new Set([...DECISIONS, 'text', 'comment', 'brace', 'brace-l', 'brace-r', 'braces', 'f-circ', 'junction', 'sm-circ', 'start', 'fr-circ', 'stop']);

  // The comments that name a component: { line, start, id, key, targets, why }, as for decisions.
  function readNames({ src, elements }) {
    const seen = new Map();
    return [...src.matchAll(/^[ \t]*(%%[ \t]*component:[ \t]*(.*?))[ \t]*$/gim)].map((m) => {
      const start = m.index + m[0].indexOf('%%'), line = lineOf(src, start);
      const bare = (text) => text.trim().replace(/^"(.*)"$/, '$1').trim();
      const [, said = '', names = ''] = /^("[^"]+"|.+?)\s+for\s+(.+)$/i.exec(m[2]) || [];
      const id = bare(said), key = wordsOf(id);
      if (!key) return { line, start, id, key, targets: [], why: 'write it as “payment-service for Pay”' };
      const targets = names.match(/(?:"[^"]*"|[^,"])+/g).map(bare).filter(Boolean).map((name) => {
        const element = meantBy(name, elements);
        if (typeof element === 'string') return { said: name, why: element };
        if (seen.has(element) && seen.get(element).key !== key) return { said: name, why: `line ${seen.get(element).line} gives it another name` };
        seen.set(element, { key, line });
        return { said: name, element };
      });
      const wrong = targets.filter((t) => t.why);
      return { line, start, id, key, targets, why: wrong.map((t) => t.why).join(', and ') };
    });
  }

  // A version of a diagram whose links say who asks whom, as `versionOf` for flowcharts, or null for any other type.
  // `sends` has the messages that nobody waits for.
  function drawnVersion(src, parsed, type) {
    if (/^flowchart/.test(type)) return Object.assign(versionOf(src, parsed), { sends: [] });
    if (!['sequence', 'c4', 'architecture'].includes(type)) return null;
    const elements = new Map(), links = [], sends = [];
    const nodes = syntaxNodes(parsed.ast).filter((n) => n.range).sort((a, b) => a.range.start - b.range.start || b.range.end - a.range.end);
    const add = (name, id, start, more = {}) => {
      if (!elements.has(name)) elements.set(name, { id, name, label: '', shape: '', isGroup: false, start, line: lineOf(src, start), tags: new Set(), props: new Map(), propAt: new Map(), parent: null, children: [], out: [], in: [], told: { in: [], out: [] }, confirmed: [], inferred: [] });
      return Object.assign(elements.get(name), more);
    };
    const within = (e, group) => { if (e && group && !e.parent && e !== group) { e.parent = group; group.children.push(e); } };
    const link = (list, n, from, to, way, says) => {
      const [a, b] = [from, to].map((name) => elements.get(name));
      if (a && b && a !== b && says) for (const [x, y] of way === 'both' ? [[a, b], [b, a]] : [[a, b]]) { x.told.out.push(says); y.told.in.push(says); }
      if (a && b && a !== b) list.push({ id: n.id, key: n.id, from: a, to: b, way, stroke: 'normal', says: says || '', start: n.range.start, line: lineOf(src, n.range.start), text: src.slice(n.range.start, n.range.end) });
    };
    const value = (one) => (one && one.value) || '';
    if (type === 'sequence') {
      for (const n of nodes) {
        if (n.type === 'Participant') {
          const data = n.dataRange ? src.slice(n.dataRange.start, n.dataRange.end) : '';
          const [, kind = ''] = /["']?type["']?\s*:\s*["']?(\w+)/.exec(data) || [];
          const own = add(n.name, `p:${n.name}`, n.range.start, { label: (n.alias && n.alias.text) || '', shape: kind === 'database' ? 'cyl' : kind === 'queue' ? 'h-cyl' : '' });
          // Its other properties. The names can be in quotes there, as in JSON.
          if (data) { readProps(data.replace(/(["'])([\w-]+)\1(?=\s*:)/g, (_, q, key) => ` ${key} `), own, n.dataRange.start); for (const from of [own.props, own.propAt]) for (const key of ['type', 'alias']) from.delete(key); }
        } else if (n.type === 'ParticipantRef') add(n.name, `p:${n.name}`, n.range.start);
      }
      for (const n of nodes) {
        if (n.type !== 'Message') continue;
        if (/_point$/.test(n.arrow)) link(sends, n, n.from, n.to, 'on', n.text);
        else if (/^bidirectional/.test(n.arrow)) link(links, n, n.from, n.to, 'both', n.text);
        else if (!/^dotted/.test(n.arrow)) link(links, n, n.from, n.to, 'on', n.text);   // a dotted one is an answer
      }
    } else if (type === 'c4') {
      const groups = [];
      for (const n of nodes) {
        if (n.type !== 'Element' && n.type !== 'Boundary') continue;
        while (groups.length && groups[groups.length - 1].end <= n.range.start) groups.pop();
        const e = add(n.alias, n.id, n.range.start, { label: value(n.args[1]), isGroup: n.type === 'Boundary', shape: /Db(?:_Ext)?$/.test(n.macro) ? 'cyl' : /Queue(?:_Ext)?$/.test(n.macro) ? 'h-cyl' : '' });
        within(e, groups.length ? groups[groups.length - 1].e : null);
        if (n.type === 'Boundary') groups.push({ e, end: n.range.end });
      }
      for (const n of nodes) if (n.type === 'Relation') link(links, n, ...(/^Rel_Back/.test(n.macro) ? [n.to, n.from] : [n.from, n.to]), /^BiRel/.test(n.macro) ? 'both' : 'on', value(n.args[2]));
    } else {
      const parents = [];
      for (const n of nodes) {
        if (!['Service', 'Group', 'Junction'].includes(n.type)) continue;
        const icon = value(n.icon);
        const e = add(value(n.name), n.id, n.range.start, { label: value(n.label), isGroup: n.type === 'Group', shape: n.type === 'Junction' ? 'junction' : /database|disk/.test(icon) ? 'cyl' : /queue/.test(icon) ? 'h-cyl' : '' });
        if (n.parent) parents.push([e, value(n.parent)]);
      }
      for (const [e, name] of parents) within(e, elements.get(name));
      for (const n of nodes) {
        const way = n.type === 'Edge' && n.lhs && n.rhs ? wayWith(n.rhs.into, n.lhs.into) : 'open';
        if (way !== 'open') link(links, n, ...(way === 'back' ? [value(n.rhs.name), value(n.lhs.name)] : [value(n.lhs.name), value(n.rhs.name)]), way === 'both' ? 'both' : 'on', '');
      }
    }
    return { src, parsed, elements: withConfirmed(src, [...elements.values()]), links, sends, isSequence: type === 'sequence' };
  }

  // A diagram of a project. `about` says which one: { key, file, heading, at }, where `at` is how many lines of the
  // file come before it.
  function inProject(about, version, type) {
    const rules = /^flowchart/.test(type) ? readRules(version.src).filter((r) => r.kind).map((r) => ({ said: r.said, line: r.line, elements: r.names.map((name) => meantBy(name, version.elements)).filter((e) => typeof e !== 'string') })) : [];
    const { notes = [], ...own } = about;
    return { ...own, version, type, names: readNames(version), decisions: readDecisionLinks(version).filter((l) => !l.why), rules, notes };
  }
  const whereIs = ({ file, heading, at = 0 }, line = 0) => `${file}${heading ? `, “${heading}”` : ''}${line ? `, line ${line + at}` : ''}`;

  // Which shape of each diagram is which component, and who needs whom in all of them together. The name that a
  // comment gives counts in place of what is written on the shape.
  function projectOf(diagrams) {
    const components = new Map(), of = new Map(), general = new Map();
    const put = (key, diagram, element, name = null) => {
      if (!components.has(key)) components.set(key, { key, id: '', title: '', places: [] });
      const one = components.get(key);
      if (name && !one.id) one.id = name.id;
      one.places.push({ diagram, element, isSaid: !!name });
      of.set(element, one);
    };
    const named = new Map();
    for (const diagram of diagrams) for (const name of diagram.names) for (const { element } of name.targets) if (element && !named.has(element)) named.set(element, name);
    // "Orders" can be a service and its store. They are two when a diagram shows both.
    const kindOf = (e) => (isQueue(e) ? 'queue' : isStore(e) ? 'store' : '');
    const both = new Set();
    for (const { version: { elements } } of diagrams) {
      const kinds = new Map();
      for (const e of elements) if (!named.has(e)) { const words = wordsOf(titleOf(e)); if (kinds.has(words) && kinds.get(words) !== kindOf(e)) both.add(words); kinds.set(words, kindOf(e)); }
    }
    for (const diagram of diagrams) for (const element of diagram.version.elements) {
      const name = named.get(element), words = wordsOf(titleOf(element));
      if (name) { put(`~${name.key}`, diagram, element, name); continue; }
      const isNone = !words || NO_COMPONENT.has(element.shape) || isFixedName(element);
      if (!isNone && !isGeneral(words)) { put(`~${words}${both.has(words) && kindOf(element) ? ` ${kindOf(element)}` : ''}`, diagram, element); continue; }
      put(`${diagram.key}\n${standsFor(element)}`, diagram, element);   // it stands for itself only
      if (!isNone && words.length > 2) general.set(words, [...(general.get(words) || []), { diagram, element }]);
    }
    // It is called as in most of its diagrams.
    for (const one of components.values()) {
      const count = new Map();
      for (const { element } of one.places) count.set(titleOf(element), (count.get(titleOf(element)) || 0) + 1);
      one.title = [...count].sort((a, b) => b[1] - a[1])[0][0];
      one.diagrams = [...new Set(one.places.map((p) => p.diagram))];
    }
    return { diagrams, components, of, general, ...needsAcross(diagrams, of) };
  }

  // Who needs whom in all diagrams: `into` has what needs a component, and `outOf` what it needs, by its key. What
  // needs a part of it, needs it. Each is { kind, by, who, on, diagram, link }, where `by` is a component and `who`
  // the shape or group that the arrow starts at. `gives` has who puts messages into a queue.
  function needsAcross(diagrams, of) {
    const into = new Map(), outOf = new Map(), gives = new Map();
    const add = (map, key, one) => { if (!map.has(key)) map.set(key, []); map.get(key).push(one); };
    const upTo = (e, other) => { const all = []; for (let g = e; g && !isIn(other, g); g = g.parent) all.push(g); return all; };
    for (const diagram of diagrams) {
      const { needs, gives: given } = needsIn(diagram.version);
      const all = [...needs, ...diagram.version.sends.map((l) => ({ kind: 'hear', unit: l.to, who: l.to, on: l.from, link: l }))];
      for (const { kind, unit, who, on, link } of all) {
        const one = { kind, by: of.get(unit), unit, who, on, diagram, link };
        const hit = new Set([...upTo(on, unit), ...(on.children.length ? allIn(on) : [])].map((e) => of.get(e)));
        for (const c of hit) if (c !== one.by) add(into, c.key, one);
        for (const c of new Set(upTo(unit, on).map((e) => of.get(e)))) if (c !== of.get(on)) add(outOf, c.key, one);
      }
      for (const { who, on, link } of given) for (const c of new Set(upTo(who, on).map((e) => of.get(e)))) add(gives, c.key, { diagram, on: of.get(on), link });
    }
    return { into, outOf, gives };
  }

  const NEEDS = { call: 'calls', read: 'reads from', give: 'publishes to', take: 'gets messages from', hear: 'gets messages from' };
  // Whether something that is drawn as a whole in one diagram has its parts in another.
  const isWhole = (component) => component.places.some(({ element }) => !element.children.length);

  // The keys of a component and of all that is drawn in it, in whichever diagram. What needs a part of it needs it,
  // also where another diagram shows only that part.
  function partsOf({ components, of }, key) {
    return new Set([key, ...components.get(key).places.flatMap(({ element }) => (element.children.length ? [...allIn(element)].map((e) => of.get(e).key) : []))]);
  }
  // What depends on a component, however long the way: a map from the key of each to its step towards it, { need,
  // from }. A step goes from who asks to who is asked. One that only gets messages goes on without them, so nothing
  // is told of what depends on that one.
  function dependentsOf(project, key) {
    const own = partsOf(project, key), found = new Map([...own].map((k) => [k, null]));
    for (const at of found.keys()) {
      for (const need of project.into.get(at) || []) {
        if (need.kind === 'take' || need.kind === 'hear') continue;
        if (!found.has(need.by.key)) found.set(need.by.key, { need, from: own.has(at) ? key : at });
        // The whole that it is a part of, when others show that as one.
        for (let g = need.unit.parent; g && !isIn(need.on, g); g = g.parent) { const c = project.of.get(g); if (!found.has(c.key) && isWhole(c)) found.set(c.key, { need, from: own.has(at) ? key : at }); }
      }
    }
    for (const k of own) found.delete(k);
    return found;
  }

  // All that the diagrams say about a component.
  function aboutComponent(project, key) {
    const { components, into, outOf, gives, of } = project;
    const component = components.get(key), parts = partsOf(project, key);
    const from = (map) => [...new Set([...parts].flatMap((k) => map.get(k) || []))];
    const own = new Map();
    for (const { diagram, element } of component.places) for (const e of allIn(element)) own.set(e, diagram);
    // One row for each neighbour and what it does, with all places where that is drawn.
    const rows = (needs, side) => {
      const all = new Map();
      for (const need of needs) {
        const other = side === 'who' ? need.who : need.on;
        if (own.has(other) || parts.has(of.get(other).key)) continue;
        const c = of.get(other), says = NEEDS[need.kind], id = `${c.key}\n${says}`;
        if (!all.has(id)) all.set(id, { component: c, says, kind: need.kind, at: new Map() });
        // It can be drawn at a group that this is in, or at a part of it.
        const to = side === 'who' ? need.on : need.who;
        all.get(id).at.set(`${need.diagram.key} ${need.link.line}`, { diagram: need.diagram, line: need.link.line, via: of.get(to) === component ? '' : titleOf(to) });
      }
      return [...all.values()].map((row) => ({ ...row, at: [...row.at.values()] })).sort((a, b) => b.at.length - a.at.length);
    };
    const users = rows(from(into), 'who');
    // Who gets its messages through a queue, also when that is drawn in another diagram.
    for (const queue of new Set(from(gives).map((g) => g.on))) {
      if (parts.has(queue.key)) continue;
      for (const row of rows((into.get(queue.key) || []).filter((n) => n.kind === 'take'), 'who')) users.push({ ...row, says: `gets its messages through ${queue.title}`, kind: 'through' });
    }
    const near = new Set(users.map((row) => row.component.key));
    const reached = dependentsOf(project, key);
    const further = [...reached].filter(([k, step]) => !near.has(k) && step.from !== key).map(([k]) => ({ component: components.get(k), way: wayTo(project, reached, k, key) }));
    const at = (list) => list.filter(({ elements }) => elements.some((e) => own.has(e)));
    const decisions = project.diagrams.flatMap((diagram) => at(diagram.decisions.map((l) => ({ ...l, elements: l.targets.flatMap((t) => (t.element ? [t.element] : t.ends || [])) }))).map((l) => ({ id: l.id, key: l.key, line: l.line, diagram })));
    const rules = project.diagrams.flatMap((diagram) => at(diagram.rules).map((r) => ({ said: r.said, line: r.line, diagram })));
    return { component, users, uses: rows(from(outOf), 'on'), further, decisions, rules, unlike: unlikeIn(component) };
  }
  // The way from one that depends on a component to it, as steps: { from, says, to, diagram, line }.
  function wayTo({ components }, reached, start, end) {
    const way = [];
    for (let k = start; k !== end;) {
      const { need, from } = reached.get(k);
      way.push({ from: components.get(k), says: NEEDS[need.kind], to: components.get(from), diagram: need.diagram, line: need.link.line });
      k = from;
    }
    return way;
  }
  // The properties that the diagrams give a component with different values: { name, values: [{ value, places }] }.
  function unlikeIn({ places }) {
    const said = new Map();
    for (const { diagram, element } of places) for (const [name, value] of element.props) {
      if (LOOK_PROPS.has(name)) continue;
      if (!said.has(name)) said.set(name, new Map());
      const small = value.toLowerCase().replace(/\s+/g, ' ');
      said.get(name).set(small, [...(said.get(name).get(small) || []), { value, diagram, line: lineOf(diagram.version.src, element.propAt.get(name)) }]);
    }
    // One that is a queue in one diagram and not in another: what is said about it there differs as well.
    const kinds = new Map();
    for (const { diagram, element } of places) if (!element.children.length) { const { is } = readingOf(element); kinds.set(is, [...(kinds.get(is) || []), { value: KIND_WORDS[is], diagram, line: element.line }]); }
    if (kinds.size > 1) said.set('its kind', kinds);
    return [...said].filter(([, values]) => values.size > 1).map(([name, values]) => ({ name, values: [...values.values()].map((all) => ({ value: all[0].value, places: all })) }));
  }

  // What a change to one diagram means for the others of its project, as rows for the comparison. `others` has these.
  // They aren't wrong because they differ: which one is right, only somebody who knows the system can tell.
  const MOST_ELSEWHERE = 12;
  function elsewhereRows(was, now, others, apart) {
    const { twins, gone } = twinsOf(was, now, apart), { pairs, added, removed } = linkPairs(was, now, twins);
    const own = { key: 'open', file: '', heading: '' };
    const [before, after] = [was, now].map((v) => projectOf([...others, inProject(own, Object.assign({}, v, { sends: [] }), 'flowchart')]));
    const rows = [], touched = new Map();
    const elsewhere = (c) => (c ? c.places.filter((p) => p.diagram.key !== 'open') : []);
    const diagramsOf = (places) => new Set(places.map((p) => p.diagram)).size;
    const many = (n) => `${n} other diagram${n === 1 ? '' : 's'}`;
    const listed = (places) => `${inWords([...new Set(places.map(({ diagram, line, element }) => whereIs(diagram, line || (element && element.line))))], 8)}.`;
    const byName = (c) => (elsewhere(c).every((p) => p.isSaid) ? '' : ' That it is the same is a reading of the names.');
    const touch = (c, what) => { if (elsewhere(c).length) touched.set(c.key, [...(touched.get(c.key) || []), what]); };
    const add = (order, key, chip, tone, title, sub, about, parts = [], more = {}) => rows.push({ order, key: `e${key}`, chip, tone, title, sub, about, lines: [], parts, ...more });

    for (const [a, b] of twins) {
      const [x, y] = [before.of.get(a), after.of.get(b)];
      const [old, called] = [titleOf(a), titleOf(b)];
      if (x.key !== y.key && wordsOf(old) !== wordsOf(called) && elsewhere(x).length) {
        const there = elsewhere(y);
        add(0, `n${x.key}`, 'Name', 'likely', `${old} is ${called} here now`, `Still “${old}” in ${many(diagramsOf(elsewhere(x)))}`, `It is still called so in ${listed(elsewhere(x))}${there.length ? ` ${many(diagramsOf(there))[0].toUpperCase()}${many(diagramsOf(there)).slice(1)} ${diagramsOf(there) === 1 ? 'has' : 'have'} “${called}” already.` : ''}${byName(x)}`, [drawnBy(b)], { lines: [b.line].filter(Boolean) });
        touch(x, `${old} was renamed`);
      }
      for (const name of new Set([...a.props.keys(), ...b.props.keys()])) {
        if (LOOK_PROPS.has(name) || a.props.get(name) === b.props.get(name)) continue;
        touch(y, `${name} of ${called} was changed`);
        const said = elsewhere(y).filter(({ element }) => element.props.has(name) && element.props.get(name).toLowerCase() !== (b.props.get(name) || '').toLowerCase());
        if (said.length) add(1, `v${y.key} ${name}`, 'Value', 'likely', `${name} of ${called} is ${b.props.has(name) ? b.props.get(name) : 'not said'} here now`, `Another value in ${many(diagramsOf(said))}`, `${said.map(({ diagram, element }) => `${whereIs(diagram, lineOf(diagram.version.src, element.propAt.get(name)))} says ${element.props.get(name)}.`).join(' ')}${byName(y)}`, [drawnBy(b)], { lines: [b.line].filter(Boolean) });
      }
    }
    for (const e of gone) {
      const c = before.of.get(e), there = elsewhere(c);
      if (!there.length || after.components.has(c.key) && after.components.get(c.key).places.some((p) => p.diagram.key === 'open')) continue;
      const users = aboutComponent(after, c.key).users.filter((u) => u.at.some((p) => p.diagram.key !== 'open'));
      add(0, `g${c.key}`, 'Drawn', 'likely', `${titleOf(e)} isn’t here any more`, `Still in ${many(diagramsOf(there))}`, `It is still drawn in ${listed(there)}${users.length ? ` There, ${inWords(users.map((u) => `${u.component.title} ${u.says} it`), 6)}.` : ''}${byName(c)}`, [], { was: [drawnBy(e)] });
      touch(c, `${titleOf(e)} was taken out`);
    }
    // The arrows between two components in the other diagrams.
    const arrows = new Map();
    for (const diagram of others) for (const l of [...diagram.version.links, ...diagram.version.sends]) for (const [a, b] of l.way === 'both' ? [[l.from, l.to], [l.to, l.from]] : [[l.from, l.to]]) {
      const at = `${after.of.get(a).key}\n${after.of.get(b).key}`;
      if (!arrows.has(at)) arrows.set(at, []);
      if (!arrows.get(at).some((p) => p.diagram === diagram && p.line === l.line)) arrows.get(at).push({ diagram, line: l.line });
    }
    const between = (a, b) => [a, b].map((e) => after.of.get(e));
    const stillIn = (a, b) => arrows.get(`${a.key}\n${b.key}`) || [];
    const isOpenLink = (l) => l.way === 'open';
    for (const l of removed) {
      if (isOpenLink(l) || !twins.has(l.from) || !twins.has(l.to)) continue;
      const [a, b] = between(twins.get(l.from), twins.get(l.to)), there = stillIn(a, b);
      if (now.links.some((m) => after.of.get(m.from) === a && after.of.get(m.to) === b)) continue;   // another one is left
      for (const c of [a, b]) touch(c, `the arrow from ${a.title} to ${b.title} was taken out`);
      if (there.length && a !== b) add(1, `l${a.key} ${b.key}`, 'Arrow', 'likely', `${titleOf(l.from)} → ${titleOf(l.to)} isn’t here any more`, `Still drawn in ${many(diagramsOf(there))}`, `It is still drawn in ${listed(there)}${byName(a) || byName(b)}`, [l.from, l.to].map((e) => drawnBy(twins.get(e))), { was: [l.id, drawnBy(l.from), drawnBy(l.to)] });
    }
    for (const [l, m] of pairs) {
      if (l.way !== 'on' || m.way !== 'on' || twins.get(l.from) === m.from) continue;
      const [a, b] = between(m.to, m.from), there = stillIn(a, b);
      for (const c of [a, b]) touch(c, `the arrow between ${a.title} and ${b.title} was turned around`);
      if (there.length) add(1, `t${a.key} ${b.key}`, 'Arrow', 'likely', `${titleOf(m.from)} → ${titleOf(m.to)} is turned around here`, `The other way round in ${many(diagramsOf(there))}`, `It still leads from ${a.title} to ${b.title} in ${listed(there)}${byName(a) || byName(b)}`, [m.id], { lines: [m.line] });
    }
    for (const l of added) {
      if (isOpenLink(l)) continue;
      const [a, b] = between(l.from, l.to);
      if (a === b) continue;
      for (const c of [a, b]) touch(c, `an arrow from ${a.title} to ${b.title} was added`);
      // Diagrams that show both, and no way from the one to the other. A way through something else is one.
      const there = others.filter((diagram) => {
        const [from, to] = [a, b].map((c) => new Set(c.places.filter((p) => p.diagram === diagram).flatMap((p) => [...allIn(p.element)])));
        if (!from.size || !to.size || [...from].some((e) => to.has(e))) return false;
        const { links, sends } = diagram.version, seen = new Set(from);
        for (const e of seen) for (const m of [...links, ...sends]) for (const [x, y] of m.way === 'both' ? [[m.from, m.to], [m.to, m.from]] : m.way === 'open' ? [] : [[m.from, m.to]]) if (isIn(e, x) || isIn(x, e)) for (const one of allIn(y)) seen.add(one);
        return ![...to].some((e) => seen.has(e));
      });
      if (there.length) add(3, `a${a.key} ${b.key}`, 'Arrow', 'changed', `${titleOf(l.from)} → ${titleOf(l.to)} is only here`, `${there.length === 1 ? 'Another diagram shows' : `${there.length} other diagrams show`} both without it`, `Both are drawn in ${listed(there.map((diagram) => ({ diagram })))} That it isn’t drawn there can be right: a diagram doesn’t have to show everything.${byName(a) || byName(b)}`, [l.id], { lines: [l.line] });
    }

    // Who depends on what now, in the other diagrams, and didn't before. What only has another name here is the same.
    const here = new Set([...was.elements.map((e) => before.of.get(e).key), ...now.elements.map((e) => after.of.get(e).key)]);
    const keyWas = new Map([...twins].map(([a, b]) => [after.of.get(b).key, before.of.get(a).key]));
    const asked = new Map(now.elements.map((e) => after.of.get(e).key).map((key) => [key, keyWas.get(key) || key]));
    for (const e of gone) { const { key } = before.of.get(e); if (![...asked.values()].includes(key)) asked.set(key, key); }
    const reach = [];
    for (const [key, old] of asked) {
      const had = before.components.has(old) ? dependentsOf(before, old) : new Map(), has = after.components.has(key) ? dependentsOf(after, key) : new Map();
      const come = [...has.keys()].filter((k) => !had.has(k) && !here.has(k)), over = [...had.keys()].filter((k) => !has.has(k) && !here.has(k));
      if (!come.length && !over.length) continue;
      const { title } = after.components.get(key) || before.components.get(old);
      const way = (k) => { const steps = wayTo(after, has, k, key); return `${steps[0].from.title}${steps.length > 1 ? ` (through ${inWords(steps.slice(1).map((s) => s.from.title), 4)})` : ''}`; };
      const names = (keys, project) => inWords(keys.map((k) => project.components.get(k).title), 3);
      reach.push({ size: come.length * 2 + over.length, args: [2, `r${key}`, come.length ? 'More' : 'Fewer', come.length ? 'likely' : 'changed',
        come.length ? `${come.length} more depend${come.length === 1 ? 's' : ''} on ${title}` : `${over.length} fewer depend${over.length === 1 ? 's' : ''} on ${title}`, `Elsewhere: ${come.length ? names(come, after) : names(over, before)}`,
        `${[come.length && `Because of this change, these depend on it in other diagrams as well: ${inWords(come.map(way), 8)}.`, over.length && `These don’t any more: ${inWords(over.map((k) => before.components.get(k).title), 8)}.`].filter(Boolean).join(' ')}`, now.elements.filter((e) => after.of.get(e).key === key).map(drawnBy)] });
    }
    reach.sort((a, b) => b.size - a.size);
    for (const { args } of reach.slice(0, MOST_ELSEWHERE)) add(...args);
    if (reach.length > MOST_ELSEWHERE) add(2, 'r more', 'More', 'changed', `${reach.length - MOST_ELSEWHERE} other elements`, 'Others depend on them elsewhere', 'Pick one of them in the diagram, and look at it in the project.');

    // The decisions and rules in the other diagrams about something that was changed.
    const spoken = new Map();
    for (const [key, whats] of touched) {
      const c = after.components.get(key) || before.components.get(key), project = after.components.has(key) ? after : before;
      const about = aboutComponent(project, c.key);
      for (const d of about.decisions.filter((one) => one.diagram.key !== 'open')) {
        const adr = given.decisions.get(d.key), id = `d${d.key}`;
        if (!spoken.has(id)) spoken.set(id, { chip: 'Decision', title: adr ? `${adr.id}: ${adr.title}` : d.id, sub: 'Linked in another diagram', at: [], whats: new Set() });
        spoken.get(id).at.push(d);
        for (const what of whats) spoken.get(id).whats.add(what);
      }
      for (const r of about.rules.filter((one) => one.diagram.key !== 'open')) {
        const id = `u${r.diagram.key} ${r.line}`;
        if (!spoken.has(id)) spoken.set(id, { chip: 'Rule', title: r.said, sub: 'A rule of another diagram', at: [r], whats: new Set() });
        for (const what of whats) spoken.get(id).whats.add(what);
      }
    }
    for (const [id, { chip, title, sub, at, whats }] of spoken) add(2, id, chip, 'changed', title, sub, `It is in ${listed(at)} What it is about was changed here: ${inWords([...whats], 4)}. Read whether it still fits.`);
    return rows.sort((a, b) => a.order - b.order);
  }

  /* ---------- Mermaid blocks in Markdown ---------- */
  const FENCE_OPEN = /^([ \t]*)(`{3,}|~{3,})[ \t]*(?:mermaid(?![\w-])|\{[ \t]*\.?mermaid(?![\w-])[^}`]*\})[^`]*$/i;
  const FENCE_ANY = /^[ \t]*(`{3,}|~{3,})([^`]*)$/;
  const closesFence = (line, fence) => {
    const m = FENCE_ANY.exec(line);
    return !!m && m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim();
  };

  // The name that a block has in the line of its fence: {#billing}, {.mermaid #billing} or {id="billing"}. A # in
  // the value of something else, as in {title="Step #1"}, begins none.
  function nameIn(line) {
    const parts = line.match(/=\s*(?:"[^"]*"|'[^']*'|[^\s{}]*)|[{}]|#?[^\s{}"'=#,;]+|\S/g) || [];
    let isInside = false;
    for (const [i, part] of parts.entries()) {
      if (part === '{' || part === '}') isInside = part === '{';
      else if (isInside && /^#./.test(part)) return part.slice(1).normalize();
      else if (isInside && /^id$/i.test(part) && /^=\s*["']?[^"']/.test(parts[i + 1] || '')) return parts[i + 1].replace(/^=\s*(["']?)(.*)\1$/, '$2').trim().normalize();
    }
    return '';
  }

  // The complete ```mermaid (or ~~~mermaid) blocks in a text, each with the heading above it.
  // A block inside another code block counts too: that is how Markdown shows an example of one.
  const mermaidBlocks = (text) => blocksIn(text).filter((block) => block.source);
  // All of them, empty ones as well. `at` is the block's place among them, `line` the line of its fence.
  // `path` has the headings it is under, from the top, and `before` and `after` the words around it in its
  // section. Those between two diagrams count for the second. `id` is its name, if it has one.
  function blocksIn(text) {
    const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let titles = [];   // the headings that hold here: { level, text }
    let around = null;   // the fence of another code block we are in, where # starts no heading
    let words = [], last = null;   // the words since the last heading or block, and that block
    const endWords = (next = null) => {
      const said = words.map((line) => line.trim()).filter(Boolean).join('\n');
      if (last && !next) last.after = said;
      words = [];
      last = next;
      return said;
    };
    for (let i = 0; i < lines.length; i++) {
      const open = FENCE_OPEN.exec(lines[i]);
      if (open) {
        const end = lines.findIndex((line, k) => k > i && closesFence(line, open[2]));
        if (end === -1) break;
        // A block in a list is indented as a whole; the diagram is not.
        const indent = new RegExp(`^[ \\t]{0,${open[1].length}}`);
        const source = lines.slice(i + 1, end).map((line) => line.replace(indent, '')).join('\n').trimEnd();
        const path = titles.map((title) => title.text);
        const block = { source, heading: path[path.length - 1] || '', path, id: nameIn(lines[i]), line: i + 1, at: blocks.length, indent: open[1], fence: open[2], before: '', after: '' };
        block.before = endWords(block);
        blocks.push(block);
        i = end;
        continue;
      }
      const fence = FENCE_ANY.exec(lines[i]);
      if (around) { if (closesFence(lines[i], around)) around = null; }
      else if (fence) around = fence[1];
      else {
        const title = /^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/.exec(lines[i]);
        if (title) {
          const level = title[1].length;
          if (titles.length && level > titles[titles.length - 1].level) words.push(lines[i]);   // still in its section
          endWords();
          titles = [...titles.filter((one) => one.level < level), { level, text: title[2].replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*`]/g, '') }];
          continue;
        }
      }
      words.push(lines[i]);
    }
    endWords();
    return blocks;
  }

  return { aboutComponent, aboutRoutes, aboutSubstitute, ACCEPTED_AS, affectedBy, allIn, ANSWERS, ASKED, askedIn, blocksIn, breaksOf, calledSo, change, changesOf, checkRules, checkRuleset, cyclesOf,
    DAY, DECIDED, DECISION_STATES, DECISIONS, decisionsIn, describeError, differencesOf, DIRECTION_WORDS, drawnBy, drawnVersion, ELSEWHERE, elsewhereRows,
    FINDINGS, findSwallowed, given, inProject, inWords, IS_DIRECTION, isGeneral, isAside, isFixedName, isIn, isLinked, isoDay, isOneSlip,
    isoToday, isQueue, isStore, KIND_WORDS, labelIn, leaving, leftOutOf, lineKinds, lineOf, linesOf, linkPairs, linkWords, lostWords, markWords,
    guessedLines, measuresOf, mermaidBlocks, missedWords, namesIn, notChecked, numberOut, openCases, ORIGINS, POINTERS, projectOf, queuesIn, rateOut, reachOf, readCheck, readBreaks, readConfirmed, readDecision, readInferred, readingOf, readingsIn, readMarks, readNames, asKnown,
    readRequirements, readRuleset, reportOf, reviewOf, routesFrom, rulesFor, SEVERAL, slowWords, standardsIn, standsFor, syntaxNodes, TABLE_HEAD,
    textsIn, textsOf, timeOut, titleOf, twinsOf, unitsIn, unlikeIn, versionOf, versionWithout, wayOfEdge, wayWith, whereIs, wordOf, wordsOf, workOut };
})();
