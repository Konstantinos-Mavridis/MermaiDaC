#!/usr/bin/env node
/* Copyright (C) 2026 Konstantinos Mavridis - SPDX-License-Identifier: AGPL-3.0-only

   Checks the architecture in Mermaid flowcharts from the command line, by the same code as the editor (checks.js):
   the rules in each diagram, and a ruleset for all of them. With a version before, only what is worse than it was
   makes the check fail. It connects to nothing, and writes only the files that it is told to.

   app\build-MermaiDaC.bat puts checks.js and Mermaid into it, as app\dist\mermaidac-check.mjs. As it is here, it
   takes both from the folders beside it. It needs Node.js 22.15 or newer.

   Two things must hold for whatever is changed here: what couldn't be read or checked is always named and never
   counts as kept, and nothing is left out without a word. */
import { appendFileSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import * as modules from 'node:module';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';

const parts = await fromSource();   // build:parts
const { checks, VERSION } = parts;
const { given } = checks;

const HELP = `MermaiDaC check ${VERSION}: the architecture in Mermaid flowcharts, on the command line

  node mermaidac-check.mjs [options] <file or folder>...

Looks at .mmd, .mermaid and .md files. Folders are searched, except for hidden ones and node_modules.

  --ruleset <file>      the rules for all flowcharts, in YAML or JSON
  --base <path>         the version before: another checkout of the folder you are in, or one file for one file.
                        Only what is new since then makes the check fail
  --decisions <folder>  Architecture Decision Records, whose assumptions are checked as well
  --requirements <file or folder>
                        Markdown tables that name a decision for each requirement. A decision to reconsider then says
                        which of them it was made for. Those beside the decisions are read without this
  --broken <path>       broken variants, which show what the rules are for. Each has to break exactly the rules that it
                        names, as in %% breaks: ORD-001 because …, or it is an error. Can be given several times
  --fail-on <level>     error (as it is without this), warning, or never
  --json <file>         what was found, for other programs
  --markdown <file>     a report, as for a pull request
  --github              in GitHub Actions: marks the lines, and puts the report into the summary of the job
  --help, --version, --licences

A - instead of a file writes to the standard output. Ends with 0 when nothing makes it fail, with 1 when something
does, and with 2 when it couldn't check, also when there was nothing to check.
`;

class Unusable extends Error {}   // it can't be checked at all: ends with 2
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const LEVELS = ['error', 'warning', 'note'];

/* ---------- Files ---------- */
const isMarkdown = (file) => /\.(?:md|markdown)$/i.test(file);
const isDiagram = (file) => /\.(?:mmd|mermaid)$/i.test(file);
const slashes = (path) => path.replace(/\\/g, '/');
function filesIn(path) {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((one) => {
    const own = join(path, one.name);
    if (one.isDirectory()) return one.name.startsWith('.') || one.name === 'node_modules' ? [] : filesIn(own);
    return one.isFile() && (isMarkdown(one.name) || isDiagram(one.name)) ? [own] : [];
  });
}

// The diagrams in a file: { source, heading, path, id }. The source has as many blank lines before it as it takes for
// its lines to have the numbers that they have in the file. Settings at its top only say how it is drawn, and
// Mermaid only knows them on the first line, so they are left out.
function diagramsIn(file) {
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!isMarkdown(file)) return [{ source: text, heading: '', path: [], id: '' }];
  return checks.mermaidBlocks(text).map(({ source, heading, path, id, line }) => {
    const [head = ''] = /^---[ \t]*\n[^]*?\n---[ \t]*(?:\n|$)/.exec(source) || [];
    return { source: '\n'.repeat(line + head.split('\n').length - 1) + source.slice(head.length), heading, path, id: id || '' };
  });
}

/* ---------- Reading ---------- */
// How a diagram is read: { …, state, type, version, isPartial }. The state is 'read' for a flowchart, 'other' for
// another type, or 'unreadable' with the error.
async function read(diagram) {
  const { source } = diagram;
  let got;
  try {
    got = await given.prepare(source);
  } catch (err) {
    const { line, summary } = checks.describeError(err, source);
    return { ...diagram, state: 'unreadable', type: '', line: line || firstLine(source), says: String((err && err.message) || summary).split('\n')[0] };
  }
  const { parse, diagramType: type, warnings } = got;
  const rules = checks.checkRules(source, parse, type);
  if (!/^flowchart/.test(type)) {
    // In a sequence, the decisions that it names are checked, and nothing else.
    const version = type === 'sequence' && given.decisions.size ? checks.drawnVersion(source, parse, type) : null;
    return { ...diagram, state: 'other', type, rules, ...(version && checks.decisionsIn(version).all.length ? { version } : {}) };
  }
  const lost = await checks.findSwallowed(source, parse), left = checks.leftOutOf(warnings);
  const version = Object.assign(checks.versionOf(source, parse), { rules, review: checks.reviewOf(source, parse), isPartial: lost.length + left.length > 0 });
  return { ...diagram, state: 'read', type, rules, version, lost, left };
}
const firstLine = (source) => Math.max(1, source.split('\n').findIndex((l) => l.trim()) + 1);

