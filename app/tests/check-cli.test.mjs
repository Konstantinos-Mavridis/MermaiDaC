/* Copyright (C) 2026 Konstantinos Mavridis - SPDX-License-Identifier: AGPL-3.0-only

   Tests of the command line, on the built file: node app/tests/check-cli.test.mjs [path of mermaidac-check.mjs]
   Each one makes a folder with files of its own, and runs the file as a program in it. What the checks themselves
   say is tested in the editor (MermaiDaC.tests.js), as both use the same ones. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';

const program = resolve(process.argv[2] || join(import.meta.dirname, '../dist/mermaidac-check.mjs'));
const root = mkdtempSync(join(tmpdir(), 'mermaidac-cli-'));
after(() => rmSync(root, { recursive: true, force: true }));
let made = 0;
// A folder with these files, given as { path: text }.
function folder(files) {
  const own = join(root, String(++made));
  mkdirSync(own);
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(own, path)), { recursive: true }); writeFileSync(join(own, path), Array.isArray(text) ? text.join('\n') + '\n' : text); }
  return own;
}
// Runs it as a program that may only read, unless it has to write: { code, out, err }.
function run(cwd, args, { env = {}, mayWrite = false } = {}) {
  const got = spawnSync(process.execPath, [...(mayWrite ? [] : ['--permission', '--allow-fs-read=*']), program, ...args], { cwd: join(cwd, 'now'), encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: '', ...env } });
  return { code: got.status, out: got.stdout, err: got.stderr };
}
const json = (cwd, args) => { const { code, out, err } = run(cwd, [...args, '--json', '-']); let all; try { all = JSON.parse(out); } catch { assert.fail(`no JSON, but ${out}${err}`); } return { code, ...all }; };
// The findings as "level, new or known | kind | rule | line".
const said = (all) => all.diagrams.flatMap((d) => d.findings.map((f) => `${f.level}${f.isNew ? '' : ', known'} | ${f.kind} | ${f.rule} | ${f.lines.join(', ')}`));
const chart = (...lines) => ['flowchart LR', ...lines.map((l) => `  ${l}`)];
const block = (lines, name = '') => ['```mermaid' + name, ...lines, '```'];
const RULE = '%% rule: Client must go through Gateway to DB because it checks who is asking';
const KEPT = chart(RULE, 'Client --> Gateway', 'Gateway --> DB[(DB)]'), BROKEN = [...KEPT, '  Client --> DB'];
const RULES = ['architecture:', '  name: Ours', '  version: 2', '  kinds:', '    external: [Client]', '    gateway: [Gateway]', '  rules:', '    - id: R1', '      description: Through the gateway', '      check: every external must go through a gateway', '    - id: R2', '      check: every store must have one user', '      severity: warning'];

test('a rule in a diagram: kept, broken, and with nothing to look at', () => {
  const own = folder({ 'now/a.mmd': KEPT, 'now/b.mmd': BROKEN });
  assert.deepEqual([run(own, ['a.mmd']).code, run(own, ['b.mmd']).code, run(own, ['.']).code], [0, 1, 1]);
  assert.match(run(own, ['a.mmd']).out, /^1 flowchart checked, in 1 file\.\nPasses: nothing is wrong\.\n$/);
  const all = json(own, ['b.mmd']);
  assert.deepEqual([all.result, all.says, said(all)], ['fail', 'Fails: 1 error.', ['error | rule | Client must go through Gateway to DB | 5']]);
  assert.match(all.diagrams[0].findings[0].text, /^Client → DB goes around Gateway \(line 5\)\. Its reason: it checks who is asking\.$/);
});

test('a ruleset: errors, warnings, and what makes it fail', () => {
  const own = folder({ 'now/rules.yml': RULES, 'now/shared.mmd': chart('A --> DB[(DB)]', 'B --> DB'), 'now/around.mmd': chart('Client --> A') });
  const shared = json(own, ['--ruleset', 'rules.yml', 'shared.mmd']);
  assert.deepEqual([shared.code, shared.ruleset, said(shared)], [0, { name: 'Ours', version: '2', file: 'rules.yml' }, ['warning | ruleset | R2 | 2, 3']]);
  assert.equal(run(own, ['--ruleset', 'rules.yml', '--fail-on', 'warning', 'shared.mmd']).code, 1);
  assert.equal(run(own, ['--ruleset', 'rules.yml', 'around.mmd']).code, 1);
  assert.equal(run(own, ['--ruleset', 'rules.yml', '--fail-on', 'never', '.']).code, 0);
});

test('with a version before, only what is new makes it fail', () => {
  const own = folder({ 'before/docs/a.mmd': BROKEN, 'now/docs/a.mmd': [...BROKEN, '  Client --> Cache', '  Cache --> DB'], 'before/docs/b.mmd': BROKEN, 'now/docs/b.mmd': ['flowchart LR', '', ...BROKEN.slice(1)], 'now/docs/c.mmd': KEPT });
  const b = json(own, ['--base', '../before', 'docs/b.mmd']);
  assert.deepEqual([b.code, b.says, said(b)], [0, 'Passes: nothing new is wrong, 1 was there before.', ['error, known | rule | Client must go through Gateway to DB | 6']]);
  // It was broken before as well, so another way around is no new breach of this rule: the ruleset tells single cases.
  assert.equal(json(own, ['--base', '../before', 'docs']).code, 0);
  assert.equal(run(own, ['docs']).code, 1);
});

test('a rule can’t be got around by taking it out or making it softer', () => {
  const was = { 'before/a.mmd': KEPT };
  const out = json(folder({ ...was, 'now/a.mmd': BROKEN.filter((l) => !l.includes('rule:')) }), ['--base', '../before', 'a.mmd']);
  assert.deepEqual([out.code, said(out)], [1, ['error | rule | Client must go through Gateway to DB | 4']]);
  assert.match(out.diagrams[0].findings[0].text, /This version doesn’t have the rule any more, but the one before does\./);
  const softer = json(folder({ ...was, 'now/a.mmd': [...KEPT.map((l) => l.replace(' because', ', ignoring dotted links because')), '  Client -.-> DB'] }), ['--base', '../before', 'a.mmd']);
  assert.deepEqual([softer.code, said(softer)], [1, ['error | rule | Client must go through Gateway to DB | 5']]);
  const only = json(folder({ ...was, 'now/a.mmd': KEPT.filter((l) => !l.includes('rule:')) }), ['--base', '../before', 'a.mmd']);
  assert.deepEqual([only.code, said(only)], [0, ['warning | weakened | Client must go through Gateway to DB | ']]);
  const file = json(folder({ ...was, 'before/b.mmd': KEPT, 'now/b.mmd': KEPT }), ['--base', '../before', '.']);
  assert.deepEqual([file.code, file.notes], [0, [{ level: 'warning', text: 'a.mmd is gone, and with it 1 rule.' }]]);
});

test('each case of a ruleset counts by itself, and a softer ruleset is told', () => {
  const own = folder({ 'before/rules.yml': RULES.slice(0, 10), 'now/rules.yml': RULES, 'before/a.mmd': chart('Client --> A'), 'now/a.mmd': chart('Client --> A', 'Client --> B') });
  const all = json(own, ['--ruleset', 'rules.yml', '--base', '../before', 'a.mmd']);
  assert.deepEqual([all.code, said(all)], [1, ['error | ruleset | R1: Through the gateway | 3', 'error, known | ruleset | R1: Through the gateway | 2']]);
  assert.deepEqual(all.notes.map((n) => n.text), ['The ruleset itself is different from the one before. Both versions are checked by the new one.']);
});

test('what can’t be read or checked is never a pass without a word', () => {
  const own = folder({
    'now/error.mmd': chart('A['), 'now/lost.mmd': chart(RULE, 'Client --> Gateway', 'Gateway --> DB[(DB)]', 'Client --> X["Set direction LR"]'), 'now/name.mmd': chart('%% rule: A must not reach Nowhere', 'A --> B'), 'now/form.mmd': chart('%% rule: be nice', 'A --> B'),
    'now/other.mmd': ['sequenceDiagram', '  %% rule: no cycles', '  A->>B: hi'], 'now/plain.mmd': ['sequenceDiagram', '  A->>B: hi'], 'now/prose.yml': ['rules:', '  - id: P1', '    description: Be nice'], 'now/none.md': '# Nothing\n', 'now/bad.yml': 'rules: [\n', 'now/empty/x.txt': 'x'
  });
  assert.deepEqual([json(own, ['error.mmd']).code, said(json(own, ['error.mmd']))], [1, ['error | unreadable |  | 2']]);
  assert.deepEqual(said(json(own, ['lost.mmd'])), ['warning | missing |  | 5']);
  assert.deepEqual(said(json(own, ['name.mmd'])), ['warning | unchecked | A must not reach Nowhere | 2']);
  assert.deepEqual(said(json(own, ['form.mmd'])), ['warning | unchecked | be nice | 2']);
  assert.deepEqual(said(json(own, ['other.mmd'])), ['warning | unchecked | no cycles | 2']);
  assert.match(run(own, ['plain.mmd']).out, /^0 flowcharts checked, in 1 file\. 1 other diagram isn’t checked, as only flowcharts can be\./);
  assert.match(run(own, ['--ruleset', 'prose.yml', 'name.mmd']).out, /warning: P1: Be nice is not checked: It has no “check”/);
  for (const [args, says] of [[['none.md'], /There is no Mermaid diagram in none\.md, so nothing was checked/], [['empty'], /There is no Mermaid diagram/], [['gone.mmd'], /There is no gone\.mmd/], [['--ruleset', 'bad.yml', 'form.mmd'], /The ruleset bad\.yml can’t be used/], [['--ruleset', 'gone.yml', 'form.mmd'], /There is no gone\.yml/], [['--base', '../gone', 'form.mmd'], /There is no \.\.\/gone/], [['--fail-on', 'often', 'form.mmd'], /--fail-on is error, warning or never/], [['--nonsense', 'form.mmd'], /--nonsense/], [[], /Name a file or a folder/]]) {
    const { code, out, err } = run(own, args);
    assert.deepEqual([code, out], [2, ''], args.join(' '));
    assert.match(err, says);
  }
});

test('in Markdown, the lines are those of the file, and each diagram is found again', () => {
  const now = ['# Shop', '', '## New', '', ...block(BROKEN, ' {#pay}'), '', '- in a list:', '', '  ```mermaid', ...chart('%% rule: A must not reach B', 'A --> B').map((l) => `  ${l}`), '  ```', '', '## With settings', '', ...block(['---', 'title: One', 'config:', '  look: classic', '---', ...BROKEN])];
  const own = folder({ 'now/a.md': now, 'before/a.md': ['# Shop', '', '## Old', '', ...block(KEPT, ' {#pay}')] });
  const all = json(own, ['a.md']);
  const at = (text) => now.flatMap((l, i) => (l.trim() === text ? [i + 1] : []));
  assert.deepEqual(all.diagrams.map((d) => [d.id, d.heading, d.findings[0].lines]), [['pay', 'New', [at('Client --> DB')[0]]], ['', 'New', at('A --> B')], ['', 'With settings', [at('Client --> DB')[1]]]]);
  assert.match(all.diagrams[2].findings[0].text, new RegExp(`\\(line ${at('Client --> DB')[1]}\\)`));
  assert.deepEqual(json(own, ['--base', '../before', 'a.md']).diagrams.map((d) => d.isNew), [false, true, true]);
  // Two sections with the same diagram that changed places, and one that is broken now.
  const two = folder({ 'before/b.md': ['## Billing', ...block(KEPT), '## Review', ...block(KEPT)], 'now/b.md': ['## Review', ...block(KEPT), '## Billing', ...block(BROKEN)] });
  const swapped = json(two, ['--base', '../before', 'b.md']);
  assert.deepEqual([swapped.code, swapped.diagrams.map((d) => [d.heading, d.isNew, d.findings.length])], [1, [['Review', false, 0], ['Billing', false, 1]]]);
});

test('a file that was moved is no new one, and one file can be compared with one', () => {
  const own = folder({ 'before/docs/old.mmd': BROKEN, 'now/docs/new.mmd': BROKEN, 'now/other.mmd': BROKEN });
  const moved = json(own, ['--base', '../before', 'docs']);
  assert.deepEqual([moved.code, moved.notes, said(moved)], [0, [], ['error, known | rule | Client must go through Gateway to DB | 5']]);
  assert.equal(json(own, ['--base', '../before/docs/old.mmd', 'other.mmd']).code, 0);
  const all = json(own, ['--base', '../before', 'other.mmd']);
  assert.deepEqual([all.code, all.notes.map((n) => n.text)], [1, ['None of the diagrams is in the version before, ../before. Is that the right place?']]);
});

test('approvals: one that holds, one that is over, and one that says too little', () => {
  const at = (until, more = 'because so') => chart('Client --> A', `%% approved: R1 for Client, A by Ann ${until && `until ${until}`} ${more}`);
  const own = folder({ 'now/rules.yml': RULES, 'now/a.mmd': at('2099-01-31'), 'now/b.mmd': at('2020-01-31'), 'now/c.mmd': at('2099-02-31'), 'before/a.mmd': chart('Client --> A') });
  const of = (file, ...more) => json(own, ['--ruleset', 'rules.yml', ...more, file]);
  assert.deepEqual([of('a.mmd').code, said(of('a.mmd'))], [0, ['note | approval | R1 | 3']]);
  assert.deepEqual([of('b.mmd').code, of('c.mmd').code], [1, 1]);
  assert.match(of('b.mmd').diagrams[0].findings[0].text, /Its approval ended on 2020-01-31\./);
  assert.ok(said(of('c.mmd')).includes('warning | approval |  | 3'));
  assert.deepEqual(said(of('a.mmd', '--base', '../before')), ['note | approval | R1 | 3']);
});

test('decisions whose assumptions don’t hold', () => {
  const adr = ['---', 'status: accepted', 'assumes:', '  - A must not reach B', '---', '# ADR-014 Keep them apart', ''];
  const own = folder({ 'now/adr/0014-apart.md': adr, 'now/a.mmd': chart('%% decision: ADR-014 for A', 'A --> B'), 'before/a.mmd': chart('%% decision: ADR-014 for A', 'A', 'B') });
  const all = json(own, ['--decisions', 'adr', 'a.mmd']);
  if (!said(all).length) assert.fail(JSON.stringify(all));
  assert.match(said(all)[0], /^warning \| decision \| ADR-0014: /);
  assert.equal(all.code, 0);
  assert.equal(run(own, ['--decisions', 'adr', '--base', '../before', '--fail-on', 'warning', 'a.mmd']).code, 1);
});

test('the report: nothing in a name becomes Markdown or HTML, and what changed is in it', () => {
  const evil = 'X["<img src=x> | *b* `c` [l](x)"]';
  const own = folder({ 'before/a.mmd': KEPT, 'now/a.mmd': [...BROKEN, `  Client --> ${evil}`] });
  const { code, out, err } = run(own, ['--base', '../before', '--markdown', '-', 'a.mmd']);
  assert.equal(code, 1);
  assert.match(out, /^# Architecture check\n\n\*\*Fails: 1 error is new\.\*\*\n/);
  assert.ok(out.includes('## a.mmd\n\n- **Error, Client must go through Gateway to DB:** Client → DB goes around Gateway (line 5).'), out);
  assert.ok(out.includes('<summary>What was changed in it</summary>') && out.includes('### Added\n') && !/^## (?!a\.mmd)/m.test(out), out);
  assert.ok(out.includes('\\<img src=x\\> \\| \\*b\\* \\`c\\` \\[l\\](x)') && !/(?<!\\)<img/.test(out), out);
  assert.match(err, /Fails: 1 error is new\./);
});

test('a queue is one however it is written, and what isn’t clear is never kept', () => {
  const RULESET = ['architecture:', '  rules:', '    - id: Q1', '      check: every consumer must declare idempotent'];
  const bus = (form, ...more) => chart(form, 'Orders -->|publishes| Bus', 'Bus -->|delivers| Payments', ...more);
  const forms = { 'class.mmd': 'Bus:::queue', 'type.mmd': 'Bus@{ type: broker }', 'shape.mmd': 'Bus@{ shape: h-cyl }', 'name.mmd': 'Bus[Kafka]', 'arrows.mmd': 'Bus' };
  const own = folder({ 'now/rules.yml': RULESET, ...Object.fromEntries(Object.entries(forms).map(([file, form]) => [`now/${file}`, bus(form)])) });
  const all = json(own, ['--ruleset', 'rules.yml', '.']);
  assert.deepEqual([all.code, said(all)], [1, Object.keys(forms).map(() => 'error | ruleset | Q1 | 4')]);
  assert.deepEqual(Object.fromEntries(all.diagrams.map((d) => [d.file, d.kinds.map((k) => `${k.name} ${k.is}, ${k.from}`)])), { 'arrows.mmd': ['Bus queue, arrows'], 'class.mmd': ['Bus queue, declared'], 'name.mmd': ['Bus queue, name'], 'shape.mmd': ['Bus queue, shape'], 'type.mmd': ['Bus queue, declared'] });

  const other = folder({ 'now/rules.yml': RULESET, 'now/a.mmd': bus('Bus[(Bus)]'), 'before/b.mmd': bus('Bus:::queue', 'Payments@{ idempotent: true }'), 'now/b.mmd': bus('Bus:::queue', 'Payments', '%% confirmed: Bus is neither'), 'now/c.mmd': bus('Bus', 'Payments', '%% confirmed: Buss is a queue') });
  const a = json(other, ['--ruleset', 'rules.yml', 'a.mmd']);
  assert.deepEqual([a.code, said(a)], [0, ['warning | unchecked | Q1 | ', 'note | kind |  | 2']]);
  assert.match(a.diagrams[0].findings[0].text, /^It isn’t certain whether it is kept: It hangs on what Bus is, and that isn’t clear: .*If it is a queue, this is broken: Payments doesn’t declare “idempotent”\. Say what it is, as in “%% confirmed: Bus is a queue”\.$/);
  // To say that it is something else gets around the rule, so that is told.
  const b = json(other, ['--ruleset', 'rules.yml', '--base', '../before', 'b.mmd']);
  assert.deepEqual([b.code, said(b), b.diagrams[0].findings[0].text], [0, ['warning | kind |  | 6'], 'Bus counts as neither a queue nor a store, as line 6 says that it is neither a queue nor a store. Before, it counted as a queue. The rules for such kinds go by that.']);
  assert.deepEqual(said(json(other, ['c.mmd'])), ['warning | kind |  | 6']);
  // Without its class, the rule has nothing to look at any more. That is told as well, and where the arrows still
  // speak of a queue, the rule isn't certain.
  const rail = (form) => chart(form, 'Orders --> Bus', 'Bus --> Payments');
  const plain = folder({ 'now/rules.yml': RULESET, 'before/d.mmd': rail('Bus[Rail]:::queue'), 'now/d.mmd': rail('Bus[Rail]'), 'before/e.mmd': bus('Bus[Rail]:::queue', 'Payments@{ idempotent: true }'), 'now/e.mmd': bus('Bus[Rail]') });
  const [d, e] = ['d.mmd', 'e.mmd'].map((file) => json(plain, ['--ruleset', 'rules.yml', '--base', '../before', file]));
  assert.deepEqual([d.code, said(d), d.diagrams[0].findings[0].text], [0, ['note | kind |  | 2'], 'Rail counts as neither a queue nor a store. Before, it counted as a queue. The rules for such kinds go by that.']);
  assert.deepEqual([e.code, said(e)], [0, ['warning | unchecked | Q1 | ', 'note | kind |  | 2']]);
  assert.match(e.diagrams[0].findings[1].text, /^Rail counts as neither a queue nor a store until somebody says what it is: arrows there say “publishes” and “delivers”, .* Before, it counted as a queue\./);
});

test('what a failure must not reach, in a ruleset and in a decision', () => {
  const RULESET = ['architecture:', '  rules:', '    - id: F1', '      check: a failure of every external must not reach Customer'];
  const calls = chart('Customer --> Orders', 'Orders --> Bank:::external'), events = chart('Customer --> Orders', 'Orders -->|publishes| Bus:::queue', 'Bus --> Bank:::external');
  const own = folder({ 'now/rules.yml': RULESET, 'now/a.mmd': calls, 'before/a.mmd': events, 'now/b.mmd': events, 'before/c.mmd': events, 'now/c.mmd': [...calls, '  %% not essential: Bank for Orders because it can be paid later'] });
  const a = json(own, ['--ruleset', 'rules.yml', '--base', '../before', 'a.mmd']);
  assert.deepEqual([a.code, said(a)[0]], [1, 'error | ruleset | F1 | 2, 3']);
  assert.equal(a.diagrams[0].findings[0].text, 'A failure of Bank reaches Customer: Customer depends on Orders and Orders on Bank (lines 2 and 3).');
  assert.equal(run(own, ['--ruleset', 'rules.yml', 'b.mmd']).code, 0);
  // A mark that stops the failure keeps the rule, so it is told.
  const c = json(own, ['--ruleset', 'rules.yml', '--base', '../before', 'c.mmd']);
  assert.deepEqual([c.code, c.diagrams[0].findings.filter((f) => f.kind === 'approval').map((f) => `${f.level}: ${f.text}`)], [0, ['note: Orders is said to go on without Bank: it can be paid later']]);

  const adr = ['---', 'status: accepted', 'assumes:', '  - a failure of Bank must not reach Customer', '---', '# ADR-7: Orders go on without the bank', ''];
  const other = folder({ 'now/adr/0007-bank.md': adr, 'now/a.mmd': [...calls, '  %% decision: ADR-7 for Orders'], 'now/b.mmd': [...events, '  %% decision: ADR-7 for Orders'] });
  const d = json(other, ['--decisions', 'adr', 'a.mmd']);
  assert.deepEqual(said(d), ['warning | decision | ADR-7: Orders go on without the bank | 2, 3']);
  assert.match(d.diagrams[0].findings[0].text, /^It has to be reconsidered\. It assumes “a failure of Bank must not reach Customer”\. A failure of Bank reaches Customer/);
  assert.deepEqual(said(json(other, ['--decisions', 'adr', 'b.mmd'])), []);
});

test('broken variants have to break exactly the rules that they name', () => {
  const RULESET = ['architecture:', '  rules:', '    - id: S-1', '      check: every store must have one user', '    - id: S-2', '      check: a failure of Bank must not reach Customer', '    - id: S-3', '      check: every queue must declare durable', '      severity: warning'];
  const design = chart('Customer --> Orders', 'Orders --> DB[(DB)]', 'Orders -->|publishes| Bus:::queue', 'Bus --> Bank', 'Bus@{ durable: true }');
  const files = (variants) => ({ 'now/rules.yml': RULESET, 'now/views/a.mmd': design, ...Object.fromEntries(Object.entries(variants).map(([name, lines]) => [`now/broken/${name}.mmd`, [...design, ...lines.map((l) => `  ${l}`)]])) });
  const all = (variants, ...more) => json(folder(files(variants)), ['--ruleset', 'rules.yml', '--broken', 'broken', 'views', ...more]);
  const BOTH = { one: ['Mail --> DB', '%% breaks: S-1 because mail reads the tables of orders'], two: ['Orders --> Bank', '%% breaks: s-2'] };

  const right = all(BOTH, '--fail-on', 'warning');
  assert.deepEqual([right.code, right.counts.variants, right.counts.flowcharts, said(right)], [0, { all: 2, right: 2 }, 1, ['note | variant | S-1 | 3, 7', 'note | variant | S-2 | 2, 7']]);
  assert.equal(right.diagrams.find((d) => /one/.test(d.file)).findings[0].text, 'It breaks this rule, as it says: Mail reads the tables of orders. Orders and Mail use DB (lines 3 and 7).');
  assert.match(run(folder(files(BOTH)), ['--ruleset', 'rules.yml', '--broken', 'broken', '.']).out, /1 flowchart checked, in 3 files\. 2 broken variants, of which all break exactly what they say\.\nPasses: nothing is wrong\.\n$/);

  // One that breaks nothing proves nothing, and one that breaks more has a consequence that nobody has written down.
  const wrong = { none: ['Mail --> Orders'], nothing: ['Orders --> Mail', '%% breaks: S-1'], more: ['Mail --> DB', 'Orders --> Bank', '%% breaks: S-1'], unknown: ['Mail --> DB', '%% breaks: S-1, S-9'], warned: ['Mail --> DB', 'Orders -->|publishes| Q:::queue', '%% breaks: S-1'], empty: ['Mail --> DB', '%% breaks:'] };
  const results = Object.fromEntries(Object.entries(wrong).map(([name, lines]) => { const one = all({ [name]: lines }); return [name, [one.code, one.diagrams.flatMap((d) => d.findings).filter((f) => f.level === 'error').map((f) => `${f.rule} | ${f.text}`)]]; }));
  assert.deepEqual(results, {
    none: [1, [' | It doesn’t say which rule it breaks, as in “%% breaks: ORD-001 because …”.']],
    nothing: [1, ['S-1 | It says that it breaks this rule, and it doesn’t: the rule is kept.']],
    more: [1, ['S-2 | It breaks this rule as well, and doesn’t say so. A failure of Bank reaches Customer: Customer depends on Orders and Orders on Bank (lines 2 and 8).']],
    unknown: [1, ['S-9 | It says that it breaks this rule, and the ruleset has none that is called so.']],
    warned: [1, ['S-3 | It breaks this rule as well, and doesn’t say so. Q doesn’t declare “durable”.']],
    empty: [1, ['S-1 | It breaks this rule as well, and doesn’t say so. Orders and Mail use DB (lines 3 and 7).', ' | Line 8 names no rule: Write it as “ORD-001, ORD-007 because …”.']]
  });
  assert.match(run(folder(files({ one: BOTH.one, none: wrong.none })), ['--ruleset', 'rules.yml', '--broken', 'broken', 'views']).out, /2 broken variants, of which 1 breaks exactly what they say\./);

  // A diagram can't take itself out of a rule: only the command says what is a variant.
  const own = folder(files(BOTH));
  const alone = json(own, ['--ruleset', 'rules.yml', 'broken/one.mmd']);
  assert.deepEqual([alone.code, said(alone)], [1, ['error | ruleset | S-1 | 3, 7', 'warning | variant | S-1 | 8']]);
  assert.deepEqual([['--broken', 'broken', 'views'], ['--ruleset', 'rules.yml', '--broken', 'nowhere', 'views']].map((args) => { const { code, err } = run(own, args); return [code, err.trim()]; }), [[2, '--broken needs a --ruleset, whose rules the variants break.'], [2, 'There is no nowhere.']]);
});

test('in GitHub Actions: marks at the lines, and the report in the summary', () => {
  const own = folder({ 'now/a,b.mmd': chart('%% rule: A must not reach B because 100% sure: yes', 'A --> B') });
  const summary = join(own, 'summary.md');
  writeFileSync(summary, 'before\n');
  const { code, out } = run(own, ['--github', '.'], { env: { GITHUB_STEP_SUMMARY: summary }, mayWrite: true });
  assert.equal(code, 1);
  assert.equal(out.split('\n')[0], '::error file=a%2Cb.mmd,line=3,title=A must not reach B::A → B leads there (line 3). Its reason: 100%25 sure: yes.');
  assert.match(readFileSync(summary, 'utf8'), /^before\n# Architecture check\n/);
});

test('it writes the files it is told to, and no others', () => {
  const own = folder({ 'now/a.mmd': KEPT });
  assert.equal(run(own, ['--json', '../a.json', '--markdown', '../a.md', 'a.mmd'], { mayWrite: true }).code, 0);
  assert.deepEqual([readdirSync(own).sort(), readdirSync(join(own, 'now')), JSON.parse(readFileSync(join(own, 'a.json'), 'utf8')).result], [['a.json', 'a.md', 'now'], ['a.mmd'], 'pass']);
});

test('folders: hidden ones and node_modules are left out, and Windows line ends make no difference', () => {
  const own = folder({ 'now/x/a.mmd': BROKEN.join('\r\n'), 'now/.git/b.mmd': BROKEN, 'now/node_modules/c.md': block(BROKEN), 'now/x/d.txt': BROKEN, 'before/x/a.mmd': BROKEN });
  const all = json(own, ['--base', '../before', '.']);
  assert.deepEqual([all.code, all.diagrams.map((d) => d.file)], [0, ['x/a.mmd']]);
});

test('version, help and licences', () => {
  const own = folder({ 'now/a.mmd': KEPT });
  assert.match(run(own, ['--version']).out, /^\d+\.\d+\.\d+/);
  assert.match(run(own, ['--help']).out, /--base <path>/);
  const { out } = run(own, ['--licences']);
  assert.ok(out.includes('GNU AFFERO GENERAL PUBLIC LICENSE') && /==== .*[Mm]ermaid/.test(out) && !/==== .*Font Awesome/.test(out), out.slice(-600));
});