/* ---------- What is wrong ---------- */
// Each finding is { level, kind, rule, text, lines, isNew }. Without a version before, all of them count as new.
const find = (level, kind, rule, text, lines = [], isNew = true) => ({ level, kind, rule, text, lines: [...new Set(lines)].filter(Boolean).sort((a, b) => a - b), isNew });
const sentence = (text) => `${text[0].toUpperCase()}${text.slice(1)}${/[.!?]$/.test(text) ? '' : '.'}`;
const ruleName = ({ id, description }) => (description ? `${id}: ${description}` : id);

function findingsIn(now, was) {
  const wasRead = !!was && was.state === 'read';
  if (now.state === 'unreadable') return [find('error', 'unreadable', '', `Mermaid can’t read it, so nothing in it is checked: ${sentence(now.says)}`, [now.line], !was || was.state !== 'unreadable')];
  const found = [];
  if (wasRead && now.state === 'other') found.push(find('warning', 'unchecked', '', 'It was a flowchart, and isn’t one any more. Only flowcharts can be checked.', [firstLine(now.source)]));
  if (now.state === 'other' && now.version) {
    const had = new Set(was && was.version && !wasRead ? decisions(was.version, null).map((f) => f.rule) : []);
    found.push(...decisions(now.version, null).map((f) => Object.assign(f, { isNew: !had.has(f.rule) })));
  }
  if (now.state === 'other') return [...found, ...now.rules.map((r) => find('warning', 'unchecked', r.said, `It isn’t checked: ${sentence(r.why)}`, [r.line], !was || !(was.rules || []).some((one) => one.said === r.said)))];

  found.push(...missingIn(now, new Set(wasRead ? [...was.lost.map((one) => one.text), ...was.left] : [])));
  // Only what the command names is a broken variant, or a diagram could take itself out of a rule.
  const hadBreaks = new Set(was ? checks.readBreaks(was.source).map((b) => b.ids.join()) : []);
  for (const b of checks.readBreaks(now.source)) found.push(find('warning', 'variant', b.ids.join(', '), 'It says that it breaks this. That only counts for what --broken names, so it changes nothing here.', [b.line], !hadBreaks.has(b.ids.join())));
  const differences = wasRead ? checks.differencesOf(was.version, now.version, { isPartial: was.version.isPartial || now.version.isPartial }) : null;
  if (differences) found.push(...newRules(differences)); else found.push(...ownRules(now.rules, was));
  found.push(...standards(now.version, differences, wasRead ? was.version : null), ...decisions(now.version, differences), ...kinds(now.version, wasRead ? was.version : null));
  return Object.assign(found, { differences });
}

function missingIn(now, hadLost = new Set()) {
  return [
    ...now.lost.map(({ line, words, text }) => find('warning', 'missing', '', `Line ${line} is missing from the diagram, as Mermaid takes “${words}” in it for a setting. What it says isn’t checked.`, [line], !hadLost.has(text))),
    ...now.left.map((text) => find('warning', 'missing', '', `Something is missing from the diagram, and isn’t checked. Mermaid says: ${sentence(text)}`, [], !hadLost.has(text)))
  ];
}

// A broken variant shows what a rule is for. It has to break exactly the rules that it names: one that breaks nothing
// proves nothing, and one that breaks more has a consequence that nobody has written down.
function variantFindings(now) {
  if (now.state === 'unreadable') return findingsIn(now, null);
  if (now.state === 'other') return [find('error', 'variant', '', 'Only a flowchart can be a broken variant, as only flowcharts are checked.', [firstLine(now.source)])];
  const { results } = checks.standardsIn(now.version), named = checks.readBreaks(now.source), found = missingIn(now), told = new Set();
  const casesOf = (r) => checks.textsOf(checks.openCases(r), 4), linesOf = (r) => checks.openCases(r).flatMap((c) => c.lines);
  if (!named.length) found.push(find('error', 'variant', '', 'It doesn’t say which rule it breaks, as in “%% breaks: ORD-001 because …”.', [firstLine(now.source)]));
  for (const { line, ids, because, why } of named) {
    if (why) found.push(find('error', 'variant', '', `Line ${line} names no rule: ${sentence(why)}`, [line]));
    for (const id of ids) {
      const r = results.find((one) => one.rule.id.toLowerCase() === id.toLowerCase());
      if (!r) { found.push(find('error', 'variant', id, 'It says that it breaks this rule, and the ruleset has none that is called so.', [line])); continue; }
      told.add(r);
      if (r.state === 'broken') found.push(find('note', 'variant', ruleName(r.rule), `It breaks this rule, as it says${because ? `: ${sentence(because)}` : '.'} ${casesOf(r)}`, linesOf(r)));
      else found.push(find('error', 'variant', ruleName(r.rule), `It says that it breaks this rule, and it doesn’t: ${{ kept: 'the rule is kept', approved: 'all cases are approved', idle: 'there is nothing to check for it', unread: 'that isn’t certain' }[r.state]}${r.why ? `, as ${r.why}` : ''}.`, [line]));
    }
  }
  for (const r of results) {
    if (told.has(r) || r.rule.why) continue;
    if (r.state === 'broken') found.push(find('error', 'variant', ruleName(r.rule), `It breaks this rule as well, and doesn’t say so. ${casesOf(r)}`, linesOf(r)));
    else if (r.state === 'unread') found.push(find('warning', 'unchecked', ruleName(r.rule), `It isn’t certain whether it is kept: ${sentence(r.why)}`));
  }
  for (const r of now.rules) if (r.state === 'broken') found.push(find('error', 'variant', r.said, `It breaks a rule of its own, and only those of the ruleset can be named. ${checks.aboutRoutes(r)}`, [r.line]));
  return found;
}

// The rules in the diagram.
const brokenRule = (rule, isNew, more = '') => find('error', 'rule', rule.said, `${checks.aboutRoutes(rule)}${more}`, rule.routes.flatMap((r) => r.links.map((l) => l.line)), isNew);
const uncheckedRule = (rule, isNew) => find('warning', 'unchecked', rule.said, `It isn’t checked: ${sentence(rule.why)}`, [rule.line], isNew);
const ownRules = (rules) => rules.flatMap((r) => (r.state === 'broken' ? [brokenRule(r, true)] : r.state === 'unread' ? [uncheckedRule(r, true)] : []));
// With a version before, its rules hold too: taking one out or making it softer doesn't make a change right.
function newRules({ rules }) {
  const found = [];
  for (const { before, rule, own, isSame } of rules.all) {
    const at = own ? own.line : 0;
    if (rule.state === 'broken') found.push(brokenRule(rule, before.state !== 'broken', !own ? ' This version doesn’t have the rule any more, but the one before does.' : isSame ? '' : ` This version has another rule instead: “${own.said}”.`));
    else if (!own) found.push(find('warning', 'weakened', before.said, 'The rule was taken out.'));
    else if (!isSame) found.push(find('warning', 'weakened', before.said, `The rule was changed. It is “${own.said}” now.`, [at]));
    if (own && own.state === 'unread') found.push(uncheckedRule(own, before.state !== 'unread' || !isSame));
    if (own && !isSame && own.state === 'broken' && rule.state !== 'broken') found.push(brokenRule(own, true));
  }
  return [...found, ...ownRules(rules.fresh)];
}

// The ruleset. A rule that can't be checked anywhere is told once, and not for each diagram.
function standards(version, differences, was) {
  const all = differences ? differences.standards && differences.standards.all : null;
  const result = checks.standardsIn(version);
  if (!result) return [];
  const found = [];
  result.results.forEach((r, i) => {
    const { rule } = r;
    if (rule.why) return;
    const known = new Set(all ? all[i].still.map((c) => c.key) : []);
    for (const c of checks.openCases(r)) found.push(find(rule.severity, 'ruleset', ruleName(rule), c.over ? `${c.text} Its approval ended on ${c.over.until}.` : c.text, c.lines, !known.has(c.key)));
    if (r.state === 'unread' || r.isAll === false) found.push(find('warning', 'unchecked', ruleName(rule), `It isn’t certain whether it is kept: ${sentence(r.why || 'there are more ways round than can be looked at')}`, [], !all || all[i].was !== 'unread'));
  });
  const wasNotes = new Set(was ? checks.standardsIn(was).notes.map(withoutLine) : []);
  for (const note of result.notes) found.push(find('warning', 'approval', '', note, [Number((/\bline (\d+)/i.exec(note) || [])[1])], !wasNotes.has(withoutLine(note))));
  // A call that is marked as one to do without stops a failure, and can keep a rule about one.
  if (differences) for (const m of differences.marked) found.push(find('note', 'approval', '', `${checks.markWords(m, true)}: ${m.because || 'no reason is given'}`, [m.line]));
  const fresh = differences ? differences.standards.approvals : result.approvals;
  for (const a of fresh) found.push(find('note', 'approval', a.id, `Approved by ${a.owner} until ${a.until}: ${a.because}`, [a.line]));
  return found;
}
const withoutLine = (text) => text.replace(/\bline \d+/i, 'line');

const aboutWhat = (c) => (c.ends || c.targets).map((e) => (typeof e === 'string' ? '' : checks.standsFor(e))).join(' ');
// What counts as a queue or a store, where that isn't clear, or where somebody has said something else since. The
// rules for kinds hang on it, so that is never without a word.
function kinds(version, was) {
  const found = [], before = was ? new Map(checks.readingsIn(was).map((r) => [checks.standsFor(r.element), r])) : null;
  const wrongIn = (v) => checks.readConfirmed(v.src, v.elements).filter((c) => c.why), wasWrong = new Set(was ? wrongIn(was).map((c) => c.why) : []);
  for (const c of wrongIn(version)) found.push(find('warning', 'kind', '', `Line ${c.line} confirms nothing: ${sentence(c.why)}`, [c.line], !wasWrong.has(c.why)));
  // What somebody only inferred, such as a tool that made the diagram from another file. Nobody has confirmed it yet.
  const inferredIn = (v) => checks.readInferred(v.src, v.elements), wasInferred = new Set(was ? inferredIn(was).map((c) => `${c.why} ${aboutWhat(c)}`) : []);
  const inferred = inferredIn(version), open = inferred.filter((c) => !c.why);
  for (const c of inferred.filter((one) => one.why)) found.push(find('warning', 'kind', '', `Line ${c.line} infers nothing: ${sentence(c.why)}`, [c.line], !wasInferred.has(`${c.why} ${aboutWhat(c)}`)));
  if (open.length) found.push(find('note', 'inferred', '', `${open.length === 1 ? 'One thing in it was' : `${open.length} things in it were`} only inferred, and nobody has confirmed ${open.length === 1 ? 'it' : 'them'} yet. No rule that hangs on ${open.length === 1 ? 'it' : 'one of them'} counts as kept.`, open.map((c) => c.line), open.some((c) => !wasInferred.has(` ${aboutWhat(c)}`))));
  for (const element of version.elements) {
    const r = { element, ...checks.readingOf(element) };
    const old = before && before.get(checks.standsFor(element)), name = checks.wordOf(element);
    // To say that it is something else is a warning. That it is only drawn in another way is a note.
    if (old && old.is && old.is !== r.is && (r.isSaid || given.ruleset)) found.push(find(r.isSaid ? 'warning' : 'note', 'kind', '', `${name} ${checks.asKnown(r)}. Before, it counted as ${checks.KIND_WORDS[old.is]}. The rules for such kinds go by that.`, element.confirmed.length ? element.confirmed.map((c) => c.line) : [element.line]));
    else if (r.could.length && given.ruleset) found.push(find('note', 'kind', '', `It isn’t clear what ${name} is: ${r.how}. Until that is said, as in “%% confirmed: ${checks.calledSo(r.element)} is ${checks.KIND_WORDS[r.could[0]]}”, it counts as ${checks.KIND_WORDS[r.is]}.`, [r.element.line], !old || !old.could.length));
  }
  return found;
}

// Decisions whose assumptions don't hold any more.
function decisions(version, differences) {
  const all = differences ? (differences.decided ? differences.decided.all : []) : checks.decisionsIn(version).all;
  return all.filter((d) => ['reconsider', 'outdated'].includes(d.state) && d.says.length).map((d) => {
    const { decisions: others, requirements } = checks.affectedBy(d, version), also = others.filter((one) => one.state === 'broken').map((one) => one.d.id);
    const more = [
      also.length && `${checks.inWords(also, 8)} ${also.length === 1 ? 'rests' : 'rest'} on the same, and ${also.length === 1 ? 'doesn’t' : 'don’t'} hold either.`,
      requirements.length && `To confirm again: ${requirements.map((r) => `${r.id}${r.text ? ` (${r.text.replace(/[.\s]+$/, '')})` : ''}`).join(', ')}.`
    ].filter(Boolean);
    const found = find('warning', 'decision', d.adr ? `${d.id}: ${d.adr.title}` : d.id,
      [`${d.state === 'reconsider' ? 'It has to be reconsidered' : 'It is outdated'}.`, ...d.says.map((s) => s.text), ...more].join(' '), d.says.flatMap((s) => s.lines), !differences || !d.had || d.had.state !== d.state);
    return Object.assign(found, { requirements: requirements.map((r) => r.id) });
  });
}

/* ---------- The version before ---------- */
// Which diagram of the version before each one was: by its name, by its text and headings, by its headings, by its
// text, or as the only one left on both sides. Each is only taken once.
function pairUp(now, was) {
  const pairs = new Map(), free = new Set(was);
  const under = (d) => d.path.join('\n');
  const isOnly = (list, sign, d) => list.filter((one) => sign(one) === sign(d)).length === 1;
  for (const [sign, isSure] of [[(d) => d.id && `#${d.id}`, true], [(d) => `${under(d)}\n\n${d.source.trim()}`], [under, true], [(d) => d.source.trim()], [() => 'the only one', true]]) {
    const left = now.filter((d) => !pairs.has(d)), rest = [...free];
    for (const d of left) {
      if (!sign(d) || (isSure && !(isOnly(left, sign, d) && isOnly(rest, sign, d)))) continue;
      const twin = rest.find((one) => free.has(one) && sign(one) === sign(d));
      if (twin) { pairs.set(d, twin); free.delete(twin); }
    }
  }
  return { pairs, gone: [...free] };
}

const labelOf = ({ heading, id }) => (id ? `#${id}` : heading ? `“${heading}”` : '');

/* ---------- All of it ---------- */
async function check(options, inputs) {
  const here = process.cwd();
  const paths = inputs.map((one) => resolve(one));
  for (const [i, path] of paths.entries()) if (!existsSync(path)) throw new Unusable(`There is no ${inputs[i]}.`);
  const notes = [];   // about all of it, and not a single diagram
  if (options.ruleset) {
    if (!existsSync(options.ruleset)) throw new Unusable(`There is no ${options.ruleset}.`);
    given.ruleset = checks.readRuleset(readFileSync(options.ruleset, 'utf8').replace(/^\uFEFF/, ''), basename(options.ruleset));
    if (given.ruleset.problem) throw new Unusable(`The ruleset ${options.ruleset} can’t be used: ${given.ruleset.problem}.`);
    for (const rule of given.ruleset.rules) if (rule.why) notes.push({ level: 'warning', text: `${ruleName(rule)} is not checked: ${sentence(rule.why)}` });
    for (const note of given.ruleset.notes) notes.push({ level: 'warning', text: `In the ruleset, ${note}.` });
  }
  if (options.decisions) {
    if (!existsSync(options.decisions)) throw new Unusable(`There is no ${options.decisions}.`);
    for (const file of filesIn(resolve(options.decisions)).filter(isMarkdown)) {
      const one = checks.readDecision(readFileSync(file, 'utf8'), basename(file));
      if (!one) continue;
      if (given.decisions.has(one.key)) notes.push({ level: 'warning', text: `${one.id} is in two files. ${given.decisions.get(one.key).file} is used, and ${basename(file)} isn’t.` });
      else given.decisions.set(one.key, one);
    }
    if (!given.decisions.size) throw new Unusable(`There are no decisions in ${options.decisions}.`);
  }
  if (options.requirements && !options.decisions) throw new Unusable('--requirements needs --decisions, as a requirement is only told with a decision that it led to.');
  if (options.requirements && !existsSync(options.requirements)) throw new Unusable(`There is no ${options.requirements}.`);
  for (const path of new Set([options.requirements, options.decisions].filter(Boolean).flatMap((one) => filesIn(resolve(one)).filter(isMarkdown)))) given.requirements.push(...checks.readRequirements(readFileSync(path, 'utf8'), basename(path)));
  if (options.requirements && !given.requirements.length) throw new Unusable(`There are no requirements in ${options.requirements}: they are rows of a table with the columns “No.”, “Requirement” and “Decision”.`);

  // Each file with the one it was before, if it was there.
  const base = options.base && resolve(options.base);
  if (base && !existsSync(base)) throw new Unusable(`There is no ${options.base}.`);
  const isPair = base && !statSync(base).isDirectory();
  if (isPair && (paths.length !== 1 || statSync(paths[0]).isDirectory())) throw new Unusable('--base is a file, so there has to be one file to compare with it.');
  const inBase = (path) => {
    const own = relative(here, path);
    if (own.startsWith('..') || isAbsolute(own)) throw new Unusable(`${path} isn’t in the folder you are in, so --base doesn’t tell what it was before.`);
    return join(base, own);
  };
  const variants = (options.broken || []).map((one) => { if (!existsSync(one)) throw new Unusable(`There is no ${one}.`); return resolve(one); }).flatMap(filesIn);
  if (options.broken && !given.ruleset) throw new Unusable('--broken needs a --ruleset, whose rules the variants break.');
  if (options.broken && !variants.length) throw new Unusable(`There is no diagram in ${options.broken.join(', ')}, so no broken variant was checked.`);
  const isVariant = new Set(variants);
  const files = [...new Set([...paths.flatMap(filesIn), ...variants])];
  const nameOf = (path) => { const own = relative(here, path); return slashes(own && !own.startsWith('..') && !isAbsolute(own) ? own : path); };
  const before = new Map();   // the name of a file now: its path in the version before
  if (isPair) before.set(nameOf(files[0]), base);
  else if (base) for (const path of paths) if (existsSync(inBase(path))) for (const old of filesIn(inBase(path))) before.set(slashes(relative(base, old)), old);
  if (base && !isPair && options.ruleset) {
    const own = relative(here, resolve(options.ruleset)), old = join(base, own);
    if (!own.startsWith('..') && !isAbsolute(own) && existsSync(old) && readFileSync(old, 'utf8').replace(/\r\n?/g, '\n') !== readFileSync(options.ruleset, 'utf8').replace(/\r\n?/g, '\n')) {
      notes.push({ level: 'warning', text: 'The ruleset itself is different from the one before. Both versions are checked by the new one.' });
    }
  }

  const diagrams = [], gone = [];
  const names = new Set(files.map(nameOf));
  // A file with the same text under another name was moved.
  const moved = new Map([...before].filter(([name]) => !names.has(name)).map(([name, path]) => [readFileSync(path, 'utf8'), name]));
  const taken = new Set();
  for (const path of files) {
    const file = nameOf(path);
    let old = before.has(file) ? file : '';
    if (!old && base) { const from = moved.get(readFileSync(path, 'utf8')); if (from && !taken.has(from)) { old = from; taken.add(from); } }
    if (isVariant.has(path)) {
      for (const d of diagramsIn(path)) {
        if (!d.source.trim()) continue;
        const now = await read(d);
        diagrams.push({ file, label: labelOf(d), heading: d.heading, id: d.id, state: now.state, type: now.type, line: firstLine(d.source), isNew: false, isSame: true, isVariant: true, found: variantFindings(now), differences: null, kinds: [] });
      }
      continue;
    }
    const own = diagramsIn(path), was = old ? diagramsIn(before.get(old)) : [];
    const { pairs, gone: lost } = pairUp(own, was);
    gone.push(...lost.map((d) => ({ file: old, ...d })));
    for (const d of own) {
      if (!d.source.trim()) continue;
      const twin = pairs.get(d), now = await read(d), then = twin ? await read(twin) : null;
      const found = findingsIn(now, then);
      diagrams.push({ file, label: labelOf(d), heading: d.heading, id: d.id, state: now.state, type: now.type, line: firstLine(d.source), isDecided: now.state === 'other' && !!now.version, isNew: !!base && !twin, isSame: !!twin && twin.source.trim() === d.source.trim(), found, differences: found.differences || null, kinds: now.state === 'read' ? checks.readingsIn(now.version).map(({ element, is, from, how, could }) => ({ name: checks.calledSo(element), label: checks.wordOf(element), line: element.line, is: is || 'neither', from: from || 'unsaid', because: how, couldBe: could.map((one) => one || 'neither') })) : [] });
    }
  }
  for (const [name, path] of before) if (!names.has(name) && !taken.has(name)) gone.push(...diagramsIn(path).map((d) => ({ file: name, ...d })));
  if (!diagrams.length) throw new Unusable(`There is no Mermaid diagram in ${inputs.join(', ')}, so nothing was checked.`);
  if (base && diagrams.some((d) => !d.isVariant) && diagrams.every((d) => d.isNew || d.isVariant)) notes.push({ level: 'warning', text: `None of the diagrams is in the version before, ${options.base}. Is that the right place?` });
  for (const one of gone) {
    const rules = checks.checkRules(one.source, null, 'gone').length;
    notes.push({ level: rules ? 'warning' : 'note', text: `${one.file}${labelOf(one) ? `, ${labelOf(one)},` : ''} is gone${rules ? `, and with it ${count(rules, 'rule')}` : ''}.` });
  }
  return { diagrams, notes, hasBase: !!base };
}

/* ---------- The result ---------- */
function resultOf({ diagrams, notes, hasBase }, failOn) {
  const found = diagrams.flatMap((d) => d.found);
  const numbers = Object.fromEntries(LEVELS.map((level) => [level, { new: found.filter((f) => f.level === level && f.isNew).length, known: found.filter((f) => f.level === level && !f.isNew).length }]));
  const variants = diagrams.filter((d) => d.isVariant), right = variants.filter((d) => !d.found.some((f) => f.level === 'error')).length;
  const flowcharts = diagrams.filter((d) => d.state === 'read' && !d.isVariant).length, unreadable = diagrams.filter((d) => d.state === 'unreadable').length, others = diagrams.filter((d) => d.state === 'other' && !d.isDecided).length, sequences = diagrams.filter((d) => d.isDecided).length;
  const isFailure = failOn !== 'never' && (numbers.error.new > 0 || (failOn === 'warning' && numbers.warning.new > 0));
  const what = [numbers.error.new && count(numbers.error.new, 'error'), numbers.warning.new && count(numbers.warning.new, 'warning')].filter(Boolean).join(' and ');
  const known = numbers.error.known + numbers.warning.known;
  const isOne = numbers.error.new + numbers.warning.new === 1;
  const says = `${isFailure ? 'Fails' : 'Passes'}: ${what ? `${what}${hasBase ? ` ${isOne ? 'is' : 'are'} new` : ''}` : `nothing${hasBase ? ' new' : ''} is wrong`}${known ? `, ${known} ${known === 1 ? 'was' : 'were'} there before` : ''}.`;
  return { isFailure, says, numbers, flowcharts, sequences, unreadable, others, variants: { all: variants.length, right } };
}
const byLevel = (a, b) => b.isNew - a.isNew || LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || (a.lines[0] || 0) - (b.lines[0] || 0);
const KINDS = { unreadable: 'Not readable', missing: 'Missing line', unchecked: 'Not checked', weakened: 'Rule changed', approval: 'Approval', decision: 'Decision', kind: 'Queue or store', variant: 'Broken variant' };
const titleOf = (f) => [KINDS[f.kind], f.rule].filter(Boolean).join(', ');
const extentOf = ({ flowcharts, sequences, unreadable, others, variants }, files) => `${count(flowcharts, 'flowchart')} checked, in ${count(files, 'file')}.${sequences ? ` In ${count(sequences, 'sequence diagram')}, the decisions that ${sequences === 1 ? 'it names' : 'they name'} were checked.` : ''}${unreadable ? ` ${count(unreadable, 'diagram')} couldn’t be read.` : ''}${others ? ` ${count(others, 'other diagram')} ${others === 1 ? 'isn’t' : 'aren’t'} checked, as only flowcharts can be.` : ''}${variants.all ? ` ${count(variants.all, 'broken variant')}, of which ${variants.right === variants.all ? (variants.all === 1 ? 'this one breaks' : 'all break') : `${variants.right} ${variants.right === 1 ? 'breaks' : 'break'}`} exactly what ${variants.all === 1 ? 'it says' : 'they say'}.` : ''}`;
const rulesetName = () => (given.ruleset ? `${given.ruleset.name}${given.ruleset.version ? `, version ${given.ruleset.version}` : ''}` : '');

function asText(all, result) {
  const lines = [];
  for (const { file, label, found, line } of all.diagrams) {
    if (!found.length) continue;
    lines.push(`${file}${label ? `, ${label}` : ''}`);
    for (const f of [...found].sort(byLevel)) lines.push(`  ${`${file}:${f.lines[0] || line}`}  ${f.level}${f.isNew ? '' : ', known'}: ${titleOf(f) ? `${titleOf(f)}. ` : ''}${f.text}`);
    lines.push('');
  }
  for (const { level, text } of all.notes) lines.push(`${level}: ${text}`);
  if (all.notes.length) lines.push('');
  return [...lines, extentOf(result, new Set(all.diagrams.map((d) => d.file)).size), result.says, ''].join('\n');
}

const plain = (text) => String(text).replace(/\s+/g, ' ').trim().replace(/[\\`*_[\]<>|#~]/g, '\\$&');
const MOST_SUMMARY = 900 * 1024;   // GitHub takes up to 1 MB for the summary of a step
function asMarkdown(all, result, options, isShort = false) {
  const { numbers } = result, { hasBase } = all;
  const one = (f) => `- **${f.level[0].toUpperCase()}${f.level.slice(1)}${titleOf(f) ? `, ${plain(titleOf(f))}` : ''}:** ${plain(f.text)}${f.lines.length && !/\blines? \d/.test(f.text) ? ` (${f.lines.length === 1 ? 'line' : 'lines'} ${f.lines.join(', ')})` : ''}`;
  const out = ['# Architecture check', '', `**${result.says}**`, '', extentOf(result, new Set(all.diagrams.map((d) => d.file)).size) + (rulesetName() ? ` The ruleset is ${plain(rulesetName())}.` : ' No ruleset was given, so only the rules in the diagrams were checked.') + (hasBase ? ` Compared with ${plain(options.base)}.` : ''), ''];
  out.push(...(hasBase ? ['| | New | Known |', '| --- | ---: | ---: |', ...['error', 'warning'].map((l) => `| ${l === 'error' ? 'Errors' : 'Warnings'} | ${numbers[l].new} | ${numbers[l].known} |`), ''] : []));
  if (all.notes.length) out.push(...all.notes.map(({ level, text }) => `- **${level[0].toUpperCase()}${level.slice(1)}:** ${plain(text)}`), '');
  let left = 0;
  for (const d of all.diagrams) {
    const found = [...d.found].sort(byLevel), changed = d.differences && !d.isSame;
    if (!found.length && !changed) continue;
    out.push(`## ${plain(d.file)}${d.label ? `, ${plain(d.label)}` : ''}${d.isNew ? ' (new)' : ''}`, '');
    const [fresh, known] = [found.filter((f) => f.isNew), found.filter((f) => !f.isNew)];
    if (fresh.length) out.push(...fresh.map(one), ''); else out.push(hasBase ? 'Nothing new is wrong.' : 'Nothing is wrong.', '');
    if (known.length) out.push('Known from before:', '', ...known.map(one), '');
    if (!changed) continue;
    if (isShort) { left++; continue; }
    // The same report as from the editor, one level deeper, and without its title.
    const report = checks.reportOf({ ...d.differences, name: 'the version before' }, d.file).split('\n').slice(4).join('\n').replace(/^(#+) /gm, '#$1 ');
    out.push('<details>', '<summary>What was changed in it</summary>', '', report, '</details>', '');
  }
  if (left) out.push(`What was changed in ${count(left, 'diagram')} is left out here, as the report would be too long.`, '');
  out.push('This is about the drawings. Whether the system is built that way, they can’t tell.', '');
  return out.join('\n');
}

const asJson = (all, result, options) => `${JSON.stringify({
  format: 1, tool: 'MermaiDaC check', version: VERSION, result: result.isFailure ? 'fail' : 'pass', says: result.says, failOn: options['fail-on'],
  ruleset: given.ruleset && { name: given.ruleset.name, version: given.ruleset.version, file: slashes(options.ruleset) }, base: options.base ? slashes(options.base) : null,
  counts: { flowcharts: result.flowcharts, sequences: result.sequences, unreadable: result.unreadable, others: result.others, variants: result.variants, errors: result.numbers.error, warnings: result.numbers.warning, notes: result.numbers.note },
  notes: all.notes,
  diagrams: all.diagrams.map((d) => ({ file: d.file, id: d.id, heading: d.heading, line: d.line, type: d.type, state: d.state, isNew: d.isNew, isVariant: !!d.isVariant, findings: [...d.found].sort(byLevel), kinds: d.kinds }))
}, null, 2)}\n`;

// As commands that GitHub Actions reads from the output. It shows ten of each kind for a step, so the summary has all.
function asCommands(all) {
  const data = (text) => text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A'), property = (text) => data(text).replace(/:/g, '%3A').replace(/,/g, '%2C');
  return all.diagrams.flatMap((d) => [...d.found].sort(byLevel).filter((f) => f.isNew).map((f) => `::${f.level === 'note' ? 'notice' : f.level} file=${property(d.file)},line=${f.lines[0] || d.line},title=${property(titleOf(f) || 'Architecture')}::${data(f.text)}\n`)).join('');
}

async function main() {
  let values, positionals;
  try {
    ({ values, positionals } = parseArgs({ allowPositionals: true, options: { ruleset: { type: 'string' }, base: { type: 'string' }, decisions: { type: 'string' }, requirements: { type: 'string' }, broken: { type: 'string', multiple: true }, 'fail-on': { type: 'string', default: 'error' }, json: { type: 'string' }, markdown: { type: 'string' }, github: { type: 'boolean' }, help: { type: 'boolean' }, version: { type: 'boolean' }, licences: { type: 'boolean' } } }));
  } catch (err) { throw new Unusable(`${err.message}\nSee --help.`); }
  if (values.help) { process.stdout.write(HELP); return 0; }
  if (values.version) { process.stdout.write(`${VERSION}\n`); return 0; }
  if (values.licences) { process.stdout.write(parts.licences()); return 0; }
  if (!['error', 'warning', 'never'].includes(values['fail-on'])) throw new Unusable(`--fail-on is error, warning or never, and not ${values['fail-on']}.`);
  if (!positionals.length && !values.broken) throw new Unusable('Name a file or a folder to check. See --help.');

  const mermaid = await parts.mermaid();
  given.prepare = async (text) => { const got = await mermaid.prepare(text); return { ...got, diagramType: got.diagramType || mermaid.detectType(text) }; };
  const all = await check(values, positionals), result = resultOf(all, values['fail-on']);
  const write = (file, text) => { if (file === '-') process.stdout.write(text); else writeFileSync(file, text); };
  if (values.json) write(values.json, asJson(all, result, values));
  if (values.markdown) write(values.markdown, asMarkdown(all, result, values));
  if (values.github) {
    process.stdout.write(asCommands(all));
    if (process.env.GITHUB_STEP_SUMMARY) {
      const whole = asMarkdown(all, result, values);
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, Buffer.byteLength(whole) > MOST_SUMMARY ? asMarkdown(all, result, values, true) : whole);
    }
  }
  // What is read by a program or as a report has nothing else in it.
  (values.json === '-' || values.markdown === '-' ? process.stderr : process.stdout).write(asText(all, result));
  return result.isFailure ? 1 : 0;
}

// The checks and Mermaid as the build has put them into this file. Mermaid is one block, as in the page: a line of
// [path, length] pairs, then the text of each module. They load each other by addresses under `base`, and are
// handed out from here, so nothing is written to a file or asked for elsewhere.
function fromPackage({ checks, version, base, entry, packed, licences }) {
  const unpack = (text) => gunzipSync(Buffer.from(text, 'base64')).toString('utf8');
  return {
    checks, VERSION: version, licences: () => unpack(licences),
    async mermaid() {
      if (typeof modules.registerHooks !== 'function') throw new Unusable(`This needs Node.js 22.15 or newer, and not ${process.version}.`);
      const text = unpack(packed), sources = new Map();
      let at = text.indexOf('\n') + 1;
      for (const [path, length] of JSON.parse(text.slice(0, at))) { sources.set(base + path, text.slice(at, at + length)); at += length; }
      if (at !== text.length) throw new Error('this file is damaged');
      modules.registerHooks({
        resolve: (name, context, next) => (sources.has(name) ? { url: name, format: 'module', shortCircuit: true } : next(name, context)),
        load: (url, context, next) => (sources.has(url) ? { format: 'module', source: sources.get(url), shortCircuit: true } : next(url, context))
      });
      return (await import(base + entry)).default;
    }
  };
}
// The same from the folders of the project, to try a change without a build.
async function fromSource() {
  const src = import.meta.dirname, read = (path) => readFileSync(join(src, path), 'utf8');
  const [, engine] = /const ENGINE_SRC = '([^']+)'/.exec(read('MermaiDaC.js'));
  return {
    checks: new Function(`${read('checks.js')}\nreturn ArchitectureChecks;`)(),
    VERSION: /const VERSION = '([^']+)'/.exec(read('MermaiDaC.js'))[1],
    licences: () => `${readFileSync(join(src, '../../LICENSE'), 'utf8')}\nMermaid's own licence, and those of the libraries in it, are in app/third-party.\n`,
    mermaid: async () => (await import(new URL(engine, import.meta.url))).default
  };
}

try { process.exitCode = await main(); } catch (err) {
  process.stderr.write(err instanceof Unusable ? `${err.message}\n` : `Something went wrong in the check itself: ${(err && err.stack) || err}\n`);
  process.exitCode = 2;
}
