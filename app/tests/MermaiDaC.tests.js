/* Copyright (C) 2026 Konstantinos Mavridis - SPDX-License-Identifier: AGPL-3.0-only

   Regression tests for the built page, run by app/test-MermaiDaC.bat.

   The runner puts this script into the page ahead of the editor's own, once per step. The tests
   use the editor as a person does: they type, click and read what the page shows. Only what
   leaves the page is replaced: downloads, the clipboard and the file pickers.

   test(name, options, step, step, ...)   Each test starts in a fresh page with nothing saved.
                                          The page is reloaded between steps. See SEVERAL TABS
                                          for steps in other tabs.
     options.saved    the draft and settings found in the browser (an object, or raw text)
     options.before   runs ahead of the editor, to change what it finds
     options.breaks   the error that is meant to happen in the page, as an expression
     options.network  what may go on there: nothing (by default), 'refused' (requests that the browser
                      refuses before they leave it) or 'let in' (a connection the test agreed to)
   A step is an async function. It calls check(name, fn) for each thing it checks, so that one
   failure doesn't hide the others. */
(() => {
  'use strict';
  const STORAGE_KEY = 'mermaid_studio_state_v2';
  const tests = [];
  const test = (name, options, ...steps) => tests.push({ name, options, steps });

  /* ============================================================
     HELPERS
     ============================================================ */
  const $ = (id) => document.getElementById(id);
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const squeeze = (text) => text.replace(/\s+/g, '');
  const show = (v) => { const s = typeof v === 'string' ? `"${v}"` : JSON.stringify(v); return s && s.length > 300 ? s.slice(0, 300) + '...' : s; };
  function ok(value, what) { if (!value) throw new Error(what); }
  function equal(actual, expected, what) {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${what} is ${show(actual)}, not ${show(expected)}`);
  }
  async function until(fn, what, ms = 20000) {
    const end = performance.now() + ms;
    for (;;) {
      const value = fn();
      if (value) return value;
      if (performance.now() > end) throw new Error(`waited ${ms / 1000} s for ${what}`);
      await wait(10);
    }
  }

  const source = () => $('code').value;
  const drawing = () => $('output').querySelector('svg');
  const drawn = (text) => !!drawing() && squeeze(drawing().textContent).includes(squeeze(text));
  const liveState = () => $('live').dataset.state;
  const isSettled = () => ['ok', 'error', 'idle'].includes(liveState());
  const panel = () => ($('problem').hidden ? null : `${$('problem-title').textContent}: ${[...$('problem-body').querySelectorAll('.pb-says')].map((one) => `\u2022 ${one.textContent}`).join('\n')}`);
  // After an error, the rest of the text is read as well, a moment later.
  const readOn = () => until(() => $('problem').dataset.part !== 'checking', 'the rest to be read');
  const toasts = () => [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent);
  const clearToasts = () => document.querySelectorAll('#toasts .toast').forEach((t) => t.remove());
  const isOpen = (id) => !$(id).hidden;
  const command = (id) => document.querySelector(`[data-cmd="${id}"]`).click();
  const choose = (group, value) => document.querySelector(`#${group} [data-value="${value}"]`).click();
  const chosen = (group) => document.querySelector(`#${group} [aria-checked="true"]`).dataset.value;
  const saved = () => JSON.parse(localStorage.getItem(STORAGE_KEY));

  const ready = () => until(() => !$('code').readOnly && isSettled(), 'the first render');
  const isDrafted = () => until(() => $('st-save').textContent === 'Draft saved locally' && saved().code === source(), 'the draft to be saved');
  // Does something that makes the editor render, and waits for the result of exactly that.
  async function rendered(act) {
    $('live').dataset.state = 'awaited';
    await act();
    await until(isSettled, 'the render');
  }
  // Choosing what is chosen already does nothing, so there is no render to wait for.
  const pick = async (group, value) => { if (chosen(group) !== value) await rendered(() => choose(group, value)); };
  function enter(text) {
    $('code').value = text;
    $('code').dispatchEvent(new Event('input', { bubbles: true }));
  }
  const type = (text) => rendered(() => enter(text));
  const press = (key, target = window) => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

  function expectLive(what = 'the diagram') {
    ok(liveState() === 'ok', `${what} did not draw: ${panel()}`);
    equal(panel(), null, `the problem panel for ${what}`);
    ok(drawing() && drawing().getBoundingClientRect().width > 0, `${what} drew nothing`);
    ok(!isOpen('stale') && !isOpen('canvas-error') && !isOpen('canvas-empty'), `${what} still has a message over it`);
  }
  // What was drawn, without the render's own number in its ids.
  const markup = () => drawing().outerHTML.replace(/\bms-\d+/g, 'ms');
  const paints = (svg) => {
    const found = new Set();
    for (const el of svg.querySelectorAll('rect, path, circle, ellipse, polygon, line, text')) {
      const style = getComputedStyle(el);
      // Gradients go by the ids of the render they are in.
      for (const c of [style.fill, style.stroke]) if (c && c !== 'none' && c !== 'rgba(0, 0, 0, 0)') found.add(c.startsWith('url(') ? 'gradient' : c);
    }
    return [...found].sort();
  };

  /* ---------- What leaves the page ---------- */
  const outbox = [];       // downloads and clipboard writes, as { name, type, blob }
  function catchOutput() {
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (!this.hasAttribute('download')) { click.call(this); return; }
      const name = this.download;
      outbox.push(fetch(this.href).then((r) => r.blob()).then((blob) => ({ name, type: blob.type, blob })));
    };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (text) => { outbox.push({ name: 'clipboard', type: 'text/plain', blob: new Blob([text]) }); },
      write: async ([item]) => {
        const [kind] = item.types;
        const blob = await item.getType(kind);
        outbox.push({ name: 'clipboard', type: kind, blob });
      }
    } });
  }
  async function output(act, what) {
    outbox.length = 0;
    clearToasts();
    await act();
    await until(() => outbox.length || document.querySelector('#toasts .toast.error'), what);
    if (!outbox.length) throw new Error(`${what} failed: ${toasts().join(' / ')}`);
    const item = await outbox[0];
    return { ...item, text: /image\/png/.test(item.type) ? '' : await item.blob.text() };
  }
  async function pngSize(blob) {
    const bytes = new DataView(await blob.arrayBuffer());
    equal([bytes.getUint32(0), bytes.getUint32(4)], [0x89504e47, 0x0d0a1a0a], 'the start of the PNG');
    return [bytes.getUint32(16), bytes.getUint32(20)];
  }
  async function pixels(blob) {
    const image = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height).data;
  }
  function parseSvg(text, what) {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    ok(!doc.querySelector('parsererror'), `${what} is not well-formed XML`);
    equal(doc.documentElement.localName, 'svg', `the root of ${what}`);
    return doc.documentElement;
  }

  function paste(text, from = 0, to = source().length) {
    $('code').focus();
    $('code').setSelectionRange(from, to);
    const data = new DataTransfer();
    data.setData('text/plain', text);
    const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
    $('code').dispatchEvent(event);
    return event.defaultPrevented;
  }
  function giveFile(name, content) {
    const data = new DataTransfer();
    data.items.add(new File([content], name));
    $('file-input').files = data.files;
    $('file-input').dispatchEvent(new Event('change'));
  }

  const SMALL = 'flowchart LR\n  A1[Alpha] --> B1[Beta]';
  const flow = (label) => `flowchart LR\n  A1[${label}] --> B1[Beta]`;
  const big = (label, n = 250) => `flowchart LR\n  Z1[${label}]\n` + Array.from({ length: n }, (_, i) => `  N${i} --> N${i + 1}`).join('\n');
  const THEMES = {
    light: ['default', 'classic', 'neo', 'redux', 'redux-color', 'forest', 'neutral', 'base'],
    dark: ['dark', 'classic-dark', 'neo-dark', 'redux-dark', 'redux-dark-color']
  };
  const setTheme = (id) => document.querySelector(`#theme-grid [data-theme="${id}"]`).click();
  const uiMode = () => document.documentElement.dataset.uiTheme;

  /* ============================================================
     TEMPLATES AND DIAGRAM TYPES
     ============================================================ */
  // Every template: the type the editor must name, and a label its drawing must show.
  const TEMPLATES = {
    'flowchart': ['Flowchart', 'Core Orchestrator'],
    'icons-math': ['Flowchart', 'Checkout'],
    'layout-elk': ['Flowchart', 'Event queue'],
    'layout-grid': ['Flowchart', 'Billing DB'],
    'sketch': ['Flowchart', 'Build it'],
    'swimlane': ['Swimlane', 'Investigate'],
    'sequence': ['Sequence', 'Resource API'],
    'zenuml': ['ZenUML', 'OrderService'],
    'state': ['State', 'PendingPayment'],
    'journey': ['User journey', 'Show QR code'],
    'usecase': ['Use case', 'Browse catalogue'],
    'agentflow': ['Agent flow', 'Post review'],
    'class': ['Class', 'AggregateRoot'],
    'er': ['ER', 'ORGANIZATION'],
    'requirement': ['Requirement', 'SSO enforces MFA.'],
    'c4': ['C4', 'Single-page app'],
    'architecture': ['Architecture', 'Object Storage'],
    'block': ['Block', 'API gateway'],
    'packet': ['Packet', 'Sequence number'],
    'json': ['JSON', 'Ada Lovelace'],
    'yaml': ['YAML', 'LOG_LEVEL'],
    'mindmap': ['Mindmap', 'Circuit Breakers'],
    'layout-tidy': ['Flowchart', 'Hosting'],
    'tree': ['Tree view', 'build-MermaiDaC.bat'],
    'treemap': ['Treemap', 'Salaries'],
    'gantt': ['Gantt', 'Streaming Engine'],
    'timeline': ['Timeline', 'Public launch'],
    'kanban': ['Kanban', 'Pan & zoom viewport'],
    'gitgraph': ['Git graph', 'fix-foreignobj'],
    'eventmodeling': ['Event model', 'ItemAdded'],
    'pie': ['Pie', 'Feature requests'],
    'xychart': ['XY chart', 'API Throughput & P95 Latency'],
    'quadrant': ['Quadrant', 'Command Palette'],
    'sankey': ['Sankey', 'Emergency fund'],
    'radar': ['Radar', 'Writing'],
    'venn': ['Venn', 'Email + chat'],
    'wardley': ['Wardley map', 'Hot water'],
    'cynefin': ['Cynefin', 'Page on-call now'],
    'ishikawa': ['Ishikawa', 'Undersized database'],
    'railroad': ['Railroad', 'digit'],
    'railroad-abnf': ['Railroad', 'fraction'],
    'railroad-peg': ['Railroad', 'Product'],
    'railroad-functions': ['Railroad', 'commit'],
    'c4-beta': ['C4', 'Payment provider']
  };
  const cards = () => [...document.querySelectorAll('#tpl-grid .tpl')];
  async function openTemplate(id) {
    $('btn-templates').click();
    document.querySelector('#tpl-tabs [data-tab="templates"]').click();
    document.querySelector(`#tpl-grid [data-tpl="${id}"]`).click();
    await rendered(() => $('tpl-new').click());
  }

  for (const mode of ['dark', 'light']) {
    test(`Templates: all 44, ${mode} mode`, { saved: { uiTheme: mode } }, async (check) => {
      await ready();
      await rendered(() => setTheme(mode === 'dark' ? 'dark' : 'default'));   // the one that previews have
      const previews = new Map();
      await check('the gallery has the templates in this list, with previews', async () => {
        $('btn-templates').click();
        equal(cards().map((c) => c.dataset.tpl).sort(), Object.keys(TEMPLATES).sort(), 'the gallery');
        equal(cards().length, 44, 'the number of templates');
        await until(() => !document.querySelector('#tpl-grid .is-loading'), 'the previews', 60000);
        for (const card of cards()) {
          const svg = card.querySelector('.tpl-thumb svg[viewBox]');
          if (svg) previews.set(card.dataset.tpl, paints(svg));
        }
        $('tpl-close').click();
      });
      for (const [id, [label, text]] of Object.entries(TEMPLATES)) {
        await check(id, async () => {
          await openTemplate(id);
          expectLive(id);
          equal($('type-chip').textContent, label, 'the diagram type');
          equal($('doc-name').textContent, id + '.mmd', 'the file name');
          ok(drawn(text), `the drawing doesn't show "${text}"`);
          ok(!/fa:fa-|\$\$|undefined|NaN/.test(drawing().textContent), 'the drawing shows raw markup');
          equal(previews.get(id), paints(drawing()), 'the list of colours in the preview');
          const svg = await output(() => command('export.svg'), 'the SVG export');
          ok(squeeze(parseSvg(svg.text, 'the SVG').textContent).includes(squeeze(text)), `the SVG doesn't have "${text}"`);
          const png = await output(() => command('export.png'), 'the PNG export');
          equal((await pngSize(png.blob)).join(' \u00d7 '), $('ex-png-meta').textContent, 'the size of the PNG');
          ok(new Set(new Uint32Array((await pixels(png.blob)).buffer)).size > 2, 'the PNG is blank');
        });
      }
    });
  }

  test('Example: fits beside the editor', {}, async (check) => {
    const zoom = () => parseInt($('zoom-label').textContent, 10);
    const larger = async (what) => {
      expectLive(what);
      const [text, size] = [source(), zoom()];
      const turned = text.replace(/^flowchart TB/, 'flowchart LR');
      ok(turned !== text, `${what} does not go from top to bottom`);
      await type(turned);
      const across = zoom();
      await type(text);   // as it was, so the template opens without asking
      ok(size > across, `${what} is at ${size}%, and at ${across}% from left to right`);
    };
    await ready();
    await check('the example is larger than from left to right', () => larger('the example'));
    await check('so is its template', async () => { await openTemplate('flowchart'); await larger('the template'); });
  });

  test('Templates: pills and filter', {}, async (check) => {
    await ready();
    $('btn-templates').click();
    const pills = [...$('tpl-pills').children];
    const count = (pill) => Number(pill.lastElementChild.textContent);
    await check('the families add up to All', () => equal(pills.slice(1).reduce((n, p) => n + count(p), 0), count(pills[0]), 'the total'));
    for (const pill of pills) {
      await check(pill.dataset.family, () => {
        pill.click();
        equal(cards().length, count(pill), 'the number of templates shown');
        equal(pills.filter((p) => p.getAttribute('aria-checked') === 'true').map((p) => p.dataset.family), [pill.dataset.family], 'the chosen pill');
      });
    }
    await check('all that is written as a flowchart is in one family, whatever its layout or look', () => {
      const { TYPES, keywordOf } = DiagramTypes;
      pills.find((p) => p.dataset.family === 'Flowcharts').click();
      equal(cards().map((c) => c.dataset.tpl).sort(), Object.keys(TYPES).filter((id) => ['flowchart', 'swimlane'].includes(keywordOf(TYPES[id]))).sort(), 'the flowcharts');
    });
    await check('the filter works within a family', () => {
      pills.find((p) => p.dataset.family === 'Charts').click();
      const filter = (text) => { $('tpl-search').value = text; $('tpl-search').dispatchEvent(new Event('input', { bubbles: true })); };
      filter('sankey');
      equal(cards().map((c) => c.dataset.tpl), ['sankey'], 'the match');
      filter('json');
      ok($('tpl-grid').textContent.includes('No diagram types in Charts match'), 'nothing says that no template matches');
    });
    await check('it opens on All again', () => {
      $('tpl-close').click();
      $('btn-templates').click();
      equal(cards().length, 44, 'the number of templates shown');
    });
  });

  // What the gallery says about each type of diagram. That it is true, no test can tell, but that Mermaid reads
  // each line of it, and that no type is missing.
  test('Templates: what each type is for', {}, async (check) => {
    await ready();
    const { TYPES, keywordOf, sampleOf } = DiagramTypes;
    const engine = await engineOf();
    const reads = async (text) => { const { parse, diagramType = parse.diagramType } = await engine.prepare(text); ok(diagramType, `Mermaid gives no type for ${text}`); return [diagramType, (parse.warnings || []).map((w) => w.message)]; };
    const card = (id) => document.querySelector(`#tpl-grid [data-tpl="${id}"]`);
    const parts = () => [...$('tpl-type').querySelectorAll('section')].map((one) => one.querySelector('h3').textContent);
    const examples = new Map();   // the type of each
    $('btn-templates').click();
    await check('every card says the type and what it is for', () => {
      equal(cards().map((c) => c.dataset.tpl).sort(), Object.keys(TYPES).sort(), 'the cards, and the types with information');
      equal(cards().map((c) => [c.querySelector('.tpl-title').textContent, c.querySelector('.tpl-desc').textContent, (c.querySelector('.tpl-tag') || { textContent: '' }).textContent]),
        cards().map((c) => { const { title, purpose, tag = '' } = TYPES[c.dataset.tpl]; return [title, purpose, tag]; }), 'the cards');
      const names = Object.values(TYPES).map(({ title, tag = '' }) => `${title} ${tag}`);
      equal(new Set(names).size, names.length, 'the number of different names');
    });
    for (const [id, type] of Object.entries(TYPES)) {
      await check(`${type.title}${type.tag ? `, ${type.tag}` : ''}`, async () => {
        for (const text of [type.title, type.purpose, type.note, ...type.use, type.first[1], ...type.how.map(([, says]) => says), ...type.see.map(([, why]) => why)]) ok(text && text.trim() === text && !/'|undefined/.test(text), `it says ${JSON.stringify(text)}`);
        ok(/\.$/.test(type.purpose) && /\.$/.test(type.note) && type.use.length > 1 && type.see.length > 1, 'something is missing, or is no sentence');
        for (const [other] of type.see) ok(TYPES[other] && other !== id, `it is compared with ${other}`);
        card(id).click();
        const shown = $('tpl-type').innerText;
        const asked = questions().filter((q) => q.views.some((view) => view.type === id));
        equal([parts(), $('tpl-heading').textContent, $('tpl-intro').textContent, $('tpl-kind').textContent], [['When to use it', 'How it is written', 'Good to know', 'Compare with', ...(asked.length ? ['Questions it answers'] : []), 'The example'], type.title, type.purpose, keywordOf(type)], 'the parts, the title, what it is for and its first word');
        equal([[...$('tpl-type').querySelectorAll('[data-see^="question/"]')].map((b) => b.querySelector('b').textContent), $('tpl-type').querySelectorAll('details [data-see]').length], [asked.map((q) => q.title), Math.max(0, asked.length - 3)], 'the questions, and those behind a click');
        for (const text of [...type.use, type.note, ...type.see.map(([, why]) => why), ...type.how.map(([, says]) => says)]) ok(shown.includes(text), `${JSON.stringify(text)} isn\u2019t shown`);
        equal([...$('tpl-type').querySelectorAll('dt code')].map((one) => one.textContent), [type.first[0], ...type.how.map(([text]) => text)], 'the lines');
        const side = document.querySelector('.tpl-settings');
        ok(side.scrollWidth <= side.clientWidth, 'it is wider than the place for it');
        const code = $('tpl-type').querySelector('pre').textContent;
        const [[own, warnings], [its]] = [await reads(sampleOf(type)), await reads(code)];
        equal([own, warnings], [its, []], 'the type of the lines as one diagram, and its warnings');
        if (type.beta) { const [word] = [keywordOf(type)]; equal((await reads(sampleOf(type).replace(word, `${word}-beta`)))[0], own, `the type with ${word}-beta`); }
        examples.set(id, its);
        $('tpl-back').click();
      });
    }
    await check('no type that Mermaid has is missing', () => {
      const covered = new Set(examples.values());
      // Its own, a stamp with its version, and another word for a flowchart with the layout ELK.
      const NONE = ['error', '---', 'info', 'flowchart-elk'];
      equal(engine.getRegisteredDiagramsMetadata().map(({ id }) => id).filter((id) => !covered.has(id) && !NONE.includes(id)), [], 'those without an example');
      const labels = new Set(Object.entries(TEMPLATES).filter(([id]) => !/^(?:layout-|icons-math|sketch)/.test(id)).map(([, [label]]) => label));
      equal(labels.size, 35, 'the number of types');
    });
    await check('from one to another that it is compared with, and back', () => {
      card('sequence').click();
      $('tpl-type').querySelector('[data-see="zenuml"]').click();
      equal($('tpl-heading').textContent, 'ZenUML sequence', 'the other one');
      $('tpl-back').click();
      equal([$('tpl-heading').textContent, isOpen('tpl-type')], ['Sequence diagram', true], 'the first one');
      $('tpl-back').click();
      ok(isOpen('tpl-grid'), 'the library isn\u2019t open');
    });
    await check('a pattern has its parameters there, and nothing of the type before', () => {
      card('pie').click();
      $('tpl-back').click();
      tab('services').click();
      cards()[0].click();
      equal([isOpen('tpl-type'), $('tpl-type').textContent, $('tpl-params').children.length > 0, isOpen('tpl-notes')], [false, '', true, true], 'the information, its text, the parameters and the notes');
      $('tpl-back').click();
      tab('templates').click();
    });
    await check('they are found by their first word, their short name and what their example is about', () => {
      const finds = (text) => { searchFor(text); const ids = cards().map((c) => c.dataset.tpl); searchFor(''); return ids; };
      equal([finds('erDiagram'), finds('PKCE'), finds('fishbone')], [['er'], ['sequence'], ['ishikawa']], 'what is found');
      equal(finds('railroad'), ['railroad', 'railroad-abnf', 'railroad-peg', 'railroad-functions'], 'all notations of one type');
    });
    await check('the example is used under its own name', async () => {
      card('venn').click();
      clearToasts();
      await rendered(() => $('tpl-new').click());
      equal([$('doc-name').textContent, toasts()], ['venn.mmd', ['Loaded \u201cSupport Channels\u201d']], 'the file name and the message');
    });
    await check('the command palette leads to a type', () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, metaKey: /Mac/.test(navigator.platform), bubbles: true, cancelable: true }));
      $('cmd-input').value = 'About: Gantt';
      $('cmd-input').dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#cmd-list .cmd').click();
      equal([$('tpl-heading').textContent, isOpen('tpl-type')], ['Gantt chart', true], 'what it opens');
      press('Escape'); press('Escape');
    });
  });

  /* ============================================================
     THE PATTERN LIBRARY
     ============================================================ */
  const tab = (id) => document.querySelector(`#tpl-tabs [data-tab="${id}"]`);
  const showsCards = () => $('tpl-grid').getClientRects().length > 0;
  const searchFor = (text) => { $('tpl-search').value = text; $('tpl-search').dispatchEvent(new Event('input', { bubbles: true })); };
  const previewsDone = () => until(() => !document.querySelector('#tpl-grid .is-loading'), 'the previews', 60000);
  function openPattern(id) {
    $('btn-templates').click();
    tab(PatternLibrary.COLLECTIONS.find((c) => c.groups.some((g) => g.patterns.some((p) => p.id === id))).id).click();
    document.querySelector(`#tpl-grid [data-tpl="pattern/${id}"]`).click();
  }
  const param = (key) => $('tpl-params').querySelector(`[data-field="${key}"]`);
  const remark = (key) => $('tpl-params').querySelector(`[data-param="${key}"] .tpl-remark`).textContent;
  function setParam(key, value) {
    if (typeof value === 'boolean') param(key).checked = value; else param(key).value = value;
    param(key).dispatchEvent(new Event('input', { bubbles: true }));
  }
  const stage = () => $('tpl-stage').querySelector('svg[viewBox]');
  // Waits for a drawing of what is chosen now.
  async function staged(act) {
    await until(stage, 'the preview');
    const old = stage();
    act();
    await until(() => stage() && stage() !== old, 'the next preview');
  }
  const onStage = (text) => squeeze(stage().textContent).includes(squeeze(text));
  const shownParams = () => [...$('tpl-params').children].filter((r) => !r.hidden).map((r) => r.dataset.param);
  // Inserts what is open. Resolves to the message when it is refused, or to ''.
  async function insert() {
    $('live').dataset.state = 'awaited';
    $('tpl-insert').click();
    await until(() => !isOpen('modal-templates') || $('tpl-note').classList.contains('is-error'), 'the insertion');
    if (isOpen('modal-templates')) return $('tpl-note').textContent;
    await until(isSettled, 'the render');
    return '';
  }
  // All combinations of a pattern's choices.
  const variants = (pattern) => pattern.params.filter((p) => p.type === 'choice')
    .reduce((all, p) => all.flatMap((v) => p.options.map(([o]) => ({ ...v, [p.key]: o }))), [{}]);
  const HOSTS = {
    flow: 'flowchart TB\n  Alpha[First one] --> Beta\n  linkStyle 0 stroke:red',
    class: 'classDiagram\n  class Alpha {\n    +int size\n  }\n  Alpha <|-- Beta',
    sequence: 'sequenceDiagram\n  participant Alpha as First one\n  Alpha->>Beta: hello',
    state: 'stateDiagram-v2\n  state "First one" as Alpha\n  [*] --> Alpha\n  Alpha --> Beta',
    c4: 'C4Context\n  Person(alpha, "Alpha")\n  System(beta, "Beta")\n  Rel(alpha, beta, "Uses")'
  };
  // Each region or area has elements of its own, so these can go in again and again.
  const APART = ['multi-region', 'active-active', 'disaster-recovery', 'capability-map', 'messaging-bridge', 'bounded-context', 'separate-ways'];
  const GOF = {
    Creational: ['Abstract Factory', 'Builder', 'Factory Method', 'Prototype', 'Singleton'],
    Structural: ['Adapter', 'Bridge', 'Composite', 'Decorator', 'Facade', 'Flyweight', 'Proxy'],
    Behavioural: ['Chain of Responsibility', 'Command', 'Interpreter', 'Iterator', 'Mediator', 'Memento', 'Observer', 'State', 'Strategy', 'Template Method', 'Visitor']
  };

  test('Patterns: the library', { saved: { uiTheme: 'dark' } }, async (check) => {
    await ready();
    $('btn-templates').click();
    const CATALOGUES = {
      templates: ['Diagram types', 44], questions: ['By question', 34], enterprise: ['Enterprise views', 3], styles: ['Architecture styles', 10], domain: ['Domain-Driven Design DDD', 17], services: ['Microservices', 15],
      integration: ['Enterprise Integration Patterns EIP', 52], application: ['Enterprise application patterns PoEAA', 17], design: ['Design Patterns GoF', 23],
      cloud: ['Cloud availability', 3], data: ['Data architecture', 4], security: ['Security', 3], anti: ['Anti-patterns', 5]
    };
    await check('the catalogues, each with what it is about', () => {
      equal([...$('tpl-tabs').children].map((b) => [b.dataset.tab, b.querySelector('b').textContent, Number(b.lastElementChild.textContent)]),
        Object.entries(CATALOGUES).map(([id, [name, n]]) => [id, name, n]), 'the catalogues');
      const texts = new Set();
      for (const id of Object.keys(CATALOGUES)) {
        tab(id).click();
        equal(cards().length, CATALOGUES[id][1], `the cards in ${id}`);
        equal([...$('tpl-pills').children].length > 2, isOpen('tpl-pills'), `the pills for ${id} being there`);
        ok(['templates', 'questions'].includes(id) || $('tpl-source').textContent, `${id} does not say where it is from`);
        texts.add($('tpl-about').textContent);
      }
      equal(texts.size, 13, 'the number of introductions');
    });
    await check('each pattern is in one catalogue, under a title of its own', () => {
      const all = PatternLibrary.COLLECTIONS.flatMap((c) => c.groups.flatMap((g) => g.patterns));
      equal([all.length, new Set(all.map((p) => p.id)).size, new Set(all.map((p) => p.title)).size], [147, 147, 147], 'the patterns, ids and titles');
    });
    await check('each pattern can be weighed up and compared', () => {
      for (const p of PatternLibrary.BY_ID.values()) {
        for (const part of ['desc', 'when', 'gains', 'costs']) ok(/[.]$/.test(p[part] || ''), `${p.id} has no ${part}, or it is no sentence`);
        ok(p.see && p.see.length, `${p.id} is not compared with any other`);
        for (const [other, why] of p.see) ok(PatternLibrary.BY_ID.has(other) && other !== p.id && why, `${p.id} is compared with ${other}`);
      }
    });
    // What passes messages or changes on, or deals with failures, says what it promises and what that takes for granted.
    const TITLES = ['Delivery semantics', 'Persistence', 'Ordering', 'Duplicate handling', 'Recovery', 'Business effect'];
    const promising = [...PatternLibrary.BY_ID.values()].filter((p) => p.guarantees);
    await check('patterns for reliability say what they promise, and what that takes for granted', () => {
      const groups = PatternLibrary.COLLECTIONS.flatMap((c) => c.groups);
      for (const p of groups.filter((g) => ['Reliability', 'Availability'].includes(g.label)).flatMap((g) => g.patterns)) ok(p.guarantees, `${p.id} doesn\u2019t`);
      for (const id of ['outbox', 'saga', 'cdc', 'streaming', 'event-bus', 'message-broker', 'point-to-point-channel', 'publish-subscribe-channel', 'guaranteed-delivery', 'dead-letter-channel', 'competing-consumers', 'durable-subscriber', 'idempotent-receiver', 'transactional-client']) ok(PatternLibrary.BY_ID.get(id).guarantees, `${id} doesn\u2019t`);
      for (const { id, guarantees } of promising) {
        ok(guarantees.length > 2, `${id} says only ${guarantees.length}`);
        equal(guarantees.map(([title]) => TITLES.indexOf(title)), guarantees.map(([title]) => TITLES.indexOf(title)).sort((a, b) => a - b), `the order for ${id}`);
        for (const [title, text] of guarantees) ok(TITLES.includes(title) && /^[A-Z].*[.]$/.test(text) && text.length < 230, `${id}, ${title}: ${text}`);
      }
      return `${promising.length} patterns`;
    });
    await check('and none of their other texts promises more than a broker can keep', () => {
      const wrong = promising.flatMap((p) => ['desc', 'when', 'gains'].filter((part) => /\b(?:exactly (?:one|once)|(?:handled|done|delivered) once|no message|nothing (?:is|gets)? ?(?:lost|missed|disappears)|never (?:lost|miss\w*|out of step)|guarantees? that|without (?:any )?loss)\b/i.test(p[part])).map((part) => `${p.id}: ${p[part]}`));
      equal(wrong, [], 'the texts');
    });
    await check('it is shown with the pattern, and only there', () => {
      const rows = () => (isOpen('tpl-holds') ? [...$('tpl-holds-list').querySelectorAll('dt')].map((dt) => dt.textContent) : null);
      const seen = [], wasOpen = isOpen('modal-templates');
      if (wasOpen) $('tpl-close').click();
      for (const id of ['point-to-point-channel', 'value-object', 'bulkhead']) { openPattern(id); seen.push(rows()); $('tpl-close').click(); }
      equal(seen, [TITLES, null, ['Delivery semantics', 'Recovery', 'Business effect']], 'the properties of a channel, a value object and a bulkhead');
      $('btn-templates').click();
      tab('templates').click();
      document.querySelector('#tpl-grid [data-tpl="pie"]').click();
      equal(rows(), null, 'the properties of a pie chart');
      $('tpl-close').click();
      if (wasOpen) $('btn-templates').click();   // for the checks after this one
    });
    await check('all design patterns, in their families', () => {
      tab('design').click();
      const titles = () => cards().map((c) => c.querySelector('.tpl-title').textContent);
      for (const [family, names] of Object.entries(GOF)) {
        [...$('tpl-pills').children].find((p) => p.dataset.family === family).click();
        equal(titles(), names, family);
      }
    });
    for (const id of PatternLibrary.COLLECTIONS.map((c) => c.id)) {
      await check(`${id}: every card has a preview and says what it is`, async () => {
        tab(id).click();
        await previewsDone();
        for (const card of cards()) {
          ok(card.querySelector('.tpl-thumb svg[viewBox]'), `${card.dataset.tpl} has no preview`);
          for (const part of ['title', 'tag', 'desc']) ok(card.querySelector('.tpl-' + part).textContent.trim(), `${card.dataset.tpl} has no ${part}`);
        }
      });
    }
    await check('a search by the name of a catalogue', () => {
      tab('design').click();
      searchFor('gof');
      equal(cards().length, 23, 'the number of patterns');
      searchFor('');
    });
    await check('a search looks in all catalogues', () => {
      tab('design').click();
      searchFor('router');
      ok($('tpl-grid').textContent.includes('No patterns in Design Patterns match'), 'nothing says that no pattern matches');
      const other = $('tpl-grid').querySelector('[data-tab="integration"]');
      other.click();
      ok(cards().some((c) => c.dataset.tpl === 'pattern/content-based-router'), 'the router is not found');
      equal(cards().length, Number(tab('integration').lastElementChild.textContent), 'the number beside the catalogue');
      equal($('tpl-search').value, 'router', 'the search');
    });
    await check('from a card to its details and back', async () => {
      press('Enter', $('tpl-search'));
      ok(isOpen('tpl-back') && !showsCards(), 'the details are not open');
      await until(stage, 'the preview');
      press('Escape');
      ok(isOpen('modal-templates') && showsCards(), 'the library is not open again');
      equal($('tpl-search').value, 'router', 'the search');
      press('Escape');
      equal(isOpen('modal-templates'), false, 'the window being open');
    });
    await check('from one pattern to another that is like it, and back', async () => {
      openPattern('ddd-repository');
      equal([$('tpl-from').textContent, $('tpl-heading').textContent], ['Domain-Driven Design \u00b7 Tactical: inside a model', 'Repository (DDD)'], 'where it is');
      for (const part of ['when', 'gains', 'costs']) ok($('tpl-' + part).textContent, `it does not say ${part}`);
      const other = $('tpl-see-list').querySelector('[data-see="pattern/eaa-repository"]');
      equal(other.querySelector('i').textContent, 'PoEAA', 'the catalogue of the other one');
      other.click();
      equal([$('tpl-from').textContent, $('tpl-heading').textContent], ['Enterprise application patterns \u00b7 Access to data', 'Repository (Fowler)'], 'where that leads');
      $('tpl-see-list').querySelector('[data-see="pattern/data-mapper"]').click();
      press('Escape');
      equal($('tpl-heading').textContent, 'Repository (Fowler)', 'one step back');
      $('tpl-back').click();
      equal($('tpl-heading').textContent, 'Repository (DDD)', 'two steps back');
      $('tpl-back').click();
      equal([isOpen('tpl-back'), tab('domain').getAttribute('aria-checked')], [false, 'true'], 'the library, at its catalogue');
      equal(document.activeElement.dataset.tpl, 'pattern/ddd-repository', 'the card that has the focus');
      tab('integration').click();
      $('tpl-close').click();
    });
    await check('it opens where it was', () => {
      $('btn-templates').click();
      equal(tab('integration').getAttribute('aria-checked'), 'true', 'the catalogue being chosen');
      $('tpl-close').click();
    });
  });

  /* ---------- By question ---------- */
  const ASKS = 'question/order-fails';
  const questions = () => QuestionLibrary.QUESTIONS.groups.flatMap((g) => g.questions);   // the library isn't there when the tests are only listed
  const inQuestion = (key) => questions()[0][key];
  const QUESTION = { get title() { return inQuestion('title'); }, get views() { return inQuestion('views'); }, get rows() { return inQuestion('rows'); }, get params() { return inQuestion('params'); } };
  const questionsFound = () => Number(tab('questions').lastElementChild.textContent);
  const viewButtons = () => [...$('tpl-views').children];
  const chosenView = () => QUESTION.views[viewButtons().findIndex((b) => b.getAttribute('aria-checked') === 'true')].type;
  const opensQuestion = () => { $('btn-templates').click(); tab('questions').click(); document.querySelector(`#tpl-grid [data-tpl="${ASKS}"]`).click(); };
  const showsAs = async (type) => { viewButtons()[QUESTION.views.findIndex((v) => v.type === type)].click(); await wait(150); await until(() => !$('tpl-stage').classList.contains('is-loading') && $('tpl-stage').querySelector('svg[viewBox]'), 'the preview'); return $('tpl-stage').querySelector('svg'); };
  const theirWords = (raw = {}) => Object.values(QuestionLibrary.wordsOf(QUESTION, raw));
  // Each piece of text in a drawing, without Mermaid's own "alt" of a sequence diagram.
  const labelsIn = (svg) => [...new Set([...svg.querySelectorAll('text')].map((t) => [...t.querySelectorAll('tspan')].map((s) => s.textContent).join(' ').trim() || t.textContent.trim()).map((t) => t.replace(/^\[|\]$/g, '').replace(/\s+/g, ' ').trim()).filter((t) => t && t !== 'alt'))];

  test('Questions: a task leads to the type that fits, and to a case', {}, async (check) => {
    await ready();
    $('btn-templates').click();
    const finds = (text) => { searchFor(text); return cards().map((c) => c.dataset.tpl); };
    await check('a word of Mermaid still finds just that', () => {
      equal([finds('erDiagram'), questionsFound(), finds('PKCE'), finds('railroad').length], [['er'], 0, ['sequence'], 4], 'the cards, and no question');
    });
    await check('where a transaction can fail: three types, and the questions that compare them', () => {
      for (const text of ['where a transaction can fail', 'Where can an invoice fail?', 'what happens when payment fails', 'states of an order']) equal([finds(text).sort(), questionsFound() > 0], [['flowchart', 'sequence', 'state'], true], text);
      ok($('tpl-grid').textContent.includes('What may fit \u201cstates of an order\u201d'), 'it doesn\u2019t say that this is a guess');
    });
    await check('what fits by itself comes before what only fits through a question', () => {
      equal([finds('states of an order')[0], finds('where does the money go'), finds('how long until the town is warned')[0]], ['state', ['sankey', 'sequence', 'state', 'flowchart'], 'gantt'], 'the types');
    });
    for (const [text, type] of Object.entries({
      'who is responsible for which step': 'swimlane', 'show how long tasks take': 'gantt', 'folder structure': 'tree', 'data model with relationships': 'er', 'causes of a problem': 'ishikawa',
      'what users can do with a system': 'usecase', 'where does the money go': 'sankey', 'collect ideas from a meeting': 'mindmap', 'priorities by effort and value': 'quadrant', 'where our servers run': 'architecture',
      'how services send requests to each other': 'sequence', 'steps of an approval process': 'flowchart', 'history of a git repository': 'gitgraph', 'how sales change over the months': 'xychart'
    })) await check(text, () => { const found = finds(text); equal([found[0], found.length < 5], [type, true], `what is found: ${found}`); });
    await check('without words that say something, it finds nothing, and nothing typed shows all types, and nothing above them', () => {
      finds('xyzzy qwrtz');
      ok($('tpl-grid').textContent.includes('No diagram types in Diagram types match'), 'it doesn\u2019t say that nothing matches');
      equal([finds('').length, $('tpl-grid').firstElementChild.className, $('tpl-grid').textContent.includes('Not sure')], [44, 'tpl-group', false], 'all types, what comes first, and the hint that was there');
    });
    await check('Enter opens the first one', () => {
      finds('where a transaction can fail');
      press('Enter', $('tpl-search'));
      equal([$('tpl-heading').textContent, isOpen('tpl-views')], ['Sequence diagram', false], 'what it opens');
      $('tpl-back').click();
    });
    tab('questions').click();
    for (const [text, id] of Object.entries({
      'message delivered twice': 'charged-twice', 'delete personal data': 'forgotten', 'disaster recovery': 'place-or-data', 'who has access after somebody leaves': 'somebody-left', 'false alarms': 'nobody-answers',
      'network fails between two sites': 'two-sites', 'data quality promise': 'data-promise', 'replace a legacy system step by step': 'which-system', 'sell the same seat twice': 'seat-twice', 'who approves an admin': 'admin-hour'
    })) await check(text, () => { const found = finds(text); equal([found[0], found.length < 5], [`question/${id}`, true], `what is found: ${found}`); });
    await check('they are found by a type as well, and the card says which types there are', () => {
      equal(finds('gantt').length, questions().filter((q) => q.views.some((view) => view.type === 'gantt')).length, 'those with a Gantt chart');
      finds('');
      equal(cards().map((c) => c.querySelector('.tpl-kinds').textContent.split(' \u00b7 ').length), questions().map((q) => q.views.length), 'the types on each card');
      ok($('tpl-about').textContent.includes('their figures are examples'), 'it doesn\u2019t say that the figures are examples');
    });
    await check('Enter opens the question that fits', () => {
      finds('where a transaction can fail');
      press('Enter', $('tpl-search'));
      equal([$('tpl-heading').textContent, isOpen('tpl-views'), document.activeElement === viewButtons()[0]], [QUESTION.title, true, true], 'what it opens, and the focus');
      press('Escape'); press('Escape');
    });
  });

  // All cases, drawn as the previews are. `change` gives other words.
  const OWN_WORDS = /^(?:alt|<<.*>>|ID: R1|Text:|Type:|Risk: \w+|Verification: \w+|ENTERPRISE|SYSTEM|CONTAINER|Person|Container|Component|Software System)$/;   // of Mermaid, in some types
  async function strayWords(change) {
    mermaid.initialize({ startOnLoad: false, htmlLabels: false });
    const wrong = [];
    let n = 0;
    for (const question of questions()) {
      const raw = Object.fromEntries(question.params.map((p, i) => [p.key, change(p.value, i)]));
      const words = Object.values(QuestionLibrary.wordsOf(question, raw)).sort((a, b) => b.length - a.length), used = new Set();
      for (const view of question.views) {
        const where = `${question.id} as ${view.type}`, box = document.createElement('div');
        try { box.innerHTML = (await mermaid.render(`all-${++n}`, QuestionLibrary.buildView(question, view, raw).text)).svg; } catch (err) { wrong.push(`${where}: ${err.message}`); continue; }
        for (const label of labelsIn(box)) {
          let rest = label;
          for (const word of words) if (rest.includes(word)) { used.add(word); rest = rest.split(word).join(' '); }
          if (/\p{L}/u.test(rest) && !OWN_WORDS.test(rest.trim())) wrong.push(`${where}: ${label}`);
        }
      }
      const never = words.filter((word) => !used.has(word));
      if (never.length) wrong.push(`${question.id} never shows ${never.join(', ')}`);
    }
    return [n, wrong];
  }
  test('Questions: every case in every view', {}, async (check) => {
    await ready();
    const all = questions(), views = all.reduce((sum, q) => sum + q.views.length, 0);
    await check('each has a title of its own, and says of every view what it answers and leaves out', () => {
      equal([new Set(all.map((q) => q.id)).size, new Set(all.map((q) => q.title)).size, new Set(all.map((q) => q.desc)).size], [all.length, all.length, all.length], 'the names, titles and cases');
      for (const q of all) {
        ok(/[?]$/.test(q.title) && /[.]$/.test(q.desc) && q.words, `${q.id} has no question, no case, or no words for the search`);
        ok(q.views.length > 1 && new Set(q.views.map((v) => v.type)).size === q.views.length && q.views.every((v) => DiagramTypes.TYPES[v.type]), `the types of ${q.id}`);
        equal([new Set(q.params.map((p) => p.key)).size, new Set(q.params.map((p) => p.value)).size, q.params.every((p) => p.value.length <= 60)], [q.params.length, q.params.length, true], `the words of ${q.id}, each once and not too long`);
        const words = QuestionLibrary.wordsOf(q);
        for (const v of q.views) {
          const texts = ['answer', 'shows', 'omits', 'pick'].map((part) => v[part](words));
          ok(texts.every((text) => text.length > 11 && !/[{}'"]|undefined/.test(text) && /[.?”]$/.test(text)), `${q.id} as ${v.type} says ${JSON.stringify(texts)}`);
          const has = q.rows.map(([, of]) => of[v.type]);
          ok(has.every((one) => ['yes', 'in part', 'no'].includes(one)) && has.includes('yes') && has.includes('no'), `${q.id} as ${v.type} has to show something and leave something out`);
        }
        ok(new Set(q.views.map((v) => q.rows.map(([, of]) => of[v.type]).join())).size === q.views.length, `two views of ${q.id} have the same column`);
      }
    });
    for (const [name, change] of [['the same words in all views of a case, and no others', (word) => word], ['in Greek', (_, i) => `\u039b\u03ad\u03be\u03b7 \u03b1\u03c1\u03b9\u03b8\u03bc\u03cc\u03c2 ${i}`],
      ['words that could be taken for syntax', (_, i) => `N${i}; #1: "x", end`], ['and brackets', (_, i) => `A${i} [b] (c) {d} % \\ | --> <e>`],
      ['more than 80 characters', (_, i) => `The customer relationship service of the northern region, including all its partners ${i}`], ['emoji', (_, i) => `Go \u{1F680} \u{1F468}\u200D\u{1F469}\u200D\u{1F467} e\u0301 ${i}`]]) {
      await check(name, async () => { const [n, wrong] = await strayWords(change); equal([n, wrong], [views, []], 'the drawings, and what is wrong'); return `${n} drawings`; });
    }
  });
  test('Questions: a long word is drawn and opened as it was typed', {}, async (check) => {
    await ready();
    const LONG = 'The customer relationship service of the northern region, including all \u{1F680} partners.';
    await check('in every view, and in the diagram that is opened', async () => {
      opensQuestion();
      setParam('customer', LONG);
      equal([LONG.length > 80, param('customer').value, remark('customer')], [true, LONG, ''], 'the field, and what is said beside it');
      await until(() => stage() && labelsIn(stage()).includes(LONG), 'the whole word in the drawing');
      ok($('tpl-type').textContent.includes(`${LONG} hears of it last.`), 'it isn\u2019t in the text beside it');
      await rendered(() => $('tpl-new').click());
      ok(source().includes(LONG) && drawn(LONG), source().slice(0, 300));
    });
    await check('words that Mermaid takes for a setting are only words, and every connection stays', async () => {
      const connections = (svg) => svg.querySelectorAll('.edgePaths path').length;
      const seven = async (word) => {
        opensQuestion();
        await showsAs('flowchart');
        setParam('soldOut', word);
        await until(() => stage() && labelsIn(stage()).includes(word), 'the word in the drawing');
        const shown = connections(stage());
        await rendered(() => $('tpl-new').click());
        return [shown, connections(drawing()), source().split('\n').filter((l) => l.includes('-->')).length, liveState(), panel()];
      };
      const plain = await seven('Nothing left');
      ok(plain[0] >= 7 && plain[2] === 7, `with a harmless word, there are ${plain}`);
      equal(await seven('Display direction LR'), plain, 'the connections in the preview, on the canvas and in the text, the state and the problems');
      ok(source().includes('Reserve -->|"Display direction#32;LR"| Refund') && drawn('Display direction LR'), source());
    });
    await check('where a treemap has no room for a word, its field says so', async () => {
      $('btn-templates').click();
      tab('questions').click();
      document.querySelector('#tpl-grid [data-tpl="question/which-programs"]').click();
      viewButtons()[1].click();
      await until(() => $('tpl-stage').querySelector('svg') && !$('tpl-stage').classList.contains('is-loading'), 'the preview');
      await wait(300);
      equal(remark('shell'), '', 'what is said about the example');
      setParam('shell', 'Keep it, and put something new in front of it');
      await until(() => remark('shell'), 'the remark');
      equal(remark('shell'), 'Mermaid has no room for all of it in this drawing. The text of the diagram has it.', 'the remark');
      viewButtons()[0].click();
      await until(() => !remark('shell'), 'the remark to go, as the pie chart has room for it');
    });
  });
  test('Questions: every view is a diagram that the editor finds no fault with', {}, async (check) => {
    await ready();
    for (const group of QuestionLibrary.QUESTIONS.groups) {
      await check(group.label, async () => {
        for (const q of group.questions) for (const v of q.views) { await type(QuestionLibrary.buildView(q, v).text); await readOn(); equal([liveState(), panel()], ['ok', null], `${q.id} as ${v.type}`); }
        return `${group.questions.length} questions`;
      });
    }
  });
  test('Questions: a drawing gets the height at which it can be read', {}, async (check) => {
    await ready();
    opensQuestion();
    const left = $('tpl-views').parentElement;
    for (const { type } of QUESTION.views) {
      await check(type, async () => {
        const svg = await showsAs(type), box = svg.viewBox.baseVal, drawn = svg.getBoundingClientRect();
        const scale = Math.min(drawn.width / box.width, drawn.height / box.height), full = (left.clientWidth - 56) / box.width;
        ok(scale >= Math.min(.65, full) - .02, `it is drawn at ${scale.toFixed(2)} of its size, and could be at ${full.toFixed(2)}`);
        left.scrollTop = left.scrollHeight;
        const views = $('tpl-views').getBoundingClientRect();
        equal([Math.round(views.top - left.getBoundingClientRect().top), $('tpl-compare').getBoundingClientRect().bottom <= left.getBoundingClientRect().bottom + 1], [0, true], 'the buttons staying in sight, and the end of the table');
        left.scrollTop = 0;
      });
    }
    await check('a pattern has its own layout again', () => {
      $('tpl-back').click();
      tab('services').click();
      cards()[0].click();
      equal([$('modal-templates').classList.contains('is-question'), left.scrollHeight <= left.clientHeight + 1], [false, true], 'the class, and the page fitting in');
    });
  });

  for (const mode of ['dark', 'light']) {
    test(`Questions: one case in three types, ${mode} mode`, { saved: { uiTheme: mode } }, async (check) => {
      await ready();
      const before = source();
      opensQuestion();
      await check('the arrow keys go from one to the next', () => {
        const seen = [chosenView()];
        for (const key of ['ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowLeft', 'Home', 'End', 'ArrowUp', 'ArrowLeft']) { press(key, document.activeElement); seen.push(chosenView()); }
        equal(seen, ['sequence', 'state', 'flowchart', 'sequence', 'flowchart', 'sequence', 'flowchart', 'state', 'sequence'], 'the views');
        equal([document.activeElement === viewButtons()[0], viewButtons().map((b) => b.tabIndex)], [true, [0, -1, -1]], 'the focus, and what Tab leads to');
      });
      await check('the same words in all, and no others', async () => {
        const words = theirWords(), used = new Set();
        for (const { type } of QUESTION.views) {
          const labels = labelsIn(await showsAs(type));
          equal(labels.filter((label) => !words.includes(label)), [], `other words in ${type}`);
          labels.forEach((label) => used.add(label));
        }
        equal(words.filter((word) => !used.has(word)), [], 'words that none of them uses');
      });
      await check('each says what it shows and what it leaves out, and that they are no conversion', async () => {
        for (const [i, { type }] of QUESTION.views.entries()) {
          await showsAs(type);
          equal([...$('tpl-type').querySelectorAll('h3')].map((h) => h.textContent), ['The answer here', 'What it shows', 'What it leaves out', 'Choose it when', 'About the type'], `the parts for ${type}`);
          ok([...$('tpl-type').querySelectorAll('p')].every((p) => p.textContent.length > 20 && !/undefined|'/.test(p.textContent)), 'something is missing');
          const rows = [...$('tpl-compare').querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent));
          equal([rows.length, rows.every((r) => r.length === 4 && r.slice(1).every((c) => ['Yes', 'In part', 'No'].includes(c)))], [QUESTION.rows.length, true], 'the table');
          ok(rows.some((r) => r[i + 1] === 'No') && rows.some((r) => r[i + 1] === 'Yes'), `${type} has to show something and leave something out`);
          equal([...$('tpl-compare').querySelectorAll('.is-on')].every((c) => [...c.parentElement.children].indexOf(c) === i + 1), true, 'the column that stands out');
        }
        ok($('tpl-compare').textContent.includes('None can be turned into another without losing something.'), 'it doesn\u2019t say so');
        ok($('tpl-compare').scrollWidth <= $('tpl-compare').clientWidth, 'the table is wider than its place');
      });
      await check('in another language: every word changes in all of them, and the diagram stays as it is', async () => {
        const greek = Object.fromEntries(QUESTION.params.map((p, i) => [p.key, `${['\u03a0\u03b5\u03bb\u03ac\u03c4\u03b7\u03c2', '\u03a0\u03bb\u03b7\u03c1\u03c9\u03bc\u03ae', '\u0391\u03c0\u03cc\u03b8\u03b5\u03bc\u03b1'][i % 3]} ${i}`]));
        for (const [key, word] of Object.entries(greek)) { const field = $('tpl-params').querySelector(`[data-field="${key}"]`); field.value = word; field.dispatchEvent(new Event('input', { bubbles: true })); }
        for (const { type } of QUESTION.views) equal(labelsIn(await showsAs(type)).filter((label) => !Object.values(greek).includes(label)), [], `other words in ${type}`);
        equal([source() === before, isOpen('tpl-reset')], [true, true], 'the diagram that is open, and the way back to the example');
        $('tpl-reset').click();
        equal(labelsIn(await showsAs('state')).includes('Order placed'), true, 'the first words again');
      });
      await check('words that could be taken for syntax are only words', async () => {
        const field = $('tpl-params').querySelector('[data-field="soldOut"]');
        field.value = 'Out; #1 "x" end';
        field.dispatchEvent(new Event('input', { bubbles: true }));
        for (const { type } of QUESTION.views) ok(labelsIn(await showsAs(type)).includes('Out; #1 "x" end'), `${type} shows ${labelsIn(await showsAs(type))}`);
        $('tpl-reset').click();
      });
      await check('all that it leads to can be opened, and leads back', async () => {
        const seen = [];
        for (const { type } of QUESTION.views) {
          await showsAs(type);
          const [link] = $('tpl-type').querySelectorAll('[data-see]');
          equal(link.dataset.see, type, 'the type it leads to');
          link.click();
          equal([$('tpl-heading').textContent, isOpen('tpl-views'), isOpen('tpl-compare'), isOpen('tpl-words')], [DiagramTypes.TYPES[type].title, false, false, false], 'the type');
          for (const other of [...$('tpl-type').querySelectorAll('[data-see]')].map((b) => b.dataset.see)) {
            $('tpl-type').querySelector(`[data-see="${other}"]`).click();
            equal($('tpl-heading').textContent, other.startsWith('question/') ? questions().find((q) => `question/${q.id}` === other).title : DiagramTypes.TYPES[other].title, `where ${type} leads with ${other}`);
            seen.push(other);
            $('tpl-back').click();
            equal($('tpl-heading').textContent, DiagramTypes.TYPES[type].title, 'one step back');
          }
          ok(seen.includes(ASKS), `${type} doesn\u2019t lead to the question`);
          press('Escape');
          equal([$('tpl-heading').textContent, chosenView()], [QUESTION.title, type], 'the question again, at the same view');
        }
        $('tpl-back').click();
        equal([document.activeElement.dataset.tpl, tab('questions').getAttribute('aria-checked')], [ASKS, 'true'], 'the card');
        $('tpl-close').click();
        return `${seen.length} of them`;
      });
    });
  }

  test('Questions: open one as new, when nothing can be kept', { saved: {} }, async (check) => {
    await ready();
    await type(flow('Mine'));
    await isDrafted();
    await check('it asks, and Cancel leaves all as it is', async () => {
      Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
      IDBObjectStore.prototype.put = () => { throw new DOMException('Full', 'QuotaExceededError'); };
      await type(flow('Mine too'));
      opensQuestion();
      $('tpl-new').click();
      await until(() => isOpen('modal-confirm'), 'the question', 9000);
      ok($('confirm-body').textContent.includes('has edits that are not saved to a file'), $('confirm-body').textContent);
      $('confirm-cancel').click();
      await wait(100);
      equal([source(), $('doc-name').textContent], [flow('Mine too'), 'diagram.mmd'], 'the text and the name');
    });
  });
  test('Questions: the example that nobody has touched isn\u2019t kept', {}, async (check) => {
    await ready();
    await check('it is only opened', async () => {
      opensQuestion();
      equal($('tpl-note').textContent, '', 'what it says before');
      clearToasts();
      await rendered(() => $('tpl-new').click());
      await wait(600);
      equal([toasts(), isOpen('aside-notice'), $('doc-name').textContent], [['Opened as a new diagram'], false, 'order-fails-sequence.mmd'], 'the message, another draft and the name');
    });
  });

  // Not with the theme and settings of the diagram: only with light and dark.
  const keepPreviews = async () => {
    const looks = {};
    for (const { dataset: { tab: id } } of [...$('tpl-tabs').children]) {
      tab(id).click();
      await previewsDone();
      // Cynefin's wavy borders follow from the id of the drawing, and so do the names of gradients.
      for (const card of cards()) looks[card.dataset.tpl] = [...paints(card.querySelector('svg')), card.querySelector('svg').getAttribute('viewBox')].join(' ');
    }
    return looks;
  };
  test('Patterns: previews keep their own look', { saved: { uiTheme: 'dark' } }, async (check) => {
    await ready();
    $('btn-templates').click();
    const looks = await keepPreviews();
    $('tpl-close').click();
    localStorage.setItem('test-looks', JSON.stringify(looks));
    for (const act of [() => setTheme('neo-dark'), () => choose('seg-look', 'handDrawn'), () => choose('seg-engine', 'elk'), () => $('sw-html').click()]) await rendered(act);
    await until(() => saved().layoutEngine === 'elk' && saved().htmlLabels, 'the settings to be saved');
  }, async (check) => {
    await ready();
    const before = JSON.parse(localStorage.getItem('test-looks'));
    localStorage.removeItem('test-looks');
    $('btn-templates').click();
    await check('another theme, look, layout and kind of label', async () => {
      const now = await keepPreviews();
      equal(Object.keys(now).length, 230, 'the number of previews');
      equal(Object.keys(now).filter((id) => now[id] !== before[id]), [], 'the previews that changed');
    });
    $('tpl-close').click();
    await check('but they follow light and dark', async () => {
      const colour = () => getComputedStyle(document.querySelector('.tpl-thumb')).backgroundColor;
      const dark = colour();
      await rendered(() => $('btn-theme').click());
      $('btn-templates').click();
      const now = await keepPreviews();
      ok(colour() !== dark, 'the background is the same');
      equal(Object.keys(now).filter((id) => now[id] === before[id]), [], 'the previews that did not change');
    });
  });

  test('Patterns: each one, in every variant', { saved: { uiTheme: 'light' } }, async (check) => {
    await ready();
    for (const pattern of PatternLibrary.BY_ID.values()) {
      await check(pattern.id, async () => {
        for (const choices of variants(pattern)) {
          const what = `${pattern.title} ${JSON.stringify(choices)}`;
          const { kind } = PatternLibrary.build(pattern, choices);
          if (source() !== HOSTS[kind]) await type(HOSTS[kind]);
          openPattern(pattern.id);
          for (const [key, value] of Object.entries(choices)) setParam(key, value);
          await until(stage, 'the preview');
          equal($('tpl-note').textContent, '', `what it says about ${what}`);
          equal(await insert(), '', `the refusal of ${what}`);
          expectLive(what);
          ok(source().startsWith(HOSTS[kind] + '\n\n'), `${what} changed the text before it`);
          ok(drawn(kind === 'class' ? 'Alpha' : kind === 'c4' ? 'Alpha' : 'First one'), `${what} has taken the place of what was there`);
          const added = source().slice(HOSTS[kind].length).trim();
          equal(source().slice($('code').selectionStart, $('code').selectionEnd).trim(), added, 'what is selected');
          if (Object.entries(choices).some(([key, value]) => value !== pattern.params.find((p) => p.key === key).value) || APART.includes(pattern.id)) { await type(HOSTS[kind]); continue; }
          // Once more, as elements of their own.
          openPattern(pattern.id);
          ok($('tpl-note').textContent.startsWith('Links to '), `nothing says that ${what} is there already`);
          equal(await insert(), 'All its elements are in your diagram already. To add them again, don’t link to elements of the same name.', 'the second answer');
          $('tpl-reuse').click();
          equal(await insert(), '', `the refusal of a second ${what}`);
          expectLive(`a second ${what}`);
          await type(HOSTS[kind]);
        }
      });
    }
  });

  test('Patterns: parameters', { saved: { uiTheme: 'dark' } }, async (check) => {
    await ready();
    await check('a list of names', async () => {
      openPattern('event-bus');
      await staged(() => setParam('subscribers', 'Mail, , Audit log ,mail,\tSearch'));
      for (const t of ['Mail', 'Audit log', 'Search', 'Orders']) ok(onStage(t), `${t} is missing`);
      ok(!onStage('Shipping'), 'the example is still there');
      equal(squeeze(stage().textContent).toLowerCase().split('mail').length - 1, 1, 'the number of times Mail is drawn');
    });
    await check('what was typed is still there after a look at others', async () => {
      $('tpl-back').click();
      document.querySelector('[data-tpl="pattern/esb"]').click();
      $('tpl-back').click();
      document.querySelector('[data-tpl="pattern/event-bus"]').click();
      equal(param('subscribers').value, 'Mail, , Audit log ,mail,\tSearch', 'the field');
    });
    await check('back to the example', async () => {
      await staged(() => $('tpl-reset').click());
      equal([param('subscribers').value, isOpen('tpl-reset')], ['Shipping, Notifications, Analytics', false], 'the field, and the button being there');
      ok(onStage('Shipping'), 'the example is not drawn');
    });
    await check('an empty field stands for the example', async () => {
      await staged(() => setParam('bus', '  '));
      ok(onStage('Event bus'), 'the bus has no name');
      $('tpl-close').click();
    });
    await check('only what matters is asked for', async () => {
      openPattern('api-gateway');
      ok(shownParams().includes('idp'), 'the identity provider is missing');
      await staged(() => setParam('auth', false));
      ok(!shownParams().includes('idp') && !onStage('Identity provider'), 'the identity provider is still there');
      setParam('auth', true);
      $('tpl-back').click();
      tab('enterprise').click();
      document.querySelector('[data-tpl="pattern/c4-views"]').click();
      equal(shownParams(), ['level', 'person', 'system', 'externals'], 'what is asked for the context');
      setParam('level', 'component');
      equal(shownParams(), ['level', 'web', 'api', 'db', 'components'], 'what is asked for components');
      $('tpl-close').click();
    });
    await check('areas with members', async () => {
      openPattern('application-landscape');
      await staged(() => setParam('areas', 'Shops: Tills, Web shop\nnothing\nOffice: Payroll'));
      for (const t of ['Shops', 'Tills', 'Web shop', 'Office', 'Payroll']) ok(onStage(t), `${t} is missing`);
      ok(!onStage('nothing') && !onStage('Warehouse'), 'a line without members is drawn, or the example');
      equal(remark('areas'), 'Line 2 isn\u2019t used: it needs a name, a colon and something after it.', 'what it says about that line');
      $('tpl-close').click();
    });
    await check('what can\u2019t be used is said beside its field, and only as long as it is there', async () => {
      const list = (n) => Array.from({ length: n }, (_, i) => `Part ${i + 1}`).join(', ');
      const says = [];
      for (const [id, key, text] of [
        ['event-bus', 'subscribers', list(80)], ['event-bus', 'subscribers', 'Mail, payments'], ['event-bus', 'subscribers', 'Mail, Search, mail'], ['event-bus', 'subscribers', ' , ,'], ['event-bus', 'bus', '  '],
        ['event-bus', 'bus', 'Bus \u{1F680}'], ['event-bus', 'bus', 'Bus \uD83D'], ['event-bus', 'bus', 'B\u0000u\u0007s'], ['event-bus', 'bus', 'Cafe\u0301   bus'],
        ['retry', 'tries', '4'], ['retry', 'tries', '10'], ['retry', 'tries', 'many'], ['application-landscape', 'areas', 'Shops: Tills\n\nOffice: Payroll, payroll\n: Nobody\nEmpty:']
      ]) { openPattern(id); setParam(key, text); says.push(remark(key)); setParam(key, id === 'retry' ? '3' : `One ${key}: Two`); equal(remark(key), '', `what it says about ${key} once it is right`); $('tpl-close').click(); }
      const EXAMPLE = 'There is nothing to draw here, so the example is used.';
      equal(says, ['', '\u201cpayments\u201d has the name of another element here, and is drawn as one with it. To keep them apart, change one of the names.', '\u201cmail\u201d is there already, and drawn once.', EXAMPLE, EXAMPLE,
        '', 'One character can\u2019t be drawn, and is left out.', '2 characters can\u2019t be drawn, and are left out.', '',
        '', 'This has to be a number from 2 to 5, so 5 is used.', 'This has to be a number from 2 to 5, so 3 is used.', 'Lines 4, 5 aren\u2019t used: they need a name, a colon and something after it. Office: \u201cpayroll\u201d is there already, and drawn once.'], 'the remarks');
    });
    await check('when Mermaid can\u2019t draw it, it says why', async () => {
      openPattern('event-bus');
      setParam('bus', 'Very long '.repeat(6000));
      await until(() => $('tpl-note').classList.contains('is-error'), 'the reason');
      ok(/^Mermaid can\u2019t draw this: .*50000/.test($('tpl-note').textContent), $('tpl-note').textContent);
      setParam('bus', 'Bus');
      await until(() => stage() && onStage('Bus'), 'the drawing');
      equal($('tpl-note').classList.contains('is-error'), false, 'the reason once it can be drawn');
      $('tpl-close').click();
    });
    // All patterns, in every variant, with names that used to be cut, or to lose what was between the letters.
    for (const [name, typed] of Object.entries({
      'names of any length': (k) => `The customer-relationship service of the northern region with its partners and more ${k}`,
      'characters that mean something to Mermaid': (k) => `a "b" #1; x < y {z} (net) $5* ~ \\ e-mail ${k}`,
      'emoji and accents, also where names used to end': (k) => `${'x'.repeat(59)}\u{1F680}\u{1F468}\u200D\u{1F469}\u200D\u{1F467} e\u0301 ${k}`
    })) await check(`${name} arrive whole`, async () => {
      mermaid.initialize({ startOnLoad: false, htmlLabels: false });
      const cut = [];
      let n = 0;
      for (const p of [...PatternLibrary.BY_ID.values(), ...PatternLibrary.ANTI_PATTERNS.groups.flatMap((g) => g.patterns)]) {
        const names = {}, raw = {};
        for (const [i, { key, type }] of p.params.entries()) {
          if (type === 'name') { names[key] = [typed(`n${i}`)]; raw[key] = names[key][0]; }
          if (type === 'list' || type === 'sets') { names[key] = [typed(`a${i}`), typed(`b${i}`)]; raw[key] = names[key].join(type === 'list' ? ', ' : ': '); }
        }
        let variants = [{}];
        for (const q of p.params) {
          if (q.type === 'choice') variants = variants.flatMap((v) => q.options.map(([one]) => ({ ...v, [q.key]: one })));
          if (q.type === 'flag') variants = variants.flatMap((v) => [v, { ...v, [q.key]: !q.value }]);
        }
        for (const variant of variants) {
          const { text, needs } = PatternLibrary.build(p, { ...raw, ...variant }), box = document.createElement('div');
          box.innerHTML = (await mermaid.render(`whole-${++n}`, text)).svg;
          const seen = squeeze([...box.querySelectorAll('text, foreignObject')].map((t) => t.textContent).join(' ')).toLowerCase();
          for (const key of needs) for (const one of names[key] || []) if (!seen.includes(squeeze(one).toLowerCase())) cut.push(`${p.id}: ${key}`);
        }
      }
      equal(cut, [], 'the names that are cut or changed');
      return `${n} drawings`;
    });
    await check('the direction', async () => {
      openPattern('wire-tap');
      equal(param('direction').value, 'LR', 'the direction');
      const ratio = () => { const { width, height } = stage().viewBox.baseVal; return width / height; };
      await until(stage, 'the preview');
      const wide = ratio();
      await staged(() => setParam('direction', 'TB'));
      ok(ratio() < wide / 2, `it is ${ratio()} times as wide as high, and was ${wide}`);
      $('tpl-close').click();
    });
    // Whatever is typed, the text has to stay one that Mermaid can read.
    const ODD = ['He said "hi"', 'a; b # c', 'x < y & ]})', 'end', 'класс 数据', '1st %% one', '---', '!!'];
    for (const [id, keys] of Object.entries({ 'event-bus': ['bus', 'publishers', 'subscribers'], observer: ['subject', 'observer', 'observers'], oauth: ['user', 'app', 'server'], 'c4-views': ['person', 'system', 'externals'] })) {
      await check(`odd names in ${id}`, async () => {
        for (const [i, odd] of ODD.entries()) {
          openPattern(id);
          if (id === 'c4-views') setParam('level', 'context');
          keys.forEach((key, n) => setParam(key, ODD[(i + n) % ODD.length]));
          await rendered(() => $('tpl-new').click());
          equal([liveState(), panel()], ['ok', null], `the state with ${odd}`);
          const seen = (t) => drawn(t) || drawn(t.replace(/"/g, '\u201d'));
          ok(seen(odd), `${odd} is drawn as ${squeeze(drawing().textContent).slice(0, 200)}`);
        }
      });
    }
  });

  // Words that Mermaid takes for a setting, a comment, a formula and so on. In a name, they are only words: every
  // diagram has to have as many shapes and links with them as without, and has to show them as they were typed.
  const TRICKY = [
    (k) => `Display direction LR ${k}`, (k) => `direction td ${k}`, (k) => `title ${k}`, (k) => `section ${k}`, (k) => `accDescr { a } ${k}`, (k) => `click ${k} call x()`, (k) => `excludes weekends ${k}`, (k) => `todayMarker off ${k}`,
    (k) => `%%{init {}}%% ${k}`, (k) => `50 %% off ${k}`, (k) => `\`code\` ${k}`, (k) => `\`**b** ${k}\``, (k) => `**b** _i_ a_b_c ${k}`, (k) => `1. first ${k}`, (k) => `a<br>b <b>c</b> ${k}`, (k) => `$$x^2$$ ${k}`,
    (k) => `R&amp;D #9829; &#60; ${k}`, (k) => `C\\new\\table ${k}`, (k) => `end --> a ${k}`, (k) => `x@{ shape } <script>y</script> ${k}`
  ];
  test('Patterns: no word makes a connection go missing', {}, async (check) => {
    await ready();
    mermaid.initialize({ startOnLoad: false, htmlLabels: false });
    let n = 0;
    const look = async (text) => {
      const box = document.createElement('div');
      box.innerHTML = (await mermaid.render(`lost-${++n}`, text)).svg;
      return { parts: box.querySelectorAll('path, rect, polygon, circle, line').length, seen: squeeze([...box.querySelectorAll('text, foreignObject')].map((t) => t.textContent).join(' ')).toLowerCase() };
    };
    const jobs = [...questions().flatMap((q) => q.views.map((v) => ({ id: `${q.id} as ${v.type}`, params: q.params, isTight: v.type === 'treemap', make: (raw) => QuestionLibrary.buildView(q, v, raw) }))),
      ...[...PatternLibrary.BY_ID.values(), ...PatternLibrary.ANTI_PATTERNS.groups.flatMap((g) => g.patterns)].flatMap((p) => p.params.filter((q) => q.type === 'choice').reduce((all, q) => all.flatMap((v) => q.options.map(([one]) => ({ ...v, [q.key]: one }))), [{}])
        .map((v) => ({ id: `${p.id} ${Object.values(v)}`, params: p.params, make: (raw) => PatternLibrary.build(p, { ...raw, ...v }) })))];
    const fill = (params, word) => {
      const raw = {}, typed = {};
      for (const [i, { key, type }] of params.entries()) if (['name', 'list', 'sets'].includes(type)) { typed[key] = type === 'name' ? [word(`n${i}`)] : [word(`a${i}`), word(`b${i}`)]; raw[key] = typed[key].join(type === 'list' ? ', ' : ': '); }
      return { raw, typed };
    };
    // How many lines of the text are a link or a message: these are what the diagram is meant to have.
    const lines = (text) => text.split('\n').filter((l) => /--|->|\.\.|==>|Rel\(/.test(l.replace(/"[^"]*"/g, '""'))).length;
    for (const word of TRICKY) await check(word('\u2026'), async () => {
      const wrong = [];
      for (const job of jobs) {
        const { raw, typed } = fill(job.params, word), made = job.make(raw), { text } = made.twin;
        try {
          const [meant, now] = [await look(text), await look(made.text)];
          if (made.text.split('\n').length !== text.split('\n').length || lines(made.text) < lines(text)) wrong.push(`${job.id} has other lines`);
          if (meant.parts !== now.parts) wrong.push(`${job.id} has ${now.parts} parts instead of ${meant.parts}`);
          const cut = [...made.needs].flatMap((key) => typed[key] || []).filter((one) => !now.seen.includes(squeeze(one).toLowerCase()));
          if (cut.length && !job.isTight) wrong.push(`${job.id} doesn\u2019t show ${cut[0]}`);
        } catch (err) { wrong.push(`${job.id}: ${err.message.split('\n')[0]}`); }
      }
      equal(wrong, [], 'what is wrong');
      return `${jobs.length} diagrams`;
    });
    await check('a harmless word gives the same diagram as its twin', () => {
      for (const job of jobs) { const { raw } = fill(job.params, (k) => `Name ${k}`), made = job.make(raw); ok(!made.text.includes('#') || /#(?!\d+;|quot;)/.test(made.text), `${job.id} has codes that it doesn\u2019t need`); }
    });
  });
  test('Patterns: every service that was asked for is there', { saved: { uiTheme: 'dark' } }, async (check) => {
    await ready();
    const SAME = 'The customer relationship service of the northern region with ';   // and what tells them apart comes after 60 characters
    const boxes = () => [...$('output').querySelectorAll('.node')].map((one) => squeeze(one.textContent));
    for (const [name, services] of Object.entries({
      '13 services': Array.from({ length: 13 }, (_, i) => `Service ${i + 1}`), '60 services': Array.from({ length: 60 }, (_, i) => `Service ${i + 1}`),
      'names that differ after 60 characters': [`${SAME}one partner`, `${SAME}all partners`], 'names that only differ in their accents': ['Cafe', 'Caf\u00e9'], 'names with the same letters': ['Order-Service', 'Order Service', 'Order.Service']
    })) await check(name, async () => {
      openPattern('api-gateway');
      setParam('services', services.join(', '));
      equal(remark('services'), '', 'what is said beside the field');
      await rendered(() => $('tpl-new').click());
      const shown = boxes();
      equal([services.filter((one) => shown.filter((box) => box === squeeze(one)).length !== 1), source().split('\n').filter((l) => /^ {2}APIGateway --> /.test(l)).length, liveState(), panel()], [[], services.length, 'ok', null], 'the services that aren\u2019t there once, the connections to them, the state and the problems');
    });
    await check('a service with the name of a client is drawn as one with it, and both fields say so', () => {
      openPattern('api-gateway');
      const SAYS = '\u201cWeb app\u201d has the name of another element here, and is drawn as one with it. To keep them apart, change one of the names.';
      setParam('services', 'Orders, Web app');
      equal([remark('services'), remark('clients')], [SAYS, ''], 'beside the field that was changed');
      setParam('clients', 'Web app, Mobile app');
      equal([remark('services'), remark('clients')], [SAYS, SAYS], 'beside both, once both were');
      setParam('services', 'Orders, Web app service');
      equal([remark('services'), remark('clients')], ['', ''], 'once they have two names');
      $('tpl-close').click();
    });
    await check('no example has such names, or lacks one', () => {
      for (const p of [...PatternLibrary.BY_ID.values(), ...PatternLibrary.ANTI_PATTERNS.groups.flatMap((g) => g.patterns)]) { const { lacks, shared } = PatternLibrary.build(p); equal([lacks, shared], [[], []], p.id); }
      for (const q of questions()) for (const v of q.views) equal(QuestionLibrary.buildView(q, v).lacks, [], `${q.id} as ${v.type}`);
    });
    await check('if a name were left out, the diagram isn\u2019t used', async () => {
      const bus = PatternLibrary.BY_ID.get('event-bus'), { draw } = bus, before = source();
      bus.draw = (v) => draw({ ...v, subscribers: v.subscribers.slice(0, 2) });
      openPattern('event-bus');
      await until(() => $('tpl-note').classList.contains('is-error'), 'the reason');
      for (const id of ['tpl-new', 'tpl-insert']) { $(id).click(); await wait(600); equal([$('tpl-note').textContent, isOpen('modal-templates'), source() === before], ['This diagram would lack \u201cAnalytics\u201d. Try other names.', true, true], `the reason, the window and the text after ${id}`); }
      bus.draw = draw;
      $('tpl-close').click();
    });
  });
  test('Patterns: a diagram that would lack a part is neither opened nor inserted', { saved: { uiTheme: 'dark' } }, async (check) => {
    await ready();
    const MINE = 'flowchart LR\n  A[Mine] --> B[Yours]';
    await rendered(() => type(MINE));
    // A pattern that writes a word without its code, as all of them did before.
    const bus = PatternLibrary.BY_ID.get('event-bus'), { draw } = bus;
    bus.draw = (v) => { const diagram = draw(v); diagram.body.push({ ids: [], lines: ['Extra["Set direction LR"] --> More'] }); return diagram; };
    const REASON = 'Mermaid would leave out a part of this diagram, because of the words in it. Try other words.';
    openPattern('event-bus');
    await until(() => $('tpl-note').textContent === REASON, 'the reason, before anything is chosen');
    for (const id of ['tpl-new', 'tpl-insert']) await check(id, async () => {
      ok(isOpen(id), 'the button isn\u2019t there');
      $(id).click();
      await wait(700);
      equal([$('tpl-note').textContent, $('tpl-note').classList.contains('is-error'), isOpen('modal-templates'), source()], [REASON, true, true, MINE], 'the reason, the window and the text');
    });
    await check('and it is, once nothing is left out', async () => {
      bus.draw = draw;
      await staged(() => setParam('bus', 'Set direction LR'));
      await rendered(() => $('tpl-insert').click());
      equal([liveState(), panel(), source().startsWith(MINE), drawn('Set direction LR')], ['ok', null, true, true], 'the state, the problems, the text and the drawing');
    });
  });

  test('Patterns: into a diagram', { saved: { uiTheme: 'dark' } }, async (check) => {
    await ready();
    const HOST = 'flowchart TB\n    Web[Web shop] --> Ord[Orders]\n    Ord --> Db[(Orders DB)]\n    linkStyle 1 stroke:red';
    await check('it links to what is there, and leaves it as it is', async () => {
      await type(HOST);
      openPattern('event-bus');
      equal($('tpl-note').textContent, 'Links to Orders in your diagram.', 'what it says');
      equal(await insert(), '', 'the refusal');
      expectLive();
      ok(source().startsWith(HOST), 'the text before it changed');
      ok(/\n {4}subgraph EventDrivenArchitecture \["Event-Driven Architecture"\]\n/.test(source()), 'there is no group, or it is indented differently');
      ok(/\n {4}Ord -->\|"publishes"\| /.test(source()), 'Orders is not linked to');
      ok(!/"Orders"\]/.test(source()), 'there is a second Orders');
      equal(drawing().querySelectorAll('[data-ast="n:Ord"]').length, 1, 'the number of shapes for Orders');
      ok(toasts().some((t) => /Inserted .Event-Driven Architecture., linked to what was there/.test(t)), `the messages are ${toasts()}`);
    });
    await check('one undo takes it back', async () => {
      await rendered(() => document.execCommand('undo'));
      equal(source(), HOST, 'the text');
    });
    await check('without the links, and without a group', async () => {
      openPattern('event-bus');
      $('tpl-reuse').click();
      $('tpl-frame').click();
      equal($('tpl-note').textContent, '', 'what it says');
      equal(await insert(), '', 'the refusal');
      ok(source().includes('Orders["Orders"]') && !source().includes('subgraph'), `the text is ${source()}`);
      expectLive();
      await type(HOST);
    });
    await check('classes', async () => {
      const own = 'classDiagram\n  class Order {\n    +total()\n  }\n  Order --> Customer';
      await type(own);
      openPattern('observer');
      setParam('concreteSubject', 'Order');
      setParam('observers', 'Mailer');
      equal(await insert(), '', 'the refusal');
      expectLive();
      ok(source().startsWith(own) && source().includes('Subject <|-- Order') && source().split('class Order').length === 2, `the text is ${source()}`);
    });
    await check('states, without a second beginning', async () => {
      const own = 'stateDiagram-v2\n  [*] --> Idle\n  Idle --> Busy';
      await type(own);
      openPattern('circuit-breaker');
      equal(await insert(), '', 'the refusal');
      expectLive();
      ok(source().startsWith(own) && source().split('[*]').length === 2 && drawn('Half open'), `the text is ${source()}`);
    });
    await check('a pattern of another type', async () => {
      await type(HOST);
      openPattern('observer');
      ok(/^This is a class diagram, and yours is of another type/.test($('tpl-note').textContent), `it says ${$('tpl-note').textContent}`);
      equal([isOpen('tpl-insert'), isOpen('tpl-into')], [false, false], 'the button and its options being there');
      $('tpl-back').click();
      tab('services').click();
      document.querySelector('[data-tpl="pattern/saga"]').click();
      equal(isOpen('tpl-insert'), true, 'the button for a flowchart');
      setParam('view', 'sequence');
      equal(isOpen('tpl-insert'), false, 'the button for a sequence');
      $('tpl-close').click();
    });
    await check('a diagram with an error, and an empty one', async () => {
      await type(HOST + '\n  ??? [');
      openPattern('event-bus');
      ok(/^Your diagram has an error/.test($('tpl-note').textContent) && !isOpen('tpl-insert'), `it says ${$('tpl-note').textContent}`);
      $('tpl-close').click();
      await type('');
      openPattern('event-bus');
      equal([$('tpl-note').textContent, isOpen('tpl-insert')], ['', false], 'what it says, and the button being there');
      await rendered(() => $('tpl-new').click());
      expectLive();
      equal([$('doc-name').textContent, $('type-chip').textContent], ['event-bus.mmd', 'Flowchart'], 'the new diagram');
    });
    await check('a new diagram asks before it replaces changes', async () => {
      await type(HOST);
      openPattern('wire-tap');
      $('tpl-new').click();
      await until(() => isOpen('modal-confirm'), 'the question');
      $('confirm-cancel').click();
      await wait(50);
      equal([source(), isOpen('modal-templates')], [HOST, true], 'the text, and the window being open');
      $('tpl-close').click();
    });
  });

  /* ============================================================
     THEMES, LOOKS AND LAYOUTS
     ============================================================ */
  const SAMPLES = {
    flowchart: 'flowchart LR\n  subgraph S1[Group]\n    A1[Alpha] --> B1{Beta}\n  end\n  B1 -->|yes| C1[(Gamma)]',
    sequence: 'sequenceDiagram\n  Alpha->>Beta: hello\n  Note over Beta: Gamma',
    class: 'classDiagram\n  class Alpha {\n    +int size\n  }\n  Alpha <|-- Beta\n  Beta --> Gamma',
    gantt: 'gantt\n  dateFormat YYYY-MM-DD\n  section Alpha\n    Beta :active, b1, 2026-01-01, 5d\n    Gamma :crit, after b1, 3d',
    mindmap: 'mindmap\n  root((Alpha))\n    Beta\n    Gamma'
  };
  const showsAll = () => { for (const t of ['Alpha', 'Beta', 'Gamma']) ok(drawn(t), `the drawing doesn't show "${t}"`); };

  for (const mode of ['dark', 'light']) {
    test(`Themes: every ${mode} theme`, { saved: { uiTheme: mode } }, async (check) => {
      await ready();
      await check('only themes for this mode are offered', () =>
        equal([...$('theme-grid').children].filter((b) => !b.hidden).map((b) => b.dataset.theme).sort(), [...THEMES[mode]].sort(), 'the themes'));
      for (const [kind, text] of Object.entries(SAMPLES)) {
        await type(text);
        const looks = new Map();
        for (const id of THEMES[mode]) {
          await check(`${kind} in ${id}`, async () => {
            await rendered(() => setTheme(id));
            expectLive(kind);
            showsAll();
            equal([...$('theme-grid').children].filter((b) => b.getAttribute('aria-checked') === 'true').map((b) => b.dataset.theme), [id], 'the chosen theme');
            const same = looks.get(markup());
            // Some themes share their design for other diagrams, such as Neo and Redux for Gantt.
            ok(!same || kind !== 'flowchart', `it looks the same as ${same}`);
            looks.set(markup(), id);
          });
        }
        await check(`${kind}: the theme matters`, () => ok(looks.size > 1, 'it looks the same in all of them'));
      }
    });
  }

  // What is there as soon as the browser has read the interface, long before the editor can start: the page is large.
  const seesStart = () => {
    new MutationObserver((_, observer) => {
      const canvas = document.getElementById('canvas'), splash = document.getElementById('splash');
      if (!canvas) return;
      observer.disconnect();
      const at = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
      window.startSeen = {
        mode: document.documentElement.dataset.uiTheme, scheme: document.querySelector('meta[name="color-scheme"]').content, canvas: getComputedStyle(canvas).backgroundColor,
        loading: splash ? document.getElementById('splash-text').textContent : '', isCovered: !!at && splash.contains(at)
      };
    }).observe(document, { childList: true, subtree: true });
  };
  const FIRST_LOOK = { light: 'rgb(250, 251, 252)', dark: 'rgb(10, 13, 17)' };
  for (const [what, saved, mode] of [['the first time', undefined, 'light'], ['after a visit in dark', { uiTheme: 'dark' }, 'dark'], ['after a visit in light', { uiTheme: 'light' }, 'light'], ['with damaged settings', '{"uiTheme": "dark', 'light']]) {
    test(`Themes: from the first moment, ${what}`, { ...(saved === undefined ? {} : { saved }), before: seesStart }, async (check) => {
      await check('all of it is in one mode, behind a loading screen', () => equal(window.startSeen, { mode, scheme: mode, canvas: FIRST_LOOK[mode], loading: 'Loading\u2026', isCovered: true }, 'what is there at first'));
      await ready();
      await check('it stays so, and the loading screen goes', async () => {
        await until(() => !$('splash'), 'the loading screen to go', 2000);
        equal([uiMode(), $('canvas').dataset.backdrop, getComputedStyle($('canvas')).backgroundColor], [mode, mode, FIRST_LOOK[mode]], 'the mode');
      });
    });
  }
  test('Themes: the mode of the last visit, with nothing else saved', { before: () => { localStorage.setItem('mermaid_studio_mode', 'dark'); seesStart(); } }, async (check) => {
    await ready();
    await check('it is that one from the first moment', () => equal([window.startSeen.mode, window.startSeen.canvas, uiMode(), $('canvas').dataset.backdrop], ['dark', FIRST_LOOK.dark, 'dark', 'dark'], 'the mode'));
  });
  const tooLarge = () => {
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith(STORAGE_KEY)) throw new DOMException('It is full', 'QuotaExceededError');
      return setItem.call(this, key, value);
    };
    seesStart();
  };
  test('Themes: the mode of the last visit, with a draft too large for the local storage', { saved: { uiTheme: 'light' }, before: tooLarge }, async (check) => {
    await ready();
    await check('it is switched', async () => {
      await rendered(() => $('btn-theme').click());
      await type(SMALL + '\n  %% on');
      equal([window.startSeen.mode, uiMode()], ['light', 'dark'], 'the mode at the start and now');
      await until(() => /^Draft saved/.test($('st-save').textContent), 'the draft to be saved');
    });
  }, async (check) => {
    await check('the next start is in it from the first moment', () => equal([window.startSeen.mode, window.startSeen.canvas], ['dark', FIRST_LOOK.dark], 'the mode'));
    await ready();
    await check('and stays so', () => equal([uiMode(), source()], ['dark', SMALL + '\n  %% on'], 'the mode and the text'));
  });
  // The time the loading screen is up at most, made short.
  const soon = () => { const later = window.setTimeout; window.setTimeout = (run, wait, ...rest) => later(run, wait === 15000 ? 400 : wait, ...rest); };
  test('Themes: the loading screen, when Mermaid takes too long', { saved: {}, before: () => {
    soon();
    window.DecompressionStream = class { constructor() { return new TransformStream({ transform: () => new Promise(() => {}) }); } };
  } }, async (check) => {
    await check('it goes, and the text can be edited', async () => {
      await until(() => !$('splash'), 'the loading screen to go');
      equal([$('live').dataset.state, code.readOnly], ['busy', false], 'Mermaid, and whether the text is locked');
    });
  });
  test('Themes: the loading screen, when the start breaks off', { saved: {}, breaks: /No selection/, before: () => {
    soon();
    HTMLTextAreaElement.prototype.setSelectionRange = () => { throw new Error('No selection'); };
  } }, async (check) => {
    await check('the message stays', async () => {
      await until(() => $('splash').classList.contains('is-stuck'), 'the message');
      await new Promise((resolve) => setTimeout(resolve, 900));
      ok($('splash') && !$('splash').classList.contains('is-over') && /No selection/.test($('splash-text').textContent), 'the message went');
    });
  });
  test('Themes: the loading screen, when the editor can\u2019t start', { saved: {}, before: () => { window.matchMedia = undefined; }, breaks: /matchMedia/ }, async (check) => {
    await check('it stays, and says why', async () => {
      await until(() => $('splash') && $('splash').classList.contains('is-stuck'), 'the message');
      ok(/^MermaiDaC couldn\u2019t start\..*matchMedia/.test($('splash-text').textContent), `it says ${$('splash-text').textContent}`);
    });
  });
  test('Themes: the loading screen, when Mermaid can\u2019t start', { saved: {}, before: () => { window.DecompressionStream = class { constructor() { throw new Error('There is none'); } }; } }, async (check) => {
    await check('it goes, and the canvas says why', async () => {
      await until(() => !$('splash'), 'the loading screen to go');
      ok(isOpen('canvas-error'), 'there is no message');
    });
  });

  test('Themes: light and dark', { saved: { uiTheme: 'dark' } }, async (check) => {
    await ready();
    await type(SAMPLES.flowchart);
    const toggle = () => rendered(() => $('btn-theme').click());
    await rendered(() => setTheme('neo-dark'));
    const dark = markup();
    await toggle();
    await check('the interface, canvas and diagram all turn light', () => {
      equal([uiMode(), $('canvas').dataset.backdrop], ['light', 'light'], 'the mode');
      ok(markup() !== dark, 'the diagram is still dark');
    });
    await rendered(() => setTheme('forest'));
    const light = markup();
    await check('each mode remembers its theme', async () => {
      await toggle();
      equal(markup() === dark, true, 'being the dark diagram again');
      await toggle();
      equal(markup() === light, true, 'being the light diagram again');
    });
    await check('a theme in the source wins, and the canvas follows it', async () => {
      await type('---\nconfig:\n  theme: dark\n---\n' + SAMPLES.flowchart);
      expectLive();
      equal([uiMode(), $('canvas').dataset.backdrop], ['light', 'dark'], 'the mode');
    });
    await check('the command palette offers and switches themes', async () => {
      await type(SAMPLES.flowchart);
      $('cmd-btn').click();
      $('cmd-input').value = 'Theme: Neutral';
      $('cmd-input').dispatchEvent(new Event('input', { bubbles: true }));
      await rendered(() => document.querySelector('#cmd-list .cmd').click());
      equal($('style-name').textContent, 'Neutral', 'the theme');
      expectLive();
    });
  });

  test('Layouts: six engines in both looks', {}, async (check) => {
    await ready();
    const engines = ['layered', 'compass', 'swimlane', 'elk', 'grid', 'tidy-tree'];
    await check('the editor offers these engines', () =>
      equal([...$('seg-engine').children].map((b) => b.dataset.value).sort(), [...engines].sort(), 'the layouts'));
    for (const kind of ['flowchart', 'mindmap', 'class']) {
      await type(SAMPLES[kind]);
      for (const look of ['classic', 'handDrawn']) {
        await pick('seg-look', look);
        for (const engine of engines) {
          await check(`${kind}, ${engine}, ${look}`, async () => {
            await pick('seg-engine', engine);
            ok(liveState() === 'ok', `it did not draw: ${panel()}`);
            showsAll();
          });
        }
      }
    }
    await check('the look and the layout change the drawing', async () => {
      await type(SAMPLES.flowchart);
      const views = new Set();
      for (const [look, engine] of [['classic', 'layered'], ['classic', 'elk'], ['handDrawn', 'layered']]) {
        await pick('seg-look', look);
        await pick('seg-engine', engine);
        views.add(markup());
      }
      equal(views.size, 3, 'the number of different drawings');
    });
  });

  test('Labels: HTML, icons and maths', { network: 'refused' }, async (check) => {
    await ready();
    await check('icons and formulas are drawn, not written', async () => {
      await type('flowchart LR\n  A1["fa:fa-car Car"] --> B1@{ icon: "mdi:home", form: "square", label: "Home" }\n  B1 --> C1["$$E = mc^2$$"]');
      expectLive();
      ok(!/fa:fa-|\$\$/.test(drawing().textContent), 'the drawing shows raw markup');
    });
    await check('HTML labels draw, and export as PNG', async () => {
      await type('flowchart LR\n  A1["<ul><li>First</li><li>Second</li></ul>"] --> B1[Beta]');
      await rendered(() => $('sw-html').click());
      expectLive();
      ok(drawing().querySelector('foreignObject li'), 'the list is not HTML');
      const png = await output(() => command('export.png'), 'the PNG export');
      ok((await pngSize(png.blob))[0] > 100, 'the PNG is too small');
      await rendered(() => $('sw-html').click());
      ok(!drawing().querySelector('foreignObject li'), 'the list is still HTML');
    });
    await check('a script in a label does not run', async () => {
      await rendered(() => $('sw-html').click());
      await type('flowchart LR\n  A1["<img src=x onerror=\'window.wasRun=1\'>Alpha"] --> B1[Beta]');
      equal(document.querySelectorAll('#output .held-image').length, 1, 'the number of placeholders for the image');
      await wait(200);
      ok(!window.wasRun, 'it ran');
    });
  });

  /* ============================================================
     EXPORT
     ============================================================ */
  test('Export: every way out', { saved: { uiTheme: 'dark' } }, async (check) => {
    await ready();
    await type(SMALL);
    const hasBackground = (text, colour) => [...parseSvg(text, 'the SVG').children].some((e) => e.localName === 'rect' && e.getAttribute('fill') === colour);
    await check('download SVG', async () => {
      const file = await output(() => command('export.svg'), 'the export');
      equal([file.name, file.type], ['diagram.svg', 'image/svg+xml;charset=utf-8'], 'the file');
      ok(hasBackground(file.text, '#0a0d11'), 'it has no dark background');
    });
    await check('copy SVG markup', async () => ok(/Alpha/.test((await output(() => command('export.copySvg'), 'the copy')).text), 'the diagram is not in it'));
    await check('copy as image', async () => {
      const item = await output(() => command('export.copyPng'), 'the copy');
      equal(item.type, 'image/png', 'the type');
      equal((await pngSize(item.blob)).join(' \u00d7 '), $('ex-png-meta').textContent, 'the size');
    });
    let base = 0;
    for (const scale of [1, 2, 3, 4]) {
      await check(`download PNG at ${scale}x`, async () => {
        choose('seg-scale', scale);
        const file = await output(() => command('export.png'), 'the export');
        const [width] = await pngSize(file.blob);
        base = base || width;
        equal([file.name, width], [scale === 1 ? 'diagram.png' : `diagram@${scale}x.png`, base * scale], 'the file');
      });
    }
    await check('a transparent background', async () => {
      choose('seg-bg', 'transparent');
      ok(!hasBackground((await output(() => command('export.svg'), 'the export')).text, '#0a0d11'), 'the SVG still has one');
      equal((await pixels((await output(() => command('export.png'), 'the export')).blob))[3], 0, 'the opacity of the first pixel');
      choose('seg-bg', 'solid');
      equal([...(await pixels((await output(() => command('export.png'), 'the export')).blob)).slice(0, 4)], [10, 13, 17, 255], 'the first pixel');
    });
    await check('a white background in light mode', async () => {
      await rendered(() => $('btn-theme').click());
      ok(hasBackground((await output(() => command('export.svg'), 'the export')).text, '#ffffff'), 'it has no white background');
    });
    await check('copy and download as text', async () => {
      choose('seg-charset', 'unicode');
      const copied = await output(() => command('export.copyText'), 'the copy');
      ok(/Alpha/.test(copied.text) && /[\u2500-\u257f]/.test(copied.text), `it is not box drawing: ${copied.text}`);
      choose('seg-charset', 'ascii');
      const file = await output(() => command('export.text'), 'the export');
      equal(file.name, 'diagram.txt', 'the file');
      ok(/Alpha/.test(file.text) && /^[\x00-\x7f]*$/.test(file.text), `it is not plain ASCII: ${file.text}`);
    });
    await check('copy the source', async () => equal((await output(() => $('btn-copy-source').click(), 'the copy')).text, SMALL, 'the copy'));
    await check('a PNG when the browser refuses the first try', async () => {
      const toBlob = HTMLCanvasElement.prototype.toBlob;
      let tries = 0;
      HTMLCanvasElement.prototype.toBlob = function (...args) { if (++tries === 1) throw new Error('refused'); return toBlob.apply(this, args); };
      try { await pngSize((await output(() => command('export.png'), 'the export')).blob); } finally { HTMLCanvasElement.prototype.toBlob = toBlob; }
      equal(tries, 2, 'the number of tries');
    });
    await check('nothing to export', async () => {
      await type('');
      for (const id of ['export.svg', 'export.png', 'export.copySvg', 'export.copyPng']) {
        outbox.length = 0;
        clearToasts();
        command(id);
        await until(() => toasts().length, `a message from ${id}`);
        equal(outbox.length, 0, `what ${id} gave`);
      }
    });
  });

  test('Export: an outdated diagram', { saved: { uiTheme: 'dark' } }, async (check) => {
    await ready();
    const broken = 'flowchart LR\n  A1[New] --> B1[Beta\n  ??? [';
    const asks = () => isOpen('modal-confirm');
    for (const id of ['export.svg', 'export.png', 'export.copySvg', 'export.copyPng']) {
      await check(`${id} asks first`, async () => {
        await type(flow('Old'));
        await type(broken);
        outbox.length = 0;
        command(id);
        await until(asks, 'the question');
        $('confirm-cancel').click();
        await wait(100);
        equal(outbox.length, 0, 'what was exported after Cancel');
        const item = await output(async () => { command(id); await until(asks, 'the question'); $('confirm-ok').click(); }, 'the export');
        if (item.text) ok(/Old/.test(item.text) && !/New/.test(item.text), 'it is not the previous version');
        else await pngSize(item.blob);
      });
    }
    await check('the command palette asks too', async () => {
      $('cmd-btn').click();
      $('cmd-input').value = 'Copy SVG markup';
      $('cmd-input').dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#cmd-list .cmd').click();
      await until(asks, 'the question');
      press('Escape');
      ok(!asks(), 'Escape did not close it');
    });
    await check('the source can still be copied and saved', async () => {
      equal((await output(() => $('btn-copy-source').click(), 'the copy')).text, broken, 'the copy');
      window.showDirectoryPicker = undefined;
      equal((await output(() => $('btn-save').click(), 'the file')).text, broken, 'the file');
      ok(!asks(), 'it asked');
    });
    await check('it waits for a render that is due', async () => {
      await type(flow('Old'));
      const item = await output(() => { enter(flow('Fresh')); command('export.copySvg'); }, 'the copy');
      ok(/Fresh/.test(item.text) && !asks(), 'it is not the current version');
    });
  });

  /* ============================================================
     DRAFT
     ============================================================ */
  const MINE = 'flowchart LR\n  A1[My draft \u2013 \u0395\u03bb\u03bb\u03b7\u03bd\u03b9\u03ba\u03ac] --> B1[Beta]';
  test('Draft: kept across a reload', { saved: { uiTheme: 'dark' } }, async (check) => {
    await ready();
    await check('the states while typing', async () => {
      enter(MINE);
      equal([$('st-doc').textContent, $('st-save').textContent], ['Unsaved changes', 'Saving draft\u2026'], 'the status bar');
      await until(() => $('st-save').textContent === 'Draft saved locally', 'the draft to be saved');
      equal(saved().code, MINE, 'the saved draft');
    });
    await rendered(() => $('btn-theme').click());
    await rendered(() => setTheme('forest'));
    await rendered(() => choose('seg-look', 'handDrawn'));
    await rendered(() => choose('seg-engine', 'elk'));
    choose('seg-scale', 3);
    choose('seg-bg', 'transparent');
    choose('seg-charset', 'ascii');
    command('file.rename');
    $('doc-input').value = 'mine';
    press('Enter', $('doc-input'));
  }, async (check) => {
    await ready();
    await check('the draft and its name', () => equal([source(), $('doc-name').textContent, $('st-doc').textContent], [MINE, 'mine.mmd', 'Unsaved changes'], 'the document'));
    await check('it is drawn', () => { expectLive(); ok(drawn('My draft'), 'the drawing is of something else'); });
    await check('the settings', () => {

      equal([uiMode(), $('style-name').textContent, chosen('seg-look'), chosen('seg-engine'), chosen('seg-scale'), chosen('seg-bg'), chosen('seg-charset')],
        ['light', 'Forest', 'handDrawn', 'elk', '3', 'transparent', 'ascii'], 'the settings');
    });
    enter(MINE + '\n  B1 --> C1[Typed just before leaving]');
  }, async (check) => {
    await ready();
    await check('an edit made just before leaving', () => ok(source().endsWith('[Typed just before leaving]'), 'it was lost'));
  });

  const asksToStay = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
  function fillLocal() {
    for (let size = 1 << 20; size >= 1;) {
      try { localStorage.setItem(`fill${size}-${Math.random()}`, 'x'.repeat(size)); } catch (_) { size >>= 1; }
    }
  }
  const emptyLocal = () => { for (const key of Object.keys(localStorage)) if (key.startsWith('fill')) localStorage.removeItem(key); };
  // From now on the database takes no draft. Gives what ends that.
  function fillDatabase() {
    const { put } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.put = function (...args) { if (this.name === 'draft') throw new DOMException('No room', 'QuotaExceededError'); return put.apply(this, args); };
    return () => { IDBObjectStore.prototype.put = put; };
  }
  let emptyDatabase = null;
  async function fillStorage() {
    await ready();
    await type(SMALL);
    await until(() => $('st-save').textContent === 'Draft saved locally', 'the draft to be saved');
    fillLocal();
    emptyDatabase = fillDatabase();
  }
  const slowToOpen = (delay) => () => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...args) {
      if (window.isPrompt) return open.apply(this, args);
      const late = {};
      setTimeout(() => {
        const request = open.apply(this, args);
        for (const event of ['onupgradeneeded', 'onsuccess', 'onerror']) request[event] = () => { late.result = event === 'onerror' ? undefined : request.result; late.error = event === 'onerror' ? request.error : null; late[event](); };
      }, delay);
      return late;
    };
  };
  test('Draft: saved in both places', { saved: {}, before: slowToOpen(400) }, async (check) => {
    await ready();
    await until(() => $('st-save').textContent === 'Draft saved locally', 'the start');
    window.isPrompt = true;   // for the tests themselves
    const asSlow = async (act) => { window.isPrompt = false; try { return await act(); } finally { window.isPrompt = true; } };
    await check('it only counts as saved when both have it', async () => {
      for (let i = 0; i < 10; i++) {
        await asSlow(async () => {
          enter(flow(`Version ${i}.`));
          await until(() => $('st-save').textContent === 'Saving draft\u2026', 'the status');
          await until(() => $('st-save').textContent === 'Draft saved locally', 'the draft to be saved');
        });
        const last = await secondCopy();
        equal([saved().code, JSON.parse(last.text).code, last.at === saved().savedAt], [source(), source(), true], 'the two copies');
      }
    });
    await check('closing the page writes to both at once', async () => {
      await asSlow(() => { enter(flow('Closing')); window.dispatchEvent(new Event('pagehide')); });
      equal(saved().code, source(), 'the local storage');
      equal(JSON.parse((await secondCopy()).text).code, source(), 'the second copy');
    });
  });

  // What is written as the page closes may be missing afterwards, so here nothing is, nor is there a
  // delayed save: what is typed has to be kept without them.
  for (const [what, delay] of [['', 0], [', by a slow database', 60]]) {
    test(`Draft: kept at once${what}`, { saved: {}, before: () => { if (!step) slowToFinish(delay)(); } }, async (check) => {
      await ready();
      await until(() => $('st-save').textContent === 'Draft saved locally', 'the start');
      const later = window.setTimeout;
      window.setTimeout = (act, ms, ...args) => (ms === 250 ? 0 : later(act, ms, ...args));
      for (let i = 0; i < 12; i++) { enter(flow(`Typed ${i}`)); await wait(i % 3 * 10); }
      await check('without the delayed save', async () => {
        await until(() => { secondCopy().then((last) => { window.lastKept = last; }); return window.lastKept && JSON.parse(window.lastKept.text).code === flow('Typed 11'); }, 'the text in the database');
        ok(saved().code !== source(), 'the delayed save has run');
      });
      Storage.prototype.setItem = () => {};
      IDBObjectStore.prototype.put = function () { return this.get('nothing'); };
    }, async (check) => {
      await ready();
      await check('after a restart', () => equal(source(), flow('Typed 11'), 'the text'));
    });
  }

  // What the browser may do to the local storage between two visits. The draft is in IndexedDB as well.
  const keptDrafts = () => new Promise((resolve) => {
    const request = indexedDB.open('mermaidac-draft', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('draft');
    request.onsuccess = () => {
      const found = [];
      request.result.transaction('draft').objectStore('draft').openCursor().onsuccess = ({ target: { result: cursor } }) => {
        if (!cursor) { request.result.close(); resolve(found.sort((a, b) => a.at - b.at)); return; }
        const { key, value } = cursor;
        if (key === 'aside') found.push(...value.map((a) => ({ ...a, id: 'aside:' + a.at })));
        else if (key !== 'settings') found.push({ ...value, id: value.id || key });
        cursor.continue();
      };
    };
  });
  // The latest draft in the database, and those that nothing has begun from.
  const secondCopy = async () => (await keptDrafts()).pop();
  const putAside = async () => {
    const all = await keptDrafts();
    return all.filter((one) => !all.some((later) => later.id !== one.id && (later.from || []).some((from) => from.id === one.id && one.at <= from.at)))
      .slice(0, -1).map((one) => JSON.parse(one.text).code);
  };
  const untilAside = async (texts) => {
    const end = performance.now() + 5000;
    for (;;) {
      const found = await putAside();
      if (JSON.stringify(found) === JSON.stringify(texts)) return;
      if (performance.now() > end) equal(found, texts, 'what is put aside');
      await wait(30);
    }
  };
  // As versions up to 2.3 left it: without a number, and without saying which draft it is.
  const asEarlier = ({ savedAt, id, from, root, settingsAt, ...draft }) => ({ ...draft, code: OTHER, lastSavedContent: OTHER });
  const OTHER = flow('An earlier text');
  for (const [what, [change, expected]] of Object.entries({
    'is outdated': [(draft) => ({ ...draft, code: OTHER, lastSavedContent: OTHER, uiTheme: 'light', savedAt: draft.savedAt - 5000 }), 'mine'],
    'is empty': [() => null, 'mine'],
    'is damaged': [() => '{"code": "flowchart', 'mine'],
    'is from an earlier version': [(draft) => asEarlier(draft), 'other'],
    'is the newer one': [(draft) => ({ ...draft, code: OTHER, savedAt: draft.savedAt + 5000 }), 'other']
  })) {
    const mine = flow('My latest text') + '\n  B1 --> C1';
    test(`Draft: local storage that ${what}`, { saved: { uiTheme: 'dark' } }, async (check) => {
      await ready();
      await type(mine);
      await isDrafted();
      await until(() => { secondCopy().then((last) => { window.lastKept = last; }); return window.lastKept && JSON.parse(window.lastKept.text).code === mine; }, 'the second copy');
      const found = change(saved());
      if (found === null) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, typeof found === 'string' ? found : JSON.stringify(found));
      history.replaceState(null, '');         // as when it is opened anew
      Storage.prototype.setItem = () => {};   // the page saves as it closes
      IDBObjectStore.prototype.put = function () { return this.get('nothing'); };
    }, async (check) => {
      await ready();
      await check(`the ${expected === 'mine' ? 'second copy is used' : 'local storage is used'}`, async () => {
        equal(source(), expected === 'mine' ? mine : OTHER, 'the text');
        equal(uiMode(), 'dark', 'the mode');
        await until(() => saved() && saved().code === source(), 'the local storage to be put right');
      });
    }, async (check) => {
      await ready();
      await check('it stays that way after another restart', () => equal(source(), expected === 'mine' ? mine : OTHER, 'the text'));
    });
  }
  // A database that takes its time. Steps count from 0; the first one is never slow.
  const slowly = (...delays) => () => {
    const open = IDBFactory.prototype.open;
    const delay = delays[step - 1] || 0;
    if (delay) IDBFactory.prototype.open = function (...args) {
      if (args[0] !== 'mermaidac-draft') return open.apply(this, args);
      const late = {};
      setTimeout(() => {
        const request = open.apply(this, args);
        request.onupgradeneeded = () => { late.result = request.result; late.onupgradeneeded(); };
        request.onsuccess = () => { late.result = request.result; late.onsuccess(); };
        request.onerror = () => { late.error = request.error; late.onerror(); };
      }, delay);
      return late;
    };
  };
  const LATEST = flow('My latest text') + '\n  B1 --> C1';
  const FOREVER = 600000;
  const TYPED = OTHER + '\n  %% typed while it was looking';
  // Leaves the latest draft in the database, and what `change` makes of it in the local storage.
  const leave = (change) => async () => {
    await ready();
    await type(LATEST);
    await isDrafted();
    await until(() => { secondCopy().then((last) => { window.lastKept = last; }); return window.lastKept && JSON.parse(window.lastKept.text).code === LATEST; }, 'the second copy');
    const found = change(saved());
    if (found) localStorage.setItem(STORAGE_KEY, JSON.stringify(found)); else localStorage.removeItem(STORAGE_KEY);
    history.replaceState(null, '');   // as when it is opened anew
    Storage.prototype.setItem = () => {};
    IDBObjectStore.prototype.put = function () { return this.get('nothing'); };
  };
  const outdated = (draft) => ({ ...draft, code: OTHER, lastSavedContent: OTHER, savedAt: draft.savedAt - 5000 });
  const inBoth = (text) => until(() => { secondCopy().then((last) => { window.lastKept = last; }); return window.lastKept && JSON.parse(window.lastKept.text).code === text && saved().code === text; }, 'the draft to be in both places');
  const asideText = () => ($('aside-notice').hidden ? null : $('aside-notice-text').textContent);
  // Notes all that the page shows while it starts. A busy computer may be past it before a test can look.
  const watched = (act) => () => {
    act();
    window.wasShown = [];
    new MutationObserver(() => {
      if (!$('code') || !$('st-save')) return;
      const now = JSON.stringify([source(), $('st-save').textContent]);
      if (!window.wasShown.includes(now)) window.wasShown.push(now);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  };
  const restarted = (text, what = 'the text') => async (check) => {
    await ready();
    await check('after a restart', async () => { equal([source(), asideText()], [text, null], `${what}, and another draft`); await inBoth(text); });
  };

  for (const delay of [25, 1150, 3000]) {
    test(`Recovery: a database that takes ${delay} ms`, { saved: {}, before: watched(slowly(delay)) }, leave(outdated), async (check) => {
      await ready();
      await check('the latest draft comes back', async () => {
        await until(() => source() === LATEST, 'the latest draft');
        // With 1150 ms, the other text only shows for a moment.
        if (delay > 2000) ok(window.wasShown.includes(JSON.stringify([OTHER, 'Looking for your latest draft\u2026'])), `it does not start with the other text and say that it is looking, but shows ${window.wasShown.join(', then ')}`);
        await until(() => isSettled() && drawn('My latest text'), 'its drawing');
        expectLive();
        await inBoth(LATEST);
        equal([asideText(), $('st-save').textContent], [null, 'Draft saved locally'], 'another draft, and the status');
      });
    }, restarted(LATEST));
  }
  for (const delay of [1150, 3000]) {
    test(`Recovery: a database that takes ${delay} ms, and an empty local storage`, { saved: {}, before: watched(slowly(delay)) }, leave(() => null), async (check) => {
      await ready();
      await check('the latest draft comes back', async () => {
        await until(() => source() === LATEST, 'the latest draft');
        if (delay > 2000) ok(window.wasShown.some((shown) => /Edit me/.test(shown)), `it does not start with the example, but shows ${window.wasShown.join(', then ')}`);
        await inBoth(LATEST);
      });
    }, restarted(LATEST));
  }
  // What goes wrong once must not cost a draft either.
  const inStep = (n, act) => () => { if (step === n) act(); };
  for (const [what, breakIt] of Object.entries({
    'can not be opened': () => { IDBFactory.prototype.open = () => { throw new DOMException('Not now', 'UnknownError'); }; },
    'has no room': () => {
      fillDatabase();
      slowly(5000)();
    }
  })) {
    test(`Recovery: a database that ${what}`, { saved: {}, before: inStep(1, breakIt) }, leave(outdated), async (check) => {
      await ready();
      await check('the edits are kept', async () => {
        await type(TYPED);
        await until(() => saved().code === TYPED, 'the edit to be saved');
        if (/no room/.test(what)) await until(asideText, 'the other draft');   // it can be read
        await until(() => $('st-save').textContent === ONE_COPY, 'the status');
        equal([source(), saved().code, !!asideText()], [TYPED, TYPED, /no room/.test(what)], 'the texts, and another draft');
      });
    }, async (check) => {
      await ready();
      await check('and the latest draft as well, when it works again', async () => {
        equal(source(), TYPED, 'the text');
        await until(asideText, 'the other draft');
        $('aside-open').click();
        await until(() => source() === LATEST, 'the latest draft');
      });
    });
  }
  test('Recovery: closed before the database has answered', { saved: {}, before: slowly(FOREVER) }, leave(outdated), async (check) => {
    await ready();
    await check('nothing is written over it', async () => {
      await wait(600);
      equal([source(), saved().code, saved().savedAt < Date.now() - 4000], [OTHER, OTHER, true], 'the texts, and the number being the old one');
      $('btn-theme').click();   // a setting is no reason either
      await wait(600);
    });
  }, restarted(LATEST));

  test('Recovery: what was typed meanwhile is kept as well', { saved: {}, before: slowly(5000) }, leave(outdated), async (check) => {
    await ready();
    await check('both drafts are kept', async () => {
      await type(TYPED);
      await until(() => saved().code === TYPED, 'the edit to be saved');
      ok(saved().from.length, 'the edit does not say what it began from');
      await until(asideText, 'the other draft');
      equal(source(), TYPED, 'the text');
      ok(/^\u201cdiagram\.mmd\u201d, 3 lines, from /.test(asideText()), `it says ${asideText()}`);
      await inBoth(TYPED);
    });
    await check('they can change places, as often as you like', async () => {
      for (const text of [LATEST, TYPED, LATEST]) {
        $('aside-open').click();
        await until(() => source() === text, 'the other draft');
        await until(isSettled, 'its drawing');
        await inBoth(text);
        ok(asideText(), 'the first one is gone');
      }
      expectLive();
    });
  }, async (check) => {
    await ready();
    await check('also after a restart', async () => {
      equal([source(), !!asideText()], [LATEST, true], 'the text, and another draft');
      $('aside-open').click();
      await until(() => source() === TYPED, 'the other draft');
      await inBoth(TYPED);
    });
    await check('until one is discarded', async () => {
      $('aside-discard').click();
      await until(() => isOpen('modal-confirm'), 'the question');
      $('confirm-cancel').click();
      await wait(50);
      ok(asideText(), 'it is gone after Cancel');
      $('aside-discard').click();
      await until(() => isOpen('modal-confirm'), 'the question');
      $('confirm-ok').click();
      await until(() => !asideText(), 'it to be gone');
      equal(source(), TYPED, 'the text');
    });
  }, restarted(TYPED));
  test('Recovery: typed, and closed before the database has answered', { saved: {}, before: slowly(FOREVER, FOREVER) }, leave(outdated), async (check) => {
    await ready();
    await type(TYPED);
    await until(() => saved().code === TYPED, 'the edit to be saved');
  }, async (check) => {
    await ready();
    await check('the edit is there, while the database still does not answer', async () => {
      equal(source(), TYPED, 'the text');
      await type(TYPED + ' again');
      await until(() => saved().code === TYPED + ' again', 'the edit to be saved');
    });
  }, async (check) => {
    await ready();
    await check('and both are, once it does', async () => {
      equal(source(), TYPED + ' again', 'the text');
      await until(asideText, 'the other draft');
      $('aside-open').click();
      await until(() => source() === LATEST, 'the latest draft');
    });
  });
  test('Recovery: a new diagram meanwhile', { saved: {}, before: slowly(5000) }, leave(outdated), async (check) => {
    await ready();
    await check('the latest draft is put aside', async () => {
      await rendered(() => command('file.new'));
      const fresh = source();
      await until(asideText, 'the other draft');
      equal(source(), fresh, 'the new diagram');
      $('aside-open').click();
      await until(() => source() === LATEST, 'the latest draft');
    });
  });
  test('Recovery: the same text in both', { saved: {}, before: slowly(5000) }, leave(outdated), async (check) => {
    await ready();
    await check('it is not offered twice', async () => {
      await type(LATEST);
      await inBoth(LATEST);
      equal(asideText(), null, 'another draft');
    });
  });
  test('Recovery: a draft from an earlier version', { saved: {}, before: slowly(25) }, leave(asEarlier), async (check) => {
    await ready();
    await check('nobody knows which is newer, so both are kept', async () => {
      equal(source(), OTHER, 'the text');
      await until(asideText, 'the other draft');
      $('aside-open').click();
      await until(() => source() === LATEST, 'the other one');
    });
  });

  // Changing places: OTHER is open, LATEST is put aside.
  const slowToFinish = (delay) => () => Object.defineProperty(IDBTransaction.prototype, 'oncomplete', {
    configurable: true,
    set(act) { this.addEventListener('complete', () => setTimeout(act, delay)); }
  });
  const bothKept = leave(asEarlier);
  // What is open, and in both copies; and what is put aside.
  const standing = async (open, ...others) => {
    await until(() => source() === open, 'the text that should be open');
    await until(() => $('st-save').textContent === 'Draft saved locally', 'the draft to be saved');
    await inBoth(open);
    await untilAside(others);
    equal(source(), open, 'the text that is open');
  };
  const withBoth = async () => { await ready(); await until(asideText, 'the other draft'); await standing(OTHER, LATEST); };
  const typeIn = (text, at = source().length) => { $('code').focus(); $('code').setSelectionRange(at, at); document.execCommand('insertText', false, text); };

  for (const delay of [60, 180]) {
    test(`Switching: edits right after it, ${delay} ms`, { saved: {}, before: inStep(1, slowToFinish(delay)) }, bothKept, async (check) => {
      await withBoth();
      let open = OTHER, other = LATEST;
      for (const [what, act] of Object.entries({
        typed: () => typeIn('\n  B1 --> Typed'),
        pasted: () => paste('```mermaid\nflowchart LR\n  Pasted --> B1\n```'),
        undone: () => document.execCommand('undo'),
        redone: () => document.execCommand('redo'),
        deleted: () => { $('code').focus(); $('code').setSelectionRange(0, 9); document.execCommand('delete'); },
        replaced: () => enter('flowchart TB\n  All --> New')
      })) {
        await check(what, async () => {
          // Something to undo, which must not reach over to the other draft.
          if (/done/.test(what)) { typeIn('\n  %% a step'); if (what === 'redone') document.execCommand('undo'); open = source(); }
          $('aside-open').click();
          equal(source(), other, 'the text right after the click');
          await wait(30);
          act();
          if (/done/.test(what)) equal(source(), other, 'the text after that');
          [open, other] = [source(), open];
          await standing(open, other);
        });
      }
    });
  }
  test('Switching: typing on and on', { saved: {}, before: inStep(1, slowToFinish(180)) }, bothKept, async (check) => {
    await withBoth();
    await check('every letter is in the draft that was open', async () => {
      for (const letter of '\n  %% before') { typeIn(letter); await wait(45); }
      $('aside-open').click();
      for (const letter of '\n  %% after') { typeIn(letter); await wait(45); }
      await standing(LATEST + '\n  %% after', OTHER + '\n  %% before');
    });
    await check('settings stay as they are', async () => {
      const was = document.documentElement.getAttribute('data-ui-theme');
      $('btn-theme').click();
      $('aside-open').click();
      await until(() => source().startsWith(OTHER), 'the other draft');
      ok(document.documentElement.getAttribute('data-ui-theme') !== was, 'the light or dark interface went back');
    });
  });
  test('Switching: again and again', { saved: {}, before: inStep(1, slowToFinish(180)) }, bothKept, async (check) => {
    await withBoth();
    let open = OTHER, other = LATEST;
    await check('a double click is one switch', async () => {
      for (const detail of [1, 2]) $('aside-open').dispatchEvent(new MouseEvent('click', { detail, bubbles: true }));
      [open, other] = [other, open];
      await standing(open, other);
    });
    await check('with an edit in each, and without waiting for the draft to be saved', async () => {
      for (let i = 0; i < 6; i++) {
        $('aside-open').click();
        [open, other] = [other, open];
        equal(source(), open, `the text in round ${i}`);
        await wait(30);
        typeIn(`\n  B1 --> Round${i}`);
        open = source();
      }
      await standing(open, other);
    });
    await check('discarding is not mixed up with it', async () => {
      $('aside-discard').click();
      await until(() => isOpen('modal-confirm'), 'the question');
      $('confirm-ok').click();
      $('aside-open').click();
      await until(() => !asideText(), 'it to be gone');
      await standing(open);
    });
  }, async (check) => {
    await ready();
    await check('what was discarded stays gone', () => equal(asideText(), null, 'another draft'));
  });
  test('Switching: when a place is full', { saved: {} }, bothKept, async (check) => {
    await withBoth();
    const mine = OTHER + '\n  B1 --> Edited';
    await check('the database: the local storage keeps the one that goes', async () => {
      const empty = fillDatabase();
      enter(mine);
      $('aside-open').click();
      await until(() => source() === LATEST, 'the other draft');
      await wait(400);
      empty();
      ok(Object.keys(localStorage).some((key) => key.startsWith(STORAGE_KEY + ':') && JSON.parse(localStorage.getItem(key)).code === mine), 'it is not in the local storage');
    });
    await check('both: it does not open, and nothing is lost', async () => {
      const latest = source() + '\n  C1 --> D1';
      await type(latest);
      await standing(latest, mine);
      fillLocal();
      const empty = fillDatabase();
      const longer = latest + '\n  %% ' + 'x'.repeat(3000);
      enter(longer);
      $('aside-open').click();
      await wait(300);
      typeIn('\n  %% meanwhile');
      await until(() => toasts().some((t) => t.includes('can\u2019t be opened now')), 'the message');
      equal(source(), longer + '\n  %% meanwhile', 'the text');
      empty();
      emptyLocal();
      $('aside-open').click();
      await standing(mine, longer + '\n  %% meanwhile');
    });
  });
  // Closed at any moment of it: both texts are there at the next start, and neither of them twice.
  for (const after of [0, 60, 200, 450]) {
    test(`Switching: closed after ${after} ms`, { saved: {}, before: inStep(1, slowToFinish(180)) }, bothKept, async (check) => {
      await withBoth();
      typeIn('\n  B1 --> Edited');
      $('aside-open').click();
      await wait(after);
    }, async (check) => {
      await ready();
      await check('both are kept', async () => {
        const mine = OTHER + '\n  B1 --> Edited';
        await until(() => source() === mine || source() === LATEST, 'one of them');
        await standing(...(source() === LATEST ? [LATEST, mine] : [mine, LATEST]));
      });
    });
  }
  test('Switching: what else takes a moment', { saved: {}, before: inStep(1, () => { noPickers(); slowToFinish(0)(); }) }, bothKept, async (check) => {
    await withBoth();
    await check('typed while a file is being read: it asks before replacing that', async () => {
      const { text } = Blob.prototype;
      let go; const held = new Promise((resolve) => { go = resolve; });
      Blob.prototype.text = async function () { await held; return text.call(this); };
      WAYS['a dropped file']();
      await wait(30);
      typeIn('\n  B1 --> Edited');
      go();
      await until(() => isOpen('modal-confirm'), 'the question');
      equal(source(), OTHER + '\n  B1 --> Edited', 'the text');
      $('confirm-cancel').click();
      await wait(50);
      Blob.prototype.text = text;
      await standing(OTHER + '\n  B1 --> Edited', LATEST);
    });
    await check('a save that ends after the switch counts for the draft it was of', async () => {
      let go; const held = new Promise((resolve) => { go = resolve; });
      window.showDirectoryPicker = folderFor({ close: () => held });
      $('btn-save').click();
      await putsCopy('mine.mmd');
      await wait(50);
      $('aside-open').click();
      await until(() => source() === LATEST, 'the other draft');
      go();
      await wait(100);
      ok(!/mine\.mmd/.test($('doc-btn').textContent), 'the other draft has got its name');
      equal(saved().fromFile, false, 'the other draft being linked to its file');
    });
  });

  // The two places don't depend on each other: whichever still takes the draft, gets it.
  const ONE_COPY = 'Draft saved, one copy only';
  const state = (what) => until(() => $('st-save').textContent === what, `the status "${what}", not "${$('st-save').textContent}"`);
  const inDatabase = (text) => until(() => { secondCopy().then((last) => { window.lastKept = last; }); return window.lastKept && JSON.parse(window.lastKept.text).code === text; }, 'the draft in the database', 5000);
  const roomy = (label) => flow(label) + `\n  %% ${'x'.repeat(3000)}`;
  const neverCloses = () => { Storage.prototype.setItem = () => {}; IDBObjectStore.prototype.put = function () { return this.get('nothing'); }; };   // as when the browser is ended

  test('Storage: the local storage is full', { saved: {} }, async (check) => {
    await ready();
    await type(SMALL);
    await isDrafted();
    fillLocal();
    await check('every edit still goes to the database', async () => {
      for (const label of ['one', 'two', 'three']) {
        await type(roomy(label));
        await inDatabase(roomy(label));
        await state(ONE_COPY);
        equal([saved().code, isOpen('draft-notice'), asksToStay()], [SMALL, false, false], 'the local storage, the warning, and the question on closing');
      }
    });
    await check('at once, without the delayed save', async () => {
      const later = window.setTimeout;
      window.setTimeout = (act, ms, ...args) => (ms === 250 ? 0 : later(act, ms, ...args));
      enter(roomy('four'));
      await inDatabase(roomy('four'));
      window.setTimeout = later;
    });
    neverCloses();
  }, async (check) => {
    await ready();
    await check('it is there after a restart', async () => equal(source(), roomy('four'), 'the text'));
    await check('and the two are the same again when there is room', async () => {
      await state(ONE_COPY);
      emptyLocal();
      window.dispatchEvent(new Event('focus'));
      await state('Draft saved locally');
      await inBoth(roomy('four'));
    });
  });
  const blockLocal = () => Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('Access is denied', 'SecurityError'); } });
  test('Storage: the local storage is blocked', { before: blockLocal }, async (check) => {
    await ready();
    press('Escape');
    await check('the database does it alone', async () => {
      await type(roomy('Alone'));
      await inDatabase(roomy('Alone'));
      await state(ONE_COPY);
      ok(!isOpen('draft-notice') && !isOpen('start-warn') && !asksToStay(), 'there is a warning');
    });
    neverCloses();
  }, async (check) => {
    await ready();
    await check('also after a restart', async () => {
      equal(source(), roomy('Alone'), 'the text');
      await state(ONE_COPY);
    });
  });
  test('Storage: the database is full', { saved: {} }, async (check) => {
    await ready();
    const empty = fillDatabase();
    await check('the local storage does it alone', async () => {
      await type(roomy('Local'));
      await state(ONE_COPY);
      equal([saved().code, isOpen('draft-notice'), asksToStay()], [roomy('Local'), false, false], 'the local storage, the warning, and the question on closing');
    });
    await check('it is tried again with each edit', async () => {
      empty();
      await type(roomy('Both'));
      await state('Draft saved locally');
      await inBoth(roomy('Both'));
    });
  }, async (check) => {
    await ready();
    await check('after a restart', () => equal(source(), roomy('Both'), 'the text'));
  });
  test('Storage: both are full, and then one is not', { saved: {} }, async (check) => {
    await fillStorage();
    await check('it warns while neither takes it', async () => {
      await type(roomy('Nowhere'));
      await state('Draft could not be saved');
      equal([isOpen('draft-notice'), asksToStay()], [true, true], 'the warning, and the question on closing');
      enter(roomy('Nowhere either'));
      ok(isOpen('draft-notice'), 'the warning goes away with an edit');
      await until(isSettled, 'the drawing');
    });
    await check('when the database takes it again, the warning ends', async () => {
      emptyDatabase();
      await type(roomy('There'));
      await state(ONE_COPY);
      equal([isOpen('draft-notice'), asksToStay()], [false, false], 'the warning, and the question on closing');
      await inDatabase(roomy('There'));
    });
    await check('when it fails once more, closing asks again', async () => {
      const empty = fillDatabase();
      enter(roomy('Not there'));
      ok(asksToStay(), 'the page can be closed without a question');
      await state('Draft could not be saved');
      empty();
      $('draft-retry').click();
      await state(ONE_COPY);
      await inDatabase(roomy('Not there'));
    });
    neverCloses();
  }, async (check) => {
    await ready();
    await check('after a restart', () => equal(source(), roomy('Not there'), 'the text'));
  });
  test('Storage: the browser closes the database', { saved: {}, before: () => {
    const { transaction } = IDBDatabase.prototype;
    IDBDatabase.prototype.transaction = function (...args) { if (this.name === 'mermaidac-draft') window.usedDb = this; return transaction.apply(this, args); };
  } }, async (check) => {
    await ready();
    await type(flow('Before'));
    await isDrafted();
    await check('it is opened again', async () => {
      window.usedDb.close();
      fillLocal();
      await type(roomy('After'));
      await inDatabase(roomy('After'));
      await state(ONE_COPY);
    });
  });
  test('Storage: two drafts change places while the local storage is full', { saved: {} }, bothKept, async (check) => {
    await withBoth();
    fillLocal();
    await check('both are kept', async () => {
      const mine = roomy('Mine');
      await type(mine);
      await inDatabase(mine);
      $('aside-open').click();
      await until(() => source() === LATEST, 'the other draft');
      await inDatabase(LATEST);
      await untilAside([mine]);
    });
    neverCloses();
  }, async (check) => {
    await ready();
    await check('also after a restart', async () => { equal(source(), LATEST, 'the text'); await untilAside([roomy('Mine')]); });
  });
  // Nothing may be written over a copy that could not be read. But it must not stay like that.
  test('Storage: the database can not be read at the start', { saved: {}, before: inStep(1, () => {
    const { open } = IDBFactory.prototype;
    IDBFactory.prototype.open = function (...args) { if (args[0] === 'mermaidac-draft' && !window.canOpen) throw new DOMException('Not now', 'UnknownError'); return open.apply(this, args); };
  }) }, leave(outdated), async (check) => {
    await ready();
    await check('the local storage does it alone', async () => {
      await type(TYPED);
      await until(() => saved().code === TYPED, 'the edit to be saved');
      ok(!asideText(), 'there is another draft already');
    });
    await check('once it can be read, an edit brings the copies together, and no draft is lost', async () => {
      window.canOpen = true;
      await type(TYPED + '\n  %% more');
      await until(asideText, 'the other draft');
      await state('Draft saved locally');
      await inBoth(TYPED + '\n  %% more');
      await untilAside([LATEST]);
    });
  });

  test('Draft: no database', { saved: { code: SMALL }, before: () => Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Access is denied', 'SecurityError'); } }) }, async (check) => {
    await ready();
    await check('the local storage does it alone', async () => {
      equal(source(), SMALL, 'the text');
      await type(flow('Alone'));
      await until(() => $('st-save').textContent === ONE_COPY && saved().code === source(), 'the draft to be saved');
    });
  }, async (check) => {
    await ready();
    await check('also after a restart', () => equal(source(), flow('Alone'), 'the text'));
  });
  test('Draft: a database that never answers', { saved: { code: SMALL, savedAt: 1 }, before: () => { indexedDB.constructor.prototype.open = () => ({}); } }, async (check) => {
    await ready();
    await check('the editor starts all the same', () => equal(source(), SMALL, 'the text'));
  });

  // A diagram that is long enough for a worker. Each restart finds out whether the draft was kept.
  const LONG = (n) => flow(`Restart ${n}`) + `\n  %% ${'x'.repeat(3000)}`;
  test('Draft: kept while a worker draws', { saved: {}, before: () => watchWorkers() }, ...Array.from({ length: 10 }, (_, n) => async (check) => {
    await ready();
    // When the database is slow, the latest draft follows a moment later, and the status says so.
    if (n) {
      await check(`restart ${n}`, async () => {
        const first = [source() === LONG(n - 1), $('st-save').textContent];
        if (first[0]) return;
        equal(first[1], 'Looking for your latest draft\u2026', 'the status while an earlier text is shown');
        await until(() => source() === LONG(n - 1), 'the latest draft');
      });
    }
    await type(LONG(n));
    await until(() => $('st-save').textContent === 'Draft saved locally' && saved().code === source(), 'the draft to be saved');
    if (n !== 9) return;
    await check('no worker outlives the page', async () => {
      equal([workers.sent > 0, workers.ended], [true, 0], 'a worker having drawn, and the number that ended');
      window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
      equal(workers.ended, 1, 'the number of workers that ended');
    });
    await check('when the page stays after all, it goes on', async () => {
      const sent = workers.sent;
      await type(LONG('after all'));
      expectLive();
      ok(drawn('Restart after all') && workers.sent > sent, 'no worker drew it');
    });
    await check('also when it was in the middle of a drawing', async () => {
      enter(ELK + net(110));
      const sent = workers.sent;
      await until(() => workers.sent > sent, 'the drawing to begin');
      window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
      await until(() => isSettled() && drawn('n109'), 'the drawing', 60000);
      expectLive();
    });
  }));

  test('Draft: storage is full', {}, async (check) => {
    await fillStorage();
    const longer = SMALL + '\n  B1 --> C1[More text than there is room for]';
    await check('a warning that stays', async () => {
      await type(longer);
      await until(() => isOpen('draft-notice'), 'the warning');
      equal([$('draft-notice-title').textContent, $('st-save').textContent], ['Draft could not be saved', 'Draft could not be saved'], 'the messages');
      equal(saved().code, SMALL, 'the draft saved before');
      ok(asksToStay(), 'the page can be closed without a question');
      $('draft-retry').click();
      await until(() => toasts().includes('The draft still can\u2019t be saved'), 'the answer');
      ok(isOpen('draft-notice'), 'the warning went away');
    });
    const written = [];
    let write = async (t) => { written.push(t); };
    const picker = async () => ({ name: 'copies', removeEntry: async () => {}, getFileHandle: async (name, options) => {
      if (!options) throw new DOMException('There is none', 'NotFoundError');
      return { name, getFile: async () => new File([], name), createWritable: async () => ({ mode: 'exclusive', write: (t) => write(t), close: async () => {}, abort: async () => {} }) };
    } });
    await check('a copy that is cancelled leaves the warning', async () => {
      let asked = 0;
      window.showDirectoryPicker = async () => { asked++; throw new DOMException('Cancelled', 'AbortError'); };
      outbox.length = 0;
      $('draft-copy').click();
      await putsCopy('mine.mmd');
      await until(() => isOpen('modal-copy'), 'the name to be asked for again');
      equal([$('copy-name').value, $('copy-note').textContent], ['mine.mmd', 'No folder was chosen. The browser doesn\u2019t open Desktop, Documents or Downloads themselves, only folders in them. You can also download the file.'], 'the name and the note, after no folder was picked');
      press('Escape');
      await wait(50);
      equal([asked, outbox.length, isOpen('modal-copy'), isOpen('draft-notice'), $('draft-notice-title').textContent, asksToStay()], [1, 0, false, true, 'Draft could not be saved', true], 'the warning');
    });
    await check('a copy that is written ends it', async () => {
      window.showDirectoryPicker = picker;
      $('draft-copy').click();
      await putsCopy();
      await until(() => !isOpen('draft-notice'), 'the warning to go');
      equal([written, asksToStay(), $('doc-name').textContent, $('st-doc').textContent], [[longer], false, 'diagram.mmd', 'Unsaved changes'], 'the document');
      await type(longer + '\n  C1 --> D1');
      await until(() => isOpen('draft-notice'), 'the warning after another edit');
    });
    await check('a copy that can not be written says so, and can be a download to check', async () => {
      write = async () => { throw new DOMException('The disk is full', 'QuotaExceededError'); };
      $('draft-copy').click();
      await putsCopy();
      await until(() => isOpen('copy-note'), 'the reason');
      equal($('copy-note').textContent, 'Your text couldn\u2019t be written to \u201cdiagram-copy.mmd\u201d in \u201ccopies\u201d. \u201cdiagram-copy.mmd\u201d may still be there, empty. Choose a folder to try again under another name, or download it instead.', 'the reason');
      equal((await output(() => $('copy-download').click(), 'the download')).text, source(), 'the download');
      equal([isOpen('draft-notice'), $('draft-notice-title').textContent, asksToStay()], [true, 'Check your download', true], 'the warning');
    });
    await check('it recovers when there is room', async () => {
      emptyLocal();
      emptyDatabase();
      window.dispatchEvent(new Event('focus'));
      equal(isOpen('draft-notice'), false, 'the warning being there');
      await until(() => $('st-save').textContent === 'Draft saved locally', 'the draft to be saved');
      equal([isOpen('draft-notice'), $('st-save').textContent, saved().code === source()], [false, 'Draft saved locally', true], 'the draft');
    });
  });

  test('Draft: a download may not arrive', { before: () => { window.showSaveFilePicker = window.showDirectoryPicker = undefined; } }, async (check) => {
    await fillStorage();
    const warning = () => isOpen('draft-notice') && $('draft-notice-title').textContent;
    const buttons = () => ['draft-retry', 'draft-got', 'draft-copy'].filter(isOpen).map((id) => $(id).textContent);
    // Longer than the example, whose text the stored draft also has until something else is saved.
    const long = (n) => SMALL + `\n  B1 --> C1[Number ${n}]\n  %% ${'x'.repeat(3000)}`;
    const CHECK = 'Check your download';
    const FULL = 'Draft could not be saved';
    await check('the warning stays after Save a copy', async () => {
      await type(long(1));
      await until(() => warning() === FULL, 'the warning');
      const file = await output(() => $('draft-copy').click(), 'the copy');
      equal([file.name, file.text], ['diagram-copy.mmd', long(1)], 'the copy');
      equal([warning(), asksToStay(), buttons()], [CHECK, true, ['It\u2019s there', 'Download again']], 'the warning');
      ok($('draft-notice-text').textContent.includes('\u201cdiagram-copy.mmd\u201d'), 'it does not name the file');
      ok(!toasts().some((t) => /Downloaded|Saved/.test(t)), 'a message says that it is saved');
    });
    await check('it can be downloaded again', async () => {
      equal((await output(() => $('draft-copy').click(), 'the copy')).text, long(1), 'the copy');
      equal(warning(), CHECK, 'the warning');
    });
    await check('it ends when the user has the file', () => {
      $('draft-got').click();
      equal([warning(), asksToStay()], [false, false], 'the warning');
    });
    await check('an edit brings back the first warning', async () => {
      await type(long(2));
      await until(() => warning() === FULL, 'the warning');
      equal([asksToStay(), buttons()], [true, ['Try again', 'Save a copy']], 'the warning');
    });
    await check('Save is no safer than Save a copy', async () => {
      equal((await output(() => $('btn-save').click(), 'the file')).text, long(2), 'the file');
      await until(() => warning() === CHECK, 'the warning');
      equal([$('st-doc').textContent, asksToStay()], ['Sent to downloads', true], 'the document');
    });
    await check('another document asks before it replaces it', async () => {
      command('file.new');
      await until(() => isOpen('modal-confirm'), 'the question');
      $('confirm-cancel').click();
      await wait(50);
      equal(source(), long(2), 'the source after Cancel');
      $('draft-got').click();
      equal([warning(), asksToStay(), $('st-doc').textContent], [false, false, 'Saved to file'], 'the document');
    });
    await check('a copy of a document that is in its file raises no doubt', async () => {
      await rendered(() => giveFile('plan.mmd', long(3)));
      $('cmd-btn').click();
      $('cmd-input').value = 'Save a copy';
      $('cmd-input').dispatchEvent(new Event('input', { bubbles: true }));
      equal((await output(() => document.querySelector('#cmd-list .cmd').click(), 'the copy')).text, long(3), 'the copy');
      await wait(400);
      equal([warning(), asksToStay(), $('st-doc').textContent], [false, false, 'Saved to file'], 'the document');
    });
  });

  // Every way to replace the document, after a download that nothing is known about.
  const WAYS = {
    'New diagram': () => command('file.new'),
    'Open': () => command('file.open'),
    'a dropped file': () => {
      const data = new DataTransfer();
      data.items.add(new File([flow('Dropped')], 'dropped.mmd'));
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
    },
    'a template': () => { $('btn-templates').click(); document.querySelector('#tpl-grid [data-tpl="pie"]').click(); $('tpl-new').click(); }
  };
  const noPickers = () => { window.showSaveFilePicker = window.showOpenFilePicker = window.showDirectoryPicker = undefined; };
  const asked = () => until(() => isOpen('modal-confirm'), 'the question');
  const closeAll = async () => { for (let i = 0; i < 3 && document.querySelector('.modal:not([hidden])'); i++) { press('Escape'); await wait(20); } };
  // With a label long enough not to fit into a storage that is full.
  const work = (label) => flow(label) + `\n  %% ${'x'.repeat(3000)}`;

  for (const storage of ['working', 'failing']) {
    test(`Replacing: an unconfirmed download, storage ${storage}`, { before: noPickers }, async (check) => {
      if (storage === 'failing') await fillStorage(); else { await ready(); await closeAll(); }
      const expectStorage = async () => {
        const label = storage === 'failing' ? 'Draft could not be saved' : 'Draft saved locally';
        await until(() => $('st-save').textContent === label, `the status "${label}"`);
      };
      for (const [way, act] of Object.entries(WAYS)) {
        await check(`${way} asks first`, async () => {
          const mine = work(`Only copy, ${way}`);
          await type(mine);
          equal((await output(() => $('btn-save').click(), 'the download')).text, mine, 'the download');
          await expectStorage();
          equal($('st-doc').textContent, 'Sent to downloads', 'the status');
          act();
          await asked();
          ok(/Is \u201cdiagram\.mmd\u201d in your downloads\?/.test($('confirm-title').textContent), `it asks "${$('confirm-title').textContent}"`);
          equal(document.activeElement.id, 'confirm-cancel', 'the button that Enter presses');
          $('confirm-cancel').click();
          await wait(50);
          equal([source() === mine, $('doc-name').textContent], [true, 'diagram.mmd'], 'the document after Cancel');
          await closeAll();
          act();
          await asked();   // an answer that was not given is asked for again
          press('Escape');
          await wait(50);
          equal(source() === mine, true, 'the document being there after Escape');
          await closeAll();
        });
      }
      await check('a copy of edited work asks as well', async () => {
        const mine = work('Copied, not saved');
        await type(mine);
        clearToasts();
        $('cmd-btn').click();
        $('cmd-input').value = 'Save a copy';
        $('cmd-input').dispatchEvent(new Event('input', { bubbles: true }));
        await output(() => document.querySelector('#cmd-list .cmd').click(), 'the copy');
        command('file.new');
        await asked();
        $('confirm-cancel').click();
        await wait(50);
        equal(source() === mine, true, 'the document being there');
      });
      await check('it goes on when the file has arrived', async () => {
        await type(work('Arrived'));
        await output(() => $('btn-save').click(), 'the download');
        command('file.new');
        await asked();
        await rendered(() => $('confirm-ok').click());
        equal([source(), $('doc-name').textContent], ['', 'diagram.mmd'], 'the new diagram');
        command('file.new');
        await wait(50);
        equal(isOpen('modal-confirm'), false, 'the question about a document that is untouched');
      });
      await check('edits made after the download ask as edits', async () => {
        await type(work('First'));
        await output(() => $('btn-save').click(), 'the download');
        await type(work('Second'));
        command('file.new');
        await asked();
        equal($('confirm-title').textContent, 'Discard unsaved changes?', 'the question');
        $('confirm-cancel').click();
      });
    });
  }

  test('Replacing: an unconfirmed download, after a restart', { saved: {}, before: noPickers }, async (check) => {
    await ready();
    await type(work('Before the restart'));
    await output(() => $('btn-save').click(), 'the download');
    await until(() => $('st-save').textContent === 'Draft saved locally' && saved().code === source(), 'the draft to be saved');
  }, async (check) => {
    await ready();
    await check('it still asks, under the name of the download', async () => {
      equal([source() === work('Before the restart'), $('st-doc').textContent], [true, 'Sent to downloads'], 'the document');
      command('file.new');
      await asked();
      ok(/\u201cdiagram\.mmd\u201d/.test($('confirm-title').textContent), `it asks "${$('confirm-title').textContent}"`);
      $('confirm-cancel').click();
      await wait(50);
      equal(source() === work('Before the restart'), true, 'the document being there');
    });
  }, async (check) => {
    await ready();
    await check('a second restart changes nothing, and the answer is kept', async () => {
      $('btn-templates').click();
      document.querySelector('#tpl-grid [data-tpl="pie"]').click();
      $('tpl-new').click();
      await asked();
      await rendered(() => $('confirm-ok').click());
      equal($('doc-name').textContent, 'pie.mmd', 'the document');
      await until(() => $('st-save').textContent === 'Draft saved locally', 'the draft to be saved');
    });
  }, async (check) => {
    await ready();
    await check('the next document is not in doubt', async () => {
      command('file.new');
      await wait(50);
      equal([isOpen('modal-confirm'), $('doc-name').textContent], [false, 'diagram.mmd'], 'the question, and the document');
    });
  });

  // The doubt belongs to the download, not to the text that happens to be in the editor.
  const asksAboutDownload = async () => {
    equal($('st-doc').textContent, 'Sent to downloads', 'the status');
    command('file.new');
    await asked();
    ok(/^Is \u201cdiagram\.mmd\u201d in your downloads\?/.test($('confirm-title').textContent), `it asks "${$('confirm-title').textContent}"`);
    $('confirm-cancel').click();
    await wait(50);
  };
  test('Replacing: an unconfirmed download, edited, and edited back', { saved: {}, before: noPickers }, async (check) => {
    await ready();
    const mine = work('Only copy');
    await type(mine);
    await output(() => $('btn-save').click(), 'the download');
    await check('in one sitting', async () => {
      await type(mine + ' ');
      await isDrafted();
      await type(mine);
      await asksAboutDownload();
    });
    await check('with a copy of the edited text in between', async () => {
      await type(mine + '\n  B1 --> C1');
      $('cmd-btn').click();
      $('cmd-input').value = 'Save a copy';
      $('cmd-input').dispatchEvent(new Event('input', { bubbles: true }));
      await output(() => document.querySelector('#cmd-list .cmd').click(), 'the copy');
      await type(mine);
      await asksAboutDownload();
      equal(source() === mine, true, 'the document being there');
    });
    await type(mine + ' ');
    await isDrafted();
  }, async (check) => {
    await ready();
    const mine = work('Only copy');
    await check('with a restart in between', async () => {
      equal(source() === mine + ' ', true, 'the draft being there');
      await type(mine);
      await asksAboutDownload();
      equal(source() === mine, true, 'the document being there');
    });
    await type(mine + ' ');
    await isDrafted();
  }, async (check) => {
    await ready();
    const mine = work('Only copy');
    await check('reverting leads back to the doubt', async () => {
      command('file.revert');
      await asked();
      await rendered(() => $('confirm-ok').click());
      equal(source() === mine, true, 'the text');
      await asksAboutDownload();
    });
  });
  test('Replacing: a download that was seen, edited and edited back', { before: noPickers }, async (check) => {
    await fillStorage();
    await check('it stays certain', async () => {
      const mine = work('Seen');
      await type(mine);
      await output(() => $('btn-save').click(), 'the download');
      await until(() => isOpen('draft-got'), 'the question');
      $('draft-got').click();
      await type(mine + ' ');
      await type(mine);
      equal($('st-doc').textContent, 'Saved to file', 'the status');
      await rendered(() => command('file.new'));
      equal(isOpen('modal-confirm'), false, 'the question');
    });
  });
  const OLD = 'flowchart LR\n  A1[From version 2.3] --> B1';
  test('Replacing: a download from version 2.3', { saved: { code: OLD, lastSavedContent: OLD, fileName: 'diagram.mmd', savedToDisk: true, fromFile: false, fileId: '' }, before: noPickers }, async (check) => {
    await ready();
    await check('nobody knows whether it arrived', async () => {
      await asksAboutDownload();
      equal(source(), OLD, 'the document');
    });
  });
  test('Replacing: a file from version 2.3', { saved: { code: OLD, lastSavedContent: OLD, fileName: 'plan.mmd', savedToDisk: true, fromFile: true, fileId: '' }, before: noPickers }, async (check) => {
    await ready();
    await check('it was opened from disk, so there is no doubt', async () => {
      await rendered(() => command('file.new'));
      equal(isOpen('modal-confirm'), false, 'the question');
    });
  });

  test('Replacing: a file that is certain', { saved: {}, before: () => {
    window.showDirectoryPicker = folderFor();
  } }, async (check) => {
    await ready();
    await check('no question after the file was written', async () => {
      await type(work('Written'));
      $('btn-save').click();
      await putsCopy('sure.mmd');
      await until(() => $('st-doc').textContent === 'Saved to file', 'the file');
      await rendered(() => command('file.new'));
      equal([isOpen('modal-confirm'), $('doc-name').textContent], [false, 'diagram.mmd'], 'the question, and the document');
    });
  });

  test('Draft: storage is blocked', {
    before: () => { for (const what of ['localStorage', 'indexedDB']) Object.defineProperty(window, what, { get() { throw new DOMException('Access is denied', 'SecurityError'); } }); }
  }, async (check) => {
    await ready();
    await check('it says so at once, and still draws', () => {
      ok(isOpen('modal-start') && isOpen('start-warn'), 'the start screen does not say so');
      press('Escape');
      ok(isOpen('draft-notice'), 'there is no warning');
      equal($('st-save').textContent, 'Local storage unavailable \u2014 Save a copy', 'the status bar');
      expectLive();
    });
  });

  test('Draft: damaged or empty', { saved: '{"code": "flowchart' }, async (check) => {
    await ready();
    await check('it starts with the example', () => { expectLive(); ok(drawn('Edge API Gateway'), 'the example is not there'); });
  });

  test('Draft: settings from version 2.0', { saved: { code: SMALL, uiTheme: 'light', mermaidTheme: 'neo-dark' } }, async (check) => {
    await ready();
    await check('its theme is kept for the mode it suits, and its pair for the other', async () => {
      equal([source(), uiMode(), $('style-name').textContent], [SMALL, 'light', 'Neo'], 'what was carried over');
      await rendered(() => $('btn-theme').click());
      equal($('style-name').textContent, 'Neo Dark', 'the dark theme');
      expectLive();
    });
  });

  test('Draft: settings from version 1', {
    saved: { code: SMALL, mermaidVersion: '12', mermaidTheme: 'forest', look: 'neo', layoutEngine: 'dagre', layoutEngineV13: 'elk' }
  }, async (check) => {
    await ready();
    await check('what no longer exists becomes the default', () => {
      equal([chosen('seg-look'), chosen('seg-engine')], ['classic', 'layered'], 'the look and layout');
      equal(source(), SMALL, 'the draft');
      expectLive();
    });
  });

  test('Draft: the start screen', { saved: { code: SMALL, fileName: 'plan.mmd', showStart: true } }, async (check) => {
    await ready();
    await check('it offers the draft', () => {
      ok(isOpen('modal-start'), 'it is not open');
      equal($('start-continue').textContent, 'Continue with \u201cplan.mmd\u201d', 'the offer');
      document.querySelector('[data-start="continue"]').click();
      equal([isOpen('modal-start'), source()], [false, SMALL], 'the draft');
    });
    await check('a new diagram asks before it replaces edits', async () => {
      await type(flow('Edited'));
      command('file.new');
      await until(() => isOpen('modal-confirm'), 'the question');
      $('confirm-cancel').click();
      await wait(50);
      equal(source(), flow('Edited'), 'the source after Cancel');
      command('file.new');
      await until(() => isOpen('modal-confirm'), 'the question');
      await rendered(() => $('confirm-ok').click());
      equal([$('doc-name').textContent, source()], ['diagram.mmd', ''], 'the new name and the text');
    });
  });

  // The example that a new diagram could begin with: shown in the editor and offered on the canvas, or neither.
  const suggested = () => { equal(isOpen('ed-ghost'), isOpen('empty-example'), 'the example being in one place and not the other'); return isOpen('ed-ghost'); };
  const pressTab = () => $('code').dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
  test('Draft: a new diagram', { saved: { code: SMALL, fileName: 'plan.mmd', showStart: true } }, async (check) => {
    await ready();
    const example = $('ghost-code').textContent;
    const begins = async () => { await rendered(() => command('file.new')); equal([isOpen('modal-confirm'), source(), suggested()], [false, '', true], 'the question, the text and the example'); };
    await check('is empty, and an example is only suggested', async () => {
      equal(suggested(), false, 'an example beside a diagram');
      await rendered(() => document.querySelector('[data-start="new"]').click());
      equal([source(), $('st-chars').textContent, liveState(), isOpen('canvas-empty'), drawing()], ['', '0 chars', 'idle', true, null], 'the text, its length and the canvas');
      equal([suggested(), $('code').placeholder, $('doc-state').hidden, document.activeElement === $('code')], [true, '', true, true], 'the example, the usual hint, the mark for unsaved edits and the cursor');
      equal($($('code').getAttribute('aria-describedby')).textContent.replace(/\s+/g, ' ').trim(), 'Tab Use this example or just start typing', 'what a screen reader says about it');
    });
    await check('the example is in no draft, file or copy', async () => {
      await isDrafted();
      equal([saved().code, JSON.stringify(saved()).includes('Process step')], ['', false], 'the draft');
      const asked = [];
      window.showDirectoryPicker = window.showSaveFilePicker = window.showOpenFilePicker = async () => { asked.push('a dialog'); throw new DOMException('', 'AbortError'); };
      for (const [does, what] of [[save, 'save'], [() => command('file.saveAs'), 'save'], [() => $('btn-copy-source').click(), 'copy']]) {
        clearToasts();
        does();
        await until(() => toasts().length, `the message when asked to ${what}`);
        equal([toasts(), isOpen('modal-copy'), asked], [[`Nothing to ${what} yet: the diagram is empty`], false, []], `the message when asked to ${what}, and other questions`);
      }
      clearToasts();
    });
    await check('Tab takes it, and undo gives it back', async () => {
      await rendered(pressTab);
      expectLive();
      equal([source(), suggested(), $('code').selectionStart, $('doc-state').hidden], [example, false, example.length, true], 'the text, the example, the cursor and the mark for unsaved edits');
      ok(drawn('Process step'), 'it is not drawn');
      await rendered(() => document.execCommand('undo'));
      equal([source(), suggested()], ['', true], 'the text and the example after undo');
    });
    await check('so do the buttons, and nobody is asked about an example as it was given', async () => {
      for (const id of ['ghost-use', 'empty-example']) {
        await rendered(() => $(id).click());
        equal([source(), suggested()], [example, false], `the text and the example after ${id}`);
        await begins();
      }
    });
    await check('changed, it is a text like any other', async () => {
      await rendered(pressTab);
      await type(example + '\n    D --> E');
      equal($('doc-state').hidden, false, 'the mark for unsaved edits');
      command('file.new');
      await until(() => isOpen('modal-confirm'), 'the question');
      await rendered(() => $('confirm-ok').click());
      equal([source(), suggested()], ['', true], 'the text and the example');
    });
    await check('typing takes it away for good, and Tab indents again', async () => {
      await type('pie');
      equal([suggested(), $('code').getAttribute('aria-describedby')], [false, null], 'the example, and what is said about it');
      await type('');
      equal([suggested(), $('code').placeholder.startsWith('Type Mermaid')], [false, true], 'the example after all is deleted, and the usual hint');
      await rendered(pressTab);
      equal(source(), '    ', 'the text after Tab');
    });
    await check('from the canvas alone, the editor comes back to write in', async () => {
      await type(SMALL);
      choose('seg-layout', 'preview');
      command('file.new');
      await until(() => isOpen('modal-confirm'), 'the question');
      await rendered(() => $('confirm-ok').click());
      equal([chosen('seg-layout'), suggested(), document.activeElement === $('code')], ['split', true, true], 'the layout, the example and the cursor');
    });
    await check('an empty file isn\u2019t a new diagram', async () => {
      await rendered(() => giveFile('empty.mmd', ''));
      equal([$('doc-name').textContent, source(), suggested()], ['empty.mmd', '', false], 'the name, the text and the example');
    });
  });
  test('Draft: a new diagram, after a restart', { saved: { showStart: true } },
    async () => { await ready(); await rendered(() => document.querySelector('[data-start="new"]').click()); await isDrafted(); },
    async (check) => {
      await ready();
      await check('it is still empty, with the example', () => {
        equal([source(), suggested(), $('start-continue-sub').textContent], ['', true, 'It is still empty'], 'the text, the example and the start screen');
      });
      document.querySelector('[data-start="continue"]').click();
      await rendered(pressTab);
      await isDrafted();
    },
    async (check) => {
      await ready();
      await check('an example that was taken is still nobody\u2019s work', async () => {
        equal([source(), suggested(), $('doc-state').hidden], [$('ghost-code').textContent, false, true], 'the text, the example and the mark for unsaved edits');
      });
    });

  /* ============================================================
     FILES AND MARKDOWN
     ============================================================ */
  const FENCE = '```';
  const fenced = (text, language = 'mermaid') => `${FENCE}${language}\n${text}\n${FENCE}`;
  const SERVICES = '# Order service\n\n' + fenced('flowchart LR\n  Cart --> Pay') + '\n\n' + fenced('# not a heading', 'bash') + '\n\n'
    + fenced('sequenceDiagram\n  Anna->>Ben: hi') + '\n\n## States\n\n' + fenced('stateDiagram-v2\n  [*] --> Open\n  Open --> Closed') + '\n';
  const blocks = () => [...$('blocks-list').children];

  test('Markdown: pasting', {}, async (check) => {
    await ready();
    const example = 'flowchart TB\n    Client --> API\n    API --> Database';
    const cases = {
      'a block': fenced(example),
      'a block inside a longer fence': '````\n' + fenced(example) + '\n````',
      'Windows line ends': fenced(example).replace(/\n/g, '\r\n') + '\r\n',
      'tildes': fenced(example).replaceAll(FENCE, '~~~'),
      'text around it': '# Design\n\nSome text.\n\n' + fenced(example) + '\n\nMore text.',
      'a block in a list': '1. Step\n\n   ' + fenced(example).replace(/\n/g, '\n   '),
      'braces': fenced(example, '{mermaid}'),
      'another language first': fenced('let a;', 'js') + '\n' + fenced(example)
    };
    for (const [name, text] of Object.entries(cases)) {
      await check(name, () => {
        enter('');
        ok(paste(text), 'it was pasted as it is');
        equal(source(), example, 'the source');
      });
    }
    await check('the pasted diagram is drawn', async () => {
      await type(SMALL);
      await rendered(() => paste(fenced(example)));
      expectLive();
      ok(drawn('Database'), 'the drawing is of something else');
    });
    for (const [name, text] of Object.entries({
      'plain Mermaid': example, 'an open block': FENCE + 'mermaid\n' + example, 'another language': fenced('let a;', 'js'), 'an empty block': fenced('')
    })) {
      await check(`${name} is left to the browser`, () => { enter('kept'); ok(!paste(text), 'it was changed'); equal(source(), 'kept', 'the source'); });
    }
    await check('at the cursor, and undone', () => {
      enter(SMALL + '\n');
      paste(fenced('  B1 --> C1'), source().length);
      equal(source(), SMALL + '\n  B1 --> C1', 'the source');
      document.execCommand('undo');
      equal(source(), SMALL + '\n', 'the source after undo');
    });
  });

  test('Markdown: several blocks', {}, async (check) => {
    await ready();
    const opened = () => until(() => isOpen('modal-blocks'), 'the dialog');
    await type(SMALL);
    await check('the dialog lists them', async () => {
      paste(SERVICES);
      await opened();
      equal(blocks().map((b) => b.querySelector('b').textContent + ' / ' + b.querySelector('small').textContent.split(' \u00b7 ')[0]),
        ['Order service / Flowchart', 'Order service / Sequence', 'States / State'], 'the list');
      press('Escape');
      await wait(50);
      equal([isOpen('modal-blocks'), source()], [false, SMALL], 'the document after Escape');
    });
    await check('the chosen one is pasted', async () => {
      paste(SERVICES);
      await opened();
      await rendered(() => blocks()[2].click());
      expectLive();
      equal($('type-chip').textContent, 'State', 'the diagram type');
    });
  });

  test('Files: opening and saving', {}, async (check) => {
    await ready();
    await check('a Mermaid file', async () => {
      await rendered(() => giveFile('plan.mmd', flow('From a file').replace(/\n/g, '\r\n')));
      equal([source(), $('doc-name').textContent, $('st-doc').textContent], [flow('From a file'), 'plan.mmd', 'Saved to file'], 'the document');
      expectLive();
    });
    await check('a Markdown file with one block', async () => {
      await rendered(() => giveFile('notes.md', '# Notes\n\n' + fenced(SMALL)));
      equal([source(), $('doc-name').textContent], [SMALL, 'notes.mmd'], 'the document');
    });
    await check('a Markdown file with several', async () => {
      giveFile('services.md', SERVICES);
      await until(() => isOpen('modal-blocks'), 'the dialog');
      await rendered(() => blocks()[1].click());
      equal([source(), $('doc-name').textContent], ['sequenceDiagram\n  Anna->>Ben: hi', 'services.mmd'], 'the document');
    });
    for (const [what, name, content] of [['Markdown without a diagram', 'none.md', '# Nothing'], ['a binary file', 'image.mmd', 'a\u0000b'], ['a file over 2 MB', 'large.mmd', 'x'.repeat(2 * 1024 * 1024 + 1)]]) {
      await check(`${what} is refused`, async () => {
        const before = source();
        clearToasts();
        giveFile(name, content);
        await until(() => document.querySelector('#toasts .toast.error'), 'a message');
        equal(source() === before, true, 'the document being as it was');
      });
    }
    await check('saving makes a new file, and then writes back to it', async () => {
      let asked = 0;
      window.showSaveFilePicker = async () => { throw new Error('The save dialog empties what is picked in it'); };
      window.showDirectoryPicker = async () => { asked++; disk.permission = 'granted'; return new DiskFolder(); };
      await type(flow('One'));
      save();
      equal([await putsCopy('kept.mmd'), $('copy-title').textContent], ['services.mmd', 'Save the diagram'], 'the name offered, and the question');
      await until(() => disk.read('kept.mmd') === flow('One') && $('st-doc').textContent === 'Saved to file', 'the first save');
      await type(flow('Two'));
      save();
      await until(() => disk.read('kept.mmd') === flow('Two') && $('st-doc').textContent === 'Saved to file', 'the second save');
      equal([asked, isOpen('modal-copy'), $('doc-name').textContent], [1, false, 'kept.mmd'], 'the folders asked for, a question and the name');
    });
  });

  /* ---------- The link to a file, across restarts ---------- */
  // A stand-in for files on disk: they outlast a reload, and each visit starts without permission
  // to write. The links go through the browser's own IndexedDB, which can't store this class, so
  // its name is stored instead and turned back into a file on the way out.
  const disk = {
    read: (name) => sessionStorage.getItem('disk:' + name),
    write: (name, text) => sessionStorage.setItem('disk:' + name, text),
    remove: (name) => sessionStorage.removeItem('disk:' + name),
    // An empty file, unless there is one: that one stays as it is. On a disk this is one step, so it has to be here.
    create: async (name) => { if (disk.read(name) === null) disk.write(name, ''); },
    permission: 'prompt',
    isAlone: true,         // the browser lets one page write at a time, as Edge and Chrome do. With `takes`, it really does
    answer: 'granted',     // to the browser's question
    asked: 0,
    picked: 0,
    unreadable: 0,    // reads that fail before one works
    writes: 0,
    hold: null,
    held: 0,
    takes: null,      // when only one can write to a file at a time: resolves to what ends that
    pause: async () => {},    // called before a file answers: with 'query', 'request' or 'file'
    fetch: async (name) => disk.read(name)     // as a file is read
  };
  class DiskFile {
    constructor(name, folder = '') { this.name = name; this.kind = 'file'; this.path = folder ? `${folder}/${name}` : name; }
    async isSameEntry(other) { return other instanceof DiskFile && other.path === this.path; }
    async queryPermission() { await disk.pause('query', this.path); return disk.permission; }
    async requestPermission() { disk.asked++; await disk.pause('request', this.path); if (disk.answer === 'granted') disk.permission = 'granted'; return disk.answer; }
    async getFile() {
      await disk.pause('file', this.path);
      if (disk.read(this.path) === null && typeof await disk.fetch(this.path) !== 'string') throw new DOMException('It is gone', 'NotFoundError');
      if (disk.unreadable > 0) { disk.unreadable--; throw new DOMException('It is held', 'NotReadableError'); }
      return new File([await disk.fetch(this.path)], this.name);
    }
    async createWritable({ mode = 'siloed' } = {}) {
      if (disk.permission !== 'granted') throw new DOMException('Not allowed', 'NotAllowedError');
      const free = disk.takes ? await disk.takes(this.path) : () => {};
      let text = '';
      // With `disk.hold`, the next write to begin ends only once that promise is settled, or fails with it.
      const hold = disk.hold;
      disk.hold = null;
      return {
        ...(disk.takes || disk.isAlone ? { mode } : {}),
        write: async (t) => { text = typeof t === 'string' ? t : new TextDecoder('utf-8', { ignoreBOM: true }).decode(t); },
        close: async () => { if (hold) { disk.held++; await hold; } await disk.write(this.path, text); disk.writes++; free(); },
        abort: async () => free()
      };
    }
  }
  // A folder for new files, as the browser gives it: looking into it changes nothing. A file that is made in
  // it is empty, and one that is there already stays as it is.
  class DiskFolder {
    constructor(name = 'diagrams', path = '') { this.name = name; this.kind = 'directory'; this.path = path; }
    async getFileHandle(name, { create = false } = {}) {
      if (/^con\b/i.test(name)) throw new TypeError('Name is not allowed.');
      const file = new DiskFile(name, this.path);
      if (disk.read(file.path) === null) {
        if (!create) throw new DOMException('There is none', 'NotFoundError');
        await disk.create(file.path);
      }
      return file;
    }
    async removeEntry(name) { disk.remove(new DiskFile(name, this.path).path); }
  }
  // A folder where each new file takes what is written, and keeps nothing. It can say what `close` does.
  const folderFor = ({ close = async () => {} } = {}) => async () => ({ name: 'anywhere', removeEntry: async () => {}, getFileHandle: async (name, options) => {
    if (!options) throw new DOMException('There is none', 'NotFoundError');
    return { name, kind: 'file', getFile: async () => new File([], name), createWritable: async () => ({ mode: 'exclusive', write: async () => {}, close, abort: async () => {} }) };
  } });
  // Answers the question about a new file: its name, unless the one offered is right, and then the folder.
  // Resolves to the name that was offered.
  const putsCopy = async (name = '') => {
    await until(() => isOpen('modal-copy'), 'the question about the new file');
    const offered = $('copy-name').value;
    if (name) $('copy-name').value = name;
    $('copy-folder').click();
    return offered;
  };
  // Picking a file in the save dialog: the browser empties it, before the page hears of it. So nothing may open it.
  const pickedFile = async (...at) => {
    const file = new DiskFile(...at);
    await disk.write(file.path, '');
    return file;
  };
  function useDisk() {
    if (!('mode' in FileSystemWritableFileStream.prototype)) Object.defineProperty(FileSystemWritableFileStream.prototype, 'mode', { configurable: true, get: () => 'exclusive' });   // Firefox has none
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (record, ...rest) {
      return put.call(this, record.handle instanceof DiskFile ? { ...record, handle: record.handle.name } : record, ...rest);
    };
    const result = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'result');
    Object.defineProperty(IDBRequest.prototype, 'result', { configurable: true, get() {
      const value = result.get.call(this);
      return value && typeof value.handle === 'string' ? { ...value, handle: new DiskFile(value.handle) } : value;
    } });
    window.showSaveFilePicker = async () => { disk.picked++; disk.permission = 'granted'; return await pickedFile('plan.mmd'); };
    // Picking a folder gives permission for what is in it, as in a browser.
    window.showDirectoryPicker = async () => { disk.permission = 'granted'; return new DiskFolder(); };
    window.showOpenFilePicker = window.showOpenFilePicker || (async () => { throw new DOMException('Cancelled', 'AbortError'); });   // Firefox has none
  }
  const save = () => $('btn-save').click();
  const inFile = (text) => until(() => disk.read('plan.mmd') === text && $('st-doc').textContent === 'Saved to file', 'the file to be saved');
  const linkNotice = () => (isOpen('link-notice') ? $('link-notice-title').textContent : null);
  const linkChecked = () => until(() => $('st-doc').dataset.tip.includes('Save writes to the file'), 'the link to be found');
  const saveFirst = async () => {
    await ready();
    await type(flow('One'));
    save();
    await putsCopy('plan.mmd');
    await inFile(flow('One'));
    await type(flow('Two'));
  };
  // The start screen shows in these, as it does for most people.
  const onDisk = { saved: { showStart: true }, before: useDisk };
  const begin = async () => { await ready(); if (isOpen('modal-start')) press('Escape'); };

  // Opened beside what is there: nothing is asked, nothing is lost, and the way back leads to the same place.
  test('Questions: open one as new, and go back', onDisk, async (check) => {
    await begin();
    const MINE = flow('Mine') + '\n' + Array.from({ length: 60 }, (_, i) => `  M${i}[Row ${i}] --> M${i + 1}`).join('\n');
    const asks = () => !$('modal-confirm').hidden;
    await check('from edits that are in no file: no question, and a way back to the selection', async () => {
      await type(MINE);
      const at = MINE.indexOf('Row 40');
      $('code').focus();
      $('code').setSelectionRange(at, at + 6);
      $('ed-scroll').scrollTop = 500;
      const top = $('ed-scroll').scrollTop;
      opensQuestion();
      equal($('tpl-note').textContent, '\u201cdiagram.mmd\u201d stays as it is, and you can go back to it.', 'what it says before');
      await showsAs('state');
      clearToasts();
      await rendered(() => $('tpl-new').click());
      const { text } = QuestionLibrary.buildView(QUESTION, QUESTION.views[1]);
      equal([asks(), $('doc-name').textContent, source().split('\n').filter((l) => !l.startsWith('  %%')).join('\n') === text, toasts()], [false, 'order-fails-state.mmd', true, ['Opened as a new diagram. \u201cdiagram.mmd\u201d is kept.']], 'a question, the name, the text and the message');
      ok(source().includes(`%% One view of this question: ${QUESTION.title}`) && source().includes('%% It leaves out: Who does it. That Payment and Stock take part can\u2019t be seen.'), source().slice(0, 300));
      await until(() => isOpen('aside-notice'), 'the notice');
      equal([$('aside-title').textContent, $('aside-notice-text').textContent, $('aside-open').textContent], ['\u201cdiagram.mmd\u201d is kept', 'It is as you left it, with 62 lines.', 'Go back to it'], 'the notice');
      await isDrafted();
      await wait(600);   // whatever looks at the drafts again
      equal(isOpen('aside-notice'), true, 'the notice after a while');
      await rendered(() => $('aside-open').click());
      equal([source() === MINE, source().slice($('code').selectionStart, $('code').selectionEnd), $('code').selectionStart, $('ed-scroll').scrollTop, document.activeElement.id, $('doc-name').textContent], [true, 'Row 40', at, top, 'code', 'diagram.mmd'], 'the text, what is selected and where, how far it is scrolled, the focus and the name');
    });
    await check('the one that was opened is kept as well', async () => {
      await until(() => isOpen('aside-notice'), 'the notice');
      ok($('aside-notice-text').textContent.includes('order-fails-state.mmd') && $('aside-open').textContent === 'Open it', $('aside-notice').textContent);
    });
    await check('from a file: it is still linked after the way back', async () => {
      $('aside-discard').click();
      $('confirm-ok').click();
      await until(() => !isOpen('aside-notice'), 'the notice to go');
      save();
      await putsCopy('plan.mmd');
      await inFile(MINE);
      $('code').setSelectionRange(3, 9);
      opensQuestion();
      await showsAs('flowchart');
      await rendered(() => $('tpl-new').click());
      equal([$('doc-name').textContent, isOpen('st-doc')], ['order-fails-flowchart.mmd', false], 'the new one, which is in no file');
      await until(() => isOpen('aside-notice'), 'the notice');
      await rendered(() => $('aside-open').click());
      equal([source() === MINE, $('code').selectionStart, $('code').selectionEnd, $('doc-name').textContent, $('st-doc').textContent], [true, 3, 9, 'plan.mmd', 'Saved to file'], 'the text, the selection, the name and the status');
      await type(MINE + '\n  M0 --> End');
      await linkChecked();   // which is said beside edits that aren't saved
      save();
      await inFile(MINE + '\n  M0 --> End');
      equal(isOpen('modal-copy'), false, 'a question about a new file');
    });
    await check('from an empty text, there is nothing to keep', async () => {
      await rendered(() => command('file.new'));
      await type('');
      opensQuestion();
      equal($('tpl-note').textContent, '', 'what it says before');
      clearToasts();
      await rendered(() => $('tpl-new').click());
      equal(toasts(), ['Opened as a new diagram'], 'the message');
    });
  });

  // A draft that was recovered and not changed since is kept as another draft by Reload, and stays kept.
  test('Files: a recovered draft and Reload', onDisk, async (check) => {
    await begin();
    await check('a first save links the file', saveFirst);
    await until(() => $('st-save').textContent === 'Draft saved locally', 'the draft');
  }, async (check) => {
    await begin();
    await linkChecked();
    await check('Reload after a change elsewhere keeps the recovered draft', async () => {
      equal([source(), $('st-doc').textContent], [flow('Two'), 'Unsaved changes'], 'the recovered draft');
      disk.write('plan.mmd', flow('Changed elsewhere'));
      save();
      await until(conflict, 'the question');
      await rendered(() => $('conflict-reload').click());
      equal(source(), flow('Changed elsewhere'), 'the text after reloading');
      await until(async () => (await putAside()).includes(flow('Two')), 'the recovered draft, kept as another');
      await until(() => $('st-save').textContent === 'Draft saved locally', 'the draft of the reloaded file');
      await wait(800);   // for what the page clears away once it has a draft of its own
      ok((await putAside()).includes(flow('Two')), 'the recovered draft is cleared away');
    });
  }, async (check) => {
    await begin();
    await check('and it is still there after another restart', async () => {
      equal(source(), flow('Changed elsewhere'), 'the text');
      await until(asideText, 'the other draft');
      await untilAside([flow('Two')]);
      $('aside-open').click();
      await until(() => source() === flow('Two'), 'the recovered draft');
    });
  });
  test('Files: the link outlasts a restart', onDisk, async (check) => {
    await begin();
    await check('a first save links the file', saveFirst);
  }, async (check) => {
    await ready();
    await check('the start screen says so', async () => {
      await until(() => /Save still goes to the file/.test($('start-continue-sub').textContent), 'the message');
      press('Escape');
      equal([linkNotice(), source(), $('st-doc').textContent], [null, flow('Two'), 'Unsaved changes'], 'the recovered draft');
      equal(disk.asked, 0, 'the questions asked before saving');
    });
    await check('Save asks for permission, not for a place', async () => {
      save();
      await inFile(flow('Two'));
      equal([disk.asked, disk.picked, isOpen('modal-confirm')], [1, 0, false], 'the questions asked');
      await type(flow('Three'));
      save();
      await inFile(flow('Three'));
      equal(disk.asked, 1, 'the questions asked after another save');
    });
    await type(flow('Mine'));
    disk.write('plan.mmd', flow('Changed elsewhere'));
  }, async (check) => {
    await begin();
    await linkChecked();
    await check('a file changed in the meantime is not overwritten without asking', async () => {
      save();
      await until(() => isOpen('modal-conflict'), 'the question');
      $('conflict-cancel').click();
      await wait(50);
      equal([disk.read('plan.mmd'), source()], [flow('Changed elsewhere'), flow('Mine')], 'the file and the draft after Cancel');
      save();
      await until(() => isOpen('modal-conflict'), 'the question again');
      $('conflict-replace').click();
      await inFile(flow('Mine'));
    });
    await check('and neither is a later save', async () => {
      disk.write('plan.mmd', flow('Changed again'));
      await type(flow('Mine again'));
      save();
      await until(() => isOpen('modal-conflict'), 'the question');
      $('conflict-cancel').click();
      await wait(50);
      equal(disk.read('plan.mmd'), flow('Changed again'), 'the file after Cancel');
      save();
      await until(() => isOpen('modal-conflict'), 'the question again');
      $('conflict-replace').click();
      await inFile(flow('Mine again'));
    });
  }, async (check) => {
    await begin();
    await check('a saved file is still shown as saved', () => equal([$('st-doc').textContent, linkNotice()], ['Saved to file', null], 'the status'));
  });

  // Something else changes the file: another editor or tab, or Git. Every save looks first.
  const conflict = () => (isOpen('modal-conflict') ? $('conflict-title').textContent : null);
  const elsewhere = (text) => disk.write('plan.mmd', text);
  const openPlan = async (text) => {
    disk.write('plan.mmd', text);
    disk.permission = 'granted';   // a browser asks at the first write; this one has asked
    window.showOpenFilePicker = async () => [new DiskFile('plan.mmd')];
    await rendered(() => command('file.open'));
    equal([source(), $('doc-name').textContent], [text, 'plan.mmd'], 'the file that was opened');
  };
  const BASE = flow('Base') + '\n  B1 --> C1[Same]';
  const keptWhile = async (work) => {
    const { setItem } = Storage.prototype;
    const { put } = IDBObjectStore.prototype;
    const complete = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete');
    const barrier = { armed: null, met: 0 };
    Storage.prototype.setItem = function (key, value) { if (this === localStorage) throw new DOMException('No room', 'QuotaExceededError'); return setItem.call(this, key, value); };
    // When armed, the next draft that the database takes reports back 180 ms late, and `armed` runs before.
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this, args);
      const meanwhile = this.name === 'draft' && barrier.armed;
      if (meanwhile) {
        barrier.armed = null;
        const transaction = this.transaction;
        Object.defineProperty(transaction, 'oncomplete', { configurable: true, set(done) {
          complete.set.call(transaction, (...e) => { barrier.met++; Promise.resolve(meanwhile()).then(() => setTimeout(() => done.apply(transaction, e), 180)); });
        } });
      }
      return request;
    };
    try { await work(barrier); } finally {
      Storage.prototype.setItem = setItem;
      IDBObjectStore.prototype.put = put;
    }
  };
  test('Files: changed on disk', onDisk, async (check) => {
    await begin();
    await openPlan(BASE);
    await check('a file that nothing else changed is saved without a question', async () => {
      await type(BASE + '\n  C1 --> D1');
      save();
      await inFile(BASE + '\n  C1 --> D1');
      equal(conflict(), null, 'the question');
    });
    await check('a file that was changed elsewhere is not overwritten without asking', async () => {
      elsewhere(BASE + '\n  C1 --> E1[Theirs]');
      await type(BASE + '\n  C1 --> D1\n  D1 --> F1[Mine]');
      save();
      await until(conflict, 'the question');
      equal(conflict(), '\u201cplan.mmd\u201d has changed on disk', 'the question');
      equal(['conflict-cancel', 'conflict-review', 'conflict-copy', 'conflict-reload', 'conflict-replace'].map((id) => $(id).textContent), ['Cancel', 'Review changes', 'Save a copy', 'Reload', 'Replace'], 'the choices');
      equal(document.activeElement.id, 'conflict-cancel', 'what has the focus');
      $('conflict-cancel').click();
      await wait(50);
      equal([disk.read('plan.mmd'), $('st-doc').textContent], [BASE + '\n  C1 --> E1[Theirs]', 'Unsaved changes'], 'the file, and the status');
    });
    await check('Review changes shows what changed on each side', async () => {
      save();
      await until(conflict, 'the question');
      $('conflict-review').click();
      const shown = $('conflict-diff').innerText;
      ok(isOpen('conflict-diff') && $('conflict-review').getAttribute('aria-expanded') === 'true', 'the changes are not shown');
      const [disk_, here] = shown.split('Changed here');
      ok(/Changed on disk/.test(disk_) && /\+ +C1 --> E1\[Theirs\]/.test(disk_) && /- +C1 --> D1/.test(disk_.replace(/\u2212/g, '-')), `on disk it shows ${disk_}`);
      ok(/\+ +D1 --> F1\[Mine\]/.test(here) && !/Theirs/.test(here), `here it shows ${here}`);
      $('conflict-review').click();
      equal(isOpen('conflict-diff'), false, 'the changes after a second click');
      press('Escape');
      await wait(50);
      equal([conflict(), disk.read('plan.mmd')], [null, BASE + '\n  C1 --> E1[Theirs]'], 'the question and the file after Escape');
    });
    await check('Save a copy writes elsewhere, and the file stays as it is', async () => {
      save();
      await until(conflict, 'the question');
      $('conflict-copy').click();
      equal(await putsCopy('copy.mmd'), 'plan-copy.mmd', 'the name offered');
      await until(() => disk.read('copy.mmd') === source(), 'the copy');
      equal([disk.read('plan.mmd'), $('doc-name').textContent], [BASE + '\n  C1 --> E1[Theirs]', 'plan.mmd'], 'the file, and the name');
      save();
      await until(conflict, 'the question after that');
      $('conflict-cancel').click();
    });
    await check('Reload opens the file as it is, and keeps the text as another draft', async () => {
      const mine = source();
      save();
      await until(conflict, 'the question');
      await rendered(() => $('conflict-reload').click());
      equal([source(), $('doc-name').textContent, $('st-doc').textContent], [BASE + '\n  C1 --> E1[Theirs]', 'plan.mmd', 'Saved to file'], 'the text, name and status');
      await until(asideText, 'the other draft');
      await untilAside([mine]);
      save();
      await wait(300);
      equal(conflict(), null, 'a question after reloading');
      $('aside-open').click();
      await until(() => source() === mine, 'the text that was kept');
    });
    await check('Replace writes the text, and the next save asks nothing', async () => {
      await type(BASE + '\n  C1 --> G1[Replaced]');
      elsewhere(BASE + '\n  C1 --> H1[Theirs again]');
      save();
      await until(conflict, 'the question');
      $('conflict-replace').click();
      await inFile(BASE + '\n  C1 --> G1[Replaced]');
      await type(BASE + '\n  C1 --> G1[Replaced]\n  G1 --> J1');
      save();
      await inFile(BASE + '\n  C1 --> G1[Replaced]\n  G1 --> J1');
    });
    // The file can change once more while the question is open: then nothing is done, and it is asked again.
    const AGAIN = '\u201cplan.mmd\u201d has changed on disk again';
    await check('Replace, after another change meanwhile, asks again', async () => {
      const mine = BASE + '\n  C1 --> M1[Mine]';
      await type(mine);
      elsewhere(BASE + '\n  C1 --> T1[First]');
      save();
      await until(conflict, 'the question');
      elsewhere(BASE + '\n  C1 --> T2[Second]');
      $('conflict-replace').click();
      await until(() => conflict() === AGAIN, 'the question again');
      equal(disk.read('plan.mmd'), BASE + '\n  C1 --> T2[Second]', 'the file');
      $('conflict-review').click();
      ok(/T2\[Second\]/.test($('conflict-diff').innerText) && !/T1\[First\]/.test($('conflict-diff').innerText), `the changes it shows: ${$('conflict-diff').innerText}`);
      $('conflict-replace').click();
      await inFile(mine);
      equal(conflict(), null, 'the question after that');
    });
    await check('Reload, after another change meanwhile, asks again, and opens what is there now', async () => {
      const mine = source() + '\n  M1 --> N1[Mine too]';
      await type(mine);
      elsewhere(BASE + '\n  C1 --> T3[Third]');
      save();
      await until(conflict, 'the question');
      elsewhere(BASE + '\n  C1 --> T4[Fourth]');
      $('conflict-reload').click();
      await until(() => conflict() === AGAIN, 'the question again');
      equal(source(), mine, 'the text while it asks');
      await rendered(() => $('conflict-reload').click());
      equal([source(), $('st-doc').textContent], [BASE + '\n  C1 --> T4[Fourth]', 'Saved to file'], 'the text, and the status');
      await until(async () => (await putAside()).includes(mine), 'the text, kept as another draft');
    });
    await check('a file that changed back meanwhile is not reloaded, and Replace needs no second question', async () => {
      const saved = source(), mine = saved + '\n  T4 --> P1[Mine]';
      await type(mine);
      elsewhere(BASE + '\n  C1 --> T5[Fifth]');
      save();
      await until(conflict, 'the question');
      elsewhere(saved);
      $('conflict-reload').click();
      await until(() => toasts().some((t) => /changed back meanwhile, so nothing was reloaded/.test(t)), 'the message');
      equal([source(), conflict(), disk.read('plan.mmd')], [mine, null, saved], 'the text, the question and the file');
      clearToasts();
      elsewhere(BASE + '\n  C1 --> T6[Sixth]');
      save();
      await until(conflict, 'the question');
      elsewhere(saved);
      $('conflict-replace').click();
      await inFile(mine);
      equal(conflict(), null, 'the question after that');
    });
    // What the file holds can't be told when it can't be read: then it isn't written either.
    const UNREADABLE = '\u201cplan.mmd\u201d can\u2019t be read';
    const answers = () => ['conflict-cancel', 'conflict-review', 'conflict-copy', 'conflict-reload', 'conflict-replace', 'conflict-retry'].filter(isOpen).map((id) => $(id).textContent);
    await check('a file that can\u2019t be read is not written, and Cancel leaves it', async () => {
      const before = disk.read('plan.mmd'), writes = disk.writes;
      await type(source() + '\n  U1 --> V1[Unread]');
      disk.unreadable = 1;
      save();
      await until(() => conflict() === UNREADABLE, 'the question');
      equal(answers(), ['Cancel', 'Save a copy', 'Retry'], 'the answers');
      equal(document.activeElement.id, 'conflict-cancel', 'what has the focus');
      $('conflict-cancel').click();
      await wait(100);
      equal([disk.read('plan.mmd'), disk.writes - writes, $('st-doc').textContent], [before, 0, 'Unsaved changes'], 'the file, the writes, and the status');
    });
    await check('Retry reads it again, and saves once it can be read', async () => {
      disk.unreadable = 2;
      save();
      await until(() => conflict() === UNREADABLE, 'the question');
      $('conflict-retry').click();
      await until(() => conflict() === UNREADABLE && disk.unreadable === 0, 'the question after the first retry');
      $('conflict-retry').click();
      await inFile(source());
      equal(conflict(), null, 'the question after that');
    });
    await check('Retry still asks about changes made elsewhere meanwhile', async () => {
      const mine = source() + '\n  V1 --> W1';
      await type(mine);
      disk.unreadable = 1;
      save();
      await until(() => conflict() === UNREADABLE, 'the question');
      elsewhere(BASE + '\n  C1 --> X1[Theirs, unread]');
      $('conflict-retry').click();
      await until(() => conflict() === '\u201cplan.mmd\u201d has changed on disk', 'the question about the change');
      equal(answers(), ['Cancel', 'Review changes', 'Save a copy', 'Reload', 'Replace'], 'the answers');
      $('conflict-replace').click();
      await inFile(mine);
    });
    await check('Save a copy writes elsewhere, and leaves the file', async () => {
      const before = disk.read('plan.mmd');
      await type(source() + '\n  W1 --> Y1');
      disk.unreadable = 1;
      save();
      await until(() => conflict() === UNREADABLE, 'the question');
      $('conflict-copy').click();
      await putsCopy('copy2.mmd');
      await until(() => disk.read('copy2.mmd') === source(), 'the copy');
      equal([disk.read('plan.mmd'), $('doc-name').textContent], [before, 'plan.mmd'], 'the file, and the name');
    });
    // Reload keeps the text as another draft: when the browser can't keep it, nothing is reloaded.
    await check('Reload does nothing while neither storage takes the text', async () => {
      const mine = source() + '\n  Y1 --> Z1[Only here]';
      const { setItem } = Storage.prototype;
      Storage.prototype.setItem = function (key, value) { if (this === localStorage) throw new DOMException('No room', 'QuotaExceededError'); return setItem.call(this, key, value); };
      const restore = fillDatabase();
      try {
        await type(mine);
        const warning = 'Draft could not be saved';
        await until(() => $('st-save').textContent === warning, 'the warning that the draft is not saved');
        elsewhere(BASE + '\n  C1 --> Q1[Theirs]');
        save();
        await until(conflict, 'the question');
        $('conflict-reload').click();
        await until(() => toasts().some((t) => /^Nothing was reloaded/.test(t)), 'the message');
        equal([source(), $('doc-name').textContent, $('st-doc').textContent, $('st-save').textContent], [mine, 'plan.mmd', 'Unsaved changes', warning], 'the text, name, status and warning');
        ok(!toasts().some((t) => /^Reloaded/.test(t)), `it says ${toasts().join(' | ')}`);
        clearToasts();
      } finally {
        Storage.prototype.setItem = setItem;
        restore();
      }
      save();
      await until(conflict, 'the question once they work');
      await rendered(() => $('conflict-reload').click());
      equal(source(), BASE + '\n  C1 --> Q1[Theirs]', 'the text after reloading');
      await until(async () => (await putAside()).includes(mine), 'the text, kept as another draft');
    });
    // Keeping the text as another draft can take a while, with no local storage and a slow database. The file
    // can change once more meanwhile: then the question is asked again. Stale text is never marked as saved,
    // and each text that is reloaded away is kept once.
    const revision = (n) => BASE + `\n  C1 --> R${n}[Revision ${n}]`;
    await check('Reload asks again when the file changes while the text is being kept', () => keptWhile(async (barrier) => {
      const mine = source() + '\n  Z1 --> R1[Kept once]', mine2 = mine + '\n  R1 --> R2[Kept as well]';
      await type(mine);
      await until(() => $('st-save').textContent === ONE_COPY, 'the draft, in the database only');
      // Twice: the file changes while the text is kept, and the question is asked again, and cancelled.
      for (const [text, n] of [[mine, 1], [mine2, 3]]) {
        if (source() !== text) { await type(text); await until(() => $('st-save').textContent === ONE_COPY, 'the draft'); }
        elsewhere(revision(n));
        save();
        await until(() => conflict() && !conflict().endsWith('again'), `question ${n}`);
        barrier.armed = () => elsewhere(revision(n + 1));
        $('conflict-reload').click();
        await until(() => conflict() === AGAIN, `question ${n}, again`);
        equal([source(), disk.read('plan.mmd'), $('st-doc').textContent], [text, revision(n + 1), 'Unsaved changes'], `the text, the file and the status, round ${n}`);
        $('conflict-review').click();
        ok($('conflict-diff').innerText.includes(`R${n + 1}[Revision ${n + 1}]`), `the changes it shows: ${$('conflict-diff').innerText}`);
        $('conflict-cancel').click();
        await wait(100);
        equal([source(), $('st-doc').textContent, conflict()], [text, 'Unsaved changes', null], `after Cancel, round ${n}`);
      }
      equal(barrier.met, 2, 'the times the database was slow');
      // A third time with the same text, after coming back to the tab, which looks again at what there is: it is
      // kept already, so not a second time, and the file is opened.
      window.dispatchEvent(new Event('focus'));
      await wait(700);
      save();
      await until(conflict, 'the third question');
      await rendered(() => $('conflict-reload').click());
      equal([source(), disk.read('plan.mmd'), $('st-doc').textContent], [revision(4), revision(4), 'Saved to file'], 'the text, the file and the status after reloading');
      const kept = await putAside();
      equal([kept.filter((text) => text === mine).length, kept.filter((text) => text === mine2).length], [1, 1], 'how often each text was kept');
      await until(asideText, 'the offer to open a kept text');
    }));
    await check('a file that can\u2019t be read once the text is kept leaves the document open', () => keptWhile(async (barrier) => {
      const mine = source() + '\n  %% Kept before the read fails';
      await type(mine);
      await until(() => $('st-save').textContent === ONE_COPY, 'the draft, in the database only');
      elsewhere(revision(5));
      save();
      await until(conflict, 'the question');
      barrier.armed = () => { disk.unreadable = 2; };
      $('conflict-reload').click();
      await until(() => conflict() === UNREADABLE, 'the question about reading it');
      equal([source(), $('st-doc').textContent, $('doc-name').textContent], [mine, 'Unsaved changes', 'plan.mmd'], 'the text, the status and the name');
      $('conflict-cancel').click();
      await wait(100);
      equal([source(), $('st-doc').textContent, disk.unreadable], [mine, 'Unsaved changes', 0], 'after Cancel');
      disk.unreadable = 0;
    }));
    await check('a file changed to the same text needs no question', async () => {
      const same = BASE + '\n  %% the same on both sides';
      await type(same);
      elsewhere(same);
      save();
      await inFile(same);
      equal(conflict(), null, 'the question');
    });
    await check('line ends of another system are no change', async () => {
      elsewhere(source().replace(/\n/g, '\r\n'));
      await type(source() + '\n  J1 --> K1');
      save();
      await inFile(source());
      equal(conflict(), null, 'the question');
    });
    // Saves go one at a time. Here the first one is slow to write, and more come meanwhile.
    const slowWrite = () => {
      const settle = {};
      disk.held = 0;
      disk.hold = new Promise((resolve, reject) => { settle.resolve = resolve; settle.reject = reject; });
      return settle;
    };
    const savedTo = (name, text) => until(() => disk.read(name) === text && $('st-doc').textContent === 'Saved to file', `the save to ${name}`);
    await check('a save that comes while another is writing waits for it, and the later text is saved', async () => {
      const first = source() + '\n  %% MyDraft', second = source() + '\n  %% MyNewEdit';
      await type(first);
      const slow = slowWrite();
      save();
      await until(() => disk.held === 1, 'the first write to be under way');
      await type(second);
      save();
      await wait(300);
      equal([disk.held, $('st-doc').textContent], [1, 'Unsaved changes'], 'the writes under way, and the status meanwhile');
      slow.resolve();
      await savedTo('plan.mmd', second);
      equal([source(), conflict()], [second, null], 'the text and the question');
    });
    await check('Save pressed twice meanwhile is one save', async () => {
      const first = source() + '\n  %% Once', second = source() + '\n  %% Twice';
      await type(first);
      const writes = disk.writes;
      const slow = slowWrite();
      save();
      await until(() => disk.held === 1, 'the first write to be under way');
      await type(second);
      save();
      save();
      slow.resolve();
      await savedTo('plan.mmd', second);
      await wait(300);
      equal(disk.writes - writes, 2, 'the writes');
    });
    await check('a save for a document that is no longer open is dropped', async () => {
      const first = source() + '\n  %% Before', later = source() + '\n  %% Not for the other one';
      await type(first);
      const slow = slowWrite();
      save();
      await until(() => disk.held === 1, 'the first write to be under way');
      await type(later);
      save();
      disk.write('other.mmd', flow('Other'));
      window.showOpenFilePicker = async () => [new DiskFile('other.mmd')];
      command('file.open');
      await until(() => isOpen('modal-confirm'), 'the question about the unsaved text');
      await rendered(() => $('confirm-ok').click());
      equal([source(), $('doc-name').textContent], [flow('Other'), 'other.mmd'], 'the other document');
      const writes = disk.writes;
      slow.resolve();
      await until(() => disk.read('plan.mmd') === first, 'the first write to end');
      await wait(500);
      equal([disk.read('plan.mmd'), disk.read('other.mmd'), disk.writes - writes, $('st-doc').textContent], [first, flow('Other'), 1, 'Saved to file'], 'both files, the writes, and the status');
    });
    await check('after a first write that fails, the later text is saved', async () => {
      const first = flow('Other') + '\n  %% Fails', second = flow('Other') + '\n  %% Saved after it';
      await type(first);
      const slow = slowWrite();
      save();
      await until(() => disk.held === 1, 'the first write to be under way');
      await type(second);
      save();
      slow.reject(new DOMException('The disk is full', 'QuotaExceededError'));
      await until(() => isOpen('modal-copy'), 'the question about a new file for the first text');
      $('copy-cancel').click();
      await savedTo('other.mmd', second);
      equal([source(), conflict()], [second, null], 'the text and the question');
    });
  });

  // A save belongs to its document. When it fails once another one is open, nothing is asked about that one,
  // and the text that could not be saved is kept.
  const opensOther = async (name, text) => {
    await disk.write(name, text);
    window.showOpenFilePicker = async () => [new DiskFile(name)];
    $('live').dataset.state = 'awaited';
    command('file.open');
    const isThere = () => $('doc-name').textContent === name && source() === text && isSettled();   // the name can be the same as before
    await until(() => isOpen('modal-confirm') || isThere(), 'the other document, or the question');
    if (isOpen('modal-confirm')) $('confirm-ok').click();
    await until(isThere, 'the other document');
  };
  const holdsWrite = () => {
    const settle = {};
    disk.held = 0;
    disk.hold = new Promise((resolve, reject) => { settle.resolve = resolve; settle.reject = reject; });
    return settle;
  };
  const FULL_DISK = () => new DOMException('The disk is full', 'QuotaExceededError');
  // Counts how often the browser's save dialog is opened, which is never right.
  const countsPicker = () => {
    const asked = [];
    window.showSaveFilePicker = async (options) => { asked.push(options.suggestedName); throw new DOMException('Not now', 'AbortError'); };
    return asked;
  };
  const ORDERS = flow('Orders'), REVIEWS = flow('Reviews');
  const failsLater = async (text) => {
    disk.permission = 'granted';
    await opensOther('orders.mmd', ORDERS);
    await type(text);
    const slow = holdsWrite();
    save();
    await until(() => disk.held === 1, 'the write to be under way');
    return slow;
  };
  test('Files: a save that fails for another document', onDisk, async (check) => {
    await begin();
    const mine = ORDERS + '\n  C1 --> D1[Unsaved order]';
    await check('nothing is asked about the one that is open now, and the text is kept', async () => {
      const slow = await failsLater(mine);
      await opensOther('reviews.mmd', REVIEWS);
      const asked = countsPicker(), writes = disk.writes;
      clearToasts();
      slow.reject(FULL_DISK());
      await until(() => toasts().length, 'the message');
      await wait(300);
      equal([asked, isOpen('modal-copy'), toasts()], [[], false, ['\u201corders.mmd\u201d could not be saved. Its text is kept as another draft.']], 'the places asked for, the question about a new file, and the message');
      equal([source(), $('doc-name').textContent, $('st-doc').textContent, disk.writes - writes, disk.read('orders.mmd'), disk.read('reviews.mmd')], [REVIEWS, 'reviews.mmd', 'Saved to file', 0, ORDERS, REVIEWS], 'the open document, the writes and both files');
      ok(asideText().includes('orders.mmd'), `the notice says ${asideText()}`);
      equal((await putAside()).filter((text) => text === mine).length, 1, 'how often the text is kept');
    });
    await check('the open document goes on being saved to its own file', async () => {
      await type(REVIEWS + '\n  %% Mine');
      save();
      await until(() => disk.read('reviews.mmd') === source() && $('st-doc').textContent === 'Saved to file', 'the save');
      equal(disk.read('orders.mmd'), ORDERS, 'the other file');
    });
  }, async (check) => {
    await begin();
    await check('the text is still there after a restart, and opens with its name', async () => {
      await until(asideText, 'the other draft');
      $('aside-open').click();
      await until(() => /Unsaved order/.test(source()), 'the text');
      equal([source(), $('doc-name').textContent], [ORDERS + '\n  C1 --> D1[Unsaved order]', 'orders.mmd'], 'the text and the name');
    });
  });
  test('Files: a save that fails, and what became of its document', onDisk, async (check) => {
    await begin();
    await check('its file was opened again meanwhile: nothing is asked, and nothing is lost', async () => {
      const mine = ORDERS + '\n  C1 --> D2[One text]';
      const slow = await failsLater(mine);
      await opensOther('reviews.mmd', REVIEWS);
      await opensOther('orders.mmd', ORDERS);
      const asked = countsPicker();
      clearToasts();
      slow.reject(FULL_DISK());
      await until(() => toasts().length, 'the message');
      await wait(200);
      equal([asked, isOpen('modal-copy'), source(), disk.read('orders.mmd')], [[], false, ORDERS, ORDERS], 'the places asked for, the question about a new file, the text and the file');
      ok((await putAside()).includes(mine), 'the text is not kept');
    });
    await check('neither storage takes the text: it is downloaded', async () => {
      const mine = ORDERS + '\n  C1 --> D3[Downloaded]';
      const slow = await failsLater(mine);
      await opensOther('reviews.mmd', REVIEWS);
      const asked = countsPicker();
      const { setItem } = Storage.prototype;
      Storage.prototype.setItem = function (key, value) { if (this === localStorage) throw new DOMException('No room', 'QuotaExceededError'); return setItem.call(this, key, value); };
      const restore = fillDatabase();
      try {
        const file = await output(() => slow.reject(FULL_DISK()), 'the download');
        await until(() => toasts().length, 'the message');
        equal([asked, file.name, file.text, toasts()], [[], 'orders.mmd', mine, ['\u201corders.mmd\u201d could not be saved, so its text was downloaded']], 'the places asked for, the file and the message');
      } finally { Storage.prototype.setItem = setItem; restore(); }
    });
    await check('still open: its text can go to a new file, and what was typed since stays unsaved', async () => {
      const mine = ORDERS + '\n  C1 --> D4[Asked for]', later = mine + '\n  %% typed since';
      const slow = await failsLater(mine);
      await type(later);
      const asked = countsPicker();
      slow.reject(FULL_DISK());
      const offered = await putsCopy('elsewhere.mmd');
      equal([offered, $('copy-title').textContent], ['orders.mmd', '\u201corders.mmd\u201d could not be saved'], 'the name offered, and the question');
      await until(() => $('doc-name').textContent === 'elsewhere.mmd', 'the name');
      equal([asked, disk.read('elsewhere.mmd'), source(), $('st-doc').textContent, disk.read('orders.mmd')], [[], mine, later, 'Unsaved changes', ORDERS], 'the save dialogs, the new file, the text, the status and the old file');
      save();
      await until(() => disk.read('elsewhere.mmd') === later && $('st-doc').textContent === 'Saved to file', 'the next save');
    });
    await check('a copy that ends once another document is open says nothing about that one', async () => {
      const mine = ORDERS + '\n  %% copied';
      disk.permission = 'granted';
      await opensOther('orders.mmd', ORDERS);
      await type(mine);
      let fail;
      window.showDirectoryPicker = () => new Promise((resolve, reject) => { fail = reject; });
      $('draft-copy').click();   // hidden here, but it is the same as in the palette
      await putsCopy();
      await until(() => fail, 'the picker');
      await opensOther('reviews.mmd', REVIEWS);
      const file = await output(() => fail(new DOMException('No picker', 'SecurityError')), 'the download');
      await wait(100);
      equal([file.name, file.text, source(), $('st-doc').textContent, $('draft-notice').hidden], ['orders-copy.mmd', mine, REVIEWS, 'Saved to file', true], 'the download, and the open document');
    });
  });
  // Save as gives the document another file, but it stays the same document: a Save that waits for it counts.
  test('Files: a Save during Save as', onDisk, async (check) => {
    await begin();
    const saveAs = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'S', code: 'KeyS', ctrlKey: true, metaKey: /Mac/.test(navigator.platform), shiftKey: true, bubbles: true, cancelable: true }));
    const savedIn = (name, text) => until(() => disk.read(name) === text && $('st-doc').textContent === 'Saved to file', `the save to ${name}`);
    const first = ORDERS + '\n  %% first', second = first + '\n  %% second', third = second + '\n  %% third';
    // Begins Save as with one text, and goes on typing while it is being written.
    const beginsSaveAs = async (name, before, after) => {
      await type(before);
      const slow = holdsWrite();
      saveAs();
      await putsCopy(name);
      await until(() => disk.held === 1, 'the write to be under way');
      await type(after);
      return { slow };
    };
    await check('of a document with a file: the later text ends in the new one', async () => {
      disk.permission = 'granted';
      await opensOther('orders.mmd', ORDERS);
      const { slow } = await beginsSaveAs('new.mmd', first, second);
      const writes = disk.writes;
      save();
      await wait(200);
      equal([disk.writes - writes, $('st-doc').textContent], [0, 'Unsaved changes'], 'the writes and the status meanwhile');
      slow.resolve();
      await savedIn('new.mmd', second);
      await wait(200);
      equal([isOpen('modal-copy'), disk.writes - writes, disk.read('orders.mmd'), source(), $('doc-name').textContent, conflict()], [false, 2, ORDERS, second, 'new.mmd', null], 'another question, the writes, the first file, the text, the name and the question');
    });
    await check('Save pressed three times meanwhile is one save', async () => {
      const { slow } = await beginsSaveAs('newer.mmd', first, second);
      const writes = disk.writes;
      save(); save();
      await type(third);
      save();
      slow.resolve();
      await savedIn('newer.mmd', third);
      await wait(200);
      equal([isOpen('modal-copy'), disk.writes - writes, disk.read('new.mmd')], [false, 2, second], 'another question, the writes and the file before');
    });
    await check('without a Save, what was typed stays unsaved', async () => {
      const { slow } = await beginsSaveAs('quiet.mmd', first, second);
      slow.resolve();
      await until(() => disk.read('quiet.mmd') === first && $('doc-name').textContent === 'quiet.mmd', 'the end of Save as');
      await wait(200);
      equal([disk.read('quiet.mmd'), source(), $('st-doc').textContent], [first, second, 'Unsaved changes'], 'the file, the text and the status');
    });
    await check('Save as that is cancelled: the Save goes to the file it had', async () => {
      const writes = disk.writes, { showDirectoryPicker } = window;
      let cancel;
      window.showDirectoryPicker = () => new Promise((resolve, reject) => { cancel = () => reject(new DOMException('Cancelled', 'AbortError')); });
      saveAs();
      await putsCopy();
      await until(() => cancel, 'the picker');
      await type(third);
      save();
      cancel();
      await until(() => isOpen('modal-copy'), 'the name again');
      window.showDirectoryPicker = showDirectoryPicker;
      $('copy-cancel').click();
      await savedIn('quiet.mmd', third);
      equal(disk.writes - writes, 1, 'the writes');
    });
    await check('the new file is changed elsewhere before the Save has its turn: it asks', async () => {
      const { slow } = await beginsSaveAs('shared.mmd', first, second);
      const { write } = disk;
      // Something else writes to it as soon as Save as has.
      disk.write = (name, text) => { write(name, text); if (name === 'shared.mmd') { disk.write = write; write(name, ORDERS + '\n  %% theirs'); } };
      save();
      slow.resolve();
      await until(conflict, 'the question');
      equal([conflict(), disk.read('shared.mmd')], ['\u201cshared.mmd\u201d has changed on disk', ORDERS + '\n  %% theirs'], 'the question and the file');
      $('conflict-replace').click();
      await savedIn('shared.mmd', second);
    });
    await check('another document is opened meanwhile: its Save is not that of the first', async () => {
      const { slow } = await beginsSaveAs('last.mmd', first, second);
      save();
      await opensOther('reviews.mmd', REVIEWS);
      const writes = disk.writes;
      slow.resolve();
      await until(() => disk.read('last.mmd') === first, 'the end of Save as');
      await wait(300);
      equal([disk.writes - writes, disk.read('reviews.mmd'), $('doc-name').textContent, $('st-doc').textContent], [1, REVIEWS, 'reviews.mmd', 'Saved to file'], 'the writes, the open file, the name and the status');
    });
  }, async (check) => {
    await begin();
    await check('a first Save, for a document without a file', async () => {
      command('file.new');
      await until(() => isOpen('modal-confirm') || source() !== REVIEWS, 'the new document, or the question');
      if (isOpen('modal-confirm')) $('confirm-ok').click();
      await until(() => $('doc-name').textContent === 'diagram.mmd', 'the new document');
      const first = flow('First'), second = flow('Second');
      await type(first);
      const slow = holdsWrite();
      save();
      equal(await putsCopy('first.mmd'), 'diagram.mmd', 'the name offered');
      await until(() => disk.held === 1, 'the write to be under way');
      await type(second);
      save();
      slow.resolve();
      await until(() => disk.read('first.mmd') === second && $('st-doc').textContent === 'Saved to file', 'the second save');
      equal(isOpen('modal-copy'), false, 'another question');
    });
  });
  // After a restart, the first save looks at the file again. Another document can be open before that answers:
  // then the answer is about none of what is open, whatever it is.
  const GONE = () => new DOMException('It is gone', 'NotFoundError'), REFUSED = () => new DOMException('Not now', 'SecurityError');
  const holdsFile = (step, path) => {
    const held = { asked: 0 };
    const answer = new Promise((resolve, reject) => { held.yes = resolve; held.fails = reject; });
    disk.pause = async (at, where) => { if (at === step && where === path) { held.asked++; await answer; } };
    return held;
  };
  // What a late answer must leave alone: the text, its file, its link and its status.
  const editsOther = async () => { await opensOther('reviews.mmd', REVIEWS); await type(REVIEWS + '\n  %% not asked to be saved'); return { writes: disk.writes, asked: countsPicker() }; };
  const isLeftAlone = async ({ writes, asked }) => {
    await wait(400);
    equal([disk.writes - writes, disk.read('reviews.mmd'), $('doc-name').textContent, $('st-doc').textContent, linkNotice(), asked, isOpen('modal-conflict'), isOpen('modal-copy')], [0, REVIEWS, 'reviews.mmd', 'Unsaved changes', null, [], false, false], 'the writes, the file, the name, the status, the notice, the save dialogs and the questions');
    disk.pause = async () => {};
    disk.answer = disk.permission = 'granted';
    save();
    await until(() => disk.read('reviews.mmd') === source() && $('st-doc').textContent === 'Saved to file', 'a save that is asked for, to its own file');
    equal([asked, disk.read('plan.mmd')], [[], flow('One')], 'the places asked for then, and the first file');
  };
  for (const [what, step, answers] of [
    ['what is allowed: yes', 'query', (held) => held.yes()],
    ['what is allowed: an error', 'query', (held) => held.fails(REFUSED())],
    ['the user: yes', 'request', (held) => held.yes()],
    ['the user: no', 'request', (held) => { disk.answer = 'denied'; held.yes(); }],
    ['the file: it is there', 'file', (held) => held.yes()],
    ['the file: it is gone', 'file', (held) => held.fails(GONE())],
    ['the file: an error', 'file', (held) => held.fails(REFUSED())]
  ]) {
    test(`Files: a late answer from ${what}`, onDisk, async (check) => {
      await begin();
      await check('a first save links the file', saveFirst);
      await until(() => $('st-save').textContent === 'Draft saved locally', 'the draft');
    }, async (check) => {
      await begin();
      await linkChecked();
      await check('leaves the document alone that is open by then', async () => {
        disk.permission = 'prompt';
        const held = holdsFile(step, 'plan.mmd');
        save();
        await until(() => held.asked, 'the first document to be looked at');
        const before = await editsOther();
        answers(held);
        await isLeftAlone(before);
      });
    });
  }
  test('Files: a Save before the link is found again', { ...onDisk, before: () => { useDisk(); if (sessionStorage.getItem('early')) window.early = holdsFile('query', 'plan.mmd'); } }, async (check) => {
    await begin();
    await check('a first save links the file', saveFirst);
    await until(() => $('st-save').textContent === 'Draft saved locally', 'the draft');
    sessionStorage.setItem('early', 'yes');
  }, async (check) => {
    await begin();
    await check('leaves the document alone that is open by then', async () => {
      await until(() => window.early.asked, 'the link to be looked for');
      save();
      const before = await editsOther();
      window.early.yes();
      await isLeftAlone(before);
      sessionStorage.removeItem('early');
    });
  });
  // Renamed, it is the same document, but no longer the one of that file.
  for (const [what, answers] of [['it is there', (held) => held.yes()], ['it is gone', (held) => held.fails(GONE())]]) {
    test(`Files: renamed while its file is looked at, and ${what}`, onDisk, async (check) => {
      await begin();
      await check('a first save links the file', saveFirst);
      await until(() => $('st-save').textContent === 'Draft saved locally', 'the draft');
    }, async (check) => {
      await begin();
      await linkChecked();
      await check('the save asks for a place, under the new name', async () => {
        const held = holdsFile('file', 'plan.mmd');
        save();
        await until(() => held.asked, 'the file to be looked at');
        command('file.rename');
        $('doc-input').value = 'renamed.mmd';
        press('Enter', $('doc-input'));
        await until(() => $('doc-name').textContent === 'renamed.mmd', 'the new name');
        answers(held);
        await until(() => isOpen('modal-copy'), 'the place to be asked for');
        equal([$('copy-name').value, linkNotice(), disk.read('plan.mmd'), source(), $('st-doc').textContent], ['renamed.mmd', null, flow('One'), flow('Two'), 'Unsaved changes'], 'the name offered, the notice, the file, the text and the status');
        $('copy-cancel').click();
      });
    });
  }
  test('Files: another document is opened while Reload keeps the text', onDisk, async (check) => {
    await begin();
    await check('it stays open, with a draft of its own', () => keptWhile(async (barrier) => {
      await openPlan(BASE);
      const mine = BASE + '\n  %% kept by Reload';
      await type(mine);
      await until(() => $('st-save').textContent === ONE_COPY, 'the draft, in the database only');
      elsewhere(BASE + '\n  %% theirs');
      save();
      await until(conflict, 'the question');
      barrier.armed = () => opensOther('reviews.mmd', REVIEWS);
      $('conflict-reload').click();
      await until(() => barrier.met && source() === REVIEWS, 'the other document');
      await wait(600);
      equal([source(), $('doc-name').textContent, $('st-doc').textContent, disk.read('plan.mmd')], [REVIEWS, 'reviews.mmd', 'Saved to file', BASE + '\n  %% theirs'], 'the text, the name, the status and the first file');
      const edit = REVIEWS + '\n  %% mine';
      await type(edit);
      await until(async () => JSON.parse((await secondCopy()).text).code === edit, 'its draft');
      // What is offered as another draft has to be there.
      equal((asideText() || '').includes('plan.mmd'), (await putAside()).includes(mine), 'whether the first text is offered, and whether it is there');
    }));
  });

  test('Files: no permission, or no file', onDisk, async (check) => {
    await begin();
    await check('a first save links the file', saveFirst);
  }, async (check) => {
    await begin();
    await linkChecked();
    await check('when the browser says no', async () => {
      disk.answer = 'denied';
      save();
      await until(linkNotice, 'the notice');
      equal([linkNotice(), disk.read('plan.mmd'), source(), $('st-doc').textContent], ['\u201cplan.mmd\u201d was not saved', flow('One'), flow('Two'), 'Unsaved changes'], 'the result');
      equal(outbox.length, 0, 'what was downloaded instead');
      disk.answer = 'granted';
      save();
      await inFile(flow('Two'));
      equal(linkNotice(), null, 'the notice after saving');
    });
    await type(flow('Three'));
    disk.remove('plan.mmd');
  }, async (check) => {
    await begin();
    await linkChecked();
    await check('when the file is gone', async () => {
      save();
      await until(linkNotice, 'the notice');
      ok(/no longer where it was/.test($('link-notice-text').textContent), 'the reason is not given');
      equal([$('link-save').textContent, isOpen('link-other'), $('link-other').textContent], ['Save as\u2026', true, 'Choose the file\u2026'], 'the ways on');
      $('link-save').click();
      equal(await putsCopy(), 'plan.mmd', 'the name offered');
      await inFile(flow('Three'));
      equal([disk.picked, linkNotice()], [0, null], 'the save dialogs, and the notice after saving again');
    });
  });

  test('Files: the text of a file that is gone', onDisk, async (check) => {
    await begin();
    await type(flow('Last copy'));
    save();
    await putsCopy('plan.mmd');
    await inFile(flow('Last copy'));
    await until(() => $('st-save').textContent === 'Draft saved locally' && saved().code === source(), 'the draft to be saved');
    disk.remove('plan.mmd');
  }, async (check) => {
    await begin();
    await check('it is not replaced without a question', async () => {
      equal($('st-doc').textContent, 'Saved to file', 'the status before');
      save();
      await until(linkNotice, 'the notice');
      command('file.new');
      await asked();
      equal($('confirm-title').textContent, 'Discard this diagram?', 'the question');
      $('confirm-cancel').click();
      await wait(50);
      equal(source(), flow('Last copy'), 'the document');
    });
    await check('once it is in a file again, there is nothing to ask', async () => {
      $('link-save').click();
      await putsCopy();
      await inFile(flow('Last copy'));
      await rendered(() => command('file.new'));
      equal([isOpen('modal-confirm'), $('doc-name').textContent], [false, 'diagram.mmd'], 'the question, and the document');
    });
  });

  // Chromium has been seen to hand back links that never answer.
  for (const [why, breakIt] of [
    ['never answers', () => { DiskFile.prototype.queryPermission = () => new Promise(() => {}); }],
    ['can\'t be stored', () => Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Access is denied', 'SecurityError'); } })]
  ]) {
    test(`Files: a link that ${why}`, { before: () => { useDisk(); if (step) breakIt(); } }, async (check) => {
      await begin();
      await check('a first save links the file', saveFirst);
    }, async (check) => {
      await begin();
      await check('the editor says so', async () => {
        await until(linkNotice, 'the notice', 5000);
        equal([linkNotice(), source()], ['\u201cplan.mmd\u201d has to be found again', flow('Two')], 'the recovered draft');
      });
    }, async (check) => {
      await begin();
      await check('Save asks for the file', async () => {
        let asked = 0;
        disk.permission = 'granted';   // the browser asks for it when the write begins
        window.showOpenFilePicker = async () => { asked++; return [new DiskFile('plan.mmd')]; };
        save();   // at once: it has to wait for the link, but not for ever
        await until(() => asked, 'the open dialog', 5000);
        await inFile(flow('Two'));
        equal([asked, disk.picked, linkNotice()], [1, 0, null], 'the open dialogs, the save dialogs and the notice after saving');
      });
    });
  }

  // The save dialog empties the file that is picked in it, and people pick the one they know. So it only opens
  // while that one is in order: there, readable, and with what was last saved.
  const losesLink = async () => {
    await until(() => $('st-save').textContent === 'Draft saved locally', 'the draft');
    await new Promise((resolve) => { const request = indexedDB.deleteDatabase('mermaidac'); request.onsuccess = request.onerror = request.onblocked = resolve; });
  };
  const NEWS = flow('Newer, from Git'), TO_FIND = '\u201cplan.mmd\u201d has to be found again';
  const findsFile = (name) => { window.showOpenFilePicker = async () => { if (!name) throw new DOMException('Cancelled', 'AbortError'); return [new DiskFile(name)]; }; };
  test('Files: a lost link, and a file that has changed since', onDisk, async (check) => {
    await begin();
    await check('a first save links the file', saveFirst);
    await losesLink();
  }, async (check) => {
    await begin();
    await until(linkNotice, 'the notice');
    disk.write('plan.mmd', NEWS);
    disk.permission = 'granted';
    await check('the notice offers both ways', () => {
      equal([linkNotice(), $('link-save').textContent, isOpen('link-other'), $('link-other').textContent], [TO_FIND, 'Choose the file\u2026', true, 'Save as\u2026'], 'the notice');
      ok($('link-notice-text').textContent.includes('If it has changed since, you are asked first'), `it says ${$('link-notice-text').textContent}`);
    });
    await check('no file chosen, or a Markdown file: nothing changes', async () => {
      findsFile(null);
      $('link-save').click();
      await wait(100);
      equal(linkNotice(), TO_FIND, 'the notice after Cancel');
      disk.write('notes.md', '# Notes');
      findsFile('notes.md');
      clearToasts();
      save();
      await until(() => errors().length, 'the message');
      equal([errors()[0].startsWith('notes.md is a Markdown file'), disk.read('notes.md'), linkNotice(), $('doc-name').textContent], [true, '# Notes', TO_FIND, 'plan.mmd'], 'the message, the file, the notice and the name');
    });
    await check('the file itself: the newer text is asked about, and stays until then', async () => {
      findsFile('plan.mmd');
      const writes = disk.writes;
      save();
      await until(conflict, 'the question');
      equal([conflict(), disk.read('plan.mmd'), disk.writes - writes, linkNotice(), source()], ['\u201cplan.mmd\u201d has changed on disk', NEWS, 0, null, flow('Two')], 'the question, the file, the writes, the notice and the text');
      $('conflict-review').click();
      ok($('conflict-diff').innerText.includes('Newer, from Git'), `it shows ${$('conflict-diff').innerText}`);
      $('conflict-replace').click();
      await inFile(flow('Two'));
      equal(disk.picked, 0, 'the save dialogs');
    });
    await type(flow('Three'));
    await losesLink();
  }, async (check) => {
    await begin();
    await until(linkNotice, 'the notice');
    disk.write('plan.mmd', NEWS);
    await check('the other way: a new file, and the first stays as it is', async () => {
      $('link-other').click();
      equal([await putsCopy(), $('copy-title').textContent], ['plan.mmd', 'Save as a new file'], 'the name offered, and the question');
      await until(() => $('doc-name').textContent === 'plan-2.mmd', 'the new file');
      equal([disk.read('plan-2.mmd'), disk.read('plan.mmd'), disk.picked, linkNotice(), $('st-doc').textContent], [flow('Three'), NEWS, 0, null, 'Saved to file'], 'both files, the save dialogs, the notice and the status');
      await type(flow('Four'));
      save();
      await until(() => disk.read('plan-2.mmd') === flow('Four') && $('st-doc').textContent === 'Saved to file', 'the next save');
      equal(disk.read('plan.mmd'), NEWS, 'the first file');
    });
  });

  // Replacing a file is not making a new one. It is chosen where files are opened, which leaves it as it is, and
  // only what the user has seen is replaced.
  test('Files: replacing one that is there', onDisk, async (check) => {
    await begin();
    disk.permission = 'granted';
    const MINE = ORDERS + '\n  %% mine', [THEIRS, LATER] = [flow('Theirs'), flow('Theirs, later')];
    const { createWritable } = DiskFile.prototype;
    const ASKS = 'Replace \u201cplan.mmd\u201d?', AGAIN = '\u201cplan.mmd\u201d has changed meanwhile';
    const isAsked = async (title, text) => { await until(() => conflict() === title, `the question ${title}`); equal([disk.read('plan.mmd'), $('doc-name').textContent, [...$('modal-conflict').querySelectorAll('button')].filter((b) => !b.hidden).map((b) => b.textContent)], [text, 'orders.mmd', ['Cancel', 'Review changes', 'Replace']], 'the file, the document and the answers'); };
    const starts = async () => {
      await disk.write('plan.mmd', THEIRS);
      await opensOther('orders.mmd', ORDERS);
      await type(MINE);
      findsFile('plan.mmd');
      disk.writes = 0;
      command('file.saveAs');
      await until(() => isOpen('modal-copy'), 'the question about a new file');
      equal([$('copy-title').textContent, $('copy-other').textContent], ['Save as a new file', 'Replace a file\u2026'], 'the question, and the other way');
      $('copy-other').click();
      await isAsked(ASKS, THEIRS);
    };
    const isReplaced = async () => { await until(() => disk.read('plan.mmd') === MINE && $('st-doc').textContent === 'Saved to file', 'the file'); equal([$('doc-name').textContent, disk.read('orders.mmd'), disk.picked], ['plan.mmd', ORDERS, 0], 'the document, the file before and the save dialogs'); };
    await check('it shows what is there, and Cancel leaves it', async () => {
      await starts();
      equal($('conflict-body').textContent, 'It has 2 lines now. These will be gone, with your diagram in their place, and you go on in this file. To keep them, save your diagram as a new file instead.', 'what it says');
      $('conflict-review').click();
      equal([$('conflict-diff').querySelector('h3').textContent, ...['.del', '.add'].map((kind) => [...$('conflict-diff').querySelectorAll(kind)].map((row) => row.textContent.trim().slice(2).trim()).join(' | '))], ['What changes in the file', 'A1[Theirs] --> B1[Beta]', 'A1[Orders] --> B1[Beta] | %% mine'], 'what it shows');
      $('conflict-cancel').click();
      await wait(100);
      equal([disk.read('plan.mmd'), $('doc-name').textContent, $('st-doc').textContent, disk.writes], [THEIRS, 'orders.mmd', 'Unsaved changes', 0], 'the file, the document, its status and the writes');
    });
    await check('Replace writes it, and the document goes on there', async () => {
      await starts();
      $('conflict-replace').click();
      await isReplaced();
      await type(MINE + '\n  %% more');
      save();
      await until(() => disk.read('plan.mmd') === MINE + '\n  %% more' && $('st-doc').textContent === 'Saved to file', 'the next save');
      equal([conflict(), disk.writes], [null, 2], 'a question, and the writes');
    });
    await check('reported: it is changed while the question is open', async () => {
      await starts();
      await disk.write('plan.mmd', LATER);
      $('conflict-replace').click();
      await isAsked(AGAIN, LATER);
      equal([disk.writes, $('conflict-body').textContent.startsWith('Something else has written to it since you looked, so it was not replaced.')], [0, true], 'the writes, and what it says');
      $('conflict-review').click();
      ok($('conflict-diff').innerText.includes('Theirs, later'), `it shows ${$('conflict-diff').innerText}`);
      $('conflict-replace').click();
      await isReplaced();
    });
    await check('it is changed right before it is written', async () => {
      await starts();
      DiskFile.prototype.createWritable = async function (...rest) { DiskFile.prototype.createWritable = createWritable; await disk.write(this.path, LATER); return createWritable.apply(this, rest); };
      $('conflict-replace').click();
      await isAsked(AGAIN, LATER);
      equal(disk.writes, 0, 'the writes');
      $('conflict-cancel').click();
    });
    await check('it can\u2019t be read any more: nothing is written', async () => {
      await starts();
      disk.unreadable = 1;
      $('conflict-replace').click();
      await isReplaced();   // read again by itself
      await starts();
      disk.unreadable = 9;
      $('conflict-replace').click();
      await until(() => conflict() === '\u201cplan.mmd\u201d can\u2019t be read', 'the question');
      disk.unreadable = 0;
      equal([disk.read('plan.mmd'), disk.writes], [THEIRS, 0], 'the file and the writes');
      $('conflict-retry').click();
      await isReplaced();
    });
    await check('the browser doesn\u2019t allow it: the file and the document stay as they are', async () => {
      await starts();
      disk.permission = disk.answer = 'denied';
      clearToasts();
      $('conflict-replace').click();
      await until(() => errors().length, 'the message');
      disk.permission = disk.answer = 'granted';
      equal([errors(), disk.read('plan.mmd'), $('doc-name').textContent, $('st-doc').textContent], [['\u201cplan.mmd\u201d was not replaced: the browser didn\u2019t allow writing to it.'], THEIRS, 'orders.mmd', 'Unsaved changes'], 'the message, the file, the document and its status');
    });
    await check('a Markdown file is never replaced', async () => {
      await disk.write('notes.md', '# Notes\n\nMuch text');
      findsFile('notes.md');
      clearToasts();
      command('file.replace');
      await until(() => errors().length, 'the message');
      equal([errors()[0].startsWith('notes.md is a Markdown file, and all else in it would be gone.'), disk.read('notes.md'), conflict()], [true, '# Notes\n\nMuch text', null], 'the message, the file and the question');
    });
    await check('nothing is asked when nothing is lost', async () => {
      for (const there of ['', source()]) {
        await opensOther('orders.mmd', ORDERS);
        await type(MINE);
        await disk.write('plan.mmd', there && MINE);
        findsFile('plan.mmd');
        command('file.replace');
        await isReplaced();
        equal(conflict(), null, 'the question');
      }
    });
    await check('no file chosen: nothing changes', async () => {
      await opensOther('orders.mmd', ORDERS);
      await type(MINE);
      findsFile(null);
      command('file.replace');
      await wait(150);
      equal([conflict(), isOpen('modal-copy'), $('doc-name').textContent, $('st-doc').textContent], [null, false, 'orders.mmd', 'Unsaved changes'], 'the questions, the document and its status');
    });
    await check('a download after Save as is no longer linked to the file before', async () => {
      command('file.saveAs');
      await until(() => isOpen('modal-copy'), 'the question about a new file');
      $('copy-name').value = 'sent.mmd';
      equal((await output(() => $('copy-download').click(), 'the download')).name, 'sent.mmd', 'the name');
      await type(MINE + '\n  %% later');
      save();
      equal([await putsCopy(), disk.read('orders.mmd')], ['sent.mmd', ORDERS], 'the name offered at the next save, and the file before');
      await until(() => disk.read('sent.mmd') === MINE + '\n  %% later', 'the new file');
    });
  });
  test('Files: Save as, and what may be wrong with the file', onDisk, async (check) => {
    await begin();
    disk.permission = 'granted';
    await disk.write('plan.mmd', ORDERS);
    await opensOther('plan.mmd', ORDERS);
    const { pause } = disk;
    const unread = async (at, name) => { if (at === 'file' && name === 'plan.mmd') throw new DOMException('It is held', 'NotReadableError'); };
    const asked = countsPicker();
    for (const [what, cause, undo] of [
      ['changed on disk', () => disk.write('plan.mmd', NEWS), () => disk.write('plan.mmd', ORDERS)],
      ['unreadable', () => { disk.pause = unread; }, () => { disk.pause = pause; }],
      ['slow to answer', () => { disk.pause = () => new Promise(() => {}); }, () => { disk.pause = pause; }],
      ['gone', () => disk.remove('plan.mmd'), () => disk.write('plan.mmd', ORDERS)]
    ]) {
      await check(`${what}: only a new file is offered`, async () => {
        await setTo(ORDERS + '\n  %% mine');
        cause();
        const before = disk.read('plan.mmd');
        command('file.saveAs');
        await until(() => isOpen('modal-copy'), 'the question about a new file');
        equal([$('copy-name').value, asked, disk.read('plan.mmd')], ['plan.mmd', [], before], 'the name offered, the save dialogs and the file');
        $('copy-cancel').click();
        await wait(50);
        undo();
        equal([$('doc-name').textContent, $('st-doc').textContent], ['plan.mmd', 'Unsaved changes'], 'the document after Cancel');
      });
    }
    await check('no permission: the same', async () => {
      disk.permission = disk.answer = 'denied';
      save();
      await putsCopy('allowed.mmd');
      await until(() => disk.read('allowed.mmd') === source(), 'the new file');
      equal([asked, disk.read('plan.mmd'), $('doc-name').textContent], [[], ORDERS, 'allowed.mmd'], 'the save dialogs, the first file and the name');
    });
    await check('in order: a new file as well, and the one it has stays as it is', async () => {
      const before = source();
      await type(before + '\n  %% more');
      command('file.saveAs');
      equal([await putsCopy(), $('copy-title').textContent], ['allowed.mmd', 'Save as a new file'], 'the name offered, and the question');
      await until(() => $('doc-name').textContent === 'allowed-2.mmd' && $('st-doc').textContent === 'Saved to file', 'the new file');
      equal([disk.read('allowed-2.mmd'), disk.read('allowed.mmd')], [source(), before], 'both files');
    });
    await check('a file that was opened without a link: only a new one', async () => {
      disk.write('given.mmd', NEWS);
      $('live').dataset.state = 'awaited';
      giveFile('given.mmd', ORDERS);
      await until(() => isOpen('modal-confirm') || $('doc-name').textContent === 'given.mmd', 'the file, or the question');
      if (isOpen('modal-confirm')) $('confirm-ok').click();
      await until(() => $('doc-name').textContent === 'given.mmd' && isSettled(), 'the file');
      await type(ORDERS + '\n  %% given');
      save();
      await putsCopy();
      await until(() => $('doc-name').textContent === 'given-2.mmd', 'the new file');
      equal([disk.read('given-2.mmd'), disk.read('given.mmd')], [ORDERS + '\n  %% given', NEWS], 'both files');
    });
    await check('gone, and chosen in its new place', async () => {
      await type(ORDERS + '\n  %% moved');
      disk.write('moved.mmd', disk.read('given-2.mmd'));
      disk.remove('given-2.mmd');
      save();
      await until(linkNotice, 'the notice');
      findsFile('moved.mmd');
      $('link-other').click();
      await until(() => disk.read('moved.mmd') === ORDERS + '\n  %% moved' && $('st-doc').textContent === 'Saved to file', 'the save');
      equal([linkNotice(), $('doc-name').textContent, conflict(), asked], [null, 'moved.mmd', null, []], 'the notice, the name, the question and the save dialogs');
    });
  });

  /* ---------- Diagrams in a Markdown file ---------- */
  // Only the diagram changes there. What the file should be is worked out here by hand: a plain replacement
  // in its text, and not with anything of the editor.
  const CART = 'flowchart LR\n  Cart --> Pay';
  const TALK = 'sequenceDiagram\n  Anna->>Ben: hi\n\n  Ben-->>Anna: hello';
  const OPENS = 'stateDiagram-v2\n  [*] --> Open\n  Open --> Closed';
  const indented = (text) => text.replace(/^(?=.)/gm, '   ');
  const GUIDE = [
    '# Shop', '', 'Two spaces at the end.  ', '<!-- a comment -->\t', '', '```mermaid', CART, '```', '',
    '## Talk', '', '1. First', '', '   ```mermaid', indented(TALK), '', '   ```', '', '~~~bash', '# not a heading', '~~~', '',
    '### States', '', '~~~mermaid', OPENS, '~~~', '', 'The end, and no line end'
  ].join('\n');
  const inGuide = (from, to, text = GUIDE) => { const parts = text.split(from); equal(parts.length, 2, `the places of ${JSON.stringify(from.slice(0, 30))}`); return parts.join(to); };
  const diagramName = () => ($('block-btn').hidden ? null : $('block-name').textContent);
  const settledOn = (text) => until(() => source() === text && isSettled(), 'the diagram');
  // Opens the file, and its n-th diagram. With only one in it, there is no list.
  const opensDiagram = async (n, text = GUIDE, name = 'guide.md') => {
    for (const id of ['conflict-cancel', 'confirm-cancel', 'blocks-cancel']) if ($(id).offsetParent) $(id).click();   // left by a check that failed
    if (text !== null) await disk.write(name, text);
    window.showOpenFilePicker = async () => [new DiskFile(name)];
    // The name can be the same as before, so it is open once the editor says so.
    const isThere = () => toasts().some((one) => one.startsWith('Opened ')) && $('doc-name').textContent === name && isSettled();
    clearToasts();
    $('live').dataset.state = 'awaited';
    command('file.open');
    await until(() => isOpen('modal-confirm') || isOpen('modal-blocks') || isThere(), 'a question');
    if (isOpen('modal-confirm')) { $('confirm-ok').click(); await until(() => isOpen('modal-blocks') || isThere(), 'the list'); }
    if (isOpen('modal-blocks')) { clearToasts(); blocks()[n].click(); }
    await until(isThere, 'the diagram');
  };
  const guideHas = (text, name = 'guide.md') => until(() => disk.read(name) === text && $('st-doc').textContent === 'Saved to file', 'the file to be saved').catch((err) => { equal(disk.read(name), text, 'the file'); throw err; });
  const noSavePicker = () => { window.showSaveFilePicker = async () => { throw new Error('No place to save should be asked for'); }; };
  const altKey = (key) => window.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, altKey: true, bubbles: true, cancelable: true }));
  const setTo = (text) => (source() === text ? null : type(text));
  const errors = () => [...document.querySelectorAll('#toasts .toast.error')].map((one) => one.textContent);

  test('Markdown: a diagram is saved back into its file', onDisk, async (check) => {
    await begin();
    disk.permission = 'granted';
    noSavePicker();
    await check('it opens as a part of the file', async () => {
      await opensDiagram(1);
      equal([source(), $('doc-name').textContent, diagramName(), $('st-doc').textContent, $('doc-state').hidden], [TALK, 'guide.md', 'Talk', 'Saved to file', true], 'the document');
      ok(document.title.startsWith('Talk \u00b7 guide.md'), `the title is ${document.title}`);
    });
    for (const [what, change] of Object.entries({
      'as it is': (text) => text,
      'with Windows line ends': (text) => text.replace(/\n/g, '\r\n'),
      'with old Mac line ends': (text) => text.replace(/\n/g, '\r'),
      'with a mark at the start': (text) => '\uFEFF' + text,
      'with both kinds of line ends': (text) => text.replace(/\n(?=## Talk)/, '\r\n').replace(/\n$/, '')
    })) {
      await check(`only its lines change, in a file ${what}`, async () => {
        for (const [n, from, to, isIndented] of [
          [0, CART, 'flowchart LR\n  Cart --> Pay\n  Pay --> Ship'],
          [1, TALK, 'sequenceDiagram\n  Anna->>Ben: hi\n\n  Ben-->>Anna: bye\n  Note over Anna: \u03b3\u03b5\u03b9\u03b1 \ud83d\udc4b', true],
          [2, OPENS, 'stateDiagram-v2\n  [*] --> Closed']
        ]) {
          await opensDiagram(n, change(GUIDE));
          equal(source(), from, 'the source');
          await type(to);
          save();
          const put = isIndented ? indented : (text) => text;
          await guideHas(change(inGuide(put(from), put(to))));
        }
      });
    }
    await check('saving again, and with empty lines at the end, asks nothing', async () => {
      await opensDiagram(0);
      const longer = CART + '\n  Pay --> Ship';
      await type(longer + '\n\n  \n');
      save();
      await guideHas(inGuide(CART, longer));
      const writes = disk.writes;
      save();
      await until(() => disk.writes === writes + 1, 'the second save');
      await guideHas(inGuide(CART, longer));
      await type(longer + '\n  Ship --> Done\n');
      save();
      await guideHas(inGuide(CART, longer + '\n  Ship --> Done'));
      equal(conflict(), null, 'the question');
    });
    await check('an emptied diagram leaves its block, and can be filled again', async () => {
      await opensDiagram(0);
      enter('');
      save();
      await guideHas(inGuide(CART + '\n', ''));
      await type(SMALL);
      save();
      await guideHas(inGuide(CART, SMALL));
    });
    await check('a line that would end the block is not written', async () => {
      await opensDiagram(0);
      clearToasts();
      await type(CART + '\n```\n  Pay --> Ship');
      save();
      await until(() => errors().length, 'a message');
      ok(errors()[0].includes('```'), `it says ${errors()[0]}`);
      equal([disk.read('guide.md') === GUIDE, $('st-doc').textContent], [true, 'Unsaved changes'], 'the file being as it was, and the status');
      await type(CART + '\n%% ~~~ is fine here, and ``` too');
      save();
      await guideHas(inGuide(CART, CART + '\n%% ~~~ is fine here, and ``` too'));
    });
  });

  test('Markdown: the file changes meanwhile', onDisk, async (check) => {
    await begin();
    disk.permission = 'granted';
    noSavePicker();
    const mine = TALK + '\n  Anna->>Ben: more';
    const NEW = '```mermaid\npie\n  "A" : 1\n```\n\n';
    // Each is a change made elsewhere to all but the diagram that is open.
    const elsewhereIn = {
      'other text': (text) => text.replace('Two spaces', 'Other words').replace('The end', 'More\n\nThe end'),
      'its heading': (text) => text.replace('## Talk', '## Conversation'),
      'another diagram': (text) => text.replace('Cart --> Pay', 'Cart --> Till').replace('Open --> Closed', 'Open --> Shut'),
      'a new diagram before it': (text) => text.replace('## Talk', NEW + '## Talk'),
      'a new diagram right before it, under its heading': (text) => text.replace('1. First', NEW + '1. First'),
      'the diagram before it gone': (text) => text.replace('```mermaid\n' + CART + '\n```\n', ''),
      'all others gone': (text) => text.replace('```mermaid\n' + CART + '\n```\n', '').replace('~~~mermaid\n' + OPENS + '\n~~~\n', '')
    };
    for (const [what, change] of Object.entries(elsewhereIn)) {
      await check(`${what}: kept, without a question`, async () => {
        await opensDiagram(1);
        await type(mine);
        const now = change(GUIDE);
        ok(now !== GUIDE, 'nothing was changed');
        disk.write('guide.md', now);
        save();
        await guideHas(inGuide(indented(TALK), indented(mine), now));
        equal(conflict(), null, 'the question');
      });
    }
    const THEIRS = TALK.replace('hello', 'something else');
    const theirs = (text) => text.replace('hello', 'something else');
    for (const [what, change] of Object.entries({
      'alone': (text) => text, 'with a new one before it': elsewhereIn['a new diagram before it'], 'with its heading': elsewhereIn['its heading'], 'with all others': elsewhereIn['another diagram'],
      'with all others, and a new one': (text) => NEW + elsewhereIn['another diagram'](text)
    })) {
      await check(`the diagram itself, ${what}: asked about, and nothing else is replaced`, async () => {
        await opensDiagram(1);
        await type(mine);
        const now = theirs(change(GUIDE));
        disk.write('guide.md', now);
        const writes = disk.writes;
        save();
        await until(conflict, 'the question');
        equal([conflict(), disk.writes - writes], ['\u201cguide.md\u201d has changed on disk', 0], 'the question and the writes');
        ok($('conflict-body').textContent.includes('the diagram \u201cTalk\u201d') && $('conflict-body').textContent.includes('The rest of the file stays as it is'), `it says ${$('conflict-body').textContent}`);
        $('conflict-review').click();
        const shown = $('conflict-diff').innerText;
        ok(shown.includes('something else') && shown.includes('more') && !shown.includes('Cart'), `it shows ${shown}`);
        $('conflict-replace').click();
        await guideHas(inGuide(indented(THEIRS), indented(mine), now));
      });
    }
    await check('Reload opens the diagram as it is there, and Save goes on from it', async () => {
      await opensDiagram(1);
      await type(mine);
      const now = theirs(elsewhereIn['a new diagram before it'](GUIDE));
      disk.write('guide.md', now);
      save();
      await until(conflict, 'the question');
      $('conflict-reload').click();
      await settledOn(THEIRS);
      equal([$('doc-name').textContent, diagramName(), disk.read('guide.md') === now], ['guide.md', 'Talk', true], 'the document, and the file being as it was');
      await until(async () => (await putAside()).includes(mine), 'my text, kept as another draft');
      await type(THEIRS + '\n  Ben->>Anna: again');
      save();
      await guideHas(inGuide(indented(THEIRS), indented(THEIRS + '\n  Ben->>Anna: again'), now));
    });
    await check('a change while the question is open is asked about again', async () => {
      await opensDiagram(1);
      await type(mine);
      disk.write('guide.md', theirs(GUIDE));
      save();
      await until(conflict, 'the question');
      const last = theirs(GUIDE).replace('something else', 'the last word');
      disk.write('guide.md', last);
      $('conflict-replace').click();
      await until(() => /again/.test(conflict() || ''), 'the second question');
      equal(disk.read('guide.md') === last, true, 'the file being as it was');
      // Only text around it changes now: that is no reason to ask a third time.
      disk.write('guide.md', last.replace('Two spaces', 'Other words'));
      $('conflict-replace').click();
      await guideHas(inGuide(indented(TALK.replace('hello', 'the last word')), indented(mine), last.replace('Two spaces', 'Other words')));
    });
    await check('the same edit made there needs no question', async () => {
      await opensDiagram(1);
      await type(mine);
      const now = inGuide(indented(TALK), indented(mine));
      disk.write('guide.md', now);
      save();
      await guideHas(now);
      equal(conflict(), null, 'the question');
    });
    // Where it can't be told which one it is, nothing is written.
    const gone = (text) => text.replace(/ {3}```mermaid[^]*? {3}```\n/, '');
    for (const [what, change] of Object.entries({
      'it is gone': gone,
      'it is gone, and another one is in its place': (text) => gone(text).replace(CART, 'pie\n  "B" : 2').replace('1. First', '1. First\n\n```mermaid\n' + CART + '\n```'),
      'it is gone, and the next one was changed': (text) => gone(text).replace('Open --> Closed', 'Open --> Shut'),
      'it is gone, and the one next to it under its heading was changed': (text) => gone(text).replace('### States', NEW.replace('"A"', '"Other"') + '### States'),
      'it, its heading and those around it were changed': (text) => NEW + theirs(text).replace('## Talk', '## Conversation').replace('Cart --> Pay', 'Cart --> Till').replace('Open --> Closed', 'Open --> Shut')
    })) {
      await check(`${what}: nothing is written`, async () => {
        // In one case, there is a second diagram under its heading.
        const text = what.includes('under its heading') ? GUIDE.replace('### States', NEW + '### States') : GUIDE;
        await opensDiagram(1, text);
        await type(mine);
        const now = change(text === GUIDE ? GUIDE : GUIDE.replace('Cart --> Pay', 'Cart --> Till').replace('Open --> Closed', 'Open --> Shut')), writes = disk.writes;
        ok(now !== text && !now.includes(indented(TALK)), 'it is still there');
        disk.write('guide.md', now);
        save();
        if (what === 'it is gone') {
          await until(conflict, 'the question');
          equal(conflict(), 'The diagram isn\u2019t found in \u201cguide.md\u201d', 'the question');
          $('conflict-retry').click();
          await wait(50);
          await until(conflict, 'the question again');
          $('conflict-cancel').click();
        } else {
          await until(which, 'the choice');
          equal([which(), document.activeElement.id, isOpen('blocks-copy')], ['Where does \u201cTalk\u201d go?', 'blocks-cancel', true], 'the question, the focus and the copy');
          ok(!offered().some((one) => one.includes('as you last saved it')), `it offers ${offered()}`);
          $('blocks-cancel').click();
        }
        await wait(50);
        equal([disk.writes - writes, disk.read('guide.md') === now, source(), $('st-doc').textContent], [0, true, mine, 'Unsaved changes'], 'the writes, the file being as it was, the text and the status');
      });
    }
    await check('of two that are alike, the right one is written', async () => {
      const twice = `# A\n\n\`\`\`mermaid\n${CART}\n\`\`\`\n\n# B\n\n\`\`\`mermaid\n${CART}\n\`\`\`\n`;
      for (const n of [0, 1]) {
        await opensDiagram(n, twice);
        await type(SMALL);
        disk.write('guide.md', twice.replace('# A', NEW + '# A'));
        save();
        const parts = twice.replace('# A', NEW + '# A').split(CART);
        await guideHas(n ? parts[0] + CART + parts[1] + SMALL + parts[2] : parts[0] + SMALL + parts[1] + CART + parts[2]);
      }
      // With the other one changed there, its heading still says which it is.
      await opensDiagram(1, twice);
      await type(SMALL);
      const now = twice.replace('Cart --> Pay', 'Cart --> Till');
      disk.write('guide.md', now);
      save();
      await guideHas(now.replace(CART, SMALL));
    });
  });

  // Diagrams that are the same to the letter, as when a section was copied to begin another one. Each part has
  // its headings and the words around the diagram.
  const which = () => (isOpen('modal-blocks') && !$('blocks-copy').hidden ? $('blocks-title').textContent : null);
  const offered = () => blocks().map((one) => `${one.querySelector('b').textContent} | ${one.querySelector('small').textContent}`);
  const part = (title, { body = CART, before = '', after = '', info = 'mermaid' } = {}) => [title, before, `\`\`\`${info}\n${body}\n\`\`\``, after].filter(Boolean).join('\n\n') + '\n\n';
  const MY_CART = CART + '\n  Pay --> Mine';
  test('Markdown: diagrams that are the same', onDisk, async (check) => {
    await begin();
    disk.permission = 'granted';
    noSavePicker();
    // Opens the n-th, edits it, has the file changed, and saves.
    const edits = async (n, was, now) => {
      if (which()) $('blocks-cancel').click();
      await opensDiagram(n, was);
      await type(MY_CART);
      await disk.write('guide.md', now);
      disk.writes = 0;
      save();
      await until(() => which() || conflict() || $('st-doc').textContent === 'Saved to file', 'an end');
    };
    const [B, R] = ['## Billing', '## Review'];
    // What the file was, what it is then, and what it has to be in the end, without a question.
    const right = {
      'the sections changed places': [0, part(B) + part(R), part(R) + part(B), part(R) + part(B, { body: MY_CART })],
      'the same, for the other one': [1, part(B) + part(R), part(R) + part(B), part(R, { body: MY_CART }) + part(B)],
      'one was added before both': [1, part(B) + part(R), part('## New') + part(B) + part(R), part('## New') + part(B) + part(R, { body: MY_CART })],
      'the first one is gone': [1, part(B) + part(R), part(R), part(R, { body: MY_CART })],
      'the other one was changed': [0, part(B) + part(R), part(B) + part(R, { body: TALK }), part(B, { body: MY_CART }) + part(R, { body: TALK })],
      'the headings are the same, under others': [0, part('# One\n\n### Flow') + part('# Two\n\n### Flow'), part('# Two\n\n### Flow') + part('# One\n\n### Flow'), part('# Two\n\n### Flow') + part('# One\n\n### Flow', { body: MY_CART })],
      'its heading was changed, and the words are the same': [0, part(B, { before: 'How we bill.' }) + part(R, { before: 'How we review.' }), part(R, { before: 'How we review.' }) + part('## Invoices', { before: 'How we bill.' }), part(R, { before: 'How we review.' }) + part('## Invoices', { before: 'How we bill.', body: MY_CART })],
      'two under one heading changed places, with the words before them': [0, part(B, { before: 'First.' }) + part('Second.'), part(B, { before: 'Second.' }) + part('First.'), part(B, { before: 'Second.' }) + part('First.', { body: MY_CART })],
      'two in sections of the same name, with other parts below': [1, part(B, { after: '### A' }) + part(B, { after: '### B' }), part(B, { after: '### B' }) + part(B, { after: '### A' }), part(B, { after: '### B', body: MY_CART }) + part(B, { after: '### A' })],
      'the words around both were changed': [1, part(B, { before: 'One.' }) + part(R, { before: 'Two.' }), part(B, { before: 'One!' }) + part(R, { before: 'Two!' }), part(B, { before: 'One!' }) + part(R, { before: 'Two!', body: MY_CART })],
      'without any heading, only its own words changed': [1, part('One.') + part('Two.'), part('One.') + part('Two!'), part('One.') + part('Two!', { body: MY_CART })],
      'it has a name, and moved under another heading': [0, part(B, { info: 'mermaid {#bill}' }) + part(R), part(R) + part('## Other') + part('## Money', { info: '{.mermaid #bill}' }), part(R) + part('## Other') + part('## Money', { info: '{.mermaid #bill}', body: MY_CART })],
      'the other one has a name': [1, part('One.', { info: 'mermaid {#one}' }) + part('Two.'), part('Three.') + part('Four.', { info: 'mermaid {#one}' }), null]
    };
    for (const [what, [n, was, now, end]] of Object.entries(right)) {
      await check(`${what}: ${end ? 'the right one is written' : 'only the other one is offered'}`, async () => {
        await edits(n, was, now);
        if (!end) { equal([which(), blocks().length], ['Where does \u201cDiagram 2\u201d go?', 1], 'the question, and what it offers'); return; }
        equal([which(), conflict(), disk.read('guide.md'), disk.writes], [null, null, end, 1], 'the questions, the file and the writes');
      });
    }
    // Where it can't be told, it asks, and what is chosen is written.
    const unsure = {
      'its section is gone, and another one is new': [0, part(B) + part(R), part(R) + part('## Other'), 1],
      'its heading was changed': [0, part(B) + part(R), part('## Invoices') + part(R), 0],
      'heading and words say something else': [0, part(B, { before: 'How we bill.' }) + part(R, { before: 'How we review.' }), part(B, { before: 'How we review.' }) + part(R, { before: 'How we bill.' }), 1],
      'there are two under its heading now': [0, part(B) + part(R), part(B) + part('Copied.') + part(R), 0],
      'two with nothing to tell them apart, and one is new': [1, part('') + part(''), part('') + part('') + part(''), 2],
      'two with the words after them changed places': [0, part('', { after: 'Figure 1' }) + part('', { after: 'Figure 2' }), part('', { after: 'Figure 2' }) + part('', { after: 'Figure 1' }), 1],
      'its name is there twice': [0, part(B, { info: 'mermaid {#bill}' }) + part(R), part(B, { info: 'mermaid {#bill}' }) + part(R, { info: 'mermaid {#bill}' }), 1]
    };
    for (const [what, [n, was, now, choice]] of Object.entries(unsure)) {
      await check(`${what}: it asks, and nothing is written before that`, async () => {
        await edits(n, was, now);
        ok(which(), `it didn't ask, and the file is ${disk.read('guide.md')}`);
        equal([disk.read('guide.md') === now, disk.writes, $('st-doc').textContent], [true, 0, 'Unsaved changes'], 'the file being as it was, the writes and the status');
        ok(offered().every((one) => one.endsWith('as you last saved it')) && $('blocks-intro').textContent.includes('Nothing was written yet'), `it offers ${offered()} and says ${$('blocks-intro').textContent}`);
        blocks()[choice].click();
        await until(() => $('st-doc').textContent === 'Saved to file', 'the save');
        const pieces = now.split(CART);   // all of them have this text
        equal([disk.read('guide.md'), disk.writes, conflict()], [pieces.slice(0, choice + 1).join(CART) + MY_CART + pieces.slice(choice + 1).join(CART), 1, null], 'the file, the writes and the question about a change');
        // From here on, it is that one.
        await type(MY_CART + '\n  %% on');
        save();
        await until(() => disk.read('guide.md').includes('%% on') && $('st-doc').textContent === 'Saved to file', 'the next save');
        equal([which(), disk.writes], [null, 2], 'the question and the writes');
      });
    }
    await check('the choice shows the headings above, and the name in the bar follows it', async () => {
      const was = part('# Guide\n\n## Billing\n\n### Flow') + part('## Review\n\n### Flow'), now = was.replace('## Billing', '## Invoices');
      await edits(0, was, now);
      equal([offered().map((one) => one.split(' | ')[0]), which()], [['Guide \u203a Invoices \u203a Flow', 'Guide \u203a Review \u203a Flow'], 'Where does \u201cFlow\u201d go?'], 'what it offers, and the question');
      blocks()[0].click();
      await until(() => $('st-doc').textContent === 'Saved to file', 'the save');
      equal(disk.read('guide.md'), now.replace(CART, MY_CART), 'the file');
    });
    await check('Save a copy, there as well', async () => {
      const now = part(R) + part('## Other');
      await edits(0, part(B) + part(R), now);
      $('blocks-copy').click();
      equal(await putsCopy('kept.mmd'), 'guide-1-copy.mmd', 'the name offered');
      await until(() => disk.read('kept.mmd') === MY_CART, 'the copy');
      equal([disk.read('guide.md') === now, $('doc-name').textContent, $('st-doc').textContent], [true, 'guide.md', 'Unsaved changes'], 'the file being as it was, the name and the status');
    });
    await check('one with another text is asked about once more', async () => {
      const now = part('## Invoices', { body: TALK }) + part('## Checks', { body: OPENS });
      await edits(0, part(B) + part(R), now);
      ok(offered().length === 2 && offered().every((one) => one.endsWith('another text than you last saved')), `it offers ${offered()}`);
      blocks()[1].click();
      await until(conflict, 'the question about the change');
      equal([conflict(), $('conflict-body').textContent.includes('\u201cChecks\u201d'), disk.read('guide.md') === now], ['\u201cguide.md\u201d has changed on disk', true, true], 'the question, the heading in it, and the file being as it was');
      $('conflict-replace').click();
      await guideHas(now.replace(OPENS, MY_CART));
    });
    await check('its text was changed, and the old one kept elsewhere: it asks', async () => {
      const now = part(B, { body: TALK }) + part(R, { body: OPENS }) + part('## Before', { body: CART });
      await edits(0, part(B) + part(R, { body: OPENS }), now);
      equal([offered().map((one) => one.replace(/ \| .* \u00b7 /, ' | ')), disk.read('guide.md') === now], [['Billing | another text than you last saved', 'Before | as you last saved it'], true], 'what it offers, and the file being as it was');
      $('blocks-cancel').click();
    });
    await check('changed, and under another heading: the question says so', async () => {
      const now = part('# A', { body: OPENS }) + part('## Invoices', { body: TALK }) + part('# C', { body: SMALL });
      await edits(1, part('# A', { body: OPENS }) + part(B) + part('# C', { body: SMALL }), now);
      ok(conflict() && $('conflict-body').textContent.includes('It is under \u201cInvoices\u201d now.'), `it says ${$('conflict-body').textContent}`);
      $('conflict-cancel').click();
    });
    await check('opening a file with headings that are the same shows those above', async () => {
      await disk.write('guide.md', part('# One\n\n## Flow') + part('# Two\n\n## Flow') + part('## End'));
      window.showOpenFilePicker = async () => [new DiskFile('guide.md')];
      command('file.open');
      await until(() => isOpen('modal-confirm') || isOpen('modal-blocks'), 'a question');
      if (isOpen('modal-confirm')) { $('confirm-ok').click(); await until(() => isOpen('modal-blocks'), 'the list'); }
      equal([offered().map((one) => one.split(' | ')[0]), $('blocks-title').textContent, isOpen('blocks-copy')], [['One \u203a Flow', 'Two \u203a Flow', 'End'], 'Choose a diagram', false], 'the list');
      $('blocks-cancel').click();
    });
  });

  // A name in the fence says which diagram it is, more than its text or its place. When it is gone, the same text
  // somewhere else can be another diagram, so nothing is written there without a question.
  test('Markdown: a diagram whose name is gone', onDisk, async (check) => {
    await begin();
    disk.permission = 'granted';
    noSavePicker();
    const [B, S] = ['## Billing', '## Settlement'];
    const named = (name) => ({ info: `mermaid {#${name}}` });
    const opens = async (n, was) => { if (which()) $('blocks-cancel').click(); if (conflict()) $('conflict-cancel').click(); await opensDiagram(n, was); await type(MY_CART); };
    const saves = async () => { disk.writes = 0; save(); await until(() => which() || conflict() || $('st-doc').textContent === 'Saved to file', 'an end'); };
    const details = () => offered().map((one) => one.replace(/ \| .*? starts on line \d+/, ''));
    await check('reported: another name, and the same text', async () => {
      const now = part(S, named('settlement'));
      await opens(0, part(B, named('billing')));
      await disk.write('guide.md', now);
      await saves();
      equal([which(), details(), disk.read('guide.md') === now, disk.writes, $('st-doc').textContent], ['Where does \u201cBilling\u201d go?', ['Settlement \u00b7 named #settlement \u00b7 as you last saved it'], true, 0, 'Unsaved changes'], 'the question, what it offers, the file being as it was, the writes and the status');
      equal($('blocks-intro').textContent, '\u201cguide.md\u201d has changed, and no diagram in it is named #billing any more. So the editor can\u2019t tell for certain which one you are editing. Nothing was written yet. Choose where to save it, or save a copy.', 'what it says');
      $('blocks-cancel').click();
      await until(() => !which(), 'the question to close');
      equal([disk.read('guide.md') === now, source(), $('st-doc').textContent], [true, MY_CART, 'Unsaved changes'], 'the file, the text and the status after Cancel');
      await saves();
      equal(which(), 'Where does \u201cBilling\u201d go?', 'the question at the next save');
      blocks()[0].click();
      await until(() => $('st-doc').textContent === 'Saved to file', 'the save');
      equal([disk.read('guide.md'), disk.writes, conflict()], [part(S, { ...named('settlement'), body: MY_CART }), 1, null], 'the file, the writes and another question');
      await type(MY_CART + '\n  %% on');
      await saves();
      equal([which(), disk.read('guide.md').includes('%% on')], [null, true], 'the next save, as it is that one now');
    });
    await check('looking at the file in between makes no difference', async () => {
      const now = part(S, named('settlement'));
      await opens(0, part(B, named('billing')));
      await disk.write('guide.md', now);
      for (let i = 0; i < 2; i++) { window.dispatchEvent(new Event('focus')); await wait(150); }
      await saves();
      equal([which(), disk.read('guide.md') === now], ['Where does \u201cBilling\u201d go?', true], 'the question, and the file being as it was');
    });
    // What the file was, which one is open, and what it is then. All of these ask, and offer just these.
    const same = 'as you last saved it', other = 'another text than you last saved';
    const asks = {
      'another name in the same place': [part(B, named('billing')), 0, part(B, named('settlement')), [`Billing \u00b7 named #settlement \u00b7 ${same}`]],
      'the name was taken off': [part(B, named('billing')), 0, part(B), [`Billing \u00b7 without a name \u00b7 ${same}`]],
      'beside others that have their names': [part('## A', named('a')) + part(B, named('billing')), 1, part('## A', named('a')) + part(S, named('settlement')), [`Settlement \u00b7 named #settlement \u00b7 ${same}`]],
      'another name, and another text': [part(B, named('billing')), 0, part(B, { ...named('settlement'), body: TALK }), [`Billing \u00b7 named #settlement \u00b7 ${other}`]],
      'the text is there with another name and without one': [part(B, named('billing')), 0, part(S, named('settlement')) + part(B), [`Settlement \u00b7 named #settlement \u00b7 ${same}`, `Billing \u00b7 without a name \u00b7 ${same}`]],
      'two had the name, and none has it now': [part(B, named('billing')) + part('## More', { ...named('billing'), body: OPENS }), 0, part(B, named('settlement')) + part('## More', { ...named('settled'), body: OPENS }), [`Billing \u00b7 named #settlement \u00b7 ${same}`]],
      'a name that differs only in capitals': [part(B, named('billing')), 0, part(B, named('Billing')), [`Billing \u00b7 named #Billing \u00b7 ${same}`]],
      'names in Greek': [part(B, named('\u03c4\u03b9\u03bc\u03ae')), 0, part(S, named('\u03c4\u03ad\u03bb\u03bf\u03c2')), [`Settlement \u00b7 named #\u03c4\u03ad\u03bb\u03bf\u03c2 \u00b7 ${same}`]],
      'names that begin alike': [part(B, named('bill-\u03b1')), 0, part(S, named('bill-\u03b2')), [`Settlement \u00b7 named #bill-\u03b2 \u00b7 ${same}`]],
      'names beside a title with a # in it': [part(B, { info: 'mermaid {#billing title="Step #1"}' }), 0, part(S, { info: 'mermaid {#settlement title="Step #1"}' }), [`Settlement \u00b7 named #settlement \u00b7 ${same}`]],
      'names written as id': [part(B, { info: '{.mermaid id="billing"}' }), 0, part(S, { info: '{.mermaid id="settlement"}' }), [`Settlement \u00b7 named #settlement \u00b7 ${same}`]],
      'it got the name of another one, and its text is there once more': [part(B) + part('## A', { ...named('a'), body: OPENS }), 0, part('## New') + part(B, named('a')) + part('## A', { ...named('a'), body: OPENS }), [`New \u00b7 ${same}`, `Billing \u00b7 named #a \u00b7 ${same}`]],
      'it had no name, and has one now under another heading': [part(B), 0, part(S, named('settlement')), [`Settlement \u00b7 named #settlement \u00b7 ${same}`]]
    };
    for (const [what, [was, n, now, list]] of Object.entries(asks)) {
      await check(`${what}: it asks`, async () => {
        await opens(n, was);
        await disk.write('guide.md', now);
        await saves();
        equal([!!which(), details(), disk.read('guide.md') === now, disk.writes], [true, list, true, 0], `the question, what it offers, the file being as it was and the writes, as it is ${JSON.stringify(disk.read('guide.md'))}`);
      });
    }
    // And these don't, as the name says enough.
    const right = {
      'the name is there, under another heading and with other words': [part(B, named('billing')), 0, part('## New', { ...named('billing'), before: 'Words.' }) + part(B, named('settlement')), 0],
      'the name is written in another way': [part(B, named('billing')), 0, part(B, { info: '{.mermaid .wide id=billing title="Step #1"}' }), 0],
      'it got a name where it is': [part(B), 0, part(B, named('billing')), 0],
      'the names of others changed': [part('## A', named('a')) + part(B, named('billing')), 1, part('## A', named('b')) + part(B, named('billing')), 1]
    };
    for (const [what, [was, n, now, at]] of Object.entries(right)) {
      await check(`${what}: it is written`, async () => {
        await opens(n, was);
        await disk.write('guide.md', now);
        await saves();
        const pieces = now.split(CART);
        equal([which(), conflict(), disk.read('guide.md'), disk.writes], [null, null, pieces.slice(0, at + 1).join(CART) + MY_CART + pieces.slice(at + 1).join(CART), 1], 'the questions, the file and the writes');
      });
    }
    await check('one with another\u2019s name isn\u2019t offered, and never written', async () => {
      const now = part(B, { ...named('a'), body: SMALL });
      await opens(1, part('## A', { ...named('a'), body: OPENS }) + part(B));
      await disk.write('guide.md', now);
      await saves();
      equal([which(), conflict(), disk.read('guide.md') === now], [null, 'The diagram isn\u2019t found in \u201cguide.md\u201d', true], 'the questions, and the file being as it was');
      $('conflict-cancel').click();
    });
    await check('it can be saved as a copy instead', async () => {
      const now = part(S, named('settlement'));
      await opens(0, part(B, named('billing')));
      await disk.write('guide.md', now);
      await saves();
      $('blocks-copy').click();
      await putsCopy('billing.mmd');
      await until(() => disk.read('billing.mmd') === MY_CART, 'the copy');
      equal([disk.read('guide.md') === now, $('st-doc').textContent], [true, 'Unsaved changes'], 'the file being as it was, and the status');
    });
    await check('going to another diagram asks first as well', async () => {
      const now = part(S, named('settlement')) + part('## End', { body: OPENS });
      await opens(0, part(B, named('billing')) + part('## End', { body: OPENS }));
      await disk.write('guide.md', now);
      altKey('PageDown');
      await until(() => isOpen('modal-confirm'), 'the question about the edits');
      $('confirm-ok').click();
      await until(() => which(), 'the question about the place');
      equal(disk.read('guide.md') === now, true, 'the file being as it was');
      $('blocks-cancel').click();
      await until(() => !which(), 'the question to close');
      equal(source(), MY_CART, 'the text');
    });
  });
  test('Markdown: a diagram whose name is gone, after a restart', onDisk, async () => {
    await begin();
    disk.permission = 'granted';
    await opensDiagram(0, part('## Billing', { info: 'mermaid {#billing}' }) + part('## Review', { body: OPENS }));
    await type(MY_CART);
    await until(() => $('st-save').textContent === 'Draft saved locally' && saved().code === MY_CART, 'the draft');
    disk.write('guide.md', part('## Settlement', { info: 'mermaid {#settlement}' }) + part('## Review', { body: OPENS }));
  }, async (check) => {
    await begin();
    await linkChecked();
    await check('it asks', async () => {
      const now = disk.read('guide.md');
      save();
      await until(() => which() || conflict() || $('st-doc').textContent === 'Saved to file', 'an end');
      equal([which(), disk.read('guide.md') === now], ['Where does \u201cBilling\u201d go?', true], 'the question, and the file being as it was');
    });
  });

  // After a restart, a diagram is still known by its headings. A draft of 2.9.0 has only the last one of its
  // own: that is how the second one is written here.
  test('Markdown: diagrams that are the same, across restarts', { ...onDisk, before: () => {
    useDisk();
    if (step !== 2) return;
    const { stringify } = JSON;
    JSON.stringify = (value, ...rest) => {
      if (!value || !value.block || !value.block.paths) return stringify(value, ...rest);
      const { paths, nears, ids, ...block } = value.block;
      return stringify({ ...value, block }, ...rest);
    };
  } }, ...['as it is written now', 'of version 2.9.0'].flatMap((what) => [async () => {
    await begin();
    disk.permission = 'granted';
    await opensDiagram(0, part('## Billing') + part('## Review'));
    await type(MY_CART);
    await until(() => $('st-save').textContent === 'Draft saved locally' && saved().code === MY_CART, 'the draft');
    equal(!!saved().block.paths, what !== 'of version 2.9.0', 'the headings being in the draft');
    disk.write('guide.md', part('## Review') + part('## Billing'));
  }, async (check) => {
    await begin();
    await linkChecked();
    await check(`a draft ${what}: the right one is written`, async () => {
      save();
      await until(() => which() || conflict() || $('st-doc').textContent === 'Saved to file', 'an end');
      equal([which(), disk.read('guide.md')], [null, part('## Review') + part('## Billing', { body: MY_CART })], 'the question and the file');
    });
  }]));
  // Sections with only two different diagrams and few words and titles, so that many are the same. They are
  // moved, renamed, changed and taken out. What is written without a question has to be the one that was
  // open, or the one that has all that was known of it: its headings and its words, or a text that no other
  // has or had. Some have names. These come, go and change too, and then only the one with its name is written.
  test('Markdown: random sections with the same diagrams', onDisk, async (check) => {
    await begin();
    disk.permission = 'granted';
    noSavePicker();
    let seed = 20261223;
    const chance = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    const pick = (list) => list[chance(list.length)];
    const results = { saved: 0, asked: 0, changed: 0, lost: 0 };
    let fresh = 0;
    const section = () => ({ parent: pick(['# One', '# Two']), title: pick(['## Flow', '## Flow', '## Steps', '## Notes']), before: pick(['', '', 'Some words.', 'Other words.', 'More words.']), after: pick(['', '', '', 'The end of it.']), body: pick([CART, CART, OPENS]), id: pick(['', '', '', 'a', 'b', 'c']) });
    const write = (all) => all.map((one) => part(`${one.parent}\n\n${one.title}`, { ...one, info: one.id ? `mermaid {#${one.id}}` : 'mermaid' })).join('');
    const names = { kept: 0, gone: 0 };
    const known = (one) => [one.parent, one.title].join();
    const words = (one) => [one.before, one.after].join();
    await check('150 of them', async () => {
      for (let round = 0; round < 150; round++) {
        const all = Array.from({ length: 2 + chance(5) }, section), own = all[chance(all.length)];
        await opensDiagram(all.indexOf(own), write(all));
        enter(own.body + '\n  %% mine');
        const isOnly = () => all.filter((one) => one.body === own.body).length === 1;
        const was = { known: known(own), words: words(own), body: own.body, isOnly: isOnly(), id: own.id, ids: all.map((one) => one.id).filter(Boolean) };
        let isTouched = false;
        for (let k = chance(4); k > 0; k--) {
          isTouched = true;
          const i = chance(all.length), what = chance(8);
          if (what > 5) (chance(2) ? all[i] : own).id = pick(['', 'a', 'b', 'd', 'e']);
          else if (what < 2) all.splice(chance(all.length), 0, ...all.splice(i, 1));
          else if (what === 2 && all.length > 1) all.splice(i, 1);
          else if (what === 3) all.splice(i, 0, section());
          else if (what === 4) all[i].title = `## Fresh ${++fresh}`;
          else all[i].before = pick(['New words.', 'Some words.', '']);
        }
        const now = write(all), at = `round ${round}`;
        if (was.id) names[all.some((one) => one.id === was.id) ? 'kept' : 'gone']++;
        await disk.write('guide.md', now);
        save();
        await until(() => which() || conflict() || $('st-doc').textContent === 'Saved to file', `an end of ${at}`);
        if (which() || conflict()) {
          results[which() ? 'asked' : /isn/.test(conflict()) ? 'lost' : 'changed']++;
          equal(disk.read('guide.md') === now, true, `the file being as it was in ${at}`);
          ok(isTouched, `${at}: it asked, though nothing was changed`);
          $(which() ? 'blocks-cancel' : 'conflict-cancel').click();
          continue;
        }
        results.saved++;
        const written = all.filter((one) => { const { body } = one; one.body = was.body + '\n  %% mine'; const is = body === was.body && write(all) === disk.read('guide.md'); one.body = body; return is; });
        equal(written.length > 0, true, `${at}: only the diagram being written`);
        // Whatever else speaks for it: a name that it had is still there, and another one is no known one.
        const isNamed = (one) => (was.id ? one.id === was.id : !one.id || (!was.ids.includes(one.id) && known(one) === was.known));
        ok(written.some(isNamed), `${at}: written to the one named \u201c${written[0].id}\u201d, and it was \u201c${was.id}\u201d: ${JSON.stringify(now)}`);
        const isIt = (one) => one === own || (was.id && one.id === was.id && [was.ids, all.map((two) => two.id)].every((ids) => ids.filter((id) => id === was.id).length === 1)) || (was.isOnly && isOnly()) || (known(one) === was.known && (words(one) === was.words || !all.some((two) => two.body === was.body && known(two) === was.known && words(two) === was.words)));
        ok(written.some(isIt), `${at}: written to ${known(written[0])}, not ${was.known}: ${JSON.stringify(now)}`);
      }
      ok(results.saved > 50 && results.asked > 25 && names.kept > 20 && names.gone > 8, `too few of a kind: ${JSON.stringify({ ...results, ...names })}`);
      return JSON.stringify({ ...results, ...names });
    });
  });

  // Many files and changes at random. Every diagram has a name in it, that the editor knows nothing of, so
  // the check can tell which one it is. Whatever happens, a save changes that one or nothing.
  test('Markdown: random files and changes', onDisk, async (check) => {
    await begin();
    disk.permission = 'granted';
    noSavePicker();
    let seed = 20261222;
    const chance = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    const pick = (list) => list[chance(list.length)];
    let names = 0;
    const words = () => Array.from({ length: 1 + chance(3) }, () => pick(['one', 'two  ', '\u03c4\u03c1\u03af\u03b1', '`four`', '- five', ''])).join('\n');
    const diagram = () => ({ kind: 'diagram', name: ++names, indent: pick(['', '', '  ', '\t']), fence: pick(['```', '~~~', '````']), body: `flowchart LR\n  N${names} --> ${pick(['A', 'B'])}${pick(['', '\n', '\n\n  C --> D'])}`, after: pick(['', '', '\n']) });
    const text = () => ({ kind: 'text', text: pick(['# Title ' + chance(4), '## Part ' + chance(4), words(), '```js\nlet a;\n```']) });
    const write = (parts, lineEnd) => parts.map((part) => (part.kind === 'text' ? part.text : `${part.indent}${part.fence}mermaid\n${part.body.trimEnd().replace(/^(?=.)/gm, part.indent)}\n${part.after}${part.indent}${part.fence}`)).join('\n').replace(/\n/g, lineEnd);
    const results = { saved: 0, asked: 0, lost: 0 };
    await check('80 of them', async () => {
      for (let round = 0; round < 80; round++) {
        const lineEnd = pick(['\n', '\n', '\r\n']);
        const parts = Array.from({ length: 3 + chance(8) }, () => (chance(2) ? diagram() : text()));
        while (parts.filter((part) => part.kind === 'diagram').length < 2) parts.splice(chance(parts.length + 1), 0, diagram());
        const all = parts.filter((part) => part.kind === 'diagram');
        const n = chance(all.length), own = all[n];
        await opensDiagram(n, write(parts, lineEnd));
        const at = `round ${round}`;
        equal(source(), own.body.trimEnd(), `the source in ${at}`);
        const mine = own.body.trimEnd() + pick(['\n  E --> F', '\n\n  %% \u03c4\u03ad\u03bb\u03bf\u03c2', '\n  G --> H\n']);
        enter(mine);
        // What happens elsewhere: up to four changes.
        let isGone = false, isChanged = false;
        for (let k = chance(5); k > 0; k--) {
          const i = !isGone && !chance(5) ? parts.indexOf(own) : chance(parts.length), part = parts[i];
          const what = chance(5);
          if (what === 0) parts.splice(i, 0, diagram());
          else if (what === 1) parts.splice(i, 0, text());
          else if (what === 2 && parts.length > 2) { parts.splice(i, 1); if (part === own) isGone = true; }
          else if (what === 3) { if (part.kind === 'text') part.text = words(); else { part.body += '\n  X --> Y' + k; if (part === own) isChanged = true; } }
          else if (what === 4) parts.splice(chance(parts.length), 0, ...parts.splice(i, 1));
        }
        const now = write(parts, lineEnd);
        await disk.write('guide.md', now);
        save();
        await until(() => which() || conflict() || $('st-doc').textContent === 'Saved to file', `an end of ${at}`);
        if (which() || conflict()) {
          results[which() || /isn/.test(conflict()) ? 'lost' : 'asked']++;
          equal(disk.read('guide.md') === now, true, `the file being as it was in ${at}`);
          // It is only asked when there is a reason: not when the diagram is there as it was. Only one that was
          // moved out of its section, with another one there that is new, can be asked about too.
          ok(isGone || isChanged || (which() && offered().some((one) => one.includes('as you last saved it'))), `${at}: asked "${which() || conflict()}" about a diagram that is there as it was`);
          $(which() ? 'blocks-cancel' : 'conflict-cancel').click();
        } else {
          results.saved++;
          ok(!isGone && !isChanged, `${at}: written without a question, though it was ${isGone ? 'gone' : 'changed'}`);
          own.body = mine;
          equal(disk.read('guide.md'), write(parts, lineEnd), `the file in ${at}`);
        }
      }
      ok(results.saved > 30 && results.asked > 3 && results.lost > 3, `too few of a kind: ${JSON.stringify(results)}`);
    });
  });

  test('Markdown: from one diagram to another', onDisk, async (check) => {
    await begin();
    disk.permission = 'granted';
    noSavePicker();
    const list = () => blocks().map((one) => [one.querySelector('b').textContent, one.getAttribute('aria-current')]);
    const alt = altKey;
    await check('the button lists them, and shows which is open', async () => {
      await opensDiagram(0);
      $('block-btn').click();
      await until(() => isOpen('modal-blocks'), 'the list');
      equal([list(), document.activeElement === blocks()[0]], [[['Shop', 'true'], ['Talk', null], ['States', null]], true], 'the list, and where the keyboard is');
      blocks()[0].click();
      await wait(100);
      equal([isOpen('modal-blocks'), source(), diagramName()], [false, CART, 'Shop'], 'the document after choosing the one that is open');
    });
    await check('another one opens at once when nothing is unsaved', async () => {
      $('block-btn').click();
      await until(() => isOpen('modal-blocks'), 'the list');
      blocks()[2].click();
      await settledOn(OPENS);
      equal([$('doc-name').textContent, diagramName(), $('st-doc').textContent, $('block-says').textContent], ['guide.md', 'States', 'Saved to file', '\u201cStates\u201d in \u201cguide.md\u201d is open'], 'the document');
    });
    await check('with the keyboard, to the first and the last', async () => {
      alt('PageUp');
      await settledOn(TALK);
      alt('PageUp');
      await settledOn(CART);
      clearToasts();
      alt('PageUp');
      await until(() => toasts().length, 'a message');
      equal([source(), toasts()[0].includes('This is the first diagram in guide.md')], [CART, true], 'the document and the message');
      alt('PageDown');
      await settledOn(TALK);
    });
    await check('Undo doesn\u2019t bring back the diagram before', async () => {
      document.execCommand('undo');
      equal(source(), TALK, 'the source');
    });
    const mine = TALK + '\n  Anna->>Ben: more';
    await check('unsaved edits: Cancel stays', async () => {
      await type(mine);
      alt('PageDown');
      await until(() => isOpen('modal-confirm'), 'the question');
      equal([$('confirm-title').textContent, ['confirm-cancel', 'confirm-alt', 'confirm-ok'].map((id) => $(id).textContent), $('confirm-ok').className], ['Save \u201cTalk\u201d first?', ['Cancel', 'Don\u2019t save', 'Save and go on'], 'btn btn-primary'], 'the question');
      $('confirm-cancel').click();
      await wait(100);
      equal([source(), diagramName(), disk.read('guide.md') === GUIDE], [mine, 'Talk', true], 'the document, and the file being as it was');
    });
    await check('Save and go on', async () => {
      alt('PageDown');
      await until(() => isOpen('modal-confirm'), 'the question');
      $('confirm-ok').click();
      await settledOn(OPENS);
      equal([diagramName(), disk.read('guide.md')], ['States', inGuide(indented(TALK), indented(mine))], 'the diagram and the file');
    });
    await check('Don\u2019t save', async () => {
      const before = disk.read('guide.md');
      await type(OPENS + '\n  Closed --> [*]');
      alt('PageUp');
      await until(() => isOpen('modal-confirm'), 'the question');
      $('confirm-alt').click();
      await settledOn(mine);
      equal(disk.read('guide.md') === before, true, 'the file being as it was');
      alt('PageDown');
      await settledOn(OPENS);
    });
    await check('the question to discard, as for a new diagram, is red as before', async () => {
      await type(OPENS + '\n  Closed --> [*]');
      command('file.new');
      await until(() => isOpen('modal-confirm'), 'the question');
      equal([$('confirm-ok').className, $('confirm-body').textContent.startsWith('\u201cStates\u201d in \u201cguide.md\u201d has edits')], ['btn btn-danger', true], 'the button and the text');
      $('confirm-cancel').click();
      await type(OPENS);
    });
    await check('a save that is refused doesn\u2019t go on', async () => {
      const edited = OPENS + '\n  Closed --> [*]';
      await type(edited);
      const now = disk.read('guide.md').replace('Open --> Closed', 'Open --> Shut');
      disk.write('guide.md', now);
      alt('PageUp');
      await until(() => isOpen('modal-confirm'), 'the question');
      $('confirm-ok').click();
      await until(conflict, 'the question about the change');
      $('conflict-cancel').click();
      await wait(300);
      equal([source(), diagramName(), disk.read('guide.md') === now], [edited, 'States', true], 'the document, and the file being as it was');
    });
    await check('a save that is under way is waited for, and nothing is asked', async () => {
      await opensDiagram(0);
      const longer = CART + '\n  Pay --> Ship';
      await type(longer);
      const slow = holdsWrite();
      save();
      await until(() => disk.held === 1, 'the write to be under way');
      alt('PageDown');
      await wait(200);
      equal([source(), isOpen('modal-confirm')], [longer, false], 'the document meanwhile, and the question');
      slow.resolve();
      await settledOn(TALK);
      equal(disk.read('guide.md'), inGuide(CART, longer), 'the file');
    });
    await check('the file changes while the list is open: the one that was chosen opens', async () => {
      await opensDiagram(0);
      $('block-btn').click();
      await until(() => isOpen('modal-blocks'), 'the list');
      disk.write('guide.md', GUIDE.replace('## Talk', '```mermaid\npie\n  "A" : 1\n```\n\n## Talk'));
      blocks()[1].click();
      await settledOn(TALK);
      await type(TALK + '\n  Anna->>Ben: more');
      save();
      await guideHas(inGuide(indented(TALK), indented(TALK + '\n  Anna->>Ben: more'), GUIDE.replace('## Talk', '```mermaid\npie\n  "A" : 1\n```\n\n## Talk')));
    });
    await check('what was typed while the file is read is not lost', async () => {
      await opensDiagram(0);
      const held = holdsFile('file', 'guide.md');
      alt('PageDown');
      await until(() => held.asked, 'the file to be read');
      enter(CART + '\n  %% typed meanwhile');
      held.yes();
      disk.pause = async () => {};
      await until(() => isOpen('modal-confirm') || toasts().some((one) => one.includes('no other diagram was opened')), 'a question or a message');
      if (isOpen('modal-confirm')) $('confirm-cancel').click();
      await wait(100);
      equal([source(), diagramName()], [CART + '\n  %% typed meanwhile', 'Shop'], 'the document');
    });
    await check('the names of exports tell them apart', async () => {
      await setTo(CART);
      const image = await output(() => command('export.svg'), 'the image');
      equal(image.name, 'guide-1.svg', 'the name');
    });
    await check('the menu and the palette have it only for Markdown', async () => {
      const shown = () => { $('doc-btn').click(); const is = !$('mi-diagrams').hidden; press('Escape'); return is; };
      equal(shown(), true, 'the menu in a Markdown file');
      await setTo(CART);
      await opensOther('orders.mmd', ORDERS);
      equal([shown(), diagramName()], [false, null], 'the menu and the button in a Mermaid file');
      alt('PageDown');
      await wait(100);
      equal(source(), ORDERS, 'the document');
    });
  });

  test('Markdown: a file of its own', onDisk, async (check) => {
    await begin();
    disk.permission = 'granted';
    const mine = CART + '\n  Pay --> Ship';
    await check('Save as leaves the Markdown file as it is', async () => {
      await opensDiagram(0);
      await type(mine);
      command('file.saveAs');
      equal([await putsCopy('own.mmd'), $('copy-title').textContent], ['guide-1.mmd', 'Save as a file of its own'], 'the name offered, and the question');
      await guideHas(mine, 'own.mmd');
      equal([$('doc-name').textContent, diagramName(), disk.read('guide.md') === GUIDE], ['own.mmd', null, true], 'the document, and the Markdown file being as it was');
      await type(mine + '\n  %% more');
      save();
      await guideHas(mine + '\n  %% more', 'own.mmd');
      equal(disk.read('guide.md') === GUIDE, true, 'the Markdown file being as it was');
    });
    for (const [what, id, suggested] of [['Save as', () => command('file.saveAs'), 'guide-1.mmd'], ['Save a copy', () => $('draft-copy').click(), 'guide-1-copy.mmd']]) {
      await check(`${what}, with the name of the Markdown file and while it can\u2019t be read, leaves that file alone`, async () => {
        const whole = '\uFEFF' + GUIDE.replace(/\n/g, '\r\n');
        noSavePicker();
        await opensDiagram(0, whole);
        await type(mine);
        const { pause } = disk;
        disk.pause = async (at, name) => { if (at === 'file' && name === 'guide.md') throw new DOMException('It is held', 'NotReadableError'); };
        id();
        equal(await putsCopy('guide.md'), suggested, 'the name offered');
        await until(() => disk.read('guide.mmd') === mine, 'the new file');
        disk.pause = pause;
        equal(disk.read('guide.md') === whole, true, 'the Markdown file being as it was');
        disk.remove('guide.mmd');
        if (what === 'Save as') { equal([$('doc-name').textContent, diagramName()], ['guide.mmd', null], 'the document'); return; }
        equal([$('doc-name').textContent, diagramName(), $('st-doc').textContent], ['guide.md', 'Shop', 'Unsaved changes'], 'the document');
        save();
        await guideHas(inGuide(CART, mine).replace(/\n/g, '\r\n').replace(/^/, '\uFEFF'));
      });
    }
    await check('renamed, it is a diagram of its own', async () => {
      noSavePicker();
      await opensDiagram(0);
      command('file.rename');
      equal($('doc-input').value, 'guide-1.mmd', 'the name offered');
      press('Enter', $('doc-input'));
      equal([$('doc-name').textContent, diagramName()], ['guide.md', 'Shop'], 'the document when the name was left as it is');
      command('file.rename');
      $('doc-input').value = 'cart.md';
      press('Enter', $('doc-input'));
      equal([$('doc-name').textContent, diagramName(), $('st-doc').hidden], ['cart.mmd', null, true], 'the document');
      save();
      equal([await putsCopy(), $('copy-title').textContent], ['cart.mmd', 'Save the diagram'], 'the name offered, and the question');
      await guideHas(CART, 'cart.mmd');
      equal(disk.read('guide.md') === GUIDE, true, 'the Markdown file being as it was');
    });
    await check('a file that isn\u2019t in UTF-8 is never written to', async () => {
      const { fetch } = disk;
      disk.fetch = async () => new Uint8Array([...new TextEncoder().encode(GUIDE), 0xE9]);
      clearToasts();
      window.showOpenFilePicker = async () => [new DiskFile('guide.md')];
      command('file.open');
      await until(() => isOpen('modal-blocks'), 'the list');
      blocks()[0].click();
      await until(() => $('doc-name').textContent === 'guide.mmd', 'the diagram');
      disk.fetch = fetch;
      equal([source(), diagramName(), toasts().some((one) => one.includes('isn\u2019t in UTF-8'))], [CART, null, true], 'the document and the message');
    });
  });

  // At the fourth visit, the link to the file doesn't answer until `answersAgain`.
  test('Markdown: across restarts', { ...onDisk, before: () => {
    useDisk();
    window.showOpenFilePicker = window.showOpenFilePicker || (async () => { throw new DOMException('Cancelled', 'AbortError'); });   // Firefox has none
    if (step !== 3) return;
    const { queryPermission } = DiskFile.prototype;
    DiskFile.prototype.queryPermission = () => new Promise(() => {});
    window.answersAgain = () => { DiskFile.prototype.queryPermission = queryPermission; };
  } }, async (check) => {
    await begin();
    disk.permission = 'granted';
    await opensDiagram(1);
    await type(TALK + '\n  Anna->>Ben: one');
    await until(() => $('st-save').textContent === 'Draft saved locally', 'the draft');
    await check('an earlier version would find a diagram without a file', async () => {
      const s = saved();
      equal([s.fileName, s.fileId, s.fromFile, s.block.file, s.block.at, s.block.isLinked], ['guide-2.mmd', '', false, 'guide.md', 1, true], 'the draft');
    });
  }, async (check) => {
    await ready();
    await check('the start screen names the diagram', async () => {
      await until(() => /Save still goes to the file/.test($('start-continue-sub').textContent), 'the message');
      equal($('start-continue').textContent, 'Continue with \u201cTalk\u201d in \u201cguide.md\u201d', 'the button');
      press('Escape');
    });
    await check('Save asks for permission, and puts it back', async () => {
      noSavePicker();
      equal([$('doc-name').textContent, diagramName(), $('st-doc').textContent], ['guide.md', 'Talk', 'Unsaved changes'], 'the document');
      disk.write('guide.md', GUIDE.replace('Two spaces', 'Other words'));
      save();
      await guideHas(inGuide(indented(TALK), indented(TALK + '\n  Anna->>Ben: one'), GUIDE.replace('Two spaces', 'Other words')));
      equal(disk.asked, 1, 'the questions asked');
    });
  }, async (check) => {
    await begin();
    await check('going to another diagram asks for permission as well', async () => {
      equal([disk.permission, disk.asked], ['prompt', 0], 'the permission');
      altKey('PageDown');
      await settledOn(OPENS);
      equal([disk.asked, diagramName()], [1, 'States'], 'the questions asked, and the diagram');
      await type(OPENS + '\n  Closed --> [*]');
      await until(() => $('st-save').textContent === 'Draft saved locally', 'the draft');
    });
  }, async (check) => {
    await begin();
    await check('without its link, the file is opened again, and never picked as the place to save to', async () => {
      noSavePicker();
      await until(linkNotice, 'the notice');
      window.answersAgain();
      equal([linkNotice(), $('link-save').textContent], ['\u201cguide.md\u201d has to be found again', 'Choose the file\u2026'], 'the notice');
      const before = disk.read('guide.md');
      disk.write('else.md', '# Nothing of it\n\n```mermaid\npie\n  "A" : 1\n```\n');
      window.showOpenFilePicker = async () => [new DiskFile('else.md')];
      clearToasts();
      $('link-save').click();
      await until(() => errors().length, 'a message');
      equal([errors()[0].includes('isn\u2019t found in else.md'), disk.read('else.md').startsWith('# Nothing'), linkNotice()], [true, true, '\u201cguide.md\u201d has to be found again'], 'another file');
      window.showOpenFilePicker = async () => { throw new DOMException('Cancelled', 'AbortError'); };
      save();
      await wait(100);
      equal([disk.read('guide.md') === before, linkNotice()], [true, '\u201cguide.md\u201d has to be found again'], 'after Cancel');
      disk.write('moved.md', before);
      disk.permission = 'granted';   // the browser asks for it when the write begins
      window.showOpenFilePicker = async () => [new DiskFile('moved.md')];
      $('link-save').click();
      await guideHas(inGuide(OPENS, OPENS + '\n  Closed --> [*]', before), 'moved.md');
      equal([$('doc-name').textContent, diagramName(), linkNotice(), disk.read('guide.md') === before], ['moved.md', 'States', null, true], 'the document, and the first file being as it was');
    });
    await check('a file that is gone: the same', async () => {
      const before = disk.read('moved.md');
      await type(OPENS);
      disk.remove('moved.md');
      save();
      await until(linkNotice, 'the notice');
      equal([linkNotice(), $('link-save').textContent, $('link-notice-text').textContent.startsWith('The file is no longer where it was')], ['\u201cmoved.md\u201d was not saved', 'Choose the file\u2026', true], 'the notice');
      disk.write('guide.md', before);
      window.showOpenFilePicker = async () => [new DiskFile('guide.md')];
      $('link-save').click();
      await guideHas(inGuide(OPENS + '\n  Closed --> [*]', OPENS, before));
    });
    await check('no permission: it says so, and Save asks again', async () => {
      await type(OPENS + '\n  Closed --> Open');
      disk.permission = 'denied';
      save();
      await until(linkNotice, 'the notice');
      equal([$('link-save').textContent, $('link-notice-text').textContent.startsWith('The browser didn\u2019t allow')], ['Save as\u2026', true], 'the notice');
      disk.permission = 'granted';
      save();
      await until(() => $('st-doc').textContent === 'Saved to file', 'the save');
      equal([linkNotice(), diagramName()], [null, 'States'], 'the notice and the diagram');
    });
    await check('a write that fails: it says so, and the text stays', async () => {
      const before = disk.read('guide.md');
      await type(OPENS + '\n  Closed --> [*]');
      const slow = holdsWrite();
      save();
      await until(() => disk.held === 1, 'the write to be under way');
      slow.reject(FULL_DISK());
      await until(linkNotice, 'the notice');
      equal([$('link-notice-text').textContent.startsWith('The browser couldn\u2019t write'), disk.read('guide.md') === before, source(), $('st-doc').textContent], [true, true, OPENS + '\n  Closed --> [*]', 'Unsaved changes'], 'the notice, the file being as it was, the text and the status');
      $('link-dismiss').click();
      equal([$('doc-name').textContent, diagramName(), linkNotice()], ['guide.md', 'States', null], 'the document after Dismiss');
      save();
      await until(() => $('st-doc').textContent === 'Saved to file', 'the save');
    });
    await check('Dismiss, with the file gone, makes it a diagram of its own', async () => {
      disk.remove('guide.md');
      save();
      await until(linkNotice, 'the notice');
      $('link-dismiss').click();
      equal([$('doc-name').textContent, diagramName(), linkNotice()], ['guide-3.mmd', null, null], 'the document');
    });
  });

  test('Files: without file pickers', { before: () => noPickers() }, async (check) => {
    await begin();
    await rendered(() => giveFile('plan.mmd', flow('One')));
    await check('no notice while the file is open', () => equal(linkNotice(), null, 'the notice'));
    await type(flow('Two'));
  }, async (check) => {
    await begin();
    await check('it says that Save downloads a copy', async () => {
      await until(linkNotice, 'the notice');
      ok(/Save downloads a new copy/.test($('link-notice-text').textContent), 'the reason is not given');
      equal((await output(() => $('link-save').click(), 'the download')).text, flow('Two'), 'the copy');
      equal(linkNotice(), null, 'the notice after the download');
    });
    await rendered(() => giveFile('plan.mmd', flow('Three')));
  }, async (check) => {
    await begin();
    await check('Dismiss', async () => {
      await until(linkNotice, 'the notice');
      $('link-dismiss').click();
      equal(linkNotice(), null, 'the notice');
      await until(() => $('st-save').textContent === 'Draft saved locally', 'the draft to be saved');
    });
  }, async (check) => {
    await begin();
    await check('it stays dismissed', async () => { await wait(300); equal(linkNotice(), null, 'the notice'); });
  });

  test('Files: no notice without a file', onDisk, async (check) => {
    await begin();
    await rendered(() => { $('btn-templates').click(); document.querySelector('[data-tpl="pie"]').click(); $('tpl-new').click(); });
  }, async (check) => {
    await begin();
    await check('after a template', async () => { await wait(300); equal(linkNotice(), null, 'the notice'); });
    save();
    await putsCopy('plan.mmd');
    await inFile(source());
    command('file.rename');
    $('doc-input').value = 'other';
    press('Enter', $('doc-input'));
  }, async (check) => {
    await begin();
    await check('after renaming, which leaves the file behind', async () => {
      await wait(300);
      equal([linkNotice(), $('doc-name').textContent, $('st-doc').hidden], [null, 'other.mmd', true], 'the document');
    });
  });

  /* ============================================================
     DIAGRAM AND SOURCE
     ============================================================ */
  // A press and release at a point of the window. Only the browser itself can capture a pointer.
  function clickAt([x, y], { pointerType = 'mouse', to } = {}) {
    $('viewport').setPointerCapture = () => {};
    const send = (type, [clientX, clientY]) => (document.elementFromPoint(x, y) || $('viewport')).dispatchEvent(
      new PointerEvent(type, { pointerId: 1, pointerType, button: 0, clientX, clientY, bubbles: true, cancelable: true }));
    send('pointerdown', [x, y]);
    if (to) send('pointermove', to);
    send('pointerup', to || [x, y]);
  }
  const shapes = (id) => [...drawing().querySelectorAll(`[data-ast="${CSS.escape(id)}"]`)];
  const ownerAt = (x, y) => { const el = document.elementFromPoint(x, y); const owner = el && el.closest('#output [data-ast]'); return owner ? owner.dataset.ast : ''; };
  // A point where a shape, or an element in it, is on top, and not so close to a link that the link
  // would be meant. Where that is depends on the fonts. Null when there is none among those tried.
  function pointOn(id, parts = shapes(id)) {
    for (const part of parts) {
      for (const el of [part, ...part.querySelectorAll('*')]) {
        const box = el.getBoundingClientRect();
        const points = [[.5, .5], [.5, .1], [.1, .5], [.9, .5], [.5, .9], [.03, .97], [.97, .97], [.97, .03]]
          .map(([a, b]) => [box.left + box.width * a, box.top + box.height * b]);
        if (el.getPointAtLength && el.getTotalLength() > 0) {
          for (const part of [.5, .3, .7, .15, .85]) {
            const p = el.getPointAtLength(el.getTotalLength() * part).matrixTransform(el.getScreenCTM());
            points.push([p.x, p.y]);
          }
        }
        // Nothing is found on a line thinner than a pixel. The editor measures how far it is.
        const isThin = />/.test(id) && el.getPointAtLength && parseFloat(getComputedStyle(el).strokeWidth) * el.getScreenCTM().a < 1;
        for (const point of points) {
          if (ownerAt(...point) !== id && !(isThin && points.indexOf(point) > 7 && document.elementFromPoint(...point) === drawing())) continue;
          // Every pixel around it: a link can be a single one wide.
          const near = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5];
          if (/>/.test(id) || near.every((dx) => near.every((dy) => !/>/.test(ownerAt(point[0] + dx, point[1] + dy))))) return point;
        }
      }
    }
    return null;
  }
  const selected = () => source().slice($('code').selectionStart, $('code').selectionEnd);
  // Some themes give shapes a shadow, also as a filter: the glow has the editor's own colour.
  const glowing = () => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = 'var(--accent)';
    const accent = getComputedStyle(probe).color;
    probe.remove();
    return [...new Set([...drawing().querySelectorAll('[data-ast]')].filter((el) => getComputedStyle(el).filter.includes(accent)).map((el) => el.dataset.ast))];
  };
  const marked = () => [...document.querySelectorAll('#ed-lines .ed-line')].flatMap((row, i) => (row.classList.contains('is-linked') ? [i + 1] : []));
  const cursorAt = (text, offset = 0) => {
    $('code').focus();
    $('code').setSelectionRange(source().indexOf(text) + offset, source().indexOf(text) + offset);
    document.dispatchEvent(new Event('selectionchange'));
  };
  // Zooming and panning without animation, as for people who ask their system for less motion.
  const still = (uiTheme) => ({ saved: { uiTheme }, before: () => {
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query) => matchMedia(/reduced-motion/.test(query) ? 'all' : query);
  } });
  const CLUSTER = 'flowchart LR\n  A --> B\n  A -->|yes| C\n  B[Two]\n  subgraph S [Group]\n    C --> D[Four]\n  end\n  D --> E1["quoted #quot;name#quot;"]';

  test('Navigation: every template', {}, async (check) => {
    await ready();
    for (const id of Object.keys(TEMPLATES)) {
      await check(id, async () => {
        await openTemplate(id);
        const all = [...new Set([...drawing().querySelectorAll('[data-ast]')].map((el) => el.dataset.ast))];
        ok(all.length > 2, 'the drawing has no marked shapes');
        const missed = [];
        let clicked = 0;
        for (const shape of all) {
          const point = pointOn(shape);
          if (!point) continue;
          clicked++;
          clickAt(point);
          if (!selected().trim() || glowing().join() !== shape) missed.push(`${shape} (selects "${selected()}", lights ${glowing().join()})`);
        }
        equal(missed, [], 'the list of shapes that lead elsewhere');
        ok(clicked >= all.length * .7, `only ${clicked} of ${all.length} shapes could be clicked`);
      });
    }
  });

  test('Navigation: lines thinner than a pixel', {}, async (check) => {
    await ready();
    for (const id of ['c4-beta', 'c4', 'flowchart', 'state', 'er', 'sequence', 'wardley']) {
      await check(id, async () => {
        await openTemplate(id);
        for (let i = 0; i < 2; i++) $('zoom-out').click();
        await wait(400);
        const missed = [];
        let found = 0;
        for (const link of drawing().querySelectorAll('[data-ast*=">"]')) {
          const line = link.getPointAtLength ? link : link.querySelector('path, line');
          const toScreen = line.getScreenCTM();
          ok(parseFloat(getComputedStyle(line).strokeWidth) * toScreen.a < 1, `the line of ${link.dataset.ast} is not thinner than a pixel`);
          // Only where there is nothing else around.
          const isFree = ([x, y]) => [-7, -3, 0, 3, 7].every((dx) => [-7, -3, 0, 3, 7].every((dy) => {
            const el = document.elementFromPoint(x + dx, y + dy);
            return el === drawing() || link.contains(el) || (el.localName === 'rect' && !el.closest('[data-ast], [data-id]'));   // or a background
          }));
          const on = [.5, .3, .7, .2, .8].map((part) => {
            const p = line.getPointAtLength(line.getTotalLength() * part).matrixTransform(toScreen);
            return [Math.round(p.x), Math.round(p.y)];   // a mouse is at whole pixels
          }).find(isFree);
          if (!on) continue;
          found++;
          for (const by of [-3, -2, -1, 0, 1, 2, 3]) {
            clickAt([on[0] + by, on[1]]);
            if (glowing().join() !== link.dataset.ast) missed.push(`${link.dataset.ast} at ${by} (lights ${glowing().join()})`);
          }
        }
        equal(missed, [], 'the lines that a click next to them does not find');
        ok(found, 'no line could be tried');
      });
    }
  });

  // Clicks the texts themselves, wherever they are. Looking for a point that works, as `pointOn` does,
  // would miss a text that lies over its field and doesn't belong to it.
  const ownerOf = (el) => {
    const twins = new Map([...drawing().querySelectorAll('[data-ast][data-id]')].reverse().map((e) => [e.dataset.id, e.dataset.ast]));
    for (let up = el; up && up.id !== 'output'; up = up.parentElement) {
      const id = up.dataset.ast || twins.get(up.dataset.id);
      if (id) return id;
    }
    return '';
  };
  const texts = () => [...drawing().querySelectorAll('text, foreignObject')].filter((el) => squeeze(el.textContent) && !el.querySelector('text') && el.getBoundingClientRect().width > 0);
  // Near the start, the middle and the end of a text, also when it is turned.
  const across = (el) => {
    const b = el.getBBox();
    return [.1, .5, .9].map((part) => { const p = new DOMPoint(b.x + b.width * part, b.y + b.height / 2).matrixTransform(el.getScreenCTM()); return [p.x, p.y]; });
  };
  const holds = (box, [x, y]) => x > box.left && x < box.right && y > box.top && y < box.bottom;

  for (const mode of ['dark', 'light']) {
    test(`Navigation: clicks on texts, ${mode} mode`, still(mode), async (check) => {
      await ready();
      // What floats over the canvas would get some of the clicks.
      document.head.appendChild(document.createElement('style')).textContent = '.zoombar, .shape-tools, #toasts { display: none !important; }';
      for (const id of Object.keys(TEMPLATES)) {
        await check(id, async () => {
          await openTemplate(id);
          const fields = [...drawing().querySelectorAll('rect')].map((el) => [ownerOf(el), el.getBoundingClientRect()]).filter(([owner]) => owner);
          const missed = [];
          for (const text of texts()) {
            const owner = ownerOf(text);
            for (const point of across(text)) {
              const allowed = new Set([owner, ...fields.filter(([, box]) => holds(box, point)).map(([o]) => o)].filter(Boolean));
              if (!allowed.size) continue;   // a title or a scale, for instance: in no field
              cursorAt(source().slice(0, 1));
              clickAt(point);
              const lit = glowing();
              // A link can run across a text, and is drawn over it.
              if (!selected().trim() || !lit.length || (!allowed.has(lit[0]) && !/>/.test(lit[0]))) missed.push(`"${text.textContent.trim().slice(0, 24)}" (lights ${lit.join() || 'nothing'})`);
            }
          }
          equal([...new Set(missed)], [], 'the texts that lead nowhere or elsewhere');
        });
      }
      await check('every point of a packet field selects the same line', async () => {
        await openTemplate('packet');
        const fields = [...drawing().querySelectorAll('rect[data-ast]')];
        const lines = source().split('\n');
        equal(fields.length, 10, 'the number of fields');
        for (const field of fields) {
          const box = field.getBoundingClientRect();
          const label = texts().find((t) => holds(box, across(t)[1]));
          ok(label, `${field.dataset.ast} has no label`);
          const found = new Set();
          const corners = [[.04, .12], [.96, .12], [.5, .5], [.04, .88], [.96, .88]].map(([a, b]) => [box.left + box.width * a, box.top + box.height * b]);
          for (const point of [...across(label), ...corners]) {
            cursorAt('packet');
            clickAt(point);
            found.add(`${marked().join()}: ${selected()}`);
          }
          const line = lines.findIndex((l) => l.includes(`"${label.textContent.trim()}"`)) + 1;
          equal([...found], [`${line}: ${lines[line - 1].trim()}`], `what "${label.textContent.trim()}" leads to`);
        }
      });
    });
  }

  for (const mode of ['dark', 'light']) {
    test(`Navigation: from the diagram, ${mode} mode`, still(mode), async (check) => {
      await ready();
      await type(CLUSTER);
      await check('a node that is declared after it is first used', () => {
        clickAt(pointOn('n:B'));
        equal([selected(), marked(), glowing(), document.activeElement.id], ['B[Two]', [4], ['n:B'], 'code'], 'what it leads to');
      });
      await check('the declaration, even when another mention is longer', async () => {
        await type('flowchart LR\n  A --> B:::highlighted\n  B[Two]\n  classDef highlighted fill:#fa6');
        clickAt(pointOn('n:B'));
        equal(selected(), 'B[Two]', 'what it leads to');
        await type(CLUSTER);
      });
      await check('a link, and its label', () => {
        clickAt(pointOn('e:A>B'));
        equal([selected(), glowing()], ['A --> B', ['e:A>B']], 'what the link leads to');
        const box = [...drawing().querySelectorAll('.edgeLabel')].find((el) => /yes/.test(el.textContent)).getBoundingClientRect();
        clickAt([box.left + box.width / 2, box.top + box.height / 2]);
        equal([selected(), glowing()], ['A -->|yes| C', ['e:A>C']], 'what the label leads to');
      });
      await check('a click just beside a link', () => {
        const [x, y] = pointOn('e:A>B');
        const beside = [[0, 3], [0, -3], [3, 0], [-3, 0]].map(([dx, dy]) => [x + dx, y + dy]).find((p) => !document.elementFromPoint(...p).closest('[data-ast]'));
        ok(beside, 'there is no free point beside it');
        clickAt(beside);
        equal(selected(), 'A --> B', 'what it leads to');
      });
      await check('a click just beside a link in a group', async () => {
        const inside = CLUSTER.replace('  end', '  D --> F1\n  end');
        await type(inside);
        const [x, y] = pointOn('e:D>F1');
        const beside = [[0, 3], [0, -3], [3, 0], [-3, 0]].map(([dx, dy]) => [x + dx, y + dy])
          .find((p) => (document.elementFromPoint(...p).closest('#output [data-ast]') || { dataset: {} }).dataset.ast === 's:S');
        ok(beside, 'there is no point of the group beside it');
        clickAt(beside);
        equal(selected(), 'D --> F1', 'what it leads to');
        await type(CLUSTER);
      });
      await check('a group: its first line is selected, all are marked', () => {
        clickAt(pointOn('s:S'));
        equal([selected(), marked(), glowing()], ['subgraph S [Group]', [5, 6, 7], ['s:S']], 'what it leads to');
      });
      await check('it goes on glowing when the theme changes', async () => {
        await rendered(() => setTheme(mode === 'dark' ? 'neo-dark' : 'neo'));
        equal([marked(), glowing()], [[5, 6, 7], ['s:S']], 'the marks and the shape');
      });
      await check('moving the cursor removes the marks', () => {
        cursorAt('D[Four]', 3);
        equal([marked(), glowing()], [[], ['n:D']], 'the marks and the shape');
      });
      await check('empty canvas clears it and keeps the cursor', () => {
        clickAt(pointOn('n:D'));
        const box = $('viewport').getBoundingClientRect();
        clickAt([box.left + 5, box.top + 5]);
        equal([selected(), marked(), glowing()], ['D[Four]', [], []], 'the selection, marks and shape');
      });
      await check('dragging the canvas is no click', () => {
        cursorAt('flowchart');
        const [x, y] = pointOn('n:B');
        clickAt([x, y], { to: [x + 40, y + 10] });
        equal([selected(), marked()], ['', []], 'the selection');
        $('zoom-fit').click();
      });
      await check('touch marks the text without the keyboard coming up', async () => {
        $('code').blur();
        clickAt(pointOn('n:B'), { pointerType: 'touch' });
        equal([selected(), marked(), document.activeElement.id === 'code'], ['B[Two]', [4], false], 'what it leads to');
      });
      await check('text out of view is scrolled to', async () => {
        await type('flowchart LR\n' + '  %% filler\n'.repeat(200) + `  First["${'long '.repeat(40)}"] --> Last`);
        $('code').closest('.ed-scroll').scrollTop = 0;
        clickAt(pointOn('n:Last'));
        const row = document.querySelector('.ed-line.is-linked').getBoundingClientRect();
        const box = $('code').closest('.ed-scroll').getBoundingClientRect();
        ok(row.top >= box.top && row.bottom <= box.bottom, 'the line is out of view');
        ok($('code').closest('.ed-scroll').scrollLeft > 100, 'the name is out of view');
        equal(selected(), 'Last', 'what it leads to');
      });
      await check('the tools of a shape are where they were, whatever was picked before', async () => {
        await type(CLUSTER);
        const at = () => { const b = $('shape-tools').getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round); };
        const places = ['', '300px', '450px', '600px', '690px'].map((left) => { press('Escape'); $('shape-tools').style.left = left; clickAt(pointOn('n:D')); return at(); });
        equal(places, places.map(() => places[0]), 'their places');
        press('Escape');
      });
      await check('in an outdated drawing, to where the text is now', async () => {
        await type(CLUSTER);
        await type(CLUSTER.replace('  A -->|yes| C', '  %% a longer line than before\n  ??? [\n  A -->|yes| C'));
        equal(liveState(), 'error', 'the state');
        clickAt(pointOn('n:D'));
        equal([selected(), marked()], ['D[Four]', [8]], 'what it leads to');
        clickAt(pointOn('n:B'));
        equal(selected(), 'B[Two]', 'what it leads to');
        await type(CLUSTER.replace('D[Four]', 'D'));
        enter(CLUSTER.replace('D[Four]', 'Dora[4'));
        clickAt(pointOn('e:A>B'));
        equal(selected(), 'A --> B', 'what it leads to while the edit is drawn');
        await until(isSettled, 'the render');
      });
      await check('canvas only: the text is ready when the editor is back', async () => {
        await type(CLUSTER);
        choose('seg-layout', 'preview');
        await wait(100);
        clickAt(pointOn('n:D'));
        equal([chosen('seg-layout'), glowing()], ['preview', ['n:D']], 'the layout and the shape');
        choose('seg-layout', 'split');
        equal([selected(), marked()], ['D[Four]', [6]], 'the selection');
      });
    });

    test(`Navigation: from the source, ${mode} mode`, still(mode), async (check) => {
      await ready();
      await type(CLUSTER);
      const at = (text, offset) => { cursorAt(text, offset); return glowing().join(); };
      await check('the innermost shape at the cursor glows', () => {
        equal([at('flowchart', 2), at('A --> B', 0), at('A --> B', 3), at('B[Two]', 3), at('subgraph', 2), at('C --> D', 3), at('end', 1), at('E1["', 8)],
          ['', 'n:A', 'e:A>B', 'n:B', 's:S', 'e:C>D', 's:S', 'n:E1'], 'the shapes');
      });
      await check('it goes on glowing while its text is edited', async () => {
        cursorAt('Four', 4);
        await rendered(() => document.execCommand('insertText', false, 'th'));
        equal([source().includes('D[Fourth]'), glowing()], [true, ['n:D']], 'the shape');
      });
      await check('another document starts without it', async () => {
        await rendered(() => giveFile('other.mmd', CLUSTER));
        $('code').blur();
        equal(glowing(), [], 'the shape');
      });
      await check('exports do not show it', async () => {
        document.activeElement.blur();
        const plain = await output(() => command('export.svg'), 'the export');
        const png = new Uint8Array(await (await output(() => command('export.png'), 'the export')).blob.arrayBuffer());
        clickAt(pointOn('n:B'));
        equal(glowing(), ['n:B'], 'the shape');
        equal((await output(() => command('export.svg'), 'the export')).text === plain.text, true, 'the SVG being the same');
        const again = new Uint8Array(await (await output(() => command('export.png'), 'the export')).blob.arrayBuffer());
        equal(again.length === png.length && again.every((b, i) => b === png[i]), true, 'the PNG being the same');
      });
      const inView = (id) => {
        const [shape, box] = [shapes(id)[0].getBoundingClientRect(), $('viewport').getBoundingClientRect()];
        return shape.left >= box.left && shape.right <= box.right && shape.top >= box.top && shape.bottom <= box.bottom;
      };
      const reveal = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', altKey: true, bubbles: true, cancelable: true }));
      await check('Alt+Enter brings it into view', async () => {
        for (let i = 0; i < 12; i++) $('zoom-in').click();
        for (const [text, id] of [['A --> B', 'n:A'], ['E1["', 'n:E1']]) {
          cursorAt(text);
          reveal();
          ok(inView(id), `${id} is out of view`);
        }
        ok(!inView('n:A'), 'the diagram is not zoomed in enough for this test');
      });
      await check('Alt+Enter says when there is no shape', () => {
        cursorAt('flowchart');
        clearToasts();
        reveal();
        ok(toasts().some((t) => /no shape/.test(t)), 'there is no message');
      });
      await check('Alt+Enter from the editor-only layout opens the canvas', async () => {
        choose('seg-layout', 'code');
        cursorAt('B[Two]', 1);
        reveal();
        equal([chosen('seg-layout'), glowing()], ['split', ['n:B']], 'the layout and the shape');
      });
    });
  }

  /* ============================================================
     EDITING ON THE CANVAS
     ============================================================ */
  const toolsFor = () => (isOpen('shape-tools') ? ['shape-label', 'shape-rename', 'shape-uses', 'shape-focus', 'shape-connect', 'shape-delete'].filter(isOpen).map((id) => $(id).textContent) : []);
  const formError = () => $('shape-error').textContent;
  // Clicks a shape, then one of its tools.
  async function open(id, button) {
    clickAt(pointOn(id));
    $(button).click();
    await until(() => isOpen('shape-form'), 'the field');
  }
  function write(text) {
    $('shape-field').value = text;
    $('shape-field').dispatchEvent(new Event('input', { bubbles: true }));
  }
  // Types into the field that is open, and waits until it is accepted or refused.
  async function fill(text) {
    await until(() => isOpen('shape-form'), 'the field');
    $('live').dataset.state = 'awaited';
    write(text);
    $('shape-form').requestSubmit();
    await until(() => !isOpen('shape-form') || formError(), 'the answer');
    if (formError()) { $('live').dataset.state = 'ok'; return formError(); }
    await until(isSettled, 'the render');
    return '';
  }
  async function undo() {
    $('code').focus();
    await rendered(() => document.execCommand('undo'));
  }
  const shapeIds = () => [...new Set([...drawing().querySelectorAll('[data-ast]')].map((el) => el.dataset.ast))];

  // What can be edited in each template: names, the labels of shapes, and those of links.
  const EDITABLE = {
    'flowchart': 'label link name', 'icons-math': 'label link name', 'layout-elk': 'label link name', 'layout-grid': 'label link name',
    'sketch': 'label link name', 'swimlane': 'label link name', 'agentflow': 'label link name', 'sequence': 'label link name',
    'zenuml': 'label link name', 'class': 'label link name', 'c4': 'label link name', 'state': 'link name', 'er': 'label link name',
    'journey': 'label name', 'architecture': 'label name', 'block': 'label name', 'mindmap': 'label name', 'layout-tidy': 'label link name',
    'gantt': 'label name', 'kanban': 'label name', 'radar': 'label name', 'venn': 'label name', 'wardley': 'label name',
    'requirement': 'name', 'usecase': 'label name', 'eventmodeling': 'label name',
    'tree': 'name', 'treemap': 'name', 'gitgraph': 'name', 'pie': 'name', 'sankey': 'name', 'railroad': 'name',
    'packet': 'label', 'timeline': 'label', 'xychart': 'label', 'quadrant': 'label', 'ishikawa': 'label', 'cynefin': 'label link',
    'json': '', 'yaml': '', 'railroad-abnf': 'name', 'railroad-peg': 'name', 'railroad-functions': 'name', 'c4-beta': 'label link name'
  };
  test('Editing: every template', still('dark'), async (check) => {
    await ready();
    for (const id of Object.keys(TEMPLATES)) {
      await check(id, async () => {
        await openTemplate(id);
        const original = source();
        const before = shapeIds().length;
        const first = {};
        for (const shape of shapeIds()) {
          const point = pointOn(shape);
          if (!point) continue;
          clickAt(point);
          if (isOpen('shape-tools') && isOpen('shape-rename')) first.name = first.name || shape;
          if (isOpen('shape-tools') && isOpen('shape-label')) first[/>/.test(shape) ? 'link' : 'label'] = first[/>/.test(shape) ? 'link' : 'label'] || shape;
        }
        for (const [what, shape] of Object.entries(first)) {
          clickAt(pointOn(shape));
          const uses = what === 'name' && isOpen('shape-uses') ? parseInt($('shape-uses').textContent, 10) : 1;
          $(what === 'name' ? 'shape-rename' : 'shape-label').click();
          const was = $('shape-field').value;
          const now = id === 'eventmodeling' && what === 'name' ? '779' : 'Zz9';   // its frames have numbers
          equal(await fill(now), '', `the answer to changing ${shape} from "${was}"`);
          expectLive(`${id} with a new ${what}`);
          equal(source().split(now).length - 1, uses, `the number of changes to ${shape}`);
          equal(shapeIds().length, before, 'the number of shapes');
          await undo();
          equal(source() === original, true, `the text being the same after undoing a new ${what}`);
        }
        equal(Object.keys(first).sort().join(' '), EDITABLE[id], 'what can be edited');
      });
    }
  });

  // Uses a tool that changes the text, and waits for the drawing. Returns the refusal, if there is one.
  async function change(act) {
    const before = source();
    clearToasts();
    $('live').dataset.state = 'awaited';
    await act();
    const refusal = () => [...document.querySelectorAll('#toasts .toast.error')].map((t) => t.textContent).join(' / ');
    await until(() => source() !== before || refusal(), 'the change');
    if (source() === before) { $('live').dataset.state = 'ok'; return refusal(); }
    await until(isSettled, 'the render');
    return '';
  }
  // The shapes that a drawing has, with their text, wherever they are.
  const inventory = () => shapeIds().map((id) => `${id.replace(/#\d+$/, '')} ${squeeze(shapes(id).map((el) => el.textContent).join(''))}`).sort();

  // Which templates let elements be connected and deleted.
  const CHANGEABLE = {
    ...Object.fromEntries(['flowchart', 'icons-math', 'layout-elk', 'layout-grid', 'layout-tidy', 'sketch', 'swimlane', 'agentflow', 'sequence', 'state', 'usecase', 'class', 'er', 'c4', 'architecture']
      .map((id) => [id, 'connect delete'])),
    'requirement': 'delete', 'mindmap': 'connect'
  };
  test('Editing: structure of every template', still('dark'), async (check) => {
    await ready();
    for (const id of Object.keys(TEMPLATES)) {
      await check(id, async () => {
        await openTemplate(id);
        const original = source();
        const before = inventory();
        const can = { connect: [], delete: [] };
        for (const shape of shapeIds()) {
          const point = pointOn(shape);
          if (!point) continue;
          clickAt(point);
          for (const what of ['connect', 'delete']) if (isOpen('shape-tools') && isOpen('shape-' + what)) can[what].push(shape);
        }
        const problems = [];
        for (const shape of can.delete) {
          clickAt(pointOn(shape));
          const refusal = await change(() => $('shape-delete').click());
          if (refusal) { problems.push(`delete ${shape}: ${refusal}`); continue; }
          if (liveState() !== 'ok') problems.push(`delete ${shape}: ${panel()}`);
          const left = new Set(inventory());
          const lost = before.filter((s) => !left.has(s));
          if (!lost.some((s) => s.startsWith(shape.replace(/#\d+$/, '') + ' '))) problems.push(`delete ${shape}: it is still there`);
          await undo();
          if (source() !== original) { problems.push(`delete ${shape}: undo left a difference`); await type(original); }
        }
        for (const shape of can.connect.slice(0, 4)) {
          await open(shape, 'shape-connect');
          const answer = await fill('Zz9 thing');
          if (answer) { problems.push(`connect ${shape}: ${answer}`); press('Escape', $('shape-field')); continue; }
          if (liveState() !== 'ok') problems.push(`connect ${shape}: ${panel()}`);
          const now = inventory();
          if (before.some((s) => !now.includes(s)) || !now.some((s) => /Zz9thing/.test(s))) problems.push(`connect ${shape}: something else changed`);
          await undo();
          if (source() !== original) { problems.push(`connect ${shape}: undo left a difference`); await type(original); }
        }
        equal(problems, [], 'the list of problems');
        equal(`${can.connect.length ? 'connect' : ''} ${can.delete.length ? 'delete' : ''}`.trim(), CHANGEABLE[id] || '', 'what can be changed');
      });
    }
  });

  const DESIGN = 'flowchart LR\n  %% Core is the heart\n  Api --> Core[Core service]\n  Core -->|reads| Db[(Core db)]\n  Api & Core --> Log\n'
    + '  subgraph S [Runtime]\n    Core\n  end\n  S --> Out\n  style Core fill:#f96\n  class Core hot\n  classDef hot stroke:red\n  click Core "https://example.com"';
  // Links 0 to 6: A-B, A-C, B-D, C-D, E-B, B-F and S-Z.
  const TANGLE = 'flowchart LR\n  A[One] --> B[Two] & C -->|x| D\n  B:::hot\n  E --> B\n  subgraph S [Group]\n    B --> F\n  end\n  S --> Z\n  style B fill:#f96\n  style C fill:#f96\n'
    + '  class A,B hot\n  classDef hot stroke:red\n  click B "https://example.com"\n  linkStyle 1,2 stroke:blue';
  test('Editing: deleting', still('dark'), async (check) => {
    await ready();
    const remove = async (id, from) => {
      if (source() !== from) await type(from);
      clickAt(pointOn(id));
      return change(() => $('shape-delete').click());
    };
    const CASES = {
      'an element, out of chains, groups and lists': ['n:B', TANGLE, 'flowchart LR\n  A[One] --> C -->|x| D\n  E\n  subgraph S [Group]\n    F\n  end\n  S --> Z\n  style C fill:#f96\n'
        + '  class A hot\n  classDef hot stroke:red\n  linkStyle 0 stroke:blue'],
      'a link in a chain, and the other links keep their styles': ['e:A>C', TANGLE, TANGLE.replace('A[One] --> B[Two] & C -->|x| D', 'A[One] --> B[Two] -->|x| D\n  C -->|x| D').replace('linkStyle 1,2', 'linkStyle 1')],
      'a group, but not what is in it': ['s:S', TANGLE, TANGLE.replace('  subgraph S [Group]\n', '').replace('  end\n', '').replace('S --> Z', 'Z')],
      'the middle of a chain': ['n:B', 'flowchart LR\n  A --> B --> C --> D', 'flowchart LR\n  A\n  C --> D'],
      'a link with a name': ['e:A>B', 'flowchart LR\n  A e1@--> B\n  B --> C\n  e1@{ animate: true }', 'flowchart LR\n  A\n  B --> C'],
      'a class with its members and notes': ['n:B', 'classDiagram\n  A <|-- B\n  B : +go()\n  note for B "n"\n  C --> D', 'classDiagram\n  class A\n  C --> D'],
      'a participant, out of a note for two': ['p:B', 'sequenceDiagram\n  autonumber\n  participant B as Bob\n  A->>B: hi\n  Note over A,B: n\n  A->>C: yo', 'sequenceDiagram\n  autonumber\n  Note over A: n\n  A->>C: yo'],
      'a state with its start': ['n:B', 'stateDiagram-v2\n  [*] --> B\n  B --> C : go\n  class B,C hot\n  classDef hot fill:red', 'stateDiagram-v2\n  C\n  class C hot\n  classDef hot fill:red'],
      'an entity': ['n:B', 'erDiagram\n  A ||--o{ B : has\n  B {\n    int id\n  }', 'erDiagram\n  A'],
      'a C4 element with its relations': ['element:b', 'C4Container\n  Person(a, "A")\n  Container(b, "B")\n  Container(c, "C")\n  Rel(a, b, "Uses")\n  Rel(a, c, "Uses")', 'C4Container\n  Person(a, "A")\n  Container(c, "C")\n  Rel(a, c, "Uses")']
    };
    for (const [what, [id, from, to]] of Object.entries(CASES)) {
      await check(what, async () => {
        equal(await remove(id, from), '', 'the refusal');
        equal(source(), to, 'the text');
        expectLive();
        await undo();
        equal(source(), from, 'the text after undo');
      });
    }
    await check('the message says what went', async () => {
      await remove('n:B', TANGLE);
      ok(toasts().some((t) => /Deleted .B. and 4 links/.test(t)), `the messages are ${toasts()}`);
      equal(isOpen('shape-tools'), false, 'the tools being open');
    });
    await check('it is not offered where it would take more with it', async () => {
      await type('stateDiagram-v2\n  state G {\n    A --> B\n  }');
      clickAt(pointOn('s:G'));
      equal(isOpen('shape-tools') && isOpen('shape-delete'), false, 'the tool being there');
    });
    await check('from the keyboard, at the cursor', async () => {
      await type(TANGLE);
      cursorAt('Z\n');
      equal(await change(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', altKey: true, bubbles: true, cancelable: true }))), '', 'the refusal');
      equal(source(), TANGLE.replace('  S --> Z\n', ''), 'the text');
    });
  });

  test('Editing: connecting', still('light'), async (check) => {
    await ready();
    const connect = async (id, text, from) => {
      if (source() !== from) await type(from);
      await open(id, 'shape-connect');
      return fill(text);
    };
    const TWO = 'flowchart LR\n  A --> B\n  C --> D\n  linkStyle 1 stroke:red';
    const CASES = {
      'a new element, named after its label': ['n:Core', 'Payment service', DESIGN, DESIGN.replace('Core[Core service]\n', 'Core[Core service]\n  Core --> PaymentService[Payment service]\n')],
      'in the group its neighbour is in': ['n:B', 'New', 'flowchart LR\n  A\n  subgraph S\n    B\n  end\n  A --> S', 'flowchart LR\n  A\n  subgraph S\n    B\n    B --> New\n  end\n  A --> S'],
      'the styles of later links follow them': ['n:A', 'New (1)', TWO, 'flowchart LR\n  A --> B\n  A --> New1["New (1)"]\n  C --> D\n  linkStyle 2 stroke:red'],
      'an element by its name': ['n:A', 'D', TWO, 'flowchart LR\n  A --> B\n  A --> D\n  C --> D\n  linkStyle 2 stroke:red'],
      'an element by its label': ['n:Log', 'Core service', DESIGN, DESIGN.replace('Core --> Log\n', 'Core --> Log\n  Log --> Core\n')],
      'small names among small names': ['n:api', 'Payment service', 'flowchart LR\n  api --> db', 'flowchart LR\n  api --> db\n  api --> paymentService[Payment service]'],
      'a word of the language as a label': ['n:A', 'End', 'flowchart LR\n  A --> B', 'flowchart LR\n  A --> B\n  A --> End2[End]'],
      'from a group': ['s:S', 'Log', 'flowchart LR\n  subgraph S\n    A\n  end', 'flowchart LR\n  subgraph S\n    A\n  end\n  S --> Log'],
      'a class': ['n:Order', 'Line item', 'classDiagram\n  class Order {\n    +int id\n  }', 'classDiagram\n  class Order {\n    +int id\n  }\n  Order --> LineItem\n  class LineItem["Line item"]'],
      'an entity among capitals': ['n:ORDER', 'Line item', 'erDiagram\n  ORDER {\n    int id\n  }', null],
      'a participant, after what is there': ['p:A', 'Mail server', 'sequenceDiagram\n  A->>B: hi\n  B-->>A: yo', 'sequenceDiagram\n  A->>B: hi\n  B-->>A: yo\n  participant MailServer as Mail server\n  A->>MailServer: Message'],
      'a C4 element in its boundary': ['element:api', 'Mail', 'C4Container\n  System_Boundary(s, "S") {\n    Container(api, "API")\n  }\n  Person(p, "P")\n  Rel(p, api, "Uses")',
        'C4Container\n  System_Boundary(s, "S") {\n    Container(api, "API")\n    Container(mail, "Mail")\n  }\n  Person(p, "P")\n  Rel(p, api, "Uses")\n  Rel(api, mail, "Uses")'],
      'a topic of a mindmap': ['n:Build', 'Review', 'mindmap\n  root((Plan))\n    Build\n    Launch', 'mindmap\n  root((Plan))\n    Build\n      Review\n    Launch']
    };
    for (const [what, [id, text, from, to]] of Object.entries(CASES)) {
      await check(what, async () => {
        equal(await connect(id, text, from), '', 'the answer');
        if (to) equal(source(), to, 'the text');
        else ok(/ORDER \|\|--o\{ LINE_ITEM/.test(source()), `the text is ${source()}`);
        expectLive();
        await undo();
        equal(source(), from, 'the text after undo');
      });
    }
    await check('the new element is picked, to go on from there', async () => {
      equal(await connect('n:api', 'Cache', 'flowchart LR\n  api --> db'), '', 'the answer');
      equal([glowing(), isOpen('shape-connect')], [['n:cache'], true], 'the shape');
      $('shape-connect').click();
      equal(await fill('Disk'), '', 'the answer');
      equal(source(), 'flowchart LR\n  api --> db\n  api --> cache[Cache]\n  cache --> disk[Disk]', 'the text');
    });
    await check('not to itself', async () => {
      ok(/the element itself/.test(await connect('n:api', 'api', 'flowchart LR\n  api --> db')), 'there is no message');
      press('Escape', $('shape-field'));
      equal(source(), 'flowchart LR\n  api --> db', 'the text');
    });
  });

  test('Editing: names', still('dark'), async (check) => {
    await ready();
    await type(DESIGN);
    await check('the tools for a shape', () => {
      clickAt(pointOn('n:Core'));
      equal(toolsFor(), ['Edit label', 'Rename', '7 uses', 'Focus', 'Connect', 'Delete'], 'the tools');
      const [tools, shape, box] = [$('shape-tools'), shapes('n:Core')[0], $('canvas')].map((el) => el.getBoundingClientRect());
      ok(tools.left >= box.left && tools.right <= box.right && tools.top >= box.top && (tools.bottom <= shape.top || tools.top >= shape.bottom), 'they cover the shape or are cut off');
    });
    await check('a rename reaches every mention, and no other text', async () => {
      await open('n:Core', 'shape-rename');
      equal([$('shape-field').value, $('shape-field-name').textContent, isOpen('shape-tools')], ['Core', 'Rename in 7 places', false], 'the field');
      clearToasts();
      equal(await fill('Engine'), '', 'the answer');
      equal(source(), 'flowchart LR\n  %% Core is the heart\n  Api --> Engine[Core service]\n  Engine -->|reads| Db[(Core db)]\n  Api & Engine --> Log\n'
        + '  subgraph S [Runtime]\n    Engine\n  end\n  S --> Out\n  style Engine fill:#f96\n  class Engine hot\n  classDef hot stroke:red\n  click Engine "https://example.com"', 'the text');
      expectLive();
      ok(toasts().some((t) => /Renamed in 7 places/.test(t)) && toasts().some((t) => /still in other text, such as on line 3/.test(t)), `the messages are ${toasts()}`);
      equal(selected(), 'Engine', 'the selection');
    });
    await check('one undo takes it all back', async () => { await undo(); equal(source(), DESIGN, 'the text'); });
    await check('a group, with the link from it', async () => {
      await open('s:S', 'shape-rename');
      equal(await fill('Platform'), '', 'the answer');
      ok(/subgraph Platform \[Runtime\]/.test(source()) && /Platform --> Out/.test(source()), 'a mention was missed');
      await undo();
    });
    await check('a name that is taken, or that can not be one', async () => {
      const before = source();
      await open('n:Core', 'shape-rename');
      ok(/already used/.test(await fill('Db')), 'it can be given twice');
      for (const bad of ['a b', 'end', 'x[y]', 'x --> y', '%%', '"q"']) ok(/can.t be used/.test(await fill(bad)), `"${bad}" was taken: ${source()}`);
      ok(isOpen('shape-form'), 'the field has gone');
      press('Escape', $('shape-field'));
      equal([isOpen('shape-form'), isOpen('shape-tools'), source() === before], [false, true, true], 'the field, the tools and the text after Escape');
      press('Escape');
      equal([isOpen('shape-tools'), marked()], [false, []], 'the tools and marks after another');
    });
    await check('an unchanged or empty name changes nothing', async () => {
      for (const same of ['Core', '  ']) {
        await open('n:Core', 'shape-rename');
        write(same);
        $('shape-form').requestSubmit();
        await until(() => !isOpen('shape-form'), 'the field to close');
        equal(source(), DESIGN, 'the text');
      }
    });
    await check('a class keeps its members, and says where its name is left', async () => {
      await type('classDiagram\n  Api <|-- Core\n  class Core {\n    +Core parent\n  }\n  note for Core "n"\n  style Core fill:#f96');
      await open('n:Core', 'shape-rename');
      clearToasts();
      equal(await fill('Engine'), '', 'the answer');
      equal(source(), 'classDiagram\n  Api <|-- Engine\n  class Engine {\n    +Core parent\n  }\n  note for Engine "n"\n  style Engine fill:#f96', 'the text');
      ok(toasts().some((t) => /such as on line 4/.test(t)), `the messages are ${toasts()}`);
    });
    await check('the uses, one after the other', async () => {
      await type(DESIGN);
      clickAt(pointOn('n:Core'));
      const seen = [];
      for (let i = 0; i < 8; i++) {
        $('shape-uses').click();
        await wait(20);
        seen.push($('code').selectionStart);
        equal([selected(), glowing(), $('shape-uses').textContent], ['Core', ['n:Core'], `${i % 7 + 1} of 7 uses`], 'the use');
      }
      equal([new Set(seen).size, seen[7] === seen[0], marked()], [7, true, [3, 4, 5, 7, 10, 11, 13]], 'the places and the marked lines');
    });
  });

  test('Editing: labels', still('light'), async (check) => {
    await ready();
    const label = async (id, text, from = DESIGN) => {
      if (source() !== from) await type(from);
      await open(id, 'shape-label');
      return fill(text);
    };
    const line = (n) => source().split('\n')[n - 1].trim();
    await check('a label, also with characters that need quotes', async () => {
      await type(DESIGN);
      const count = shapeIds().length;
      for (const [text, written] of [['Engine', 'Core[Engine]'], ['Core (v2)', 'Core["Core (v2)"]'], ['a "b" [c]', 'Core["a #quot;b#quot; [c]"]'], ['100% | fast; ok', null], ['\u0395\u03bb\u03bb\u03b7\u03bd\u03b9\u03ba\u03ac', 'Core[\u0395\u03bb\u03bb\u03b7\u03bd\u03b9\u03ba\u03ac]']]) {
        equal(await label('n:Core', text), '', `the answer to "${text}"`);
        if (written) equal(line(3), 'Api --> ' + written, 'the line');
        expectLive();
        ok(drawn(text), `the drawing does not say "${text}"`);
        equal(shapeIds().length, count, 'the number of shapes');
      }
    });
    await check('a quoted label stays quoted', async () => {
      equal(await label('n:A', 'New', 'flowchart LR\n  A["Old (1)"] --> B'), '', 'the answer');
      equal(line(2), 'A["New"] --> B', 'the line');
    });
    await check('a label among the settings of a shape', async () => {
      const queue = 'flowchart LR\n  Q@{ shape: h-cyl, label: "Old" } --> M@{ label: Plain one, shape: doc }';
      equal(await label('n:Q', 'Orders (new)', queue), '', 'the answer');
      equal(line(2), 'Q@{ shape: h-cyl, label: "Orders (new)" } --> M@{ label: Plain one, shape: doc }', 'the line');
      equal(await label('n:M', 'a, b: "c"', queue), '', 'the answer');
      equal(line(2), 'Q@{ shape: h-cyl, label: "Old" } --> M@{ label: "a, b: #quot;c#quot;", shape: doc }', 'the line');
      expectLive();
      ok(drawn('a, b: "c"'), 'the drawing does not say it');
    });
    await check('the label of a link', async () => {
      equal(await label('e:Core>Db', 'writes'), '', 'the answer');
      equal(line(4), 'Core -->|writes| Db[(Core db)]', 'the line');
    });
    await check('a first label, for a shape and for a link', async () => {
      clickAt(pointOn('n:Api'));
      equal($('shape-label').textContent, 'Add label', 'the button');
      equal(await label('n:Api', 'The API'), '', 'the answer');
      equal(line(3), 'Api[The API] --> Core[Core service]', 'the line');
      equal(await label('e:Api>Core', 'calls (2)'), '', 'the answer');
      equal(line(3), 'Api -->|"calls (2)"| Core[Core service]', 'the line');
      equal(await label('e:s1>s2', 'go', 'stateDiagram-v2\n  s1 --> s2'), '', 'the answer');
      equal(line(2), 's1 --> s2 : go', 'the line');
      equal(await label('p:A', 'Anna', 'sequenceDiagram\n  participant A\n  A->>B: hi'), '', 'the answer');
      equal(line(2), 'participant A as Anna', 'the line');
    });
    await check('double-click on a shape, and on empty canvas', async () => {
      await type(DESIGN);
      const at = (point) => document.elementFromPoint(...point).dispatchEvent(new MouseEvent('dblclick', { clientX: point[0], clientY: point[1], bubbles: true }));
      at(pointOn('n:Db'));
      await until(() => isOpen('shape-form'), 'the field');
      equal([$('shape-field').value, document.activeElement.id], ['Core db', 'shape-field'], 'the field');
      press('Escape', $('shape-field'));
      $('zoom-in').click();
      const zoomed = $('zoom-label').textContent;
      const box = $('viewport').getBoundingClientRect();
      at([box.left + 4, box.top + 4]);
      ok($('zoom-label').textContent !== zoomed && !isOpen('shape-form'), 'it does not fit the view');
    });
    await check('clicking another shape keeps what was typed', async () => {
      await open('n:Core', 'shape-label');
      write('Typed');
      const point = pointOn('n:Log');
      // A page without focus, such as one in a headless browser, doesn't get the event.
      await rendered(() => { $('shape-field').blur(); $('shape-field').dispatchEvent(new FocusEvent('blur')); clickAt(point); });
      equal([line(3), isOpen('shape-form')], ['Api --> Core[Typed]', false], 'the line and the field');
    });
    await check('from the keyboard, at the cursor', async () => {
      await type(DESIGN);
      const alt = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { key: code, code, altKey: true, bubbles: true, cancelable: true }));
      cursorAt('Db[');
      alt('KeyL');
      equal(await fill('Store'), '', 'the answer');
      cursorAt('Db[');
      alt('KeyR');
      equal(await fill('Data'), '', 'the answer');
      equal(line(4), 'Core -->|reads| Data[(Store)]', 'the line');
      cursorAt('Core[');
      alt('KeyU');
      await until(() => selected() === 'Core', 'the next use');
    });
    await check('canvas only: edited there, and undone later', async () => {
      await type(DESIGN);
      choose('seg-layout', 'preview');
      equal(await label('n:Core', 'Alone'), '', 'the answer');
      equal([line(3), chosen('seg-layout'), $('workspace').dataset.layout], ['Api --> Core[Alone]', 'preview', 'preview'], 'the line and the layout');
      choose('seg-layout', 'split');
      await undo();
      equal(source(), DESIGN, 'the text after undo');
    });
    await check('not while the text has an error', async () => {
      await type(DESIGN);
      clickAt(pointOn('n:Core'));
      await type(DESIGN + '\n  ??? [');
      clickAt(pointOn('n:Core'));
      clearToasts();
      $('shape-label').click();
      await until(() => toasts().some((t) => /Fix the error first/.test(t)), 'the message');
      equal(isOpen('shape-form'), false, 'the field being open');
    });
  });

  /* ============================================================
     EXPLORING
     ============================================================ */
  const rows = () => [...$('outline-list').querySelectorAll('.ol-row')];
  const rowText = (row) => row.querySelector('b').textContent;
  const find = (text) => { $('outline-search').value = text; $('outline-search').dispatchEvent(new Event('input', { bubbles: true })); };
  const views = () => [...$('outline-views').children].map((b) => b.textContent);
  const viewOf = (name) => document.querySelector(`#outline-views [data-view="${name}"]`).click();
  // The shapes that focus leaves as they are, apart from links.
  const inFocus = () => shapeIds().filter((id) => !/>/.test(id) && shapes(id).every((el) => {
    for (let up = el; up && up.id !== 'output'; up = up.parentElement) if (getComputedStyle(up).opacity < .5) return false;
    return true;
  })).sort();
  const focusOn = async (id) => { clickAt(pointOn(id)); $('shape-focus').click(); await until(() => isOpen('focusbar') && $('shape-focus').textContent === 'Show all', 'the focus'); };
  const SYSTEM = 'flowchart LR\n  web[Web app] --> api[Order API]\n  api --> auth[Sign-in]\n  api --> db[(Orders)]\n  subgraph ops [Operations]\n    db --> backup[Backup]\n    job[Nightly job] --> backup\n  end\n'
    + '  report[Reports] --> ops\n  a1 --> a2 --> a3 --> a1\n  old[Old thing]';

  test('Exploring: every template in the outline', still('dark'), async (check) => {
    await ready();
    $('btn-outline').click();
    for (const id of Object.keys(TEMPLATES)) {
      await check(id, async () => {
        await openTemplate(id);
        const list = rows().map((r) => r.dataset.shape);
        ok(list.length > 2, `it lists ${list.length} things`);
        equal(list.length, new Set(list).size, 'the number of rows, without repeats');
        ok(list.every((shape) => shapeIds().includes(shape)), 'a row has no shape');
        const wrong = [];
        for (const shape of list.slice(0, 12)) {
          $('outline-list').querySelector(`[data-shape="${CSS.escape(shape)}"]`).click();
          const current = $('outline-list').querySelector('[aria-current]');
          if (glowing().join() !== shape || !selected().trim() || !current || current.dataset.shape !== shape) wrong.push(`${shape} (lights ${glowing().join()}, selects "${selected()}")`);
        }
        equal(wrong, [], 'the rows that lead elsewhere');
        ok(rows().every((r) => rowText(r).trim()), 'a row has no text');
      });
    }
  });

  test('Exploring: the outline', still('light'), async (check) => {
    await ready();
    const key = (code, name) => window.dispatchEvent(new KeyboardEvent('keydown', { key: name || code, code, altKey: !name, bubbles: true, cancelable: true }));
    await check('it opens with a shortcut, ready for a search', async () => {
      await type(SYSTEM);
      equal(isOpen('outline'), false, 'the outline being open');
      key('KeyO');
      equal([isOpen('outline'), document.activeElement.id, $('btn-outline').getAttribute('aria-pressed')], [true, 'outline-search', 'true'], 'the outline');
    });
    await check('it is nested like the diagram', () => {
      equal(rows().map((r) => `${r.style.getPropertyValue('--depth')} ${rowText(r)}`),
        ['0 Web app', '0 Order API', '0 Sign-in', '0 Operations', '1 Orders', '1 Backup', '1 Nightly job', '0 Reports', '0 a1', '0 a2', '0 a3', '0 Old thing'], 'the rows');
      equal(rows()[1].querySelector('.ol-links').textContent, '1 \u203a 2', 'the links of the second');
    });
    await check('a search finds labels and names', () => {
      for (const [text, found] of [['ORD', ['Order API', 'Orders']], ['job', ['Nightly job']], ['db', ['Orders']], ['xyz', []]]) {
        find(text);
        equal(rows().map(rowText), found, `what "${text}" finds`);
      }
      ok(isOpen('outline-none'), 'nothing says that nothing was found');
      find('backup');
      ok(/in Operations/.test(rows()[0].textContent), 'it does not say where it is');
    });
    await check('from the keyboard', () => {
      find('o');
      press('Enter', $('outline-search'));
      equal(glowing(), ['n:api'], 'the shape after Enter');
      press('ArrowDown', $('outline-search'));
      press('ArrowDown', document.activeElement);
      equal(document.activeElement, rows()[1], 'the row after two steps down');
      press('ArrowUp', document.activeElement);
      press('ArrowUp', document.activeElement);
      equal(document.activeElement.id, 'outline-search', 'where two steps up lead');
      press('Escape', $('outline-search'));
      equal([$('outline-search').value, rows().length], ['', 12], 'the search after Escape');
    });
    await check('what is not linked, and what goes in a circle', () => {
      equal(views(), ['All12', 'Not linked1', 'In a cycle3'], 'the views');
      find('web');
      viewOf('loose');
      equal([rows().map(rowText), $('outline-search').value], [['Old thing'], ''], 'what is not linked');
      viewOf('cyclic');
      equal(rows().map(rowText).sort(), ['a1', 'a2', 'a3'], 'what is in a cycle');
      viewOf('all');
    });
    await check('it follows the cursor and the text', async () => {
      cursorAt('Nightly');
      equal(rowText($('outline-list').querySelector('[aria-current]')), 'Nightly job', 'the marked row');
      await type(SYSTEM + ' --> web');
      equal([rows().length, views()], [12, ['All12', 'In a cycle3']], 'the rows and views after an edit');
    });
    await check('two cycles that share an element are found once', async () => {
      await type('flowchart LR\n  a --> b --> a\n  b --> c --> b\n  c --> d\n  e --> e');
      viewOf('cyclic');
      equal(rows().map(rowText).sort(), ['a', 'b', 'c'], 'what is in a cycle');
      await type('stateDiagram-v2\n  On --> Off\n  Off --> On');
      ok(!views().some((v) => /cycle/.test(v)), 'states that alternate are reported');
    });
    await check('a chain of 1,500 elements', async () => {
      await type('flowchart LR\n' + Array.from({ length: 1499 }, (_, i) => `  N${i} --> N${i + 1}`).join('\n') + '\n  N1499 --> N0');
      equal(views(), ['All1500', 'In a cycle1500'], 'the views');
      find('N1234');
      rows()[0].click();
      const [shape, box] = [shapes('n:N1234')[0].getBoundingClientRect(), $('viewport').getBoundingClientRect()];
      ok(shape.left >= box.left && shape.right <= box.right && shape.top >= box.top && shape.bottom <= box.bottom, 'it is out of view');
      ok(parseInt($('zoom-label').textContent, 10) >= 75, `it is at ${$('zoom-label').textContent}`);
    });
  }, async (check) => {
    await ready();
    await check('it is open again after a restart', () => { ok(isOpen('outline'), 'it is closed'); equal(rows().length, 1500, 'the number of rows'); });
  });

  const KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
  const onCanvas = (key, more = {}) => $('viewport').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }));
  const altEnter = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', altKey: true, bubbles: true, cancelable: true }));

  test('Exploring: every shape by arrow keys', still('dark'), async (check) => {
    await ready();
    $('btn-outline').click();
    for (const id of Object.keys(TEMPLATES)) {
      await check(id, async () => {
        await openTemplate(id);
        const all = rows().filter((r) => !r.classList.contains('is-box')).map((r) => r.dataset.shape);
        const reached = new Set([all[0]]);
        for (const shape of reached) {   // grows as it goes
          for (const key of KEYS) {
            $('outline-list').querySelector(`[data-shape="${CSS.escape(shape)}"]`).click();
            onCanvas(key);
            const now = glowing();
            equal(now.length, 1, `the number of shapes that glow after ${key} from ${shape}`);
            reached.add(now[0]);
          }
        }
        // This one has a nearer shape on every side.
        equal(all.filter((shape) => !reached.has(shape)), id === 'cynefin' ? ['d:confusion'] : [], 'the shapes out of reach');
        const every = rows().map((r) => r.dataset.shape);
        rows()[0].click();
        const seen = every.map(() => { const now = glowing()[0]; onCanvas('PageDown'); return now; });
        equal([[...seen].sort(), glowing()[0]], [[...every].sort(), every[0]], 'the shapes in order, and round to the first');
        onCanvas('PageUp');
        equal(glowing()[0], seen[seen.length - 1], 'the last shape');
      });
    }
  });

  test('Exploring: with the arrow keys', still('light'), async (check) => {
    await ready();
    // a leads to b1, b2 and b3 below each other; b2 leads on to c.
    const FAN = 'flowchart LR\n  a --> b1\n  a --> b2\n  a --> b3\n  b2 --> c[Last one]\n  subgraph far [Far]\n    z\n  end';
    const at = () => glowing().join().slice(2);
    const go = (...keys) => keys.map((key) => { onCanvas(key); return at(); }).join(' ');
    await check('from the text to the shape, on, and back to the text', async () => {
      await type(FAN);
      cursorAt('b2 -->');
      altEnter();
      equal([document.activeElement.id, at(), isOpen('shape-tools'), $('code').selectionStart], ['viewport', 'b2', true, FAN.indexOf('b2 -->')], 'the canvas, with the cursor where it was');
      equal(go('ArrowRight'), 'c', 'the next shape');
      equal($('canvas-says').textContent, 'Last one, 1 link in, 0 links out', 'what a screen reader gets');
      onCanvas('Enter');
      equal([document.activeElement.id, selected()], ['code', 'c[Last one]'], 'the text');
    });
    await check('along links, among neighbours, and back the same way', () => {
      cursorAt('a -->');
      altEnter();
      const [up, down] = [shapes('n:b1')[0].getBoundingClientRect().top, shapes('n:b3')[0].getBoundingClientRect().top];
      ok(up < down, 'the drawing is not as this test expects');
      equal(go('ArrowRight', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight'), 'b2 b1 b2 b3 a b3', 'the way');
    });
    await check('in a diagram from top to bottom, to the one beside it and not back up', async () => {
      await type('flowchart TB\n  top --> one[Stream Processor]\n  top --> two[Graph Renderer]\n  top --> three[Third]\n  two --> low');
      const order = ['one', 'two', 'three'].sort((a, b) => shapes('n:' + a)[0].getBoundingClientRect().left - shapes('n:' + b)[0].getBoundingClientRect().left);
      cursorAt(order[0]);
      altEnter();
      equal(go('ArrowRight', 'ArrowRight', 'ArrowUp', 'ArrowDown'), `${order[1]} ${order[2]} top ${order[2]}`, 'the way');
      cursorAt('two -->');
      altEnter();
      equal(go('ArrowDown', 'ArrowUp'), 'low two', 'the way down and back');
      await type(FAN);
      cursorAt('b3');
      altEnter();
    });
    await check('without a shape the keys move the canvas, and Enter picks one', () => {
      press('Escape');
      const before = $('stage').style.transform;
      onCanvas('ArrowRight');
      ok($('stage').style.transform !== before && !isOpen('shape-tools'), 'the canvas did not move');
      $('zoom-fit').click();
      onCanvas('Enter');
      equal([isOpen('shape-tools'), at()], [true, 'b3'], 'the shape that was picked last');
    });
    await check('Shift moves the canvas in any case', () => {
      const before = $('stage').style.transform;
      onCanvas('ArrowRight', { shiftKey: true });
      ok($('stage').style.transform !== before, 'the canvas did not move');
      equal(at(), 'b3', 'the shape');
      $('zoom-fit').click();
    });
    await check('the first shape, when none was picked', async () => {
      await rendered(() => giveFile('new.mmd', FAN));
      $('code').blur();
      onCanvas('Enter');
      equal(at(), 'a', 'the shape');
    });
    await check('a rename, a connection and undo stay on the canvas', async () => {
      const alt = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { key: code, code, altKey: true, bubbles: true, cancelable: true }));
      $('viewport').focus();
      equal(go('ArrowRight'), 'b2', 'the shape');
      alt('KeyR');
      equal(await fill('middle'), '', 'the answer');
      equal([document.activeElement.id, at(), isOpen('shape-tools')], ['viewport', 'middle', true], 'the canvas after a rename');
      alt('KeyC');
      equal(await fill('Extra'), '', 'the answer');
      equal([document.activeElement.id, at(), $('canvas-says').textContent], ['viewport', 'extra', 'Extra, 1 link in, 0 links out'], 'the canvas after a connection');
      await rendered(() => onCanvas('z', { ctrlKey: true }));
      await rendered(() => onCanvas('z', { ctrlKey: true }));
      equal([source(), document.activeElement.id], [FAN, 'viewport'], 'the text after two undos');
      await rendered(() => onCanvas('y', { ctrlKey: true }));
      ok(/middle/.test(source()), 'redo does nothing');
      await rendered(() => onCanvas('z', { ctrlKey: true }));
    });
    await check('Escape from the field goes back to the canvas', async () => {
      cursorAt('a -->');
      altEnter();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', code: 'KeyL', altKey: true, bubbles: true, cancelable: true }));
      await until(() => isOpen('shape-form'), 'the field');
      press('Escape', $('shape-field'));
      equal([document.activeElement.id, isOpen('shape-tools')], ['viewport', true], 'the canvas');
    });
    await check('Delete takes out the shape and goes on from a neighbour', async () => {
      cursorAt('c[');
      altEnter();
      equal(await change(() => onCanvas('Delete')), '', 'the refusal');
      equal([source().includes('Last one'), at(), document.activeElement.id], [false, 'b2', 'viewport'], 'the text and the shape');
      await rendered(() => onCanvas('z', { ctrlKey: true }));
      equal(source(), FAN, 'the text after undo');
    });
    await check('Delete and Enter in the text stay what they are', async () => {
      cursorAt('c[Last');
      $('code').dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', bubbles: true, cancelable: true }));
      equal(source(), FAN, 'the text');
    });
    await check('only among what focus leaves', async () => {
      await type(FAN + '\n  y --> z');
      cursorAt('c[');
      altEnter();
      $('shape-focus').click();
      await until(() => isOpen('focusbar'), 'the focus');
      const seen = new Set();
      for (let i = 0; i < 40; i++) { onCanvas(KEYS[(i * 7 + (i >> 2)) % 4]); seen.add(at()); }
      ok([...seen].every((s) => ['a', 'b2', 'c'].includes(s)), `it went to ${[...seen]}`);
      $('focus-end').click();
    });
    await check('from a link to a shape', async () => {
      await type(FAN);
      clickAt(pointOn('e:b2>c'));
      equal(go('ArrowRight'), 'c', 'the shape');
    });
    await check('a shape out of view is brought in, at the same zoom', async () => {
      await type('flowchart LR\n' + Array.from({ length: 30 }, (_, i) => `  n${i} --> n${i + 1}`).join('\n'));
      cursorAt('n0 -->');
      for (let i = 0; i < 6; i++) $('zoom-in').click();
      altEnter();
      const zoom = $('zoom-label').textContent;
      for (let i = 0; i < 30; i++) onCanvas('ArrowRight');
      const [shape, box] = [shapes('n:n30')[0].getBoundingClientRect(), $('viewport').getBoundingClientRect()];
      equal([at(), $('zoom-label').textContent], ['n30', zoom], 'the shape and the zoom');
      ok(shape.left >= box.left && shape.right <= box.right, 'it is out of view');
    });
    await check('canvas only: undo reaches the text that is hidden', async () => {
      await type(FAN);
      choose('seg-layout', 'preview');
      onCanvas('Enter');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', code: 'KeyL', altKey: true, bubbles: true, cancelable: true }));
      $('viewport').focus();
      await wait(50);
      if (isOpen('shape-form')) press('Escape', $('shape-field'));
      equal(await change(() => onCanvas('Delete')), '', 'the refusal');
      ok(source() !== FAN, 'nothing was deleted');
      await rendered(() => onCanvas('z', { ctrlKey: true }));
      equal([source(), $('workspace').dataset.layout], [FAN, 'preview'], 'the text and the layout after undo');
      choose('seg-layout', 'split');
    });
  });

  test('Exploring: on a narrow screen', { saved: {}, before: () => {
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query) => matchMedia(/max-width: 760px|reduced-motion/.test(query) ? 'all' : query);
  } }, async (check) => {
    await ready();
    await check('the outline makes way for what was picked', async () => {
      await type(SYSTEM);
      $('btn-outline').click();
      ok(isOpen('outline'), 'it did not open');
      rows().find((r) => r.dataset.shape === 'n:job').click();
      equal([isOpen('outline'), glowing(), selected(), isOpen('shape-tools')], [false, ['n:job'], 'job[Nightly job]', true], 'the outline and the shape');
    });
  });

  // What a link leads to follows from its arrow, not from the order in which it is written.
  test('Exploring: the direction of links', still('light'), async (check) => {
    await ready();
    const around = async (id) => {
      find('');
      rows().find((r) => r.dataset.shape === id).click();
      if ($('shape-focus').textContent !== 'Show all') $('shape-focus').click();
      await until(() => isOpen('focusbar'), 'the focus');
      const seen = {};
      for (const dir of ['up', 'down']) {
        choose('seg-focus', dir);
        seen[dir] = inFocus().filter((s) => s !== id && !/^m:/.test(s)).map((s) => s.slice(s.indexOf(':') + 1)).join(' ');
      }
      choose('seg-focus', 'both');
      return seen;
    };
    $('btn-outline').click();
    // What leads to M, and what M leads to.
    const LINKS = {
      'flowchart, arrows': ['flowchart LR\n  A --> M\n  M ==> B\n  M -.-> C\n  M --o D\n  E --x M', 'A E', 'B C D'],
      'flowchart, both ways and without an arrow': ['flowchart LR\n  M <--> A\n  M --- B\n  C o--o M\n  M --> D', 'A B C', 'A B C D'],
      'flowchart, drawn in a worker': ['flowchart LR\n  M <--> A\n  B --> M' + '\n'.repeat(2100), 'A B', 'A'],
      'classes, arrowheads': ['classDiagram\n  Base <|-- M\n  M <|-- Child\n  M ..|> Api\n  User --> M\n  M <-- Other\n  M <.. Third\n  Dep <.. M', 'Child Other Third User', 'Api Base Dep'],
      'classes, diamonds at the whole': ['classDiagram\n  M *-- Part\n  M o-- Member\n  Whole *-- M\n  Line --* M\n  M --o Group\n  M *--> Both', 'Group Whole', 'Both Line Member Part'],
      'classes, both ways and without an arrow': ['classDiagram\n  M <--> A\n  M -- B\n  M <|--|> C', 'A B C', 'A B C'],
      'sequence': ['sequenceDiagram\n  A->>M: x\n  M-->>B: y\n  M<<->>C: z', 'A C', 'B C'],
      'states': ['stateDiagram-v2\n  A --> M\n  M --> B', 'A', 'B'],
      'C4': ['C4Context\n  System(M, "M")\n  System(A, "A")\n  System(B, "B")\n  System(C, "C")\n  Rel(A, M, "x")\n  Rel_Back(M, B, "y")\n  BiRel(M, C, "z")', 'A B C', 'C'],
      'architecture': ['architecture-beta\n  service M(server)[M]\n  service a1(server)[A]\n  service b1(server)[B]\n  service c1(server)[C]\n  M:R <-- L:a1\n  M:L --> R:b1\n  M:T <--> B:c1', 'a1 c1', 'b1 c1'],
      'requirements': ['requirementDiagram\n  requirement M {\n    id: 1\n  }\n  element A {\n    type: t\n  }\n  element B {\n    type: t\n  }\n  A - satisfies -> M\n  M <- verifies - B', 'A B', '']
    };
    for (const [what, [text, up, down]] of Object.entries(LINKS)) {
      await check(what, async () => {
        await type(text);
        expectLive(what);
        const id = shapeIds().find((s) => /^[^>]*:M$/.test(s));
        equal(await around(id), { up, down }, 'what leads to M, and what M leads to');
      });
    }
    const cycle = () => [...$('outline-views').children].map((b) => b.textContent).find((v) => /cycle/.test(v)) || '';
    for (const [what, [text, found]] of Object.entries({
      'a link both ways is no cycle': ['flowchart LR\n  A <--> B\n  B <--> C\n  C --> D', ''],
      'lines without arrows make none': ['flowchart LR\n  A --- B --- C --- A\n  C --> D', ''],
      'two links there and back do': ['flowchart LR\n  A --> B\n  B --> A\n  B --> C', 'In a cycle2'],
      'a way round that uses one both ways does, without what only hangs on': ['flowchart LR\n  A --> B --> C\n  C <--> A\n  C <--> D', 'In a cycle3'],
      'classes that need each other, written backwards': ['classDiagram\n  A <.. B\n  A --> B\n  B --> C', 'In a cycle2'],
      'a class and its base do not': ['classDiagram\n  A <|-- B\n  B --> A', ''],
      'there by an arrow, and back by a link both ways': ['flowchart LR\n  A --> B\n  B <--> A', 'A B'],
      'the same, written the other way round': ['flowchart LR\n  B <--> A\n  A --> B\n  B --> C', 'A B'],
      'two links both ways between the same two': ['flowchart LR\n  A <--> B\n  B <--> A', 'A B'],
      'two arrows the same way are none': ['flowchart LR\n  A --> B\n  A --> B', ''],
      'a line without an arrow as the way back is none': ['flowchart LR\n  A --> B\n  B --- A', ''],
      'a line without an arrow takes nobody into one': ['flowchart LR\n  A --> B --> C --> A\n  C <--> D\n  D --- A', 'A B C'],
      'nor do several of them': ['flowchart LR\n  A --> B --> A\n  B --- C --- D --- A\n  A --- D', 'A B'],
      'what lies between two cycles is in neither': ['flowchart LR\n  A --> B --> A\n  B <--> X\n  X <--> Y\n  Y <--> C\n  C --> D --> C', 'A B C D'],
      'a ring of links both ways goes round': ['flowchart LR\n  A <--> B\n  B <--> C\n  C <--> A\n  C <--> D', 'A B C'],
      'an element that leads to itself is none': ['flowchart LR\n  A --> A\n  A <--> B', ''],
      'on from a group, and back to one in it': ['flowchart LR\n  subgraph S\n    A\n  end\n  S --> B\n  B --> A', 'A B'],
      'on from one in a group, and back to the group': ['flowchart LR\n  subgraph S\n    subgraph T\n      A\n    end\n    C\n  end\n  A --> B\n  B --> S', 'A B'],
      'two groups that lead to each other, with all in them': ['flowchart LR\n  subgraph S\n    A\n  end\n  subgraph T\n    B\n  end\n  S --> T\n  T --> S', 'A B S T'],
      'being in one group leads nowhere': ['flowchart LR\n  subgraph S\n    A\n    B\n  end\n  A --> C\n  C --> B', ''],
      'one link both ways at a group is none, whatever leads on inside': ['flowchart LR\n  X <--> S\n  subgraph S\n    A --> B --> C\n  end', ''],
      'a way back beside it makes one, without the rest of the group': ['flowchart LR\n  X <--> S\n  subgraph S\n    A --> B --> C\n  end\n  B --> X', 'A B X'],
      'two links both ways at a group': ['flowchart LR\n  X <--> S\n  S <--> X\n  subgraph S\n    A\n  end', 'A S X'],
      'an empty group': ['flowchart LR\n  subgraph S\n  end\n  A --> S\n  S --> A', 'A S'],
      'a group that leads to one in it': ['flowchart LR\n  subgraph S\n    A --> B\n  end\n  S --> A', 'A B'],
      'classes': ['classDiagram\n  A --> B\n  B <--> A\n  B -- C\n  C -- A', 'A B'],
      'C4': ['C4Context\n  System(a, "A")\n  System(b, "B")\n  System(c, "C")\n  Rel(a, b, "x")\n  BiRel(b, a, "y")\n  BiRel(b, c, "z")', 'a b'],
      'architecture': ['architecture-beta\n  service a1(server)[A]\n  service b1(server)[B]\n  service c1(server)[C]\n  a1:R --> L:b1\n  b1:B <--> T:a1\n  b1:R -- L:c1', 'a1 b1']
    })) await check(what, async () => {
      await type(text);
      if (!found || /^In a cycle/.test(found)) { equal(cycle(), found, 'what it says about cycles'); return; }
      equal(cycle(), `In a cycle${found.split(' ').length}`, 'what it says about cycles');
      [...$('outline-views').children].find((b) => /cycle/.test(b.textContent)).click();
      equal(rows().map((r) => r.dataset.shape.replace(/^[^:]*:/, '')).sort().join(' '), found, 'what is in a cycle');
      $('outline-views').firstElementChild.click();
    });
    await check('many elements in a chain of links both ways', async () => {
      await type('flowchart LR\n' + Array.from({ length: 1500 }, (_, i) => `  N${i} <--> N${i + 1}`).join('\n') + '\n  N1500 --> N1499');
      equal(cycle(), 'In a cycle2', 'what it says about cycles');
    });
    await check('links that only shape the layout count for nothing', async () => {
      await type('flowchart LR\n  A --> B\n  B ~~~ C');
      ok([...$('outline-views').children].some((b) => b.textContent === 'Not linked1'), 'C counts as linked');
    });
  });

  test('Exploring: focus', still('dark'), async (check) => {
    await ready();
    await type(SYSTEM);
    const name = (ids) => ids.map((id) => id.slice(2)).join(' ');
    await check('both ways, with the frame around what is left', async () => {
      await focusOn('n:db');
      equal(name(inFocus()), 'api backup db report web ops', 'what stays');   // reports lead to the group it is in
      equal([$('focus-name').textContent, $('focus-count').textContent], ['Orders', '5 of 11'], 'the bar');
    });
    await check('upstream, downstream and direct', () => {
      choose('seg-focus', 'up');
      equal(name(inFocus()), 'api db report web ops', 'what leads to it');
      choose('seg-focus', 'down');
      equal(name(inFocus()), 'backup db ops', 'what it leads to');
      choose('seg-focus', 'both');
      $('focus-direct').click();
      equal([name(inFocus()), $('focus-direct').getAttribute('aria-pressed')], ['api backup db report ops', 'true'], 'its neighbours');
      $('focus-direct').click();
    });
    await check('links fade with their labels', async () => {
      await type('flowchart LR\n  a -->|one| b\n  c -->|two| d');
      await focusOn('n:a');
      const seen = [...drawing().querySelectorAll('.edgeLabel')].filter((el) => squeeze(el.textContent)).map((el) => {
        for (let up = el; up && up.id !== 'output'; up = up.parentElement) if (getComputedStyle(up).opacity < .5) return `${squeeze(el.textContent)} faded`;
        return squeeze(el.textContent);
      });
      equal([...new Set(seen)].sort(), ['one', 'two faded'], 'the labels');
    });
    await check('a group stands for what is in it', async () => {
      await type(SYSTEM);
      await focusOn('s:ops');
      equal(name(inFocus()), 'api backup db job report web ops', 'what stays');
    });
    await check('a link at a group counts for all in it, as in the rules', async () => {
      await type('flowchart LR\n  X --> S\n  subgraph S\n    A --> D\n    subgraph T\n      B\n    end\n  end\n  T --> Y --> Z\n  C --> B\n  E --> Z');
      const around = async (id) => {
        await focusOn(id);
        const seen = {};
        for (const dir of ['up', 'down']) { choose('seg-focus', dir); seen[dir] = name(inFocus().filter((s) => /^n:/.test(s))); }
        choose('seg-focus', 'both');
        $('focus-direct').click();
        seen.direct = name(inFocus().filter((s) => /^n:/.test(s)));
        $('focus-direct').click();
        press('Escape'); press('Escape');
        return seen;
      };
      // B has no link of its own that leads on: its group T has.
      equal(await around('n:B'), { up: 'B C X', down: 'B Y Z', direct: 'B C X Y' }, 'what is around B');
      equal(await around('n:Z'), { up: 'B C E X Y Z', down: 'Z', direct: 'E Y Z' }, 'what is around Z');
      equal(await around('n:X'), { up: 'X', down: 'A B D X Y Z', direct: 'A B D X' }, 'what is around X');
    });
    await check('also for one that only its group links', async () => {
      await type('flowchart LR\n  subgraph S\n    A\n    B\n  end\n  S --> C\n  D');
      await focusOn('n:A');
      equal(name(inFocus()), 'A C S', 'what stays');
      press('Escape'); press('Escape');
      await type(SYSTEM);
    });
    await check('it stays while the text is edited, and ends with its element', async () => {
      await focusOn('n:db');
      await type(SYSTEM + '\n  backup --> tape');
      equal(name(inFocus()), 'api backup db report tape web ops', 'what stays');
      await type(SYSTEM.replace(/db/g, 'data'));
      equal([isOpen('focusbar'), inFocus().length], [false, 12], 'the bar and the shapes');
    });
    await check('moving it to another element, and ending it with Escape', async () => {
      await type(SYSTEM);
      await focusOn('n:db');
      await focusOn('n:a1');
      equal(name(inFocus()), 'a1 a2 a3', 'what stays');
      press('Escape');
      equal([isOpen('shape-tools'), isOpen('focusbar')], [false, true], 'the tools and the bar after Escape');
      press('Escape');
      equal([isOpen('focusbar'), inFocus().length], [false, 12], 'the bar and the shapes after another');
    });
    await check('not for what has no links', () => {
      clickAt(pointOn('n:old'));
      equal(isOpen('shape-focus'), false, 'the tool being there');
    });
    await check('exports do not show it', async () => {
      document.activeElement.blur();
      const plain = await output(() => command('export.svg'), 'the export');
      await focusOn('n:db');
      equal((await output(() => command('export.svg'), 'the export')).text === plain.text, true, 'the SVG being the same');
    });
    await check('a path too long to read shows the element and its neighbours', async () => {
      await type('flowchart LR\n' + Array.from({ length: 120 }, (_, i) => `  N${i} --> N${i + 1}`).join('\n'));
      $('btn-outline').click();
      find('N60');
      rows()[0].click();
      $('shape-focus').click();
      await until(() => isOpen('focusbar'), 'the focus');
      equal($('focus-count').textContent, '121 of 121', 'the count');
      ok(parseInt($('zoom-label').textContent, 10) >= 40, `it is at ${$('zoom-label').textContent}`);
    });
    await check('members stay with their class', async () => {
      await type('classDiagram\n  class A {\n    +int x\n  }\n  A --> B\n  C --> D\n  class D {\n    +int y\n  }');
      find('');
      rows().find((r) => r.dataset.shape === 'n:A').click();
      $('shape-focus').click();
      await until(() => isOpen('focusbar'), 'the focus');
      equal(inFocus(), ['m:A#1', 'n:A', 'n:B'], 'what stays');
    });
  });

  /* ============================================================
     ERRORS AND WARNINGS
     ============================================================ */
  test('Errors: shown and recovered from', {}, async (check) => {
    await ready();
    for (const kind of ['flowchart', 'sequence', 'class']) {
      await check(kind, async () => {
        const good = SAMPLES[kind];
        const line = good.split('\n').length + 1;
        await type(good);
        const before = markup();
        await type(good + '\n  ??? [');
        equal([liveState(), $('live-text').textContent, $('problem-title').textContent], ['error', `Error on line ${line}`, 'Syntax error'], 'the error');
        ok(isOpen('stale') && markup() === before, 'the last good drawing is gone');
        equal(document.querySelectorAll('#ed-lines .is-error').length, 1, 'the number of lines marked');
        $('problem-line').click();
        const at = source().slice(0, $('code').selectionStart).split('\n').length;
        equal(at, line, 'the line it goes to');
        await type(good);
        expectLive(kind);
        equal(markup() === before, true, 'being the same drawing as before');
        equal(document.querySelectorAll('#ed-lines .is-error').length, 0, 'the number of lines still marked');
      });
    }
    await check('an error corrected in its own line', async () => {
      await type(SMALL.replace('-->', '??? ['));
      equal([liveState(), document.querySelectorAll('#ed-lines .is-error').length], ['error', 1], 'the error');
      await type(SMALL);
      expectLive();
      equal(document.querySelectorAll('#ed-lines .is-error').length, 0, 'the number of lines still marked');
    });
    await check('an unknown diagram type', async () => {
      await type('flowchrt LR\n  A --> B');
      equal([liveState(), $('problem-title').textContent], ['error', 'Unknown diagram type'], 'the error');
      await type(SMALL);
      expectLive();
    });
    await check('an empty document', async () => {
      await type('');
      ok(isOpen('canvas-empty') && !drawing(), 'the canvas is not empty');
      await type(SMALL);
      expectLive();
    });
    await check('a new document does not inherit the old drawing', async () => {
      await type(SMALL);
      await rendered(() => giveFile('broken.mmd', 'flowchart LR\n  ??? ['));
      ok(isOpen('canvas-error') && !drawing(), 'the canvas still shows the old one');
    });
  });

  test('Errors: from the start', { saved: { code: 'flowchart LR\n  A1 --> B1\n  ??? [' } }, async (check) => {
    await ready();
    await check('it opens, says where, and recovers', async () => {
      ok(isOpen('canvas-error'), 'the canvas does not say so');
      equal($('canvas-error-btn').textContent, 'Go to line 3', 'the button');
      await type(SMALL);
      expectLive();
    });
  });

  // More names than are compared at once: those are compared after the drawing, and the status bar says how
  // far that is. The names before the typo are short, so that none of them look alike.
  const manyNames = (count, typo = 'WrokerA') => 'flowchart LR\n' + Array.from({ length: count - 4 }, (_, i) => `  x${i}`).join('\n') + `\n  Core --> WorkerA[Reader]\n  ${typo} --> Queue`;
  // Names that agree in all words but one are compared in pairs, so thousands of them take a while: NodeAaaa,
  // NodeAaab… Their letters never go down, so that no two are the same but for two letters swapped.
  const fourLetters = [];
  for (let a = 0; a < 26; a++) for (let b = a; b < 26; b++) for (let c = b; c < 26; c++) for (let d = c; d < 26; d++) fourLetters.push(String.fromCharCode(65 + a, 97 + b, 97 + c, 97 + d));
  const alikeNames = (count, typo) => manyNames(count, typo).replace(/^  x(\d+)$/gm, (_, i) => '  Node' + fourLetters[i]);
  test('Names: more than a thousand', {}, async (check) => {
    await ready();
    const coverage = () => ($('st-names') && isOpen('st-names') ? $('st-names').textContent : null);
    for (const [count, said] of [[1000, null], [1001, 'Typo check: all 1,001 names'], [4000, 'Typo check: all 4,000 names']]) {
      await check(`${count} names`, async () => {
        await type(manyNames(count));
        if (said) await until(() => coverage() === said, 'all names to be compared', 30000);
        await until(() => $('problem-title').textContent === '1 possible typo', 'the warning', 30000);
        ok(/\u201cWrokerA\u201d \(line \d+\) looks like \u201cWorkerA\u201d/.test(panel()), `the panel says ${panel()}`);
        equal(coverage(), said, 'what the status bar says about the names');
      });
    }
    await check('the first thousand are compared before the drawing appears', async () => {
      const texts = [];   // each text the status bar is given, also those replaced before anyone sees them
      const watch = new MutationObserver((records) => { for (const r of records) for (const n of r.addedNodes) texts.push(n.textContent); });
      watch.observe($('st-names'), { childList: true });
      await type(manyNames(4000, 'WrokerD'));
      watch.disconnect();
      equal(texts[0], 'Checking names: 1,000 of 4,000', 'what the status bar says when the drawing appears');
    });
    await check('after the drawing, the names are compared without holding up the page', async () => {
      // The comparing ends with the warning, which the page then has to lay out with the drawing, as it
      // did before there were batches: that is not the comparing, so the measuring ends there. Nor is
      // clearing away a large drawing that went before, which takes the browser a while when it is busy.
      await type(flow('Few'));
      const seen = new Set();
      let pauses = null;
      let longest = null;
      const watch = new MutationObserver(() => {
        seen.add(coverage());
        if (pauses && longest === null && coverage() === 'Typo check: all 4,000 names') longest = pauses();
      });
      watch.observe($('st-names'), { childList: true });
      enter(alikeNames(4000, 'WrokerA'));
      await until(() => /^Checking names/.test(coverage() || ''), 'the drawing', 30000);
      // Once the drawing is on the screen.
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
      const [from, started] = [coverage(), performance.now()];
      pauses = watchPauses();
      await until(() => longest !== null, 'the check', 60000);
      const took = Math.round(performance.now() - started);
      watch.disconnect();
      ok(/^Checking names/.test(from), `it had finished before it was measured: ${from}`);
      ok(longest < 150, `the page was held up for ${longest} ms`);
      await until(() => $('problem-title').textContent === '1 possible typo', 'the warning');
      ok(/\u201cWrokerA\u201d \(line \d+\) looks like \u201cWorkerA\u201d/.test(panel()), `the panel says ${panel()}`);
      return `from ${from}, ${took} ms more in ${seen.size - 1} steps, longest pause ${longest} ms`;
    });
    await check('an edit stops it, and the new text is checked', async () => {
      enter(alikeNames(4002, 'WrokerA'));
      await until(() => /^Checking names/.test(coverage() || ''), 'the check of the first text', 30000);
      await type(alikeNames(4001, 'WorkrA'));
      await until(() => coverage() === 'Typo check: all 4,001 names', 'the check of the second text', 60000);
      await until(() => /possible typo/.test($('problem-title').textContent), 'the warning');
      ok(!/WrokerA/.test(panel()) && /\u201cWorkrA\u201d/.test(panel()), `the panel says ${panel()}, title ${$('problem-title').textContent}, status ${coverage()}, live ${$('live-text').textContent}, text ${source().length}`);
    });
    await check('without the check, or with few names, it says nothing', async () => {
      await rendered(() => $('sw-names').click());
      equal(coverage(), null, 'the status bar with the check turned off');
      await rendered(() => $('sw-names').click());
      await type(flow('Few'));
      equal(coverage(), null, 'the status bar with few names');
    });
  });
  test('Names: possible typos', {}, async (check) => {
    await ready();
    const typos = {
      flowchart: ['flowchart LR\n  Core --> WorkerA[Stream Processor]\n  WrokerA --> Queue[Event Bus]', 'WrokerA'],
      state: ['stateDiagram-v2\n  [*] --> Running\n  Runing --> Done', 'Runing'],
      class: ['classDiagram\n  class Customer\n  Custmer <|-- Order', 'Custmer'],
      ER: ['erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  CUSTMER ||--o{ INVOICE : gets', 'CUSTMER'],
      sequence: ['sequenceDiagram\n  participant Server\n  Alice->>Server: hi\n  Sever->>Alice: ok', 'Sever']
    };
    for (const [kind, [text, name]] of Object.entries(typos)) {
      await check(`${kind}: found`, async () => {
        await type(text);
        ok((panel() || '').startsWith(`1 possible typo: \u2022 \u201c${name}\u201d`), `the panel says ${panel()}`);
        $('problem-line').click();
        equal(source().slice($('code').selectionStart, $('code').selectionEnd), name, 'the selection');
        equal(source(), text, 'the source');
      });
    }
    for (const [what, text] of Object.entries({
      'letters and numbers': 'flowchart LR\n  WorkerA --> WorkerB --> Step1 --> Step2 --> Step12 --> Step21',
      'endings': 'stateDiagram-v2\n  Create --> Created\n  Order --> Orders',
      'labels of their own': 'flowchart LR\n  trial[Trial run] --> trail[Audit trail]'
    })) {
      await check(`${what}: left alone`, async () => { await type(text); equal(panel(), null, 'the panel'); });
    }
    await check('Ignore and the switch', async () => {
      await type(typos.flowchart[0]);
      $('problem-ignore').click();
      equal(panel(), null, 'the panel after Ignore');
      await type(typos.state[0]);
      ok(panel(), 'another typo is not found');
      await rendered(() => $('sw-names').click());
      equal(panel(), null, 'the panel when switched off');
    });
  });

  /* ---------- Review ---------- */
  const isReviewOpen = () => !$('review').hidden;
  const opensReview = () => { if (!isReviewOpen()) $('btn-review').click(); };
  const parts = () => [...$('review-list').children].filter((li) => !li.matches('.rs-offer, .rv-show'));
  const rowOf = (li) => li.querySelector('.rv-row');
  // What stands out, as "kind: names", by the part of the panel it is in.
  const found = () => {
    const all = { out: [], known: [], accepted: [], notes: [] };
    let where = 'out';
    for (const li of parts()) {
      if (li.classList.contains('rv-part')) where = li.textContent === 'Accepted' ? 'accepted' : 'known';
      else if (li.classList.contains('rv-note')) all.notes.push(li.textContent);
      else all[where].push(`${li.querySelector('b').textContent}: ${li.querySelector('small').textContent}`);
    }
    return all;
  };
  const says = (kind) => parts().find((li) => rowOf(li) && li.querySelector('b').textContent === kind);
  const inFinding = () => [...$('ed-lines').children].map((row, i) => (row.classList.contains('in-finding') ? i + 1 : 0)).filter(Boolean);
  const SHOP = 'flowchart LR\n  Client --> Gateway\n  Gateway --> Orders\n  Gateway --> Payments\n  Orders --> DB[(Shared Database)]\n  Payments --> DB\n  Orders --> Payments\n  Payments --> Orders';
  const LAST_NOTE = 'This is about the diagram. What it leaves out may well be there.';
  const accept = async (kind, reason) => {
    const li = says(kind);
    if (rowOf(li).getAttribute('aria-expanded') !== 'true') rowOf(li).click();
    const form = says(kind).querySelector('form');
    form.querySelector('input').value = reason;
    await rendered(() => form.requestSubmit());
  };

  test('Review: an architecture with three findings', {}, async (check) => {
    await ready();
    await type(SHOP);
    await check('it looks only when it is asked to', () => {
      equal([isReviewOpen(), panel(), $('btn-review').getAttribute('aria-pressed')], [false, null, 'false'], 'the panel, a warning and the button');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', altKey: true, bubbles: true, cancelable: true }));
      equal([isReviewOpen(), $('btn-review').getAttribute('aria-pressed')], [true, 'true'], 'the panel and the button after Alt+V');
    });
    await check('it finds a circle, a shared store and a single point', () => {
      equal(found(), { out: ['Circular dependency: Orders, Payments', 'Shared store: DB'], known: ['Single point: Gateway'], accepted: [], notes: [LAST_NOTE] }, 'what stands out');
      equal(parts().filter(rowOf).map((li) => li.querySelector('.rv-basis').textContent), ['Fact', 'Reading', 'Fact'], 'what they rest on');
      equal(panel(), null, 'the warning');
    });
    await check('each says what it is about, what it rests on and when it is fine', () => {
      const text = (kind) => says(kind).querySelector('.rv-more').textContent;
      ok(text('Circular dependency').includes('Orders \u2192 Payments \u2192 Orders (lines 7 and 8).'), text('Circular dependency'));
      ok(text('Shared store').includes('Orders and Payments lead to DB (lines 5 and 6).') && text('Shared store').includes('DB is drawn as a cylinder'), text('Shared store'));
      ok(text('Single point').includes('Without Gateway, no arrow leads from Client to Orders, Payments and DB.'), text('Single point'));
      for (const kind of ['Circular dependency', 'Shared store', 'Single point']) ok(/It rests on .*What it can mean:.*Fine when .*Patterns that change it/.test(text(kind)), text(kind));
    });
    await check('the one that is open stands out in the text and on the canvas, until it is closed', () => {
      const lit = () => [...drawing().querySelectorAll('[data-ast]')].filter((el) => el.getAnimations().length).map((el) => el.dataset.ast);
      rowOf(says('Circular dependency')).click();
      equal(inFinding(), [7, 8], 'the marked lines');
      ok(['n:Orders', 'n:Payments', 'e:Orders>Payments', 'e:Payments>Orders'].every((id) => lit().includes(id)) && !lit().includes('n:DB'), `what glows is ${lit()}`);
      rowOf(says('Shared store')).click();
      equal([inFinding(), $('review-list').querySelectorAll('[aria-expanded="true"]').length], [[5, 6], 1], 'the marked lines and the open ones');
      rowOf(says('Shared store')).click();
      equal(inFinding(), [], 'the marked lines after closing it');
      rowOf(says('Shared store')).click();
      $('btn-review').click();
      equal([isReviewOpen(), inFinding()], [false, []], 'the panel and the marked lines after closing the panel');
    });
    await check('a way round by a group says how, and marks its links', async () => {
      await type('flowchart LR\n  subgraph S[Services]\n    A[Service A]\n  end\n  S --> B[Service B]\n  B --> A');
      opensReview();
      rowOf(says('Circular dependency')).click();
      const text = says('Circular dependency').querySelector('.rv-more').textContent;
      ok(text.includes('A (in Services) \u2192 B \u2192 A (lines 5 and 6).') && text.includes('An arrow at a group counts for all in it.'), text);
      equal(inFinding(), [5, 6], 'the marked lines');
      $('btn-review').click();
      await type(SHOP);
    });
    await check('it follows the text while it is open', async () => {
      opensReview();
      await type(SHOP.replace('\n  Payments --> Orders', ''));
      equal(found().out, ['Shared store: DB'], 'what stands out without the way back');
      await type(SHOP + '\n  Oops --> [');
      equal(found(), { out: [], known: [], accepted: [], notes: ['The review comes back once the diagram can be drawn.', LAST_NOTE] }, 'after an error');
      await type(SHOP);
      equal(found().out.length, 2, 'what stands out after the error');
    });
    await check('it takes turns with the outline', () => {
      $('btn-outline').click();
      equal([isReviewOpen(), $('outline').hidden], [false, false], 'the review and the outline');
      $('btn-review').click();
      equal([isReviewOpen(), $('outline').hidden], [true, true], 'the review and the outline then');
    });
    await check('a pattern opens in the library', async () => {
      rowOf(says('Shared store')).click();
      const b = says('Shared store').querySelector('[data-pattern="database-per-service"]');
      equal(b.textContent, 'Database per Service', 'its name');
      b.click();
      await until(() => document.querySelector('.modal:not([hidden])') && /Only the service itself touches its data/.test(document.querySelector('.modal:not([hidden])').textContent), 'the pattern');
      press('Escape'); press('Escape');
      await until(() => !document.querySelector('.modal:not([hidden])'), 'the library to close');
    });
  });
  test('Review: what doesn\u2019t stand out', {}, async (check) => {
    await ready();
    opensReview();
    const NONE = 'Nothing stands out. It looked for circular dependencies, shared stores, chatty calls and signs of a distributed monolith.';
    const CASES = {
      'nothing at all': ['A --> B --> C', [], NONE],
      'a loop through a decision, as in a process': ['Try --> Ok{Worked?}\n  Ok -->|no| Wait --> Try\n  Ok -->|yes| Done', [], 'A way round goes through a decision, which reads as a loop of a process, so it isn\u2019t listed.'],
      'a reply that says so': ['Shop -->|request| Bank\n  Bank -->|reply| Shop', [], NONE],
      'a numbered reply': ['Shop -->|1. asks| Bank\n  Bank -->|2. returns the balance| Shop', [], NONE],
      'an arrow both ways': ['Shop <--> Bank', [], NONE],
      'writing to a store and reading it back': ['Order -->|appends| Events[(Events)]\n  Events -.->|replays| Order', [], NONE],
      'a store that one writes and others only read': ['Orders --> DB[(Orders)]\n  Reports -->|reads| DB\n  Search -->|queries| DB', [], NONE],
      'a store that one uses': ['Orders --> DB[(Orders)]\n  Orders --> Files[(Files)]', [], NONE],
      'a queue, which is a cylinder that lies': ['A --> Q@{ shape: h-cyl }\n  B --> Q', [], NONE],
      'reading and writing is no mere reading': ['Orders -->|reads and writes| DB[(DB)]\n  Reports -->|reads/writes| DB', ['Shared store: DB'], null],
      'a store by another name for its shape': ['Orders --> DB@{ shape: database, label: "All orders" }\n  Billing --> DB', ['Shared store: DB'], null],
      'a group that uses a store': ['subgraph S [Sales]\n    A --> B\n  end\n  S --> DB[(DB)]\n  Billing --> DB', ['Shared store: DB'], null],
      'a longer way round': ['A --> B --> C --> D --> A', ['Circular dependency: A, B, C, D'], null],
      'a way round by a link from a group': ['subgraph S[Services]\n    A\n  end\n  S --> B\n  B --> A', ['Circular dependency: A, B'], null],
      'a client that talks to a group both ways': ['Client <--> S\n  subgraph S[Backend]\n    Api --> Orders\n  end', [], NONE],
      'a group that writes to a store in it, by another': ['subgraph S\n    DB[(DB)]\n  end\n  S --> Loader --> DB', [], NONE]
    };
    for (const [what, [body, out, note]] of Object.entries(CASES)) {
      await check(what, async () => {
        await type(`flowchart LR\n  ${body}`);
        equal(found().out, out, 'what stands out');
        if (note) ok(found().notes.some((n) => n.startsWith(note)), `the notes are ${JSON.stringify(found().notes)}`);
      });
    }
    await check('a chain, where each one cuts off the rest, is no single point', async () => {
      await type('flowchart LR\n  A --> B --> C --> D --> E');
      equal(found().known, [], 'what is good to know');
    });
    await check('another type of diagram, a missing line and an empty one say so', async () => {
      await type('sequenceDiagram\n  A->>B: Hi');
      equal(found().notes[0], 'The review is only for flowcharts so far.', 'the note');
      await type('flowchart LR\n  A["Set direction LR"] --> B\n  B --> C');
      ok(found().notes.includes('A line is missing from the diagram, so more could stand out.'), `the notes are ${JSON.stringify(found().notes)}`);
      await type('');
      equal(found().notes[0], 'The review comes back once the diagram can be drawn.', 'the note without a diagram');
    });
    await check('few of the library\u2019s own patterns', async () => {
      let count = 0;
      const flagged = [];
      for (const c of PatternLibrary.COLLECTIONS) for (const g of c.groups) for (const p of g.patterns) {
        const { text } = PatternLibrary.build(p);
        if (!/^\s*flowchart/m.test(text)) continue;
        count++;
        await type(text);
        if (found().out.length) flagged.push(p.id);
      }
      ok(count > 90 && flagged.length <= 7, `of ${count}, it finds something in ${flagged.length}: ${flagged.join(', ')}`);
      return `${flagged.length} of ${count}: ${flagged.join(', ')}`;
    });
  });
  test('Review: accepting a finding', {}, async (check) => {
    await ready();
    opensReview();
    const LINE = '  %% accepted: shared DB by Orders, Payments because one team owns both';
    await type(SHOP);
    await check('it needs a reason', async () => {
      rowOf(says('Shared store')).click();
      const form = says('Shared store').querySelector('form');
      form.querySelector('input').value = '   ';
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await wait(100);
      equal(source(), SHOP, 'the text');
    });
    await check('what is typed stays while the diagram is drawn again', async () => {
      says('Shared store').querySelector('input').value = 'half a rea';
      await type(SHOP + '\n  %% a comment');
      equal(says('Shared store').querySelector('input').value, 'half a rea', 'the reason');
      await type(SHOP);
    });
    await check('it goes into the diagram, with the reason, and one undo takes it back', async () => {
      await accept('Shared store', '  one team   owns both ');
      equal(source(), `${SHOP}\n${LINE}`, 'the text');
      equal([found().out, found().accepted], [['Circular dependency: Orders, Payments'], ['Shared store: DB']], 'what stands out, and what is accepted');
      ok(says('Shared store').textContent.includes('Accepted on line 9: one team owns both'), says('Shared store').textContent);
      await rendered(() => document.execCommand('undo'));
      equal([source(), found().accepted], [SHOP, []], 'after undo');
    });
    await check('one more that uses the store is a new finding', async () => {
      await type(`${SHOP}\n${LINE}\n  Billing --> DB`);
      equal([found().out, found().accepted], [['Circular dependency: Orders, Payments', 'Shared store: DB'], []], 'what stands out');
      ok(found().notes.includes('Line 9 accepts something that isn\u2019t found any more.'), `the notes are ${JSON.stringify(found().notes)}`);
    });
    await check('it can be raised again', async () => {
      await type(`${SHOP}\n${LINE}\n  %% the end`);
      rowOf(says('Shared store')).click();
      await rendered(() => says('Shared store').querySelector('[data-again]').click());
      equal([source(), found().accepted], [`${SHOP}\n  %% the end`, []], 'the text, and what is accepted');
    });
    await check('all three can be accepted', async () => {
      await type(SHOP);
      await accept('Circular dependency', 'they settle together');
      await accept('Shared store', 'one team');
      await accept('Single point', 'it runs as three copies');
      equal(source().split('\n').slice(-3), ['  %% accepted: cycle Orders, Payments because they settle together', '  %% accepted: shared DB by Orders, Payments because one team', '  %% accepted: single point Gateway because it runs as three copies'], 'the lines');
      equal([found().out, found().known, found().accepted.length], [[], [], 3], 'what stands out, what is good to know, and what is accepted');
    });
    await check('names in any words, in a group and in Greek', async () => {
      await type('flowchart LR\n  subgraph S [Sales, and by the way "more"]\n    A\n  end\n  S --> \u0392\u03ac\u03c3\u03b7[(\u0392\u03ac\u03c3\u03b7)]\n  \u03a0\u03b5\u03bb\u03ac\u03c4\u03b7\u03c2 --> \u0392\u03ac\u03c3\u03b7'.replace(' "more"', ''));
      await accept('Shared store', 'it is so because we said "yes"');
      ok(source().endsWith('%% accepted: shared \u0392\u03ac\u03c3\u03b7 by "Sales, and by the way", \u03a0\u03b5\u03bb\u03ac\u03c4\u03b7\u03c2 because it is so because we said "yes"'), source());
      equal(found().accepted, ['Shared store: \u0392\u03ac\u03c3\u03b7'], 'what is accepted');
      ok(says('Shared store').textContent.includes('it is so because we said "yes"'), says('Shared store').textContent);
    });
    await check('words that it doesn\u2019t know are pointed out', async () => {
      await type(`${SHOP}\n  %% accepted: everything because I say so`);
      equal(found().out.length, 2, 'what stands out');
      ok(found().notes.some((n) => n.startsWith('Line 9 accepts nothing that is known')), `the notes are ${JSON.stringify(found().notes)}`);
    });
  });
  // What is accepted is for one circle, and never hides another one.
  test('Review: accepted circles hide nothing else', {}, async (check) => {
    await ready();
    opensReview();
    const both = (a, b) => `${a} --> ${b}\n  ${b} --> ${a}`;
    const okay = (...names) => `%% accepted: cycle ${names.join(', ')} because so`;
    const circles = (list) => list.filter((one) => one.startsWith('Circular')).map((one) => one.replace('Circular dependency: ', ''));
    const looks = async (...lines) => { await type(`flowchart LR\n  ${lines.join('\n  ')}`); const { out, accepted, notes } = found(); return { out: circles(out), accepted: circles(accepted), notes: notes.filter((n) => n !== LAST_NOTE) }; };
    const three = [both('A', 'B'), both('C', 'D'), both('A', 'C')];
    await check('three that share elements: two are examples of all, and a note counts the rest', async () => {
      equal(await looks(...three), { out: ['A, B', 'C, D'], accepted: [], notes: ['There is one more way round through elements that are listed here.'] }, 'the review');
    });
    await check('with these two accepted, the third one stands out', async () => {
      equal(await looks(...three, okay('A', 'B'), okay('C', 'D')), { out: ['A, C'], accepted: ['A, B', 'C, D'], notes: [] }, 'the review');
      const all = await looks(...three, okay('A', 'B'), okay('C', 'D'), okay('C', 'A'));
      equal([all.out, all.accepted, all.notes.map((n) => n.split('.')[0])], [[], ['A, B', 'C, D', 'A, C'], ['Nothing else stands out']], 'with all three accepted');
    });
    await check('neither a loop through a decision nor a store that is read back hides one', async () => {
      equal((await looks('A --> X{Ok?}', 'X --> A', 'B --> Y{Ok?}', 'Y --> B', both('A', 'B'))).out, ['A, B'], 'with two loops of a process');
      equal((await looks('A --> S[(One)]', 'S --> A', 'B --> T[(Two)]', 'T --> B', both('A', 'B'))).out, ['A, B'], 'with two stores');
      equal((await looks('A --> S[(One)]', 'S --> A', 'B --> T[(Two)]', 'T --> B', both('A', 'B'), 'A --> Q@{ shape: h-cyl }')).out, ['A, B'], 'with a queue beside them');
    });
    await check('more than can be looked at: it says so, and never that nothing stands out', async () => {
      const names = Array.from({ length: 12 }, (_, i) => `N${i}`);
      const { notes } = await looks(...names.flatMap((a) => names.filter((b) => b !== a).map((b) => `${a} --> ${b}`)));
      ok(/^There are at least \d+ more ways round through elements that are listed here\.$/.test(notes[0]) && notes[1] === 'There are more ways round than can be looked at, so more could stand out.' && !notes.some((n) => /stands out\./.test(n)), `the notes are ${show(notes)}`);
    });
    // Every way round, found here by following each arrow, with all of them accepted but one.
    await check('random diagrams, with all but one accepted', async () => {
      let seed = 99, hidden = 0, count = 0;
      const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
      while (count < 40) {
        const n = 4 + random(4);
        const links = new Set(Array.from({ length: n + 2 + random(4) }, () => { const a = random(n); return `N${a} --> N${(a + 1 + random(n - 1)) % n}`; }));
        const next = (x) => [...links].map((l) => l.split(' --> ')).filter(([a]) => a === x).map(([, b]) => b);
        const all = new Set();
        const walk = (path) => { for (const b of next(path[path.length - 1])) if (b === path[0]) all.add([...path].sort().join(', ')); else if (!path.includes(b)) walk([...path, b]); };
        for (let i = 0; i < n; i++) walk([`N${i}`]);
        if (all.size < 2) continue;
        count++;
        const one = [...all][random(all.size)];
        const { out, accepted } = await looks(...links, ...[...all].filter((names) => names !== one).map((names) => okay(names)));
        equal([out.map((names) => names.split(', ').sort().join(', ')), accepted.length], [[one], all.size - 1], `what stands out in\n${[...links].join('\n')}\n, and how many are accepted`);
        const before = await looks(...links);
        if (before.out.length < all.size) hidden++;
        equal(before.out.length + Number((/^There (?:is|are) (one|\d+) more/.exec(before.notes[0] || '') || [0, '0'])[1].replace('one', '1')), all.size, `those listed and those counted in\n${[...links].join('\n')}\n`);
      }
      ok(hidden > 8, `only ${hidden} have more than the review lists`);
      return `${hidden} of ${count} have more than the review lists`;
    });
  });
  // The same question in the plainest way: take each element out, and see what can't be reached any more.
  test('Review: single points against a plain search', {}, async (check) => {
    await ready();
    opensReview();
    let seed = 11;
    const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    let [some, none, rings] = [0, 0, 0];
    await check('random diagrams, 60 with one and 60 without', async () => {
      for (let round = 0; round < 3000 && (some < 60 || none < 60); round++) {
        const names = Array.from({ length: 5 + random(5) }, (_, i) => `N${i}`);
        const inner = random(2) ? names.filter(() => random(4) === 0) : [];
        const inside = new Map(names.map((n) => [n, [n]]));
        if (inner.length) inside.set('G', inner);
        const ends = inner.length ? [...names, ...names, 'G'] : names;
        const next = new Map(names.map((n) => [n, new Set()]));
        const lines = [], ledTo = new Set();
        for (let i = 0; i < names.length + random(3); i++) {
          const [a, b] = [ends[random(ends.length)], ends[random(ends.length)]].sort(() => (random(5) ? 0 : 1));
          if (a === b || inside.get(a).some((x) => inside.get(b).includes(x))) continue;
          lines.push(`  ${a} --> ${b}`);
          for (const x of inside.get(a)) for (const y of inside.get(b)) { next.get(x).add(y); ledTo.add(y); }
        }
        const linked = names.filter((n) => next.get(n).size || ledTo.has(n));
        const begin = linked.filter((n) => !ledTo.has(n));
        const reach = (without) => { const seen = new Set(begin.filter((n) => n !== without)); for (const x of seen) for (const y of next.get(x)) if (y !== without) seen.add(y); return seen; };
        const all = reach('');
        if (linked.some((n) => !all.has(n))) { rings++; continue; }   // where a ring begins is a matter of order
        const cut = new Map(linked.map((n) => { const left = reach(n); return [n, linked.filter((m) => m !== n && !left.has(m))]; }));
        const points = linked.filter((n) => !begin.includes(n) && cut.get(n).length > 2
          && cut.get(n).filter((m) => !cut.get(n).some((o) => o !== m && cut.get(o).includes(m))).length > 1);
        if ((points.length ? some : none) >= 60) continue;
        const text = `flowchart LR\n${inner.length ? `  subgraph G\n${inner.map((n) => `    ${n}`).join('\n')}\n  end\n` : ''}${names.map((n) => `  ${n}`).join('\n')}\n${lines.join('\n')}`;
        await type(text);
        const most = Math.max(0, ...points.map((n) => cut.get(n).length));
        const shownPoint = found().known.filter((one) => one.startsWith('Single point')).map((k) => k.replace('Single point: ', ''))[0] || '';
        ok(shownPoint ? points.includes(shownPoint) && cut.get(shownPoint).length === most : !points.length, `it names \u201c${shownPoint}\u201d, and a plain search ${points.map((n) => `${n} (${cut.get(n)})`).join(', ') || 'none'}, in\n${text}`);
        if (!shownPoint) { none++; continue; }
        some++;
        const about = says('Single point').querySelector('.rv-more p').textContent;
        const named = / to ([^.]+)\./.exec(about)[1];
        if (most <= 6) equal(named.split(/, | and /).sort(), [...cut.get(shownPoint)].sort(), `what ${shownPoint} cuts off in\n${text}`);
      }
      ok(some === 60 && none === 60, `${some} with one, ${none} without, ${rings} with a ring`);
      return `${some} with one, ${none} without, ${rings} left out for a ring`;
    });
    await check('a large diagram is still looked at quickly', async () => {
      const body = Array.from({ length: 1500 }, (_, i) => `  a${i % 700} --> a${(i * 7 + 1 + Math.floor(i / 700)) % 700}`).join('\n');
      const took = async (text) => { const t0 = performance.now(); await type(text); return Math.round(performance.now() - t0); };
      await took(`flowchart LR\n${body}`);
      const open = await took(`flowchart LR\n${body}\n  %% open`);
      ok(parts().length > 1, 'the panel is empty');
      $('btn-review').click();
      const closed = await took(`flowchart LR\n${body}\n  %% closed`);
      ok(open - closed < 900, `open it takes ${open} ms, and closed ${closed} ms`);
      return `${closed} ms closed, ${open} ms open`;
    });
  });
  /* ---------- Trying a change ---------- */
  const ADVISED = ['flowchart LR', '    Client --> Gateway', '    Gateway --> Orders', '    Gateway --> Payments', '    Orders --> DB[(Shared Database)]', '    Payments --> DB', '    Orders --> Payments', '    Payments --> Orders'].join('\n');
  // By its title, or by its title and the names below it.
  const findingRow = (title) => [...$('review-list').querySelectorAll('.rv-item')].find((li) => [li.querySelector('.rv-row b').textContent, li.querySelector('.rv-text').textContent].includes(title));
  const isWorkedOut = () => until(() => !$('advice-ok').disabled || /^This can\u2019t be done here/.test($('advice-preview').textContent), 'the change to be worked out');
  const opensAdvice = async (title) => {
    if (isOpen('modal-advice')) $('advice-cancel').click();   // left by a check that failed
    if (!isOpen('review')) $('btn-review').click();
    await until(() => findingRow(title), `the finding ${title}`);
    if (findingRow(title).querySelector('.rv-row').getAttribute('aria-expanded') !== 'true') findingRow(title).querySelector('.rv-row').click();
    const button = findingRow(title).querySelector('[data-advice]');
    if (!button) return false;
    button.click();
    await until(() => isOpen('modal-advice'), 'the changes');
    await isWorkedOut();
    return true;
  };
  const wayTitles = () => [...$('advice-ways').querySelectorAll('b')].map((b) => b.textContent);
  const takesWay = async (title, choice = '') => {
    const input = [...$('advice-ways').querySelectorAll('label')].find((one) => one.textContent.startsWith(title)).querySelector('input');
    if (!input.checked) input.click();
    if (choice) { const i = [...$('advice-choice').options].findIndex((o) => o.textContent === choice); ok(i >= 0, `there is no ${choice}`); $('advice-choice').selectedIndex = i; $('advice-choice').dispatchEvent(new Event('change')); }
    await isWorkedOut();
  };
  const whatItDoes = () => [...$('advice-does').children].map((li) => `${li.className.slice(3)}: ${li.textContent}`);
  const appliesIt = async () => { const before = source(); $('live').dataset.state = 'awaited'; $('advice-ok').click(); await until(() => source() !== before && !isOpen('modal-advice'), 'the edit'); await until(isSettled, 'the drawing'); };
  const undoes = async (text) => { document.execCommand('undo'); equal(source(), text, 'the text after one undo'); $('live').dataset.state = 'awaited'; await until(isSettled, 'the drawing after undo'); };
  const without = (text, ...lines) => text.split('\n').filter((line) => !lines.includes(line.trim())).join('\n');
  const adds = (...lines) => lines.map((line) => `\n    ${line}`).join('');

  test('Review: trying a change', {}, async (check) => {
    await ready();
    await type(ADVISED);
    const [EVENT, FRONT, OWN, OWNER, COPIES, SECOND] = ['Let one of them announce it', 'Put a coordinator in front', 'A store for each', 'One owns it, and the others ask', 'Say that it runs as several copies', 'Draw a second one beside it'];
    await check('it shows what could be drawn, with what each costs', async () => {
      await opensAdvice('Circular dependency');
      equal([$('advice-title').textContent, wayTitles(), document.activeElement.type], ['Circular dependency: what could be drawn instead', [EVENT, FRONT], 'radio'], 'the title, the changes and the focus');
      ok([...$('advice-ways').querySelectorAll('small')].every((one) => /The cost: /.test(one.textContent)), 'one has no cost');
      equal([!$('advice-pick').hidden, [...$('advice-choice').options].map((o) => o.textContent)], [true, ['Payments \u2192 Orders', 'Orders \u2192 Payments']], 'the choice');
      ok($('advice-preview').querySelector('svg') && squeeze($('advice-preview').textContent).includes('Eventbus'), 'the preview doesn\u2019t show it');
      equal(source(), ADVISED, 'the text so far');
      $('advice-cancel').click();
      equal([isOpen('modal-advice'), source()], [false, ADVISED], 'after Cancel');
    });
    const cases = [
      ['Circular dependency', EVENT, 'Payments \u2192 Orders', without(ADVISED, 'Payments --> Orders') + adds('EventBus(["Event bus"])', 'Payments -->|"publishes"| EventBus', 'Orders -->|subscribes to| EventBus')],
      ['Circular dependency', EVENT, 'Orders \u2192 Payments', without(ADVISED, 'Orders --> Payments') + adds('EventBus(["Event bus"])', 'Orders -->|"publishes"| EventBus', 'Payments -->|subscribes to| EventBus')],
      ['Circular dependency', FRONT, '', without(ADVISED, 'Orders --> Payments', 'Payments --> Orders') + adds('Coordinator["Coordinator"]', 'Gateway --> Coordinator', 'Coordinator --> Payments', 'Coordinator --> Orders')],
      ['Shared store', OWN, 'Orders', without(ADVISED, 'Payments --> DB') + adds('PaymentsDB[("Payments DB")]', 'Payments --> PaymentsDB')],
      ['Shared store', OWN, 'Payments', ADVISED.replace('Orders --> DB[(Shared Database)]', 'DB[(Shared Database)]') + adds('OrdersDB[("Orders DB")]', 'Orders --> OrdersDB')],
      ['Shared store', OWNER, 'Orders', without(ADVISED, 'Payments --> DB')],
      ['Single point', COPIES, '', ADVISED + adds('Gateway@{ shape: procs }')],
      ['Single point', SECOND, '', ADVISED + adds('Gateway2["Gateway 2"]', 'Client --> Gateway2', 'Gateway2 --> Orders', 'Gateway2 --> Payments')]
    ];
    for (const [finding, way, choice, text] of cases) {
      await check(`${finding}: ${way}${choice && `, ${choice}`}`, async () => {
        await opensAdvice(finding);
        await takesWay(way, choice);
        equal(whatItDoes()[0].replace(/ [A-Z].*/, ''), 'added:', 'the first effect');
        ok(whatItDoes()[0].includes(`No longer stands out: ${finding.toLowerCase()}`), `it says ${whatItDoes()}`);
        await appliesIt();
        equal([source(), !!findingRow(finding)], [text, false], 'the text, and the finding being there');
        await undoes(ADVISED);
        await until(() => findingRow(finding), 'the finding to be back');
      });
    }
    await check('a stack is no single point, and rules about it still hold', async () => {
      await type(ADVISED.replace('LR', 'LR\n    %% rule: Client must go through Gateway\n    %% rule: no cycles'));
      await opensAdvice('Single point');
      equal(whatItDoes().filter((one) => /rule/.test(one)), ['changed: Nothing changes for your 2 rules.'], 'what it says of the rules');
      await takesWay(SECOND);
      const says = whatItDoes().filter((one) => /rule/.test(one));
      ok(says.length === 1 && says[0].startsWith('broken: Breaks the rule \u201cClient must go through Gateway\u201d: Client \u2192 Gateway2'), `it says ${says}`);
      $('advice-cancel').click();
      await opensAdvice('Circular dependency');
      ok(whatItDoes().includes('added: Keeps the rule \u201cno cycles\u201d again.'), `it says ${whatItDoes()}`);
      $('advice-cancel').click();
    });
    await check('a change that makes something new says so', async () => {
      await type('flowchart LR\n  A --> S[(Store)]\n  B --> S\n  A --> X --> B');
      await opensAdvice('Shared store');
      await takesWay(OWNER, 'A');
      ok(whatItDoes().some((one) => one.startsWith('likely: New: circular dependency. ')), `it says ${whatItDoes()}`);
      await takesWay(OWNER, 'B');
      ok(!whatItDoes().some((one) => /New:/.test(one)), `it says ${whatItDoes()}`);
      press('Escape');
      equal(isOpen('modal-advice'), false, 'the dialog after Escape');
    });
  });

  test('Review: changes in harder texts', {}, async (check) => {
    await ready();
    const cases = {
      'out of a chain, with styles that count the links': ['Circular dependency', 0, 'C \u2192 A',
        'flowchart LR\n  A["Shop, web"] --> B --> C --> A\n  C --> D\n  linkStyle 2 stroke:red\n  linkStyle 3 stroke:blue',
        'flowchart LR\n  A["Shop, web"] --> B --> C\n  C --> D\n  linkStyle 2 stroke:blue\n  EventBus(["Event bus"])\n  C -->|"publishes"| EventBus\n  A -->|subscribes to| EventBus'],
      'a link with a text': ['Circular dependency', 0, 'B \u2192 A', 'flowchart LR\n  A --> B\n  B -->|refunds all| A', 'flowchart LR\n  A --> B\n  EventBus(["Event bus"])\n  B -->|"publishes: refunds all"| EventBus\n  A -->|subscribes to| EventBus'],
      'a bus that is there already': ['Circular dependency', 0, 'B \u2192 A', 'flowchart LR\n  A --> B\n  B --> A\n  B --> Bus[Event bus]', 'flowchart LR\n  A --> B\n  B --> Bus[Event bus]\n  A -->|subscribes to| Bus'],
      'a new store beside the old one, in its group': ['Shared store', 0, 'A', 'flowchart LR\n  subgraph Data\n    S[(Store)]\n  end\n  A --> S\n  B[Back office] -. writes .-> S\n  C -->|reads| S',
        'flowchart LR\n  subgraph Data\n    S[(Store)]\n    BackOfficeDB[("Back office DB")]\n  end\n  A --> S\n  B[Back office]\n  C -->|reads| S\n  B -. writes .-> BackOfficeDB'],
      'arrows that are written the other way': ['Shared store', 0, 'A', 'flowchart LR\n  A --> S[(Store)]\n  B <--> S', 'flowchart LR\n  A --> S[(Store)]\n  B\n  BDB[("B DB")]\n  B <--> BDB'],
      'several links on one line': ['Shared store', 1, 'A', 'flowchart LR\n  A & B & C --> S[(Store)]\n  B --> A', 'flowchart LR\n  A --> S[(Store)]\n  C\n  B --> A\n  C -->|asks| A'],
      'a comment and empty lines at the end': ['Single point', 0, '', 'flowchart LR\n  A --> G\n  G --> B\n  G --> C\n  G --> D\n  %% the end\n\n', 'flowchart LR\n  A --> G\n  G --> B\n  G --> C\n  G --> D\n  %% the end\n  G@{ shape: procs }\n\n']
    };
    for (const [what, [finding, way, choice, text, result]] of Object.entries(cases)) {
      await check(what, async () => {
        await type(text);
        await opensAdvice(finding);
        await takesWay(wayTitles()[way], choice);
        ok(!$('advice-ok').disabled, `it says ${$('advice-preview').textContent}`);
        await appliesIt();
        equal(source(), result, 'the text');
        await undoes(text);
      });
    }
    await check('one that can\u2019t be written says why, and can\u2019t be applied', async () => {
      const text = 'flowchart LR\n  A --> B\n  B e1@--> A\n  e1@{ animate: true }';
      await type(text);
      await opensAdvice('Circular dependency');
      ok($('advice-ok').disabled && /^This can\u2019t be done here: /.test($('advice-preview').textContent) && !$('advice-does').children.length, `it says ${$('advice-preview').textContent}`);
      await takesWay('Let one', 'A \u2192 B');
      ok(!$('advice-ok').disabled, `the other one: ${$('advice-preview').textContent}`);
      $('advice-cancel').click();
      equal(source(), text, 'the text');
    });
    await check('a way through a group: only the event', async () => {
      await type('flowchart LR\n  subgraph S\n    A\n  end\n  S --> B\n  B --> A');
      await opensAdvice('Circular dependency');
      equal(wayTitles(), ['Let one of them announce it'], 'the changes');
      await takesWay('Let one', 'S \u2192 B');
      ok(whatItDoes()[0].startsWith('added: No longer stands out'), `it says ${whatItDoes()}`);
      $('advice-cancel').click();
    });
    await check('where none can be worked out, none is offered', async () => {
      await type('flowchart LR\n  A <--> B\n  B <--> C\n  C <--> A');
      equal([await opensAdvice('Circular dependency'), isOpen('modal-advice')], [false, false], 'the button and the dialog');
    });
    await check('a label is kept when an element is drawn as a stack', async () => {
      await type('flowchart LR\n  A --> G["API gateway"]\n  G --> B\n  G --> C\n  G --> D');
      await opensAdvice('Single point');
      await appliesIt();
      ok(squeeze(drawing().textContent).includes('APIgateway') && !findingRow('Single point'), 'the label or the finding');
    });
    await check('an accepted finding offers none', async () => {
      await type(`${ADVISED}\n    %% accepted: cycle Orders, Payments because they are one team`);
      if (!isOpen('review')) $('btn-review').click();
      equal(!!findingRow('Circular dependency').querySelector('[data-advice]'), false, 'the button');
    });
    await check('nothing in a label can become a part of the page or of the syntax', async () => {
      await type('flowchart LR\n  A["<img src=x> \u201cx\u201d ]) --> Z"] --> S[(Store)]\n  B["b]; C --> D"] --> S');
      await opensAdvice('Shared store');
      ok(!$('modal-advice').querySelector('img, [src]'), 'there is an image');
      ok(!$('advice-ok').disabled, `it says ${$('advice-preview').textContent}`);
      await appliesIt();
      equal([liveState(), !!findingRow('Shared store')], ['ok', false], 'the state and the finding');
    });
  });

  // Whatever is offered has to be right: each change of each finding, on the library's own patterns and on
  // random diagrams. What it says it does is looked up in the panel once it is applied.
  test('Review: every change that is offered', {}, async (check) => {
    await ready();
    let seed = 20261225;
    const chance = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    const seen = { applied: 0, refused: 0, stays: 0, none: 0 };
    const tries = async (text, what) => {
      await type(text);
      if (!isOpen('review')) $('btn-review').click();
      const titles = [...$('review-list').querySelectorAll('.rv-item')].map((li) => [li.querySelector('.rv-row b').textContent, li.querySelector('.rv-row small').textContent]);
      for (const [title, names] of titles) {
        const row = `${title}${names}`;
        if (!(await opensAdvice(row))) { seen.none++; continue; }
        const count = wayTitles().length;
        $('advice-cancel').click();
        for (let i = 0; i < count; i++) {
          await opensAdvice(row);
          await takesWay(wayTitles()[i]);
          const options = $('advice-choice').options.length;
          if (options > 1) { $('advice-choice').selectedIndex = chance(options); $('advice-choice').dispatchEvent(new Event('change')); await isWorkedOut(); }
          const at = `${what}, ${row}, ${wayTitles()[i]}`;
          if ($('advice-ok').disabled) { seen.refused++; ok(!/something went wrong/.test($('advice-preview').textContent), `${at}: ${$('advice-preview').textContent} ${show(text)}`); $('advice-cancel').click(); continue; }
          const says = whatItDoes()[0];
          await appliesIt();
          equal(liveState(), 'ok', `the state after ${at}`);
          // The names of a circle can begin with another one of it now.
          const same = (list) => list.split(', ').sort().join();
          const isThere = () => [...$('review-list').querySelectorAll('.rv-item')].some((li) => li.querySelector('.rv-row b').textContent === title && same(li.querySelector('.rv-row small').textContent) === same(names));
          await until(() => isThere() === says.includes('still stands out'), `what was said of ${at}, which was \u201c${says}\u201d, in ${show(source())}`, 4000);
          if (says.includes('still')) seen.stays++; else seen.applied++;
          await undoes(text);
        }
      }
    };
    await check('the library\u2019s own patterns', async () => {
      for (const p of PatternLibrary.BY_ID.values()) {
        const { text } = PatternLibrary.build(p, {});
        if (!/^flowchart/m.test(text) || !['customer-supplier', 'service-discovery', 'cqrs', 'request-reply', 'message-store', 'active-active', 'identity-federation'].includes(p.id)) continue;
        await tries(text, p.id);
      }
    });
    await check('random diagrams', async () => {
      for (let round = 0; round < 30; round++) {
        const size = 4 + chance(4);
        const name = (i) => (i === 0 ? 'N0[(Store)]' : i === 1 ? 'N1["A longer, name"]' : `N${i}`);
        const lines = Array.from({ length: size + chance(size) }, () => { const [a, b] = [chance(size), chance(size)]; return a === b ? name(a) : [`${name(a)} ${['-->', '-->', '-.->', '-->|asks|', '<-->', '---'][chance(6)]} ${name(b)}`, `${name(a)} --> ${name(b)} --> N${chance(size)}`][chance(4) ? 0 : 1]; });
        const cut = 1 + chance(lines.length);
        const body = chance(2) ? ['subgraph G [A group]', ...lines.slice(0, cut).map((l) => '  ' + l), 'end', ...lines.slice(cut)] : lines;
        await tries('flowchart LR\n' + body.map((l) => '  ' + l).join('\n') + (chance(3) ? '' : '\n  linkStyle 0 stroke:red'), `round ${round}`);
      }
    });
    await check('enough of them can be done', () => { ok(seen.applied > 40 && seen.refused < seen.applied / 3, `it went ${JSON.stringify(seen)}`); return JSON.stringify(seen); });
  });

  /* ---------- Refactoring an arrow ---------- */
  const CALL = 'flowchart LR\n    A[Order Service] -->|HTTP| B[Payment Service]';
  const ENDS = '\n    A[Order Service]\n    B[Payment Service]';
  const [BROKER, BREAKER, LAYER, CACHE] = ['Send it through a message broker', 'Add a circuit breaker', 'Put an anti-corruption layer in between', 'Put a cache in front'];
  const altT = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 't', code: 'KeyT', altKey: true, bubbles: true, cancelable: true }));
  // Opens the refactorings for the arrow whose text the cursor is in.
  const refactors = async (arrow, offset = 0) => {
    if (isOpen('modal-advice')) $('advice-cancel').click();   // left by a check that failed
    clearToasts();
    cursorAt(arrow, offset);
    altT();
    await until(() => isOpen('modal-advice') || toasts().length, 'the refactorings, or a message');
    if (isOpen('modal-advice')) await isWorkedOut();
  };
  const ticks = async (...ids) => { for (const id of ids) $('advice-options').querySelector(`[value="${id}"]`).click(); await isWorkedOut(); };
  const listed = (id) => [...$(id).children].map((li) => li.textContent);
  test('Refactor: an arrow between two services', {}, async (check) => {
    await ready();
    await type(CALL);
    await check('what it offers, with what each gains and costs', async () => {
      await refactors('HTTP');
      equal([$('advice-title').textContent, wayTitles()], ['Refactor Order Service \u2192 Payment Service', [BROKER, BREAKER, LAYER, CACHE]], 'the title and the refactorings');
      const [first] = [...$('advice-ways').querySelectorAll('small')].map((one) => one.textContent);
      equal(first, 'Order Service no longer waits for Payment Service, and goes on when Payment Service is down, as long as the broker is there. The cost: the answer comes later, and there is a broker to run.', 'the first one');
      equal([listed('advice-changes').length, listed('advice-decide').length, $('advice-keep').checked, source()], [4, 5, false, CALL], 'the consequences, the decisions, the comments and the text');
    });
    const Q = '\n    MessageBroker@{ shape: h-cyl, label: "Message broker" }';
    const cases = {
      'a broker': [BROKER, '', [], `flowchart LR${ENDS}${Q}\n    A -->|"Publish"| MessageBroker\n    MessageBroker -->|"Consume"| B`],
      'a broker, with all that belongs to it': [BROKER, '', ['outbox', 'twice', 'dead'], `flowchart LR${ENDS}${Q}`
        + '\n    OrderServiceOutbox[("Order Service data and outbox")]\n    MessageRelay("Message relay")\n    ProcessedMessages[("Processed messages")]\n    DeadLetterQueue@{ shape: h-cyl, label: "Dead letter queue" }'
        + '\n    A -->|"Persist"| OrderServiceOutbox\n    OrderServiceOutbox -->|"Read outbox"| MessageRelay\n    MessageRelay -->|"Publish"| MessageBroker\n    MessageBroker -->|"Consume"| B\n    B -->|"Record"| ProcessedMessages\n    MessageBroker -.->|"Failed delivery"| DeadLetterQueue'],
      'a circuit breaker': [BREAKER, '', [], CALL.replace('HTTP', '"HTTP, circuit breaker"')],
      'a circuit breaker, with another answer': [BREAKER, '', ['fallback'], CALL.replace('HTTP', '"HTTP, circuit breaker"') + '\n    OrderServiceFallback("Order Service fallback")\n    A -.->|"While it is open"| OrderServiceFallback'],
      'an anti-corruption layer': [LAYER, '', [], `flowchart LR${ENDS}\n    AntiCorruptionLayer["Anti-corruption layer"]\n    A --> AntiCorruptionLayer\n    AntiCorruptionLayer -->|HTTP| B`],
      'a cache that the caller fills': [CACHE, 'Order Service (cache-aside)', [], CALL.replace('HTTP', '"HTTP, on a miss"') + '\n    PaymentServiceCache[("Payment Service cache")]\n    A -->|"Look up"| PaymentServiceCache'],
      'a cache that asks itself': [CACHE, 'The cache (read-through)', [], `flowchart LR${ENDS}\n    PaymentServiceCache("Payment Service cache")\n    A --> PaymentServiceCache\n    PaymentServiceCache -->|"HTTP, on a miss"| B`]
    };
    for (const [what, [way, choice, options, text]] of Object.entries(cases)) {
      await check(what, async () => {
        await refactors('HTTP');
        await takesWay(way, choice);
        await ticks(...options);
        ok(!$('advice-ok').disabled, `it says ${$('advice-preview').textContent}`);
        await appliesIt();
        equal([source(), liveState()], [text, 'ok'], 'the text and the state');
        await undoes(CALL);
      });
    }
    await check('what changes and what is left to decide follow the parts', async () => {
      await refactors('HTTP');
      ok(listed('advice-changes').some((one) => one.endsWith('the message is lost.')) && listed('advice-decide').includes('What does Payment Service do with a message that it has had already?'), `it says ${listed('advice-changes')} ${listed('advice-decide')}`);
      await ticks('outbox', 'twice', 'dead');
      ok(listed('advice-changes').some((one) => /in one transaction\. The relay sends it afterwards, and after a crash perhaps again/.test(one)) && listed('advice-changes').includes('A message can still arrive twice, and Payment Service can notice it.'), `it says ${listed('advice-changes')}`);
      equal(listed('advice-decide'), ['What does Order Service do until the answer is there?', 'How long are messages kept, and how often is delivery tried again?', 'Which messages have to stay in order, such as those about one customer?', 'Who looks at the dead letter queue, and when?'], 'the decisions');
      $('advice-cancel').click();
    });
    await check('what a broker promises, and what that takes for granted, follows them as well', async () => {
      const holds = () => (isOpen('advice-holds') ? Object.fromEntries([...$('advice-holds-list').querySelectorAll('div')].map((one) => [one.querySelector('dt').textContent, one.querySelector('dd').textContent])) : null);
      await refactors('HTTP');
      const bare = holds();
      equal(Object.keys(bare), ['Delivery semantics', 'Persistence', 'Ordering', 'Duplicate handling', 'Recovery', 'Business effect'], 'the properties');
      ok(/^At least once, if Payment Service confirms/.test(bare['Delivery semantics']) && /Nothing here notices them yet/.test(bare['Duplicate handling']) && /doesn\u2019t promise/.test(bare['Business effect']), show(bare));
      await ticks('outbox', 'twice', 'dead');
      const all = holds();
      ok(/for the relay/.test(all.Persistence) && /in the same transaction as its work/.test(all['Duplicate handling']) && /dead letter queue/.test(all.Recovery) && /needs a check of its own/.test(all['Business effect']), show(all));
      await takesWay(BREAKER);
      equal(Object.keys(holds()), ['Delivery semantics', 'Duplicate handling', 'Recovery', 'Business effect'], 'the properties of a circuit breaker');
      await takesWay(LAYER);
      equal(holds(), null, 'what a layer promises about messages');
      $('advice-cancel').click();
    });
    await check('the open decisions as comments', async () => {
      await refactors('HTTP');
      await takesWay(BREAKER);
      $('advice-keep').click();
      await isWorkedOut();
      await appliesIt();
      equal(source().split('\n').slice(2), ['    %% to decide: After how many failures does it open, and when is Payment Service tried again?', '    %% to decide: What does Order Service do while it is open?', '    %% to decide: Who hears about it when it opens?'], 'the comments');
      await undoes(CALL);
    });
    await check('from the canvas, for arrows only', async () => {
      const arrow = [...drawing().querySelectorAll('[data-ast]')].map((el) => el.dataset.ast).find((id) => /^e/.test(id));
      for (const [id, isShown] of [['n:A', false], [arrow, true]]) {
        clickAt(pointOn(id));
        await until(() => isOpen('shape-tools'), 'the tools');
        equal(isOpen('shape-refactor'), isShown, `the button at ${id}`);
      }
      $('shape-refactor').click();
      await until(() => isOpen('modal-advice'), 'the refactorings');
      await isWorkedOut();
      press('Escape');
    });
  });

  test('Refactor: harder texts, and what isn\u2019t offered', {}, async (check) => {
    await ready();
    const f = (text) => 'flowchart LR\n' + text.split('; ').map((line) => `  ${line}`).join('\n');
    const cases = {
      'the outbox goes into the store that is there, and the parts into their groups': [f('subgraph Orders; O[Order Service] --> DB[(Orders DB)]; end; subgraph Payments; P[Payment Service]; end; O --> P'), 'O --> P', BROKER, '', ['outbox', 'twice'],
        f('subgraph Orders; O[Order Service] --> DB[(Orders DB)];   MessageRelay("Message relay"); end; subgraph Payments; P[Payment Service];   ProcessedMessages[("Processed messages")]; end; MessageBroker@{ shape: h-cyl, label: "Message broker" }; DB -->|"Read outbox"| MessageRelay; MessageRelay -->|"Publish"| MessageBroker; MessageBroker -->|"Consume"| P; P -->|"Record"| ProcessedMessages')],
      'the broker that is there is used': [f('A --> Kafka[(Kafka)]; Kafka --> C; A -->|refund order| B'), 'refund order', BROKER, '', [], f('A --> Kafka[(Kafka)]; Kafka --> C; B; A -->|"Publish: refund order"| Kafka; Kafka -->|"Consume"| B')],
      'an arrow of several on a line, whose words it shares': [f('A & B -->|HTTP| C'), 'HTTP', BREAKER, '', [], null],
      'a dotted arrow without words': [f('A -.-> B'), '-.->', BREAKER, '', [], f('A -.->|"Circuit breaker"| B')],
      'an arrow that is written backwards': [f('B <-- A'), null],
      'words between dashes': [f('A -- asks for --> B'), 'asks for', CACHE, 'A (cache-aside)', [], f('A -- "asks for, on a miss" --> B; BCache[("B cache")]; A -->|"Look up"| BCache')],
      'styles that count the links': [f('A --> B; B --> C; linkStyle 0 stroke:red; linkStyle 1 stroke:blue'), 'A --> B', LAYER, '', [], f('A; B --> C; linkStyle 0 stroke:blue; AntiCorruptionLayer["Anti-corruption layer"]; A --> AntiCorruptionLayer; AntiCorruptionLayer --> B')],
      'the side that the layer is on': [f('subgraph New; A; end; subgraph Old; B; end; A --> B'), 'A --> B', LAYER, 'B', [], f('subgraph New; A; end; subgraph Old; B;   AntiCorruptionLayer["Anti-corruption layer"]; end; A --> AntiCorruptionLayer; AntiCorruptionLayer --> B')]
    };
    for (const [what, [text, arrow, way, choice, options, result]] of Object.entries(cases)) {
      if (arrow === null) continue;   // Mermaid has no such arrow
      await check(what, async () => {
        await type(text);
        await refactors(arrow);
        await takesWay(way, choice);
        await ticks(...options);
        ok(!$('advice-ok').disabled, `it says ${$('advice-preview').textContent}`);
        await appliesIt();
        if (result) equal(source(), result, 'the text');
        else equal([/A -->\|"HTTP, circuit breaker"\| C|B -->\|"HTTP, circuit breaker"\| C/.test(source()), (source().match(/HTTP/g) || []).length], [true, 2], `the one arrow in ${source()}`);
        await undoes(text);
      });
    }
    const offers = async (text, arrow) => { await type(text); await refactors(arrow); const all = isOpen('modal-advice') ? wayTitles() : toasts(); if (isOpen('modal-advice')) $('advice-cancel').click(); return all; };
    const PICK = ['Pick an arrow with one direction first, in the diagram or with the cursor in its text'];
    await check('only what makes sense for the arrow', async () => {
      equal(await offers(f('A --> DB[(Store)]'), '-->'), [BREAKER, CACHE], 'to a store');
      equal(await offers(f('A -->|writes| DB[(Store)]'), 'writes'), [BREAKER], 'to a store, writing');
      equal(await offers(f('Q[(Queue)] --> A'), '-->'), ['For this arrow, there is no refactoring yet'], 'from a queue');
      equal(await offers(f('A --> B{Paid?}'), '-->'), ['For this arrow, there is no refactoring yet'], 'to a decision');
      equal(await offers(f('A -->|HTTP, circuit breaker| B'), 'HTTP'), [BROKER, LAYER, CACHE], 'with a circuit breaker already');
      equal(await offers(f('A <--> B'), '<-->'), PICK, 'both ways');
      equal(await offers(f('A --- B'), '---'), PICK, 'without an arrow');
      equal(await offers(f('A[Shop] --> B'), 'Shop'), [BROKER, BREAKER, LAYER, CACHE], 'beside the only arrow of the line');
      equal(await offers(f('A[Shop] --> B --> C'), 'Shop'), PICK, 'beside two arrows');
      equal(await offers(f('A[Shop]; A --> B'), 'Shop'), PICK, 'in a line without an arrow');
      equal(await offers('sequenceDiagram\n  A->>B: hi', 'hi'), ['Only flowcharts can be refactored so far'], 'in another kind of diagram');
    });
    await check('what it does to the rules and the findings is said before', async () => {
      await type(f('%% rule: A must go through Gateway to B; A --> Gateway --> B; Gateway --> A'));
      await refactors('--> B');
      ok(whatItDoes().includes('changed: Nothing changes for your rule.'), `it says ${whatItDoes()}`);
      $('advice-cancel').click();
      await type(f('A[Order Service] -->|HTTP| B[Payment Service]; B --> A'));
      await refactors('HTTP');
      ok(whatItDoes().some((one) => /^likely: New: circular dependency\. A \u2192 MessageBroker \u2192 B \u2192 A/.test(one)), `with a broker, the circle is still there: ${whatItDoes()}`);
      await ticks('outbox');
      ok(whatItDoes().some((one) => /^likely: New: circular dependency\./.test(one)), `also with the outbox: ${whatItDoes()}`);
      $('advice-cancel').click();
    });
    await check('nothing in a label can become a part of the page or of the syntax', async () => {
      await type('flowchart LR\n  A["<img src=x> ]) --> Z"] -->|"a #quot;b#quot; | c"| B["b]; C --> D"]');
      await refactors('b#quot;');
      for (const title of [BROKER, BREAKER, LAYER, CACHE]) {
        await takesWay(title);
        ok(!$('modal-advice').querySelector('img, [src]'), 'there is an image');
        ok(!$('advice-ok').disabled || /^This can\u2019t be done here/.test($('advice-preview').textContent), `${title}: ${$('advice-preview').textContent}`);
        ok(!/something went wrong/.test($('advice-preview').textContent), `${title}: ${$('advice-preview').textContent}`);
      }
      $('advice-cancel').click();
    });
  });

  test('Review: a queue is no store', {}, async (check) => {
    await ready();
    const names = async (text) => { await type('flowchart LR\n  ' + text); if (!isOpen('review')) $('btn-review').click(); return [...$('review-list').querySelectorAll('.rv-item .rv-row')].map((row) => `${row.querySelector('b').textContent}: ${row.querySelector('small').textContent}`).filter((one) => !one.startsWith('Single')); };
    await check('one that several publish to isn\u2019t shared data', async () => {
      for (const queue of ['Q[(Message Broker)]', 'Q[(Orders queue)]', 'EventBus[(Bus)]', 'order_topic[(Orders)]', 'K[(Kafka)]', 'Q@{ shape: h-cyl, label: "Anything" }']) equal(await names(`${queue}\n  A --> ${queue.split(/[[@]/)[0]}\n  B --> ${queue.split(/[[@]/)[0]}`), [], queue);
      equal(await names('Q[(Orders DB)]\n  A --> Q\n  B --> Q'), ['Shared store: Q'], 'a store');
    });
    await check('a circle through one counts, and writing and reading back doesn\u2019t', async () => {
      equal(await names('A --> DB[(Outbox)]\n  DB --> R\n  R --> Q[(Broker)]\n  Q --> B\n  B --> A'), ['Circular dependency: A, DB, R, Q, B'], 'through a broker');
      equal(await names('A --> DB[(Orders DB)]\n  DB --> A'), [], 'writing and reading back');
    });
  });

  // Every refactoring of every arrow in random diagrams, with parts ticked at random. It is either said why it
  // can't be done, or it is drawn, and one undo brings the text back.
  test('Refactor: every arrow of random diagrams', {}, async (check) => {
    await ready();
    let seed = 20261226;
    const chance = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    const seen = { applied: 0, refused: 0, none: 0 };
    await check('40 of them', async () => {
      for (let round = 0; round < 40; round++) {
        const size = 3 + chance(4);
        const name = (i) => (i === 0 ? 'N0[(Store)]' : i === 1 ? 'N1["A longer, name"]' : i === 2 ? 'N2@{ shape: h-cyl, label: "Event bus" }' : `N${i}`);
        const lines = Array.from({ length: size }, (_, k) => { let [a, b] = [chance(size), chance(size)]; if (a === b) b = (a + 1) % size; return `N${a} ${['-->', '-.->', `-->|says ${k}|`, `-- "says ${k}" -->`, '==>'][chance(5)]} N${b}${chance(4) ? '' : ` --> N${chance(size)}`}`; });
        const body = [...Array.from({ length: size }, (_, i) => name(i)), ...(chance(2) ? ['subgraph G [A group]', '  N1', `  N${size - 1}`, 'end'] : []), ...lines, ...(chance(3) ? [] : ['linkStyle 0 stroke:red'])];
        const text = 'flowchart LR\n' + body.map((l) => '  ' + l).join('\n');
        await type(text);
        const line = lines[chance(lines.length)];
        await refactors(`\n  ${line}`, 3 + line.indexOf(' ') + 1);
        // Nothing is offered from the store or the bus, and to the bus.
        const [, from, to] = /^(N\d) .*?(N\d)/.exec(line);
        const isBare = ['N0', 'N2'].includes(from) || to === 'N2';
        equal([isOpen('modal-advice'), toasts()], [!isBare, isBare ? ['For this arrow, there is no refactoring yet'] : []], `what is offered for ${line} in ${show(text)}`);
        if (isBare) { seen.none++; continue; }
        const titles = wayTitles(), title = titles[chance(titles.length)];
        await takesWay(title);
        const { options } = $('advice-choice');
        if (!$('advice-pick').hidden) await takesWay(title, options[chance(options.length)].textContent);
        await ticks(...[...$('advice-options').querySelectorAll('input')].map((box) => box.value).filter(() => chance(2)));
        const at = `round ${round}, ${title}, in ${show(text)}`;
        if ($('advice-ok').disabled) { seen.refused++; ok(!/something went wrong/.test($('advice-preview').textContent), `${at}: ${$('advice-preview').textContent}`); $('advice-cancel').click(); continue; }
        await appliesIt();
        equal(liveState(), 'ok', `the state after ${at}`);
        seen.applied++;
        await undoes(text);
      }
      ok(seen.applied > 15 && seen.refused < seen.applied / 4, `it went ${JSON.stringify(seen)}`);
      return JSON.stringify(seen);
    });
  });

  /* ---------- What a failure can reach ---------- */
  const altW = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', code: 'KeyW', altKey: true, bubbles: true, cancelable: true }));
  // Has the shape fail whose text the cursor is in.
  const fails = async (text, offset = 0) => {
    if (isOpen('failure')) $('failure-close').click();
    clearToasts();
    cursorAt(text, offset);
    altW();
    await until(() => isOpen('failure') || toasts().length, 'the panel, or a message');
  };
  const reachRows = () => [...$('failure-list').querySelectorAll('[data-row]')];
  const reachText = (li) => `${li.querySelector('.cp-chip').textContent} | ${li.querySelector('b').textContent} | ${li.querySelector('small').textContent}`;
  const reaches = () => reachRows().map(reachText);
  const reachNotes = () => [...$('failure-list').querySelectorAll('.rv-note')].map((one) => one.textContent);
  const opensReach = (title) => {
    const own = () => reachRows().find((li) => li.querySelector('b').textContent === title);
    ok(own(), `no row for ${title} in ${show(reaches())}`);
    if (own().querySelector('[data-act="open"]').getAttribute('aria-expanded') !== 'true') own().querySelector('[data-act="open"]').click();
    return own();
  };
  const aboutReach = (title) => opensReach(title).querySelector('.rv-more p').textContent;
  // The colour a shape is marked with, or how faint it is.
  const markOn = (id) => { const last = shapes(id).flatMap((el) => el.getAnimations()).map((a) => a.effect.getKeyframes()[0]).pop(); return !last ? '' : last.filter && last.filter !== 'none' ? /--(\w+)/.exec(last.filter)[1] : `opacity ${last.opacity}`; };
  const chart = (text) => 'flowchart LR\n' + text.split('; ').map((line) => `  ${line}`).join('\n');
  const PAYS = chart('U[Customer] --> G[API Gateway]; G --> O[Order Service]; O --> P[Payment Service]; P --> D[(Payment Database)]; O --> N[Notification Service]');

  test('Failing: an element, an arrow and a group', {}, async (check) => {
    await ready();
    await type(PAYS);
    await check('who depends on it, the nearest first, and what is not reached any more', async () => {
      await fails('P[Payment');
      equal(reaches(), ['Affected | Order Service | Calls Payment Service', 'Affected | API Gateway | Through Order Service', 'Affected | Customer | Through API Gateway', 'Idle | Payment Database | Nothing uses it'], 'the rows');
      equal([reachNotes()[0], reachNotes()[1]], ['As if Payment Service failed.', 'The arrows don\u2019t carry it to Notification Service.'], 'the notes');
      ok(reachNotes().pop().includes('It doesn\u2019t run your system'), `the last note is ${reachNotes().pop()}`);
    });
    await check('each says by which way, and with which lines', () => {
      equal(aboutReach('Customer'), 'Customer depends on API Gateway, API Gateway on Order Service and Order Service on Payment Service (lines 2, 3 and 4).', 'the way');
      equal([...document.querySelectorAll('.ed-line.in-finding')].map((row) => [...row.parentNode.children].indexOf(row) + 1), [2, 3, 4], 'the lines that stand out');
      equal(aboutReach('Payment Database'), 'Every way to it goes through what fails. It works, but has nothing to do.', 'what isn\u2019t reached');
    });
    await check('the colours are on the canvas only', () => {
      equal(['P', 'O', 'G', 'U', 'D', 'N'].map((id) => markOn(`n:${id}`)), ['danger', 'warn', 'warn', 'warn', 'opacity 0.35', ''], 'the marks');
      equal(source(), PAYS, 'the text');
    });
    await check('another one, picked in the diagram while it is open', async () => {
      clickAt(pointOn('n:O'));
      equal($('shape-fail').textContent, 'What if it fails?', 'the button');
      $('shape-fail').click();
      await until(() => reachNotes()[0] === 'As if Order Service failed.', 'the other one');
      equal(reaches(), ['Affected | API Gateway | Calls Order Service', 'Affected | Customer | Through API Gateway', 'Idle | Payment Service | Nothing calls it', 'Idle | Payment Database | Nothing uses it', 'Idle | Notification Service | Nothing calls it'], 'the rows');
    });
    await check('an arrow that leads nowhere any more', async () => {
      await fails('--> P');
      equal([reaches().slice(0, 1), reaches().slice(3), reachNotes()[0]], [['Affected | Order Service | Calls Payment Service'], ['Idle | Payment Service | Nothing calls it', 'Idle | Payment Database | Nothing uses it'], 'As if nothing got from Order Service to Payment Service: the line is cut, or no answer comes in time.'], 'the rows and the note');
      equal([markOn('n:P'), $('failure-list').querySelector('[data-act="wide"]')], ['opacity 0.35', null], 'the mark, and the choice of more arrows');
    });
    await check('it follows the text, and says so when what fails is gone', async () => {
      await fails('P[Payment');
      await type(PAYS.replace('  O --> P', '  N --> P'));
      equal(reaches().map((one) => one.split(' | ')[1]), ['Notification Service', 'Order Service', 'API Gateway', 'Customer', 'Payment Database'], 'the rows');
      enter('flowchart LR\n  A[');
      await until(() => liveState() === 'error', 'the error');
      equal(reachNotes(), ['This comes back once the diagram can be drawn.'], 'the note while there is an error');
      await type(chart('U --> G'));
      equal(reachNotes(), ['What fails here isn\u2019t in the diagram any more. Pick another shape, or close this.'], 'the note without it');
      await type(PAYS);
      equal(reaches().length, 4, 'the rows after that');
    });
    await check('it ends with Escape, its button, the same key, and another panel', async () => {
      const isOver = () => !isOpen('failure') && ['P', 'O', 'D'].every((id) => !/danger|warn|opacity/.test(markOn(`n:${id}`)));
      press('Escape');
      ok(isOver(), 'Escape');
      await fails('P[Payment'); $('failure-close').click();
      ok(isOver(), 'the button');
      await fails('P[Payment'); cursorAt('P[Payment'); altW();
      await until(isOver, 'the end by the same key');
      for (const id of ['btn-review', 'btn-compare', 'btn-outline']) { await fails('P[Payment'); $(id).click(); ok(isOver(), id); await fails('P[Payment'); equal($(id).getAttribute('aria-pressed'), 'false', `${id} once this is open`); }
      $('failure-close').click();
    });
    await check('a whole group, and all arrows between two', async () => {
      await type(chart('subgraph Edge; W[Web] --> G[Gateway]; end; subgraph Core; O[Orders]; S[Stock]; end; G --> O; G --> S; O --> S; X[Partner] --> S'));
      await fails('subgraph Core', 3);
      equal([reachNotes()[0], reaches()], ['As if everything in Core failed at once: Orders and Stock.', ['Affected | Gateway | Calls Orders', 'Affected | Partner | Calls Stock', 'Affected | Web | Through Gateway']], 'the group');
      await fails('--> O');
      const wide = () => $('failure-list').querySelector('[data-act="wide"]');
      equal([wide().parentNode.textContent, reaches()], ['All 2 arrows between Edge and Core', ['Affected | Gateway | Calls Orders', 'Affected | Web | Through Gateway', 'Idle | Orders | Nothing calls it']], 'one arrow');
      wide().click();
      equal([wide().checked, reaches()], [true, ['Affected | Gateway | Calls Orders', 'Affected | Web | Through Gateway', 'Idle | Orders | Nothing calls it']], 'both arrows');
      equal([[...document.querySelectorAll('.ed-line.in-finding')].length, reachNotes().some((note) => note.includes('Stock'))], [2, true], 'the lines, and what still gets calls from the partner');
    });
    await check('where there is nothing to say, a message says why', async () => {
      await type(chart('A --- B; B --> C'));
      await fails('---');
      equal([isOpen('failure'), toasts()], [false, ['A line without an arrow leads nowhere, so nothing depends on it']], 'a line without an arrow');
      await fails('C');
      ok(reachNotes().includes('Lines without an arrow aren\u2019t followed, as they don\u2019t say who depends on whom.'), `the notes are ${reachNotes()}`);
      await fails('A ');
      ok(reachNotes().includes('Going by the arrows, it reaches nothing else.'), `the notes are ${reachNotes()}`);
      await type('sequenceDiagram\n  A->>B: hi');
      await fails('hi');
      equal(toasts(), ['What a failure reaches can only be shown for flowcharts so far'], 'another kind of diagram');
    });
  });

  // What stops a failure, or changes what it does: each with what fails, and the rows.
  test('Failing: what a failure doesn\u2019t get through', {}, async (check) => {
    await ready();
    const Q = 'Q@{ shape: h-cyl, label: "Broker" }';
    const cases = {
      'who receives fails: messages wait in the broker': [`G --> O; O -->|Publish| ${Q}; Q -->|Consume| P; P --> D[(Data)]`, 'P', ['Waiting | Broker | Messages pile up', 'Idle | Data | Nothing uses it']],
      'the broker fails: who publishes can\u2019t, and nothing comes out': [`G --> O; O -->|Publish| ${Q}; Q -->|Consume| P; P --> D[(Data)]`, 'Q', ['Affected | O | Publishes to Broker', 'Affected | G | Through O', 'Waiting | P | Gets no more messages', 'Idle | Data | Nothing uses it']],
      'who publishes fails, and is the only one': [`O -->|Publish| ${Q}; Q -->|Consume| P`, 'O', ['Waiting | P | Gets nothing from O', 'Idle | Broker | Nobody publishes to it']],
      'who publishes fails, and there is another': [`O --> ${Q}; S --> Q; Q --> P`, 'O', ['Waiting | P | Gets nothing from O']],
      'with an outbox, the broker reaches only the relay': ['G --> O; O -->|Persist| D[(Orders)]; D -->|Read| R[Relay]; R -->|Publish| Q[(Message Broker)]; Q --> P', 'Q', ['Affected | Relay | Publishes to Message Broker', 'Waiting | P | Gets no more messages']],
      'who listens points at the bus': [`O -->|publishes| ${Q}; P -->|subscribes to| Q`, 'Q', ['Affected | O | Publishes to Broker', 'Waiting | P | Gets no more messages']],
      'who listens fails': [`O -->|publishes| ${Q}; P[Payment] -->|subscribes to| Q`, 'P', ['Waiting | Broker | Messages pile up']],
      'one of two that receive the same': [`O --> ${Q}; Q --> W1[Worker 1]; Q --> W2[Worker 2]`, 'W1', ['Limited | Broker | Has another consumer']],
      'a store that is read along the arrow': ['O -->|Persist| D[(Orders)]; D -->|Read| R', 'D', ['Affected | O | Uses Orders', 'Affected | R | Reads from Orders']],
      'a read model that gets no more events': [`A --> W[(Writes)]; W -->|events| ${Q}; Q --> R[(Reads)]; B --> R`, 'Q', ['Waiting | Reads | Gets no more changes', 'Limited | B | Gets old answers of Reads']],
      'that read model itself': [`A --> W[(Writes)]; W -->|events| ${Q}; Q --> R[(Reads)]; B --> R`, 'R', ['Affected | B | Uses Reads', 'Waiting | Broker | Messages pile up']],
      'a replica without its source': ['A --> D[(Orders)]; D -.->|replicates| E[(Orders replica)]; B --> E', 'D', ['Affected | A | Uses Orders', 'Waiting | Orders replica | Gets no more changes', 'Limited | B | Gets old answers of Orders replica']],
      'a relay that can\u2019t read its outbox': [`A --> D[(Outbox)]; R[Relay] --> D; R --> ${Q}; Q --> P`, 'D', ['Affected | A | Uses Outbox', 'Affected | Relay | Uses Outbox', 'Waiting | P | Gets nothing from Relay']],
      'a service that lost another one may still publish': [`O --> P; O --> ${Q}; Q --> N`, 'P', ['Affected | O | Calls P']],
      'who reads a store fails': ['O --> D[(Orders)]; D -->|Read| R', 'R', []],
      'a circuit breaker with a fallback': ['G --> O; O -->|"HTTP, circuit breaker"| P; O -.->|"While it is open"| F[Order fallback]; O --> S', 'P', ['Limited | O | Has a fallback']],
      'the fallback itself': ['G --> O; O -->|"HTTP, circuit breaker"| P; O -.->|"While it is open"| F[Order fallback]', 'F', ['Limited | O | Loses its fallback']],
      'both, when they need the same': ['G --> O; O -->|"circuit breaker"| P; O -.->|"While it is open"| F[Order fallback]; P --> D[(Data)]; F --> D', 'D', ['Affected | P | Uses Data', 'Affected | Order fallback | Uses Data', 'Affected | O | Through P', 'Affected | G | Through O']],
      'a circuit breaker alone': ['G --> O; O -->|circuit breaker| P', 'P', ['Affected | O | Calls P', 'Affected | G | Through O']],
      'a cache that the caller fills': ['G --> O; O -->|"HTTP, on a miss"| P; O -->|"Look up"| C[(Price cache)]', 'P', ['Limited | O | Has a cache']],
      'that cache': ['G --> O; O -->|"HTTP, on a miss"| P; O -->|"Look up"| C[(Price cache)]', 'C', ['Limited | O | Goes on without the cache']],
      'a cache that asks itself': ['G --> O; O --> C[Price cache]; C -->|On a miss| P', 'P', ['Limited | Price cache | Has a cache']],
      'one of two gateways': ['U --> G[Gateway]; U --> G2[Gateway 2]; G --> O; G2 --> O', 'G', ['Limited | U | Has another way']],
      'what both gateways need': ['U --> G[Gateway]; U --> G2[Gateway 2]; G --> O; G2 --> O', 'O', ['Affected | Gateway | Calls O', 'Affected | Gateway 2 | Calls O', 'Affected | U | Through Gateway']],
      'receivers with letters for names aren\u2019t copies': ['R[Router] --> A[Receiver A]; R --> B[Receiver B]', 'A', ['Affected | Router | Calls Receiver A']],
      'parts of a whole aren\u2019t copies': ['S[Sender] --> P1[Piece 1 of 2]; S --> P2[Piece 2 of 2]', 'P1', ['Affected | Sender | Calls Piece 1 of 2']],
      'numbered items aren\u2019t copies': ['S[Splitter] --> P1[Order item 1]; S --> P2[Order item 2]', 'P1', ['Affected | Splitter | Calls Order item 1']],
      'numbered queues aren\u2019t copies': ['R --> Q1@{ shape: h-cyl, label: "Replies to shop 1" }; R --> Q2@{ shape: h-cyl, label: "Replies to shop 2" }', 'Q1', ['Affected | R | Publishes to Replies to shop 1']],
      'a second broker is one': ['R --> Q1@{ shape: h-cyl, label: "Broker 1" }; R --> Q2@{ shape: h-cyl, label: "Broker 2" }', 'Q1', ['Limited | R | Has another way']],
      'places with letters are': ['L[Router] --> R1[Region A]; L --> R2[Region B]', 'R1', ['Limited | Router | Has another way']],
      'a primary and a standby are': ['A --> D1[(Orders DB primary)]; A --> D2[(Orders DB standby)]', 'D1', ['Limited | A | Has another way']],
      'services with letters for names aren\u2019t copies': ['U --> A[Service A]; U --> B[Service B]', 'A', ['Affected | U | Calls Service A']],
      'one of two regions': ['L[Load balancer] --> W1; L --> W2; subgraph Region A; W1[Web] --> D1[(Data)]; end; subgraph Region B; W2[Web] --> D2[(Data)]; end', 'subgraph Region A', ['Limited | Load balancer | Has another way']],
      'a reply isn\u2019t a call': ['A -->|asks| B; B -->|reply| A', 'A', ['Idle | B | Nothing calls it']],
      'both ways': ['A <--> B; B --> C', 'C', ['Affected | B | Calls C', 'Affected | A | Through B']],
      'an arrow from a group counts for all in it': ['subgraph S; A; B; end; S --> C; X --> A', 'C', ['Affected | A | Calls C', 'Affected | B | Calls C', 'Affected | X | Through A']],
      'an arrow to a group as well': ['X --> S; subgraph S; A; B; end', 'A', ['Affected | X | Calls S']],
      'round in a circle': ['A --> B; B --> C; C --> A', 'A', ['Affected | C | Calls A', 'Affected | B | Through C']]
    };
    for (const [what, [text, failed, rows]] of Object.entries(cases)) {
      await check(what, async () => {
        await type(chart(text));
        // The last mention of the name on its own is in no label.
        const at = [...source().matchAll(new RegExp(`(?<![\\w-])${failed}(?!\\w)`, 'g'))].pop().index;
        await fails('flowchart', at);
        equal(reaches(), rows, `the rows, as it says \u201c${reachNotes()[0]}\u201d`);
      });
    }
    await check('what is said of a waiting broker and of a copy', async () => {
      await type(chart(`O -->|Publish| ${Q}; Q -->|Consume| P`));
      await fails('P', source().lastIndexOf('P') - source().indexOf('P'));
      equal(aboutReach('Broker'), 'What is for P waits in it, for as long as it keeps messages (line 3).', 'the broker');
      await type(chart('U --> G[Gateway]; U --> G2[Gateway 2]'));
      await fails('G[');
      equal(aboutReach('U'), 'It can go on with Gateway 2. That the two do the same is a reading of their names.', 'the copy');
    });
    await check('a stack says what it is, and equal labels are told apart', async () => {
      await type(chart('U --> G[Gateway]; G@{ shape: procs }; subgraph One; A[App]; end; subgraph Two; B[App]; end; A --> G; B --> G'));
      await fails('G[');
      ok(reachNotes()[0].endsWith('It is drawn as several copies, so this is when all of them fail at once.'), `it says ${reachNotes()[0]}`);
      equal(reaches().map((one) => one.split(' | ')[1]).sort(), ['App in One', 'App in Two', 'U'], 'the names');
    });
  });

  test('Failing: calls that aren\u2019t essential, and refactoring', {}, async (check) => {
    await ready();
    const MARK = '  %% not essential: N for O because an order is valid without it';
    await check('a mark is written with its reason, and stops the failure', async () => {
      await type(PAYS);
      await fails('N[Notif');
      const form = opensReach('Order Service').querySelector('form');
      ok(form.textContent.startsWith('Order Service goes on without Notification Service, because'), `it asks ${form.textContent}`);
      form.querySelector('input').value = ' an order  is valid without it ';
      $('live').dataset.state = 'awaited';
      form.requestSubmit();
      await until(() => source() !== PAYS && isSettled(), 'the mark');
      equal(source(), `${PAYS}\n${MARK}`, 'the text');
      equal(reaches(), ['Limited | Order Service | Goes on without it'], 'the rows');
      equal(aboutReach('Order Service'), 'Line 7 says that Notification Service isn\u2019t essential for Order Service: an order is valid without it.', 'what it says');
    });
    await check('taken out again, it is as before', async () => {
      $('live').dataset.state = 'awaited';
      opensReach('Order Service').querySelector('[data-act="unmark"]').click();
      await until(() => source() === PAYS && isSettled(), 'the text');
      equal(reaches().length, 3, 'the rows');
    });
    await check('it only counts for that call', async () => {
      await type(`${PAYS}\n${MARK}`);
      await fails('P[Payment');
      equal(reaches().filter((one) => one.startsWith('Affected')).length, 3, 'who is affected');
    });
    await check('names in quotes, by label, and marks that can\u2019t be used', async () => {
      await type(`${PAYS}\n  %% not essential: "Notification Service" for "Order Service"\n  %% not essential: N for X\n  %% not essential: N for G\n  %% not essential: whatever`);
      await fails('N[Notif');
      equal(reaches(), ['Limited | Order Service | Goes on without it'], 'the rows');
      equal(reachNotes().filter((note) => /isn\u2019t used/.test(note)), ['Line 8 isn\u2019t used: there is no \u201cX\u201d in the diagram.', 'Line 9 isn\u2019t used: there is no arrow between these two.', 'Line 10 isn\u2019t used: write it as \u201cB for A because \u2026\u201d.'], 'the notes');
    });
    await check('from what is affected to a circuit breaker', async () => {
      await type(PAYS);
      await fails('P[Payment');
      opensReach('Order Service').querySelector('[data-act="refactor"]').click();
      await until(() => isOpen('modal-advice'), 'the refactorings');
      await isWorkedOut();
      equal($('advice-title').textContent, 'Refactor Order Service \u2192 Payment Service', 'the title');
      await takesWay(BREAKER);
      await ticks('fallback');
      await appliesIt();
      equal(reaches(), ['Limited | Order Service | Has a fallback', 'Idle | Payment Database | Nothing uses it'], 'the rows after that');
      ok(!opensReach('Order Service').querySelector('[data-act="refactor"]') || isOpen('failure'), 'the panel');
    });
    await check('nothing in a label can become a part of the page', async () => {
      await type('flowchart LR\n  A["<img src=x> one"] --> B["<b>two</b>"]');
      await fails('B[');
      opensReach(reachRows()[0].querySelector('b').textContent);
      ok(!$('failure').querySelector('img, [src]') && $('failure-list').textContent.includes('<img src=x> one'), `it shows ${$('failure-list').innerHTML}`);
    });
    await check('another document ends it', async () => {
      await rendered(() => giveFile('other.mmd', PAYS.replace('Customer', 'Client')));
      equal(isOpen('failure'), false, 'the panel');
    });
  });

  // Against a plain search, which is written here on its own: with nothing but calls, all that lead to it are
  // affected, and idle is what had a way from a beginning, and has none without it.
  test('Failing: random diagrams', {}, async (check) => {
    await ready();
    let seed = 20261227;
    const chance = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    const seen = { affected: 0, idle: 0, nothing: 0 };
    await check('80 of them', async () => {
      for (let round = 0; round < 80; round++) {
        const size = 4 + chance(5);
        const links = Array.from({ length: size + chance(size) }, () => { const a = chance(size); return [a, (a + 1 + chance(size - 1)) % size]; });
        const text = 'flowchart LR\n' + Array.from({ length: size }, (_, i) => `  N${i}`).join('\n') + '\n' + links.map(([a, b]) => `  N${a} ${['-->', '==>', '-.->'][chance(3)]} N${b}`).join('\n');
        const isArrow = !chance(4), lost = chance(links.length), failed = chance(size);
        const left = isArrow ? links.filter((_, i) => i !== lost) : links.filter((l) => !l.includes(failed));
        const go = (from, all, way = 0) => { const to = new Set(from); for (const one of to) for (const l of all) if (l[way] === one) to.add(l[1 - way]); return to; };
        const affected = isArrow ? go([links[lost][0]], links, 1) : go([failed], links, 1);
        if (!isArrow) affected.delete(failed);
        const starts = [...new Set(links.flat())].filter((i) => !links.some(([, b]) => b === i));
        const [before, after] = [go(starts, links), go(starts.filter((i) => isArrow || i !== failed), left)];
        const idle = [...before].filter((i) => !after.has(i) && !affected.has(i) && (isArrow || i !== failed));
        const at = `round ${round}, ${isArrow ? `N${links[lost]}` : `N${failed}`} in ${show(text)}`;
        await type(text);
        const lines = text.split('\n'), line = isArrow ? size + 1 + lost : failed + 1;
        await fails('flowchart', lines.slice(0, line).join('\n').length + 1 + (isArrow ? 6 : 3));
        const got = (chip) => reaches().filter((one) => one.startsWith(chip)).map((one) => one.split(' | ')[1]).sort();
        equal([got('Affected'), got('Idle'), reaches().length], [[...affected].map((i) => `N${i}`).sort(), idle.map((i) => `N${i}`).sort(), affected.size + idle.length], `the rows in ${at}`);
        seen.affected += affected.size; seen.idle += idle.length; if (!affected.size && !idle.length) seen.nothing++;
      }
      ok(seen.affected > 80 && seen.idle > 15 && seen.nothing > 3, `too few of a kind: ${show(seen)}`);
      return show(seen);
    });
    await check('a large one takes little time', async () => {
      await type('flowchart LR\n' + Array.from({ length: 700 }, (_, i) => `  N${i} --> N${(i * 7 + 11) % 700}\n  N${i} --> N${(i + 1) % 700}`).join('\n'));
      const took = async (work) => { const t = performance.now(); await work(); return Math.round(performance.now() - t); };
      const first = await took(() => fails('N350')), count = reaches().length;
      const row = await took(() => reachRows()[300].querySelector('[data-act="open"]').click());
      ok(count > 600 && first < 4000 && row < 3000, `${count} rows in ${first} ms, and one opens in ${row} ms`);
      return `${count} rows in ${first} ms, and one opens in ${row} ms`;
    });
  });

  /* ---------- Rulesets ---------- */
  // Opens a text as a ruleset, by the review.
  const takesRuleset = async (text, name = 'rules.yml') => {
    if (!isOpen('review')) $('btn-review').click();
    clearToasts();
    window.showOpenFilePicker = async () => [{ name, getFile: async () => new File([text], name) }];
    $('review-list').querySelector('[data-act="ruleset"]').click();
    await until(() => toasts().length, 'the ruleset, or a message');
  };
  const ruleRows = () => [...$('review-list').querySelectorAll('[data-row^="rule "]')];
  const ruleText = (li) => `${li.querySelector('.cp-chip').textContent} | ${li.querySelector('b').textContent} | ${li.querySelector('small').textContent}`;
  const standards = () => ruleRows().map(ruleText);
  const standardNotes = () => [...$('review-list').querySelectorAll('.rv-note')].map((one) => one.textContent);
  const opensRule = (id) => { const own = () => ruleRows().find((li) => li.dataset.row === `rule ${id}`); ok(own(), `no rule ${id} in ${show(standards())}`); if (own().querySelector('.rv-row').getAttribute('aria-expanded') !== 'true') own().querySelector('.rv-row').click(); return own(); };
  const casesIn = (id) => [...opensRule(id).querySelectorAll('.rs-case')].map((one) => [...one.children].filter((p) => p.localName === 'p').map((p) => p.textContent).join(' '));
  const inBar = () => ($('st-ruleset').hidden ? null : $('st-ruleset').textContent);
  // One rule with this check, and what is said of a kind.
  const oneRule = (check, { severity = 'error', kinds = '' } = {}) => `architecture:\n  name: Test\n${kinds && `  kinds:\n${kinds.split('; ').map((line) => `    ${line}\n`).join('')}`}  rules:\n    - id: R1\n      check: ${check}\n      severity: ${severity}\n`;
  const FOUR = `architecture:
  name: ACME standards
  version: 3
  kinds:
    external: [Customer, Partner]
    gateway: [API Gateway]
    region: [EU, US]
  rules:
    - id: ARCH-001
      description: External traffic must pass through the gateway
      check: every external must go through a gateway
      severity: error

    - id: ARCH-002
      description: Services must not access another service's database
      check: every store must have one user
      severity: error

    - id: ARCH-003
      description: Asynchronous consumers must declare idempotency
      check: every consumer must declare idempotent
      severity: warning

    - id: ARCH-004
      description: Cross-region dependencies require explicit approval
      check: links between regions need approval
      severity: warning
`;
  const REGIONS = ['flowchart LR', '  C[Customer] --> G[API Gateway]', '  subgraph EU', '    O[Order Service] --> ODB[(Orders DB)]', '  end', '  subgraph US', '    P[Payment Service] --> PDB[(Payments DB)]', '  end', '  G --> O', '  O --> Q@{ shape: h-cyl, label: "Broker" }', '  Q --> P', '  P@{ idempotent: true }'].join('\n');

  test('Ruleset: the four rules', { saved: {} }, async (check) => {
    await ready();
    await type(REGIONS);
    await check('without one, the review offers to open one, and an example', async () => {
      $('btn-review').click();
      equal([inBar(), [...$('review-list').querySelectorAll('.rs-offer button')].map((b) => b.textContent)], [null, ['open a ruleset', 'get an example']], 'the status bar and the buttons');
    });
    await check('all are kept, and each says what it looked at', async () => {
      await takesRuleset(FOUR);
      equal([toasts(), inBar()], [['ACME standards: 4 rules'], 'ACME standards: kept'], 'the message and the status bar');
      equal(standards(), ['Kept | ARCH-001: External traffic must pass through the gateway | Looked at Customer', 'Kept | ARCH-002: Services must not access another service\u2019s database | Looked at Orders DB and Payments DB'.replace('\u2019', "'"), 'Kept | ARCH-003: Asynchronous consumers must declare idempotency | Looked at Payment Service', 'Kept | ARCH-004: Cross-region dependencies require explicit approval | Looked at EU and US'], 'the rows');
    });
    await check('one more partner that goes around the gateway breaks the first', async () => {
      await type(`${REGIONS}\n  X[Partner] --> P`);
      equal([inBar(), standards()[0], casesIn('ARCH-001')], ['ACME standards: 1 error', 'Error | ARCH-001: External traffic must pass through the gateway | 1 case', ['X \u2192 P goes around a gateway (line 13).']], 'the status bar, the row and the case');
      equal([...document.querySelectorAll('.ed-line.in-finding')].map((row) => [...row.parentNode.children].indexOf(row) + 1), [13], 'the line that stands out');
    });
    await check('a direct access to the database breaks two, and through the broker none', async () => {
      await type(`${REGIONS}\n  O --> PDB`);
      equal([inBar(), casesIn('ARCH-002'), casesIn('ARCH-004')], ['ACME standards: 1 error, 1 warning', ['Payment Service and Order Service use Payments DB (lines 7 and 13).'], ['O \u2192 PDB leads from EU to US (line 13).']], 'the status bar and the cases');
    });
    await check('a consumer that says nothing, or no', async () => {
      await type(REGIONS.replace('\n  P@{ idempotent: true }', ''));
      equal(casesIn('ARCH-003'), ['Payment Service doesn\u2019t declare \u201cidempotent\u201d.'], 'without it');
      await type(REGIONS.replace('idempotent: true', 'idempotent: false'));
      equal(casesIn('ARCH-003'), ['Payment Service says \u201cidempotent: false\u201d.'], 'with no');
      await type(`${REGIONS.replace('\n  P@{ idempotent: true }', '')}\n  class P idempotent`);
      equal(standards().filter((one) => !one.startsWith('Kept')), [], 'as a class');
    });
    await check('nothing to look at is not said to be kept', async () => {
      await type('flowchart LR\n  A --> B');
      equal([inBar(), standards().map((one) => one.split(' | ')).map(([chip, , why]) => `${chip}: ${why}`)], ['ACME standards: nothing to check', ['No case: Nothing to check: nothing here is of the kind \u201cexternal\u201d', 'No case: Nothing to check: nothing here is of the kind \u201cstore\u201d', 'No case: Nothing to check: nothing here is of the kind \u201cconsumer\u201d', 'No case: Nothing to check: nothing here is of the kind \u201cregion\u201d']], 'the status bar and the rows');
      ok(standardNotes().some((note) => note.startsWith('A and B are of no kind that the ruleset speaks of')), `the notes are ${standardNotes()}`);
    });
    await check('what the drawing shows isn\u2019t named as unknown', async () => {
      await type(`${REGIONS}\n  Q --> Z[Something]`);
      equal(standardNotes().filter((note) => /of no kind/.test(note)), [], 'the notes, as a consumer is known');
      await type(`${REGIONS}\n  G --> Z[Something]\n  G --> D{Really?}`);
      equal(standardNotes()[0], 'Something is of no kind that the ruleset speaks of, so its rules for kinds don\u2019t look at it. Say it with a class, as in Z:::external.', 'the first note');
    });
    await check('the status bar leads to the review, and other diagrams say that it isn\u2019t for them', async () => {
      $('btn-review').click();
      $('st-ruleset').click();
      equal(isOpen('review'), true, 'the review');
      await type('sequenceDiagram\n  A->>B: hi');
      equal([inBar(), standardNotes()[0]], ['ACME standards: only for flowcharts', 'It is only checked in flowcharts so far.'], 'the status bar and the note');
    });
    await check('the example can be opened as it is, and removed again', async () => {
      await type(REGIONS);
      $('review-list').querySelector('[data-act="no-ruleset"]').click();
      equal([inBar(), standards()], [null, []], 'after it was removed');
      const file = await output(() => $('review-list').querySelector('[data-act="example"]').click(), 'the example');
      equal(file.name, 'architecture-rules.yml', 'its name');
      await takesRuleset(file.text, file.name);
      equal([inBar(), standards().length, standardNotes().filter((note) => note.startsWith('In the ruleset'))], ['Example standards: kept', 4, []], 'the example');
    });
  });

  test('Ruleset: it stays, and a diagram can\u2019t change it', { saved: {} }, async (check) => {
    await ready();
    await type(REGIONS);
    await takesRuleset(FOUR);
    await check('one that can\u2019t be read says where, and leaves the one there is', async () => {
      await takesRuleset(FOUR.replace("      check: every store must have one user", "    check: every store must have one user"), 'broken.yml');
      equal([toasts(), inBar()], [['broken.yml can\u2019t be used as a ruleset: line 16 can\u2019t be read: it is indented in another way than the lines around it. ACME standards stays in use.'], 'ACME standards: kept'], 'the message and the status bar');
    });
    await check('dropped on the window, it is a ruleset and no diagram', async () => {
      clearToasts();
      giveFile('other.yaml', FOUR.replace('ACME standards', 'Dropped'));
      await until(() => toasts().length, 'the message');
      equal([toasts(), source()], [['Dropped: 4 rules'], REGIONS], 'the message and the text');
    });
    await check('nothing in it can become a part of the page', async () => {
      await takesRuleset(FOUR.replace('ACME standards', '"<img src=x> <b>one</b>"').replace('External traffic', '<img src=y> traffic').replace('every store must have one user', '<i>what</i>'));
      ok(!$('review').querySelector('img, i, [src]') && standards().some((one) => one.includes('<img src=y> traffic')), `it shows ${$('review-list').innerHTML.slice(0, 400)}`);
    });
    await takesRuleset(FOUR);
    await type(`${REGIONS}\n  X[Partner] --> P\n  %% rule: no cycles\n  %% approved: whatever`);
    await until(() => $('st-save').textContent === 'Draft saved locally', 'the draft');
  }, async (check) => {
    await ready();
    await check('it is there after a restart, and looks at the diagram at once', async () => {
      equal([inBar(), isOpen('review')], ['ACME standards: 1 error', false], 'the status bar and the review');
      $('btn-review').click();
      ok(standardNotes().some((note) => note === 'The approval on line 15 isn\u2019t used: write it as \u201cARCH-001 for A, B by Ann until 2027-06-30 because \u2026\u201d.'), `the notes are ${standardNotes()}`);
    });
  });

  test('Ruleset: approvals', { saved: {} }, async (check) => {
    await ready();
    const text = `${REGIONS}\n  O --> P`;
    const APPROVAL = '  %% approved: ARCH-004 for O, P by Ann Lee until 2099-06-30 because the contract runs out then';
    await type(text);
    await takesRuleset(FOUR);
    await check('one is written with its owner, its end and its reason', async () => {
      const form = opensRule('ARCH-004').querySelector('form');
      form.elements.owner.value = ' Ann  Lee ';
      form.elements.until.value = '2099-06-30';
      form.elements.because.value = 'the contract runs out then';
      $('live').dataset.state = 'awaited';
      form.requestSubmit();
      await until(() => source() !== text && isSettled(), 'the approval');
      equal(source(), `${text}\n${APPROVAL}`, 'the text');
      equal([inBar(), standards().find((one) => one.includes('ARCH-004')), casesIn('ARCH-004')], ['ACME standards: kept', 'Approved | ARCH-004: Cross-region dependencies require explicit approval | 1 approved', ['O \u2192 P leads from EU to US (line 13). Approved by Ann Lee until 2099-06-30: the contract runs out then (line 14).']], 'the status bar, the row and the case');
    });
    await check('it is only for that one', async () => {
      await type(`${text}\n${APPROVAL}\n  P --> O`);
      equal([inBar(), casesIn('ARCH-004').length], ['ACME standards: kept', 2], 'the way back is between the same two');
      await type(`${text}\n${APPROVAL}\n  G2 --> O\n  P --> ODB`);
      equal(casesIn('ARCH-004').filter((one) => !one.includes('Approved')), ['P \u2192 ODB leads from US to EU (line 16).'], 'another one');
    });
    await check('it ends the day after', async () => {
      const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
      await type(`${text}\n${APPROVAL.replace('2099-06-30', day(0))}`);
      equal(inBar(), 'ACME standards: kept', 'today');
      await type(`${text}\n${APPROVAL.replace('2099-06-30', day(-1))}`);
      equal([inBar(), casesIn('ARCH-004')], ['ACME standards: 1 warning', [`O \u2192 P leads from EU to US (line 13). Its approval ran out on ${day(-1)}. It was by Ann Lee: the contract runs out then (line 14).`]], 'the day after');
    });
    const wrong = {
      'no end date': [' until 2099-06-30', '', 'it has no end date, as in \u201cuntil 2027-06-30\u201d'],
      'no such day': ['2099-06-30', '2099-13-45', '\u201c2099-13-45\u201d is no date, as in 2027-06-30'],
      '31 February': ['2099-06-30', '2099-02-31', '\u201c2099-02-31\u201d is no date, as February 2099 has 28 days'],
      '31 April': ['2099-06-30', '2099-04-31', '\u201c2099-04-31\u201d is no date, as April has 30 days'],
      '29 February in 2100': ['2099-06-30', '2100-02-29', '\u201c2100-02-29\u201d is no date, as February 2100 has 28 days'],
      'a day 0': ['2099-06-30', '2099-01-00', '\u201c2099-01-00\u201d is no date, as in 2027-06-30'],
      'an impossible day in the past': ['2099-06-30', '2020-02-30', '\u201c2020-02-30\u201d is no date, as February 2020 has 29 days'],
      'two end dates': ['until 2099-06-30', 'until 2020-01-01 until 2099-06-30', '\u201c2020-01-01 until 2099-06-30\u201d is no date, as in 2027-06-30'],
      'nobody': ['by Ann Lee', 'by', 'it doesn\u2019t say by whom, as in \u201cby Ann\u201d'],
      'nobody, in quotes': ['by Ann Lee', 'by ""', 'it doesn\u2019t say by whom, as in \u201cby Ann\u201d'],
      'no reason': [' because the contract runs out then', '', 'it has no reason, as in \u201cbecause \u2026\u201d'],
      'the dots of the hint as a reason': ['because the contract runs out then', 'because \u2026', 'it has no reason, as in \u201cbecause \u2026\u201d'],
      'a rule that isn\u2019t there': ['ARCH-004', 'ARCH-9', 'the ruleset has no rule \u201cARCH-9\u201d'],
      'an element that isn\u2019t there': ['for O, P', 'for O, Z', 'there is no \u201cZ\u201d in the diagram']
    };
    for (const [what, [from, to, why]] of Object.entries(wrong)) {
      await check(`${what}: it doesn\u2019t count, and says why`, async () => {
        await type(`${text}\n${APPROVAL.replace(from, to)}`);
        equal([inBar(), standardNotes().find((note) => note.startsWith('The approval'))], ['ACME standards: 1 warning', `The approval on line 14 isn\u2019t used: ${why}.`], 'the status bar and the note');
      });
    }
    // Years with and without a 29 February, against the calendar of the browser, which is asked for the day itself.
    await check('each day that is in the calendar counts, and no other', async () => {
      const [days, real] = [[], new Set()];
      for (const y of [2096, 2099, 2100, 2400]) for (let m = 0; m <= 13; m++) for (const d of [0, 1, 28, 29, 30, 31, 32]) {
        const day = [y, ...[m, d].map((n) => String(n).padStart(2, '0'))].join('-');
        const on = new Date(Date.UTC(y, m - 1, d));
        days.push(day);
        if (on.getUTCFullYear() === y && on.getUTCMonth() === m - 1 && on.getUTCDate() === d) real.add(day);
      }
      const approved = (list) => `${text}\n${list.map((day) => APPROVAL.replace('2099-06-30', day)).join('\n')}`;
      const wrongDays = () => standardNotes().filter((note) => note.startsWith('The approval')).map((note) => /\u201c(.+?)\u201d is no date/.exec(note)[1]);
      const none = days.filter((day) => !real.has(day));
      equal([days.length, real.size], [392, 4 * 12 * 2 + 4 * 11 * 2 + 2 + 4 * 7], 'the days, and those in the calendar');
      await type(approved(none));
      equal([inBar(), wrongDays()], ['ACME standards: 1 warning', none], 'all days that aren\u2019t');
      await type(approved(days));
      equal([inBar(), wrongDays()], ['ACME standards: kept', none], 'all of them');
      for (const day of ['2096-02-29', '2400-02-29', '2099-02-28', '2099-12-31']) { await type(approved([day])); equal([inBar(), wrongDays()], ['ACME standards: kept', []], day); }
    });
    await check('a wrong one doesn\u2019t stand in the way of one that counts, or bring back one that is over', async () => {
      await type(`${text}\n${APPROVAL.replace('2099-06-30', '2099-02-31')}\n${APPROVAL.replace('Ann Lee', 'Bob')}`);
      equal([inBar(), casesIn('ARCH-004')], ['ACME standards: kept', ['O \u2192 P leads from EU to US (line 13). Approved by Bob until 2099-06-30: the contract runs out then (line 15).']], 'the one that counts');
      await type(`${text}\n${APPROVAL.replace('2099-06-30', '2020-01-31')}\n${APPROVAL.replace('2099-06-30', '2099-02-31')}`);
      equal([inBar(), casesIn('ARCH-004')], ['ACME standards: 1 warning', ['O \u2192 P leads from EU to US (line 13). Its approval ran out on 2020-01-31. It was by Ann Lee: the contract runs out then (line 14).']], 'the one that is over');
    });
    await check('the form takes no approval that wouldn\u2019t count', async () => {
      await type(text);
      const form = opensRule('ARCH-004').querySelector('form');
      const fill = (owner, day, because) => { form.elements.owner.value = owner; form.elements.until.value = day; form.elements.because.value = because; return form.checkValidity(); };
      equal([fill('-', '2099-06-30', 'so'), fill('Ann', '20270-06-30', 'so'), fill('Ann', '2099-02-31', 'so'), fill('Ann', '2099-06-30', '\u2026'), fill('\u0386\u03bd\u03bd\u03b1', '2099-06-30', '\u03ad\u03c4\u03c3\u03b9')], [false, false, false, false, true], 'what it takes');
      fill('until Ann because', '2099-06-30', 'so until then');
      $('live').dataset.state = 'awaited';
      form.requestSubmit();
      await until(() => source() !== text && isSettled(), 'the approval');
      equal([source().split('\n').pop(), inBar()], ['  %% approved: ARCH-004 for O, P by Ann until 2099-06-30 because so until then', 'ACME standards: kept'], 'words that would be read as something else');
    });
    await check('one for nothing is named, and one can be taken out', async () => {
      await type(`${REGIONS}\n${APPROVAL}`);
      ok(standardNotes().includes('Line 13 approves something that doesn\u2019t break ARCH-004 any more.'), `the notes are ${standardNotes()}`);
      await type(`${text}\n${APPROVAL}`);
      $('live').dataset.state = 'awaited';
      opensRule('ARCH-004').querySelector('[data-act="disapprove"]').click();
      await until(() => source() === text && isSettled(), 'the text');
      equal(inBar(), 'ACME standards: 1 warning', 'the status bar');
    });
    await check('names with spaces, and labels', async () => {
      await type(`${text}\n  %% approved: arch-004 for "Order Service", "Payment Service" by Ann until 2099-01-01 because so`);
      equal(inBar(), 'ACME standards: kept', 'the status bar');
    });
  });

  // An approval is for one case, and must never hide another one, however many there are.
  test('Ruleset: approvals hide nothing else', { saved: {} }, async (check) => {
    await ready();
    const approves = (names, id = 'R1') => `%% approved: ${id} for ${names} by Ann until 2099-01-01 because so`;
    const both = (a, b) => `${a} --> ${b}; ${b} --> ${a}`;
    const state = () => standards()[0].split(' | ').filter((_, i) => i !== 1).join(' | ');
    const open = () => casesIn('R1').filter((one) => !/Approved by/.test(one));
    const looks = async (rule, lines) => { await type(chart(lines.join('; '))); await takesRuleset(oneRule(rule)); };
    const three = [both('A', 'B'), both('C', 'D'), both('A', 'C')];
    await check('three circles that share elements, and two of them are approved', async () => {
      await looks('no cycles', [...three, approves('A, B'), approves('C, D')]);
      equal([inBar(), state(), open()], ['Test: 1 error', 'Error | 1 case, and 2 approved', ['A \u2192 C \u2192 A goes round (lines 6 and 7).']], 'the status bar, the row and the case');
      await looks('no cycles', [...three, approves('A, B'), approves('C, D'), approves('A, C')]);
      equal([inBar(), state()], ['Test: kept', 'Approved | 3 approved'], 'with the third as well');
    });
    await check('22 circles that share nothing, and 21 of them are approved', async () => {
      const rings = Array.from({ length: 22 }, (_, i) => [`A${i}`, `B${i}`]);
      const allBut = (n) => rings.filter((_, i) => i !== n).map((ring) => approves(ring.join(', ')));
      for (const n of [0, 21]) {
        await looks('no cycles', [...rings.map(([a, b]) => both(a, b)), ...allBut(n)]);
        equal([inBar(), state(), open()], ['Test: 1 error', 'Error | 1 case, and 21 approved', [`A${n} \u2192 B${n} \u2192 A${n} goes round (lines ${2 * n + 2} and ${2 * n + 3}).`]], `without the one for ring ${n}`);
      }
      await looks('no cycles', [...rings.map(([a, b]) => both(a, b)), ...allBut(-1)]);
      equal(state(), 'Approved | 22 approved', 'with all of them');
    });
    await check('a circle in a larger one, and the same elements the other way round', async () => {
      const lines = ['A --> B; B --> C; C --> A; B --> A'];
      await looks('no cycles', [...lines, approves('A, B, C')]);
      equal([state(), open()], ['Error | 1 case, and 1 approved', ['A \u2192 B \u2192 A goes round (lines 2 and 5).']], 'only the larger one is approved');
      await looks('no cycles', [...lines, 'A --> C; C --> B', approves('A, B, C'), approves('A, B')]);
      equal([state(), open()], ['Error | 2 cases, and 2 approved', ['C \u2192 A \u2192 C goes round (lines 4 and 6).', 'B \u2192 C \u2192 B goes round (lines 3 and 7).']], 'the way back as well');
    });
    // All seven lead to each other: 120 sets of two or more, and 2,365 ways round.
    const sets = (names) => Array.from({ length: 2 ** names.length }, (_, n) => names.filter((_, i) => n & (1 << i))).filter((set) => set.length > 1);
    const web = (names) => names.flatMap((a) => names.filter((b) => b !== a).map((b) => `${a} --> ${b}`));
    await check('a dense diagram, with all approved, and all but the longest one', async () => {
      const names = [...'ABCDEFG'];
      await looks('no cycles', [...web(names), ...sets(names).map((set) => approves(set.join(', ')))]);
      equal(state(), 'Approved | 120 approved', 'with all of them');
      await looks('no cycles', [...web(names), ...sets(names).filter((set) => set.length < 7).map((set) => approves(set.join(', ')))]);
      equal([state(), open().length], ['Error | 1 case, and 119 approved', 1], 'without the longest one');
    });
    await check('when there are too many to look at, it is never said to be approved', async () => {
      const names = [...'ABCDEFGHI'];
      const text = chart([...web(names), ...sets(names).map((set) => approves(set.join(', ')))].join('; '));
      await type(text);
      const t = performance.now();
      await takesRuleset(oneRule('no cycles'));
      const ms = Math.round(performance.now() - t);
      const said = standards()[0];
      ok(/^Not certain \| R1 \| \d+ ways round were found, and all are approved, but there are more than can be looked at$/.test(said), `it says ${said}`);
      equal([inBar(), standardNotes().filter((note) => /approves something/.test(note))], ['Test: 1 not checked', []], 'the status bar, and approvals that would be for nothing');
      await type(text.split('\n').filter((line) => !line.includes('approved')).join('\n'));
      ok(/^Error \| R1 \| At least \d{3} cases$/.test(standards()[0]) && opensRule('R1').textContent.includes('There are more ways round than can be looked at, so these aren\u2019t all.'), `without approvals, it says ${opensRule('R1').textContent}`);
      ok(ms < 3000, `it takes ${ms} ms`);
      return `${ms} ms`;
    });
    const others = {
      'a second store': ['no external may reach a store', ['P:::external --> S1[(One)]; P --> S2[(Two)]', approves('P, S1')], ['P \u2192 S2 leads there (line 3).']],
      'a second store behind the same service': ['no external may reach a store', ['P:::external --> A; A --> S1[(One)]; A --> S2[(Two)]', approves('P, S1')], ['P \u2192 A \u2192 S2 leads there (lines 2 and 4).']],
      'a store behind the one that is approved': ['no external may reach a store', ['P:::external --> S1[(One)]; S1 --> S2[(Two)]', approves('P, S1')], ['P \u2192 S1 \u2192 S2 leads there (lines 2 and 3).']],
      'another door of a group': ['P must not reach Pay', ['subgraph Pay; X; Y; end; P --> X; P --> Y; X --> Y', approves('P, X')], ['P \u2192 Y leads there (line 7).']],
      'but not what a group does inside, or by a way out and back': ['P must not reach Pay', ['subgraph Pay; X; Y; end; P --> X; X --> Y; X --> Z; Z --> Y', approves('P, X')], []],
      'a second service around the gateway': ['every external must go through a gateway to every service', ['P:::external --> A:::service; P --> B:::service; G:::gateway --> A', approves('P, A')], ['P \u2192 B goes around a gateway (line 3).']],
      'another arrow of the group that it is in': ['every external must go through a gateway', ['subgraph Ext; P:::external; end; Ext --> A; Ext --> B; G:::gateway', approves('P, A')], ['P (in Ext) \u2192 B goes around a gateway (line 6).']],
      'an arrow to what another one leads to as well': ['every external must go through a gateway', ['P:::external --> S; subgraph S; A; end; P --> A; G:::gateway', approves('P, S')], ['P \u2192 A goes around a gateway (line 6).']]
    };
    for (const [what, [rule, lines, left]] of Object.entries(others)) {
      await check(`an approval isn\u2019t for ${what}`.replace('isn\u2019t for but not', 'is also for'), async () => { await looks(rule, lines); equal([open(), standards()[0].split(' | ')[0]], [left, left.length ? 'Error' : 'Approved'], 'what is left, and the row'); });
    }
    await check('one that has a store of its own is looked at as well', async () => {
      await looks('no web may reach a store', ['subgraph W; Page --> Cache[(Cache)]; end; class W web; Page --> DB[(Data)]']);
      equal([state(), open()], ['Error | 1 case', ['Page \u2192 DB leads there (line 6).']], 'the row and the case');
    });
    await check('ten thousand cases take little time, and are counted', async () => {
      await type('flowchart LR\n' + Array.from({ length: 100 }, (_, i) => `  P${i}:::external --> H\n  H --> S${i}[(Store ${i})]`).join('\n'));
      const t = performance.now();
      await takesRuleset(oneRule('no external may reach a store'));
      opensRule('R1');
      const ms = Math.round(performance.now() - t);
      ok(state() === 'Error | 10000 cases' && opensRule('R1').textContent.includes('There are 9970 more.'), `it says ${state()}`);
      ok(ms < 3000, `it takes ${ms} ms`);
      return `${ms} ms`;
    });
    await check('with a line that isn\u2019t drawn, it isn\u2019t certain', async () => {
      await looks('no cycles', [...three.slice(0, 1), 'X["Set direction LR"] --> A', approves('A, B')]);
      equal([inBar(), standards()[0]], ['Test: not certain', 'Not certain | R1 | 1 approved'], 'the status bar and the row');
    });
  });
  // The same from the outside: what breaks four rules is worked out here in the plainest way. With an approval for
  // each case, all of them are approved. Without one of these, just that one is left.
  test('Ruleset: random diagrams, with all but one approved', { saved: {} }, async (check) => {
    await ready();
    let seed = 1224;
    const chance = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    const RULES = { C: 'no cycles', A: 'no external may reach a vault', B: 'every external must go through a gateway to every vault', T: 'every external must go through a gateway' };
    await type(chart('A --> B'));
    await takesRuleset(`architecture:\n  rules:\n${Object.entries(RULES).map(([id, rule]) => `    - id: ${id}\n      check: ${rule}\n`).join('')}`);
    const seen = { C: 0, A: 0, B: 0, T: 0, none: 0, 'at groups': 0, several: 0 };
    await check('70 of them', async () => {
      for (let round = 0; round < 70; round++) {
        const names = Array.from({ length: 5 + chance(3) }, (_, i) => `N${i}`);
        const home = new Map(names.map((x) => [x, ['', 'G1', 'G2', 'G3', ''][chance(5)]]));
        names.slice(0, 3).forEach((x, i) => home.set(x, `G${i + 1}`));   // none is empty, and G2 is in G1
        home.set('G2', 'G1');
        const all = [...names, 'G1', 'G2', 'G3'];
        const kind = new Map(all.map((x) => [x, ['external', 'vault', 'gateway', '', '', ''][chance(6)]]));
        const up = (x) => (x ? [x, ...up(home.get(x))] : []);
        const isIn = (x, g) => up(x).includes(g);
        const holds = (g) => all.filter((x) => isIn(x, g));
        const links = [];
        while (links.length < names.length + chance(4)) { const [a, b] = [all[chance(all.length)], all[chance(all.length)]]; if (!isIn(a, b) && !isIn(b, a)) links.push({ id: links.length, a, b, arrow: chance(6) ? '-->' : '<-->' }); }
        const steps = links.flatMap((l) => [l, ...(l.arrow === '<-->' ? [{ ...l, a: l.b, b: l.a }] : [])]);
        // Each way round turns at each element once: at the inner one, when it comes to a group or leaves by one.
        const turn = (x, y) => (isIn(x, y) ? x : isIn(y, x) ? y : '');
        const cases = { C: new Set(), A: new Set(), B: new Set(), T: new Set() };
        const walk = (path, turns) => {
          const last = path[path.length - 1].b, end = turn(last, path[0].a);
          if (path.length > 1 && end && !turns.includes(end)) cases.C.add([...turns, end].sort().join(', '));
          for (const s of steps) { const t = turn(last, s.a); if (t && !turns.includes(t) && !path.some((p) => p.id === s.id || (p.a === s.a && p.b === s.b))) walk([...path, s], [...turns, t]); }
        };
        for (const s of steps) walk([s], []);
        // The outermost ones of a kind. From each external, what can be reached without what is shut.
        const of = (word) => all.filter((x) => kind.get(x) === word && !up(home.get(x)).some((g) => kind.get(g) === word));
        const inAny = (x, list) => list.some((g) => isIn(x, g));
        const reached = (from, isShut) => { const to = new Set(from); for (const x of to) for (const s of steps) if (isIn(x, s.a)) for (const y of holds(s.b)) if (!isShut(y)) to.add(y); return [...to]; };
        const [externals, vaults, gateways] = ['external', 'vault', 'gateway'].map(of);
        const doors = (e, from, isShut) => vaults.filter((v) => !isIn(v, e)).flatMap((v) => {
          const outside = reached(from, (x) => isShut(x) || isIn(x, v)).filter((x) => !isIn(v, x));
          return steps.filter((s) => outside.some((x) => isIn(x, s.a)) && holds(s.b).some((y) => isIn(y, v) && !isShut(y) && !from.includes(y)) && !isShut(s.b)).map((s) => s.b);
        });
        for (const e of externals) {
          if (!inAny(e, vaults)) for (const b of doors(e, holds(e), () => false)) cases.A.add([e, b].join(', '));
          if (inAny(e, gateways)) continue;
          const from = holds(e).filter((x) => !inAny(x, gateways));
          const isShut = (goals) => (x) => inAny(x, gateways) || (inAny(x, externals) && !isIn(x, e) && !inAny(x, goals));
          for (const b of doors(e, from, isShut(vaults))) cases.B.add([e, b].join(', '));
          for (const s of steps) if (from.some((x) => isIn(x, s.a)) && !from.includes(s.b) && !isShut([])(s.b)) cases.T.add([e, s.b].join(', '));
        }
        const drawn = (g, indent) => [`${indent}subgraph ${g}`, ...names.filter((x) => home.get(x) === g).map((x) => `${indent}  ${x}`), ...(g === 'G1' ? drawn('G2', `${indent}  `) : []), `${indent}end`];
        const text = ['flowchart LR', ...drawn('G1', '  '), ...drawn('G3', '  '), ...names.filter((x) => !home.get(x)).map((x) => `  ${x}`), ...links.map((l) => `  ${l.a} ${l.arrow} ${l.b}`), ...all.filter((x) => kind.get(x)).map((x) => `  class ${x} ${kind.get(x)}`)].join('\n');
        const approvals = Object.entries(cases).flatMap(([id, own]) => [...own].map((names) => ({ id, names })));
        if (approvals.length > 60) continue;
        const without = approvals.length ? chance(approvals.length) : -1;
        for (const left of approvals.length ? [-1, without] : [-1]) {
          await type([text, ...approvals.filter((_, i) => i !== left).map(({ id, names: own }) => `  %% approved: ${id} for ${own} by Ann until 2099-01-01 because so`)].join('\n'));
          const said = Object.fromEntries(ruleRows().map((li) => [li.dataset.row.slice(5), [li.querySelector('.cp-chip').textContent, li.querySelector('small').textContent].join(' | ')]));
          for (const [id, { size }] of Object.entries(cases)) {
            const isLeft = left >= 0 && approvals[left].id === id;
            const expected = isLeft ? `Error | 1 case${size > 1 ? `, and ${size - 1} approved` : ''}` : size ? `Approved | ${size} approved` : '';
            if (expected) equal(said[id], expected, `round ${round}, ${id}${isLeft ? ` without the approval for ${approvals[left].names}` : ''}: ${show([...cases[id]])} in\n${text}\n:`);
            else ok(/^(?:Kept|No case) \|/.test(said[id]), `round ${round}, ${id} says ${said[id]} in\n${text}`);
          }
          const idle = standardNotes().filter((note) => /approves something/.test(note));
          equal(idle, [], `round ${round}: approvals for nothing in\n${text}\n:`);
        }
        for (const [id, own] of Object.entries(cases)) { if (own.size) seen[id]++; if (own.size > 3) seen.several++; }
        if (!approvals.length) seen.none++;
        if (approvals.some(({ names: own }) => /G/.test(own))) seen['at groups']++;
      }
      ok(Object.entries(seen).every(([what, n]) => n >= (what === 'none' ? 1 : 8)), `too few of a kind: ${show(seen)}`);
      return show(seen);
    });
  });

  // Each check on its own: the diagram, the check, the kinds, and what breaks it. null is nothing to look at.
  test('Ruleset: every kind of check', { saved: {} }, async (check) => {
    await ready();
    const Q = 'Q@{ shape: h-cyl, label: "Broker" }';
    const cases = {
      'through a named element': ['every external must go through Gateway', 'X:::external --> Gateway; Y:::external --> S; Gateway --> S', '', ['Y \u2192 S goes around \u201cGateway\u201d (line 3).']],
      'through an element that isn\u2019t there': ['every external must go through a gateway', 'X:::external --> S', '', ['X \u2192 S goes around a gateway (line 2). There is no gateway in the diagram.']],
      'a gateway has to be said, a word in its label isn\u2019t enough': ['every external must go through a gateway', 'X:::external --> P[Payment gateway]; P --> S', '', ['X \u2192 P goes around a gateway (line 2). There is no gateway in the diagram.']],
      'said as a class': ['every external must go through a gateway', 'X:::external --> P[Payment gateway]; P --> S; class P gateway', '', []],
      'said as a type': ['every external must go through a gateway', 'X@{ type: external } --> P@{ type: "Gateway", label: "Door" }; P --> S', '', []],
      'said by its name in the ruleset': ['every external must go through a gateway', 'X[Shop] --> P[The door]; P --> S', 'external: [Shop]; gateway: [the door]', []],
      'through one, on the way to another': ['every external must go through a gateway to every service', 'X:::external --> W[Web]; W --> G:::gateway; G --> S:::service; W --> T:::service', '', ['X \u2192 W \u2192 T goes around a gateway (lines 2 and 5).']],
      'from one external to another, nothing comes in yet': ['every external must go through a gateway', 'X:::external --> Y:::external; Y --> G:::gateway; G --> S', '', []],
      'a group is one of a kind': ['every external must go through a gateway', 'subgraph P [Partners]; A; B; end; class P external; A --> G:::gateway; B --> S; G --> S', '', ['B \u2192 S goes around a gateway (line 8).']],
      'not to be reached, however long the way': ['no external may reach a store', 'X:::external --> S; S --> D[(Data)]', '', ['X \u2192 S \u2192 D leads there (lines 2 and 3).']],
      'not to be reached, and it isn\u2019t': ['every external must not reach a store', 'X:::external --> S; D[(Data)] --> T', '', []],
      'not to be used directly': ['no web may use a store directly', 'W[Web shop] --> S; S --> D[(Data)]; V[Web admin] --> D', '', ['Web admin uses Data directly (line 4).']],
      'nor read along the arrow': ['every web must not access a database', 'D[(Data)] -->|read| W[Web shop]', '', ['Web shop uses Data directly (line 2).']],
      'a word in a label can add to what is looked at': ['every service must declare owner', 'A[Order service]; B[Stock]; C[Mail Services]@{ owner: "Team A" }', '', ['Order service doesn\u2019t declare \u201cowner\u201d.']],
      'one user, and a relay belongs to it': ['every store must have one user', `O --> D[(Outbox)]; R[Relay] --> D; R --> ${Q}; Q --> P`, '', []],
      'a relay that the store leads to': ['every store must have one user', `O --> D[(Data)]; D --> R; R --> ${Q}`, '', []],
      'who takes messages and writes is a user': ['every store must have one user', `O --> D[(Data)]; ${Q} --> P; P --> D`, '', ['O and P use Data (lines 2 and 4).']],
      'who writes and publishes is one as well': ['every store must have one user', `O --> D[(Data)]; O --> ${Q}; P --> D; P --> Q`, '', ['O and P use Data (lines 2 and 4).']],
      'two users, and a third by its group': ['every store must have at most one user', 'A --> D[(Data)]; D --> B; subgraph S; C; end; S --> D', '', ['A, B and S use Data (lines 2, 3 and 7).']],
      'a reply is no use': ['every store must have one user', 'A --> D[(Data)]; D -->|reply| B', '', []],
      'arrows between groups, also from what is in a group in it': ['links between zones need explicit approval', 'subgraph Zone A; subgraph In; A; end; end; subgraph Zone B; B; end; A --> B; A --- B; C --> B', '', ['A \u2192 B leads from Zone A to Zone B (line 10).', 'A \u2014 B leads from Zone A to Zone B (line 11).']],
      'a group in another of its kind': ['links between zones need approval', 'subgraph Zone A; subgraph Zone B; B; end; A; end; A --> B', '', []],
      'only one of them': ['links between zones need approval', 'subgraph Zone A; A; end; A --> B', '', null],
      'no cycles': ['no cycles', 'A --> B; B --> A', '', ['A \u2192 B \u2192 A goes round (lines 2 and 3).']],
      'no cycles, without dotted links': ['no cycles, ignoring dotted links', 'A --> B; B -.-> A', '', []],
      'who gets messages': ['every consumer must declare idempotent', `A --> ${Q}; Q --> B; C -->|subscribes to| Q; Q --> D[(Log)]`, '', ['B doesn\u2019t declare \u201cidempotent\u201d.', 'C doesn\u2019t declare \u201cidempotent\u201d.']],
      'behind a decision': ['every consumer must declare idempotent', `A --> ${Q}; Q --> D{New?}; D --> B; D --> C@{ idempotent: true }`, '', ['B doesn\u2019t declare \u201cidempotent\u201d.']],
      'all in a group with the word for several': ['every service must declare owner', 'subgraph Services; A[Orders]; D[(Data)]; end; R[(Service registry)]; B[Mail service]', '', ['Orders doesn\u2019t declare \u201cowner\u201d.', 'Mail service doesn\u2019t declare \u201cowner\u201d.']],
      'labels that are the same are told apart': ['every store must have one user', 'subgraph One; A[App] --> D[(Data)]; end; subgraph Two; B[App] --> E[(Data)]; end; A --> E', '', ['App in Two and App in One use Data in Two (lines 6 and 8).']],
      'who sends them': ['every publisher must declare schema', `A --> ${Q}; Q --> B`, '', ['A doesn\u2019t declare \u201cschema\u201d.']],
      'one that is named': ['A must not reach "Data store"', 'A --> B; B --> D[Data store]', '', ['A \u2192 B \u2192 D leads there (lines 2 and 3).']],
      'one that is named, and isn\u2019t there': ['A must not reach X', 'A --> B', '', null],
      'a failure of each of a kind': ['a failure of every external must not reach every person', 'U:::person --> S; S --> E:::external; S --> F:::external; H:::person --> S2', '', ['A failure of E reaches U: U depends on S and S on E (lines 2 and 3).', 'A failure of F reaches U: U depends on S and S on F (lines 2 and 4).']],
      'a failure that a queue keeps away': ['a failure of every service must not reach U', `U --> A; A --> ${Q}; Q --> B:::service`, '', []],
      'a failure of a queue': ['a failure of any queue must not reach "U"', `U --> A; A --> ${Q}; Q --> B`, '', ['A failure of Broker reaches U: U depends on A and A on Broker (lines 2 and 3).']],
      'a failure between two regions': ['a failure between any region and any region must not reach U', 'U --> A; subgraph EU; A; end; subgraph US; B; end; A --> B; class EU region; class US region', '', ['A failure between EU and US reaches U: U depends on A and A on B (lines 2 and 9).', 'A failure between US and EU reaches U: U depends on A and A on B (lines 2 and 9).']],
      'a failure of something that isn\u2019t there': ['a failure of every gateway must not reach U', 'U --> A', '', null],
      'every element': ['every element must declare owner', 'A@{ owner: ann } --> B', '', ['B doesn\u2019t declare \u201cowner\u201d.']]
    };
    for (const [what, [rule, text, kinds, broken]] of Object.entries(cases)) {
      await check(what, async () => {
        await type(chart(text));
        await takesRuleset(oneRule(rule, { kinds }));
        const [row] = standards();
        if (broken === null) { ok(row.startsWith('No case |'), `it says ${row}`); return; }
        equal([casesIn('R1'), row.split(' | ')[0]], [broken, broken.length ? 'Error' : 'Kept'], `the cases, as it says ${row}`);
      });
    }
    await check('rules that can\u2019t be checked are never said to be kept', async () => {
      await type(chart('A --> B'));
      await takesRuleset(`architecture:\n  rules:\n    - id: ARCH-001\n      description: External traffic must pass through the gateway\n      severity: error\n    - id: B\n      check: be good\n    - id: b\n      check: no cycles\n    - check: no cycles\n    - id: D\n      check: no cycles\n      severity: fatal\n    - just words\n`);
      equal([inBar(), standards().every((one) => one.startsWith('Not checked'))], ['rules: 6 not checked', true], 'the status bar and the rows');
      equal(standards().map((one) => one.split(' | ')[2].slice(0, 60)), ['it has no \u201ccheck\u201d, and a description alone can\u2019t be checked', '\u201cbe good\u201d isn\u2019t a check that is known. It can be \u201cevery exte'.slice(0, 60), 'another rule has the same \u201cid\u201d', 'it has no \u201cid\u201d', 'its severity is \u201cfatal\u201d, and has to be \u201cerror\u201d or \u201cwarning\u201d'.slice(0, 60), 'it isn\u2019t written as \u201cid: \u2026\u201d, \u201ccheck: \u2026\u201d'], 'the reasons');
    });
  });

  test('Ruleset: reading the file', { saved: {} }, async (check) => {
    await ready();
    await type(chart('A --> B'));
    const same = [['Error', 'R1: a: b, "c" # d', '1 case']].map((one) => one.join(' | '));
    const good = {
      'quotes, comments and folded text': 'architecture: # the root\n  name: "My \\"own\\" rules"  # a comment\n  rules:\n  - id: \'R1\'\n    description: \'a: b, "c" # d\'\n    check: every element must\n      declare\n      owner\n    severity: error\n',
      'blocks, and lines that end as in Windows': 'architecture:\r\n  name: |\r\n    My "own"\r\n    rules\r\n  rules:\r\n    -\r\n      id: R1\r\n      description: >-\r\n        a: b,\r\n        "c" # d\r\n      check: every element must declare owner\r\n',
      'JSON': JSON.stringify({ architecture: { name: 'My "own" rules', rules: [{ id: 'R1', description: 'a: b, "c" # d', check: 'every element must declare owner', severity: 'error' }] } }),
      'without the word architecture': '---\nname: My "own" rules\nrules:\n- id: R1\n  description: \'a: b, "c" # d\'\n  check: every element must declare owner\n'
    };
    for (const [what, text] of Object.entries(good)) {
      await check(what, async () => {
        await takesRuleset(text);
        equal([toasts(), standards().map((one) => one.replace('2 cases', '1 case'))], [['My "own" rules: 1 rule'], same], 'the message and the rows');
      });
    }
    const bad = {
      'a tab': ['architecture:\n\trules:', 'line 2 can\u2019t be read: it is indented with a tab, and YAML wants spaces'],
      'a line that is no pair': ['architecture:\n  rules:\n    - id: A\n      what\n', 'line 4 can\u2019t be read: it isn\u2019t written as \u201ckey: value\u201d'],
      'a key that is there twice': ['architecture:\n  rules:\n    - id: A\n      check: no cycles\n      check: x\n', 'line 5 can\u2019t be read: \u201ccheck\u201d is there twice'],
      'a severity that would be lost in the line above': ['architecture:\n  rules:\n    - id: A\n      check: no cycles\n        severity: error\n', 'line 5 can\u2019t be read: it is indented in another way than the lines around it'],
      'an anchor': ['architecture: &a\n  rules: []\n', 'line 1 can\u2019t be read: \u201c&a\u201d isn\u2019t understood here; put it in quotes'],
      'quotes that don\u2019t end': ['architecture:\n  name: "x\n  rules:\n', 'line 2 can\u2019t be read: the quotes don\u2019t match'],
      'no rules': ['architecture:\n  name: x\n', 'there are no \u201crules\u201d in it'],
      'rules that are no list': ['architecture:\n  rules: all\n', 'its \u201crules\u201d aren\u2019t a list'],
      'nothing': ['# only a comment\n', 'line 1 can\u2019t be read: there is nothing in it'],
      'JSON with a mistake': ['{ "rules": [ }', 'it is neither YAML nor JSON']
    };
    for (const [what, [text, why]] of Object.entries(bad)) {
      await check(`${what}: it says why`, async () => { await takesRuleset(text, 'bad.yml'); equal(toasts(), [`bad.yml can\u2019t be used as a ruleset: ${why}. My "own" rules stays in use.`], 'the message'); });
    }
    await check('words that aren\u2019t known are named, not left out silently', async () => {
      await takesRuleset('architecture:\n  owner: me\n  rules:\n    - id: A\n      check: no cycles\n      sevrity: warning\n');
      equal(standardNotes().filter((note) => note.startsWith('In the ruleset')), ['In the ruleset, \u201cowner\u201d on line 2 isn\u2019t known, so it isn\u2019t used.', 'In the ruleset, \u201csevrity\u201d in A on line 6 isn\u2019t known, so it isn\u2019t used.'], 'the notes');
    });
  });

  test('Ruleset: in the comparison, the report and a refactoring', onDisk, async (check) => {
    await begin();
    await type(REGIONS);
    await takesRuleset(FOUR);
    const now = `${REGIONS}\n  X[Partner] --> P\n  O --> P\n  %% approved: ARCH-004 for O, P by Ann until 2099-06-30 because of the move`;
    await compares(REGIONS, now);
    await check('what a change breaks, and what it approves', () => {
      equal([changeTable()['Ruleset cases'], changeRows().slice(0, 2)], ['0 1 +1', ['Error | ARCH-001: External traffic must pass through the gateway | Broken by this change', 'Approved | ARCH-004 | A new approval']], 'the table and the rows');
      ok(aboutRow('Error | ARCH-001').startsWith('X \u2192 P goes around a gateway (line 13).') && aboutRow('Approved | ARCH-004').startsWith('By Ann until 2099-06-30: of the move'), `it says ${aboutRow('Error | ARCH-001')}`);
    });
    await check('the report says it first', async () => {
      const { text } = await output(() => act('copy'), 'the report');
      ok(text.includes('**This change breaks a rule of the ruleset ACME standards, version 3.**') && text.includes('## Ruleset ACME standards') && text.includes('| Ruleset cases | 0 | 1 | +1 |'), `the report is ${text}`);
    });
    await check('without the new link, it is kept', () => {
      act('without', opensRow('X \u2192 P'));
      equal([changeTable()['Ruleset cases'], changeRows().some((one) => one.startsWith('Error'))], ['0 0 0', false], 'the table and the rows');
      act('all');
    });
    await check('broken before as well isn\u2019t blamed on the change', async () => {
      await compares(now, `${now}\n  P --> N`);
      equal([changeTable()['Ruleset cases'], changeRows()[0]], ['1 1 0', 'Error | ARCH-001: External traffic must pass through the gateway | Broken before as well'], 'the table and the row');
    });
    await check('a refactoring says what it does to the ruleset', async () => {
      await type(chart('A[Order Service] -->|HTTP| B[Payment Service]'));
      await refactors('HTTP');
      ok(whatItDoes().includes('likely: Breaks ARCH-003 of ACME standards: Payment Service doesn\u2019t declare \u201cidempotent\u201d.'), `it says ${whatItDoes()}`);
      $('advice-cancel').click();
    });
  });

  test('Ruleset: values and numbers', { saved: {} }, async (check) => {
    await ready();
    // What a service says of itself, the check, and what is said: '' when it is kept.
    const cases = {
      'the same word': ['mode: async', 'must declare mode = async', ''],
      'in another case, and with more space': ['mode: "Fully  Async"', 'must declare mode is "fully async"', ''],
      'another word': ['mode: direct', 'must declare mode = async', 'Pay says \u201cmode: direct\u201d, and not \u201casync\u201d.'],
      'nothing': ['zone: a', 'must declare mode = async', 'Pay doesn\u2019t say its \u201cmode\u201d.'],
      'a number written in another way': ['peak: 5000', 'must declare peak = 5,000', ''],
      'below': ['peak: 4999', 'must declare peak below 5000', ''],
      'the limit itself is not below': ['peak: 5000', 'must declare peak below 5000', 'Pay says \u201cpeak: 5000\u201d, which isn\u2019t below 5000.'],
      'but at most': ['peak: 5000', 'must declare peak at most 5000', ''],
      'with commas and a unit': ['peak: 12,000 events/s', 'must declare peak below 5,000 events/s', 'Pay says \u201cpeak: 12,000 events/s\u201d, which isn\u2019t below 5,000 events/s.'],
      'a unit on one side only': ['peak: 200 ms', 'must declare peak above 100', ''],
      'other units': ['peak: 2 s', 'must declare peak below 100 ms', 'Pay says \u201cpeak: 2 s\u201d, which can\u2019t be compared with \u201c100 ms\u201d.'],
      'short for thousands': ['peak: 12k', 'must declare peak at least 12000', ''],
      'a point that could be either': ['peak: 5.000', 'must declare peak below 9000', 'Pay says \u201cpeak: 5.000\u201d, which can\u2019t be compared with \u201c9000\u201d.'],
      'a word for a number': ['peak: high', 'must declare peak below 9000', 'Pay says \u201cpeak: high\u201d, which can\u2019t be compared with \u201c9000\u201d.'],
      'decimals and less than nothing': ['peak: -1.5', 'must declare peak below -1.25', '']
    };
    for (const [what, [says, rule, expected]] of Object.entries(cases)) {
      await check(what, async () => {
        await type(`flowchart LR\n  A[Web] --> P[Pay]\n  P@{ ${says} }`);
        await takesRuleset(oneRule(`Pay ${rule}`));
        equal([standards()[0].split(' | ')[0], expected ? casesIn('R1') : []], expected ? ['Error', [expected]] : ['Kept', []], 'the rule and the case');
        if (expected && /says/.test(expected)) equal([...$('review-list').querySelectorAll('[data-act="rule-line"]')].map((b) => b.textContent), ['Line 3'], 'the line with the value');
      });
    }
    await check('a limit has to be a number', async () => {
      await takesRuleset(oneRule('Pay must declare peak below many'));
      ok(!standards()[0].startsWith('Kept'), `it says ${show(standards())}`);
    });
    await check('random numbers, against plain arithmetic', async () => {
      let seed = 20261223;
      const chance = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
      const OPS = { below: (a, b) => a < b, above: (a, b) => a > b, 'at least': (a, b) => a >= b, 'at most': (a, b) => a <= b, '=': (a, b) => a === b };
      const written = (n) => (chance(2) ? n.toLocaleString('en-US') : String(n));
      const seen = { kept: 0, broken: 0 };
      const all = Array.from({ length: 60 }, (_, i) => { const n = chance(3) ? chance(20) * 500 : chance(100000); return { i, n, limit: chance(3) ? n + (chance(3) - 1) * 500 : chance(100000), op: Object.keys(OPS)[chance(5)] }; }).filter((one) => one.limit >= 0);
      await type(['flowchart LR', ...all.map((one) => `  N${one.i}@{ peak: ${written(one.n)} }`)].join('\n'));
      await takesRuleset(`architecture:\n  rules:\n${all.map((one) => `    - id: R${one.i}\n      check: N${one.i} must declare peak ${one.op} ${written(one.limit)}\n`).join('')}`);
      const states = new Map(standards().map((row) => row.split(' | ')).map(([state, id]) => [id, state]));
      for (const one of all) { const isKept = OPS[one.op](one.n, one.limit); equal(states.get(`R${one.i}`), isKept ? 'Kept' : 'Error', `${one.n} ${one.op} ${one.limit}`); seen[isKept ? 'kept' : 'broken']++; }
      ok(seen.kept > 10 && seen.broken > 10, `too few of a kind: ${show(seen)}`);
      return show(seen);
    });
  });

  // Against plain searches, written here on their own, on random diagrams of elements with random kinds.
  test('Ruleset: random diagrams', { saved: {} }, async (check) => {
    await ready();
    let seed = 20261228;
    const chance = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    await type(chart('A --> B'));
    await takesRuleset('architecture:\n  rules:\n    - id: T\n      check: every external must go through a gateway\n    - id: A\n      check: no external may reach a store\n    - id: U\n      check: no external may use a store directly\n    - id: O\n      check: every store must have one user\n    - id: L\n      check: links between regions need approval\n    - id: D\n      check: every service must declare owner\n');
    const seen = { T: 0, A: 0, U: 0, O: 0, L: 0, D: 0, kept: 0 };
    await check('80 of them', async () => {
      for (let round = 0; round < 80; round++) {
        const size = 5 + chance(5);
        const all = Array.from({ length: size }, (_, i) => ({ i, kind: ['external', 'gateway', 'service', 'store', 'service', ''][chance(6)], owner: !chance(2), region: chance(3) }));
        const links = Array.from({ length: size + chance(size) }, () => { const a = chance(size); return [a, (a + 1 + chance(size - 1)) % size]; });
        const line = (e) => `N${e.i}${e.kind === 'store' ? '[(Data)]' : ''}${e.kind && e.kind !== 'store' ? `:::${e.kind}` : ''}`;
        const text = ['flowchart LR', ...[0, 1, 2].flatMap((r) => [...(r ? [`  subgraph Region ${r}`] : []), ...all.filter((e) => e.region === r).map((e) => `  ${line(e)}`), ...(r ? [`    X${r}`, '  end'] : [])]), ...all.filter((e) => e.owner).map((e) => `  N${e.i}@{ owner: ann }`), ...links.map(([a, b]) => `  N${a} --> N${b}`)].join('\n');
        const of = (kind) => all.filter((e) => e.kind === kind).map((e) => e.i);
        const isA = (i, kind) => all[i].kind === kind;
        const go = (from, isShut) => { const to = new Set([from]); for (const one of to) for (const [a, b] of links) if (a === one && !isShut(b)) to.add(b); to.delete(from); return to; };
        // Through: for each external, the first others that it goes to, except gateways and externals.
        const T = of('external').reduce((n, x) => n + new Set(links.filter(([a, b]) => a === x && !isA(b, 'gateway') && !isA(b, 'external')).map(([, b]) => b)).size, 0);
        const A = of('external').reduce((n, x) => n + [...go(x, () => false)].filter((i) => isA(i, 'store')).length, 0);
        const U = new Set(links.filter(([a, b]) => (isA(a, 'external') && isA(b, 'store')) || (isA(b, 'external') && isA(a, 'store'))).map((l) => [...l].sort().join())).size;
        const O = of('store').filter((s) => new Set(links.filter((l) => l.includes(s)).map(([a, b]) => (a === s ? b : a)).filter((i) => !isA(i, 'store'))).size > 1).length;
        const L = links.filter(([a, b]) => all[a].region && all[b].region && all[a].region !== all[b].region).length;
        const D = of('service').filter((i) => !all[i].owner).length;
        await type(text);
        const found = new Map(ruleRows().map((li) => [li.dataset.row.slice(5), Number((/^(\d+) case/.exec(li.querySelector('small').textContent) || [0, 0])[1])]));
        const got = Object.fromEntries(['T', 'A', 'U', 'O', 'L', 'D'].map((id) => [id, found.get(id)]));
        equal(got, { T, A, U, O, L, D }, `round ${round}: the cases in ${show(text)}`);
        for (const [id, n] of Object.entries(got)) if (n) seen[id]++; else seen.kept++;
      }
      ok(Object.values(seen).every((n) => n > 8), `too few of a kind: ${show(seen)}`);
      return show(seen);
    });
    await check('a large one takes little time', async () => {
      const text = 'flowchart LR\n' + Array.from({ length: 500 }, (_, i) => `  N${i}${i % 3 ? ':::service' : ':::external'} --> N${(i * 7 + 11) % 500}\n  N${i} --> N${(i + 1) % 500}`).join('\n');
      $('btn-review').click();
      await type(text);
      const t = performance.now();
      $('st-ruleset').click();
      const ms = Math.round(performance.now() - t);
      ok(ms < 4000, `the review opens in ${ms} ms`);
      return `the review opens in ${ms} ms`;
    });
  });

  /* ---------- What is a queue or a store ---------- */
  const kindRows = () => [...$('review-list').querySelectorAll('[data-row^="kind "]')];
  const kindText = (li) => `${li.querySelector('.rv-basis').textContent} | ${li.querySelector('b').textContent} | ${li.querySelector('small').textContent}`;
  // Those that are asked about, and with `isAll` those that are known as well.
  const kindsShown = (isAll = false) => { if (!isOpen('review')) $('btn-review').click(); const b = $('review-list').querySelector('[data-act="kinds"]'); if (b && (b.getAttribute('aria-expanded') === 'true') !== isAll) b.click(); return kindRows().map(kindText); };
  const opensKind = (title) => { const own = () => kindRows().find((li) => li.querySelector('b').textContent.includes(title)); ok(own(), `no ${title} in ${show(kindRows().map(kindText))}`); if (own().querySelector('.rv-row').getAttribute('aria-expanded') !== 'true') own().querySelector('.rv-row').click(); return own(); };
  const saysKind = (title, is) => rendered(() => opensKind(title).querySelector(`[data-act="confirm"][data-is="${is}"]`).click());
  const BUS = (form, more = '') => chart(`${form}; Orders -->|publishes| Bus; Bus -->|delivers| Payments${more}`);
  const TWO_RULES = 'architecture:\n  name: Test\n  rules:\n    - id: R1\n      check: every consumer must declare idempotent\n    - id: R2\n      check: every queue must declare durable\n';

  test('Ruleset: a diagram that says what it breaks', { saved: {} }, async (check) => {
    await ready();
    await type(BUS('Bus:::queue', '; %% breaks: R1, R2 because nobody has thought of repeats'));
    await takesRuleset(TWO_RULES);
    await check('is still broken, and the review says that it is meant so', () => {
      equal([standards().map((one) => one.split(' | ')[0]), standardNotes().filter((one) => one.includes('breaks'))], [['Error', 'Error'], ['Line 5 says that this diagram breaks R1 and R2, because nobody has thought of repeats. The rules count all the same.']], 'the rules and the note');
    });
  });

  test('Reading: a queue is one for all of the editor', { saved: {} }, async (check) => {
    await ready();
    await type(BUS('Bus'));
    await takesRuleset(TWO_RULES);
    // The rules, the numbers, the refactorings and what a failure reaches, for one way to draw it.
    const seenAs = async (form, more) => {
      await type(BUS(form, more));
      if (!isOpen('review')) $('btn-review').click();
      const rules = standards().map((one) => one.split(' | ')[0]), chain = valueOf('Longest chain of calls');
      await fails('Payments');
      const reach = reaches().map((one) => one.split(' | ')[0]);
      $('failure-close').click();
      await refactors('publishes');
      const offered = isOpen('modal-advice') ? wayTitles() : [];
      if (isOpen('modal-advice')) $('advice-cancel').click();
      return { rules, chain, reach, isBrokerOffered: offered.includes(BROKER) };
    };
    const QUEUE = { rules: ['Error', 'Error'], chain: 'none', reach: ['Waiting'], isBrokerOffered: false };
    for (const [what, form] of Object.entries({
      'its class': 'Bus:::queue', 'its type': 'Bus@{ type: queue }', 'its kind': 'Bus@{ kind: Message-Broker }', 'its shape': 'Bus@{ shape: h-cyl }', 'its name, in a cylinder': 'Bus[(Kafka)]', 'its name, in a box': 'Bus[Message broker]',
      'its name, as the editor itself draws it': 'Bus(["Event bus"])', 'its name and an arrow': 'Bus', 'a comment': 'Bus[Rail]; %% confirmed: Bus is a queue because it is our Kafka', 'a comment, against its shape': 'Bus[(Things)]; %% confirmed: Bus is a queue'
    })) await check(`by ${what}`, async () => equal(await seenAs(form), QUEUE, 'what they say'));
    await check('and something else is none for any of them', async () => {
      for (const form of ['Bus[Hub]', 'Bus@{ shape: h-cyl, type: service }', 'Bus[Kafka]; %% confirmed: Bus is neither']) {
        const { rules, reach } = await seenAs(form);
        equal([rules.filter((one) => one === 'Error'), reach], [[], ['Affected', 'Affected']], form);
      }
    });
    await check('by a list in the ruleset, and no longer without it', async () => {
      await takesRuleset(TWO_RULES.replace('  rules:', '  kinds:\n    broker: [Rail]\n  rules:'));
      equal(await seenAs('Bus[Rail]'), QUEUE, 'with it');
      await takesRuleset(TWO_RULES);
      equal((await seenAs('Bus[Rail]')).reach, ['Affected', 'Affected'], 'without it');
    });
  });

  test('Reading: what each thing is called', { saved: {} }, async (check) => {
    await ready();
    const NAMES = {
      queue: ['Order queue', 'Message broker', 'Kafka', 'Kafka cluster', 'RabbitMQ (prod)', 'Event Bus 2', 'Set-aside queue', 'Service bus<br/>hands on what comes in'], store: ['Orders DB', 'Order database', 'PostgreSQL', 'Data store', 'Standby database'],
      '': ['Queue worker', 'Kafka consumer', 'Order service<br/>publishes to Kafka', 'Database per service', 'DB migration', 'App store', 'Round table', 'Bookstore', 'Bus stop', 'Is one database?']
    };
    await check('the end of a name tells it, and what is done with one doesn\u2019t', async () => {
      const all = Object.values(NAMES).flat();
      await type(`flowchart LR\n${all.map((name, i) => `  N${i}["${name}"] --> X`).join('\n')}`);
      const first = (name) => name.split('<br/>')[0];
      equal(kindsShown(true).sort(), [...NAMES.queue.map((n) => `Name | ${n.split('<br/>')[0]} | A queue`), ...NAMES.store.map((n) => `Name | ${n} | A store`)].sort(), 'the list');
      equal(first(all[0]), 'Order queue', 'the first one');
    });
    await check('a name inside the text of a shape tells nothing', async () => {
      await type('flowchart LR\n  Queue[Waiting room] --> DB[Reception]\n  A{Is it in the queue} --> Queue');
      equal(kindsShown(true), [], 'the list');
    });
    await check('the button counts them, and says how each is known', async () => {
      await type('flowchart LR\n  A --> B:::queue\n  B --> C[(Data)]\n  A --> D[(More)]');
      kindsShown(false);
      equal($('review-list').querySelector('[data-act="kinds"]').textContent, 'Show what counts as a queue or a store (1 queue, 2 stores)', 'the button');
      equal(kindsShown(true), ['Declared | B | A queue', 'Shape | Data | A store', 'Shape | More | A store'], 'the list');
      equal(opensKind('B').querySelector('.rv-more p').textContent, 'Its class is \u201cqueue\u201d.', 'the reason');
    });
  });

  test('Reading: what isn\u2019t clear is asked', { saved: {} }, async (check) => {
    await ready();
    const LYING = BUS('Bus[(Bus)]');
    await type(LYING);
    await takesRuleset(TWO_RULES);
    await check('no rule that hangs on it is kept', () => {
      equal(kindsShown(), ['Question | Is Bus a queue? | It isn\u2019t clear from the diagram'], 'the question');
      equal([standards().map((one) => one.split(' | ')[0]), inBar()], [['Not certain', 'Not certain'], 'Test: 2 not checked'], 'the rules and the status bar');
      equal(opensRule('R1').querySelector('.rv-more p').textContent, 'It hangs on what Bus is, and that isn\u2019t clear: it is drawn as a cylinder, which mostly means a store, but it is called \u201cBus\u201d, and an arrow there says \u201cpublishes\u201d. If it is a queue, this is broken: Payments doesn\u2019t declare \u201cidempotent\u201d. Say what it is, as in \u201c%% confirmed: Bus is a queue\u201d.', 'the reason');
    });
    await check('the answer goes into the diagram, and all go by it', async () => {
      await saysKind('Bus', 'queue');
      equal(source(), `${LYING}\n  %% confirmed: Bus is a queue`, 'the text');
      equal([kindsShown(), standards().map((one) => one.split(' | ')[0])], [[], ['Error', 'Error']], 'the questions and the rules');
      equal(kindsShown(true), ['Confirmed | Bus | A queue'], 'the list');
    });
    await check('it can be taken out again', async () => {
      await rendered(() => opensKind('Bus').querySelector('[data-act="unconfirm"]').click());
      equal([source(), kindsShown().length], [LYING, 1], 'the text and the questions');
    });
    await check('a store, or neither, is an answer as well', async () => {
      await saysKind('Bus', 'store');
      equal([source().split('\n').pop().trim(), standards().map((one) => one.split(' | ')[0])], ['%% confirmed: Bus is a store', ['No case', 'No case']], 'the comment and the rules');
      await undo();
      await saysKind('Bus', '');
      equal([source().split('\n').pop().trim(), kindsShown(true)], ['%% confirmed: Bus is neither', ['Confirmed | Bus | Neither a queue nor a store']], 'the comment and the list');
    });
    await check('a rule that comes out the same either way isn\u2019t in doubt', async () => {
      await type(`${LYING}\n  Payments@{ idempotent: true }\n  Bus@{ durable: true }`);
      ok(!standards().some((one) => /Not certain|Error/.test(one)), show(standards()));
    });
    await check('a name alone is only a hint, and the failure panel says so', async () => {
      await type('flowchart LR\n  A --> B[Insurance broker]\n  B --> C');
      equal(kindsShown(), ['Question | Is Insurance broker a queue? | It isn\u2019t clear from the diagram'], 'the question');
      await fails('C');
      ok(reachNotes().some((one) => one.startsWith('It isn\u2019t clear what Insurance broker is, and a failure')), show(reachNotes()));
    });
    await check('two that say something different', async () => {
      for (const [text, says] of [['Bus@{ type: queue }; Bus:::database', 'Its type is \u201cqueue\u201d and its class is \u201cdatabase\u201d.'], ['Bus[Rail]; %% confirmed: Bus is a queue; %% confirmed: Bus is a store', 'Line 3 says that it is a queue and line 4 says that it is a store.'], ['Bus@{ shape: h-cyl, label: "Orders DB" }', 'It is drawn with Mermaid\u2019s shape for a queue, but it is called \u201cOrders DB\u201d.']]) {
        await type(BUS(text));
        equal(kindsShown().length, 1, `the questions for ${text}`);
        equal(kindRows().length && opensKind('Is ').querySelector('.rv-more p').textContent, says, text);
      }
    });
    await check('a name can be the first line of a label, without its tags', async () => {
      await type('flowchart LR\n  A --> B["<b>Tidings</b><br>keeps events for 7 days"]\n  B --> C\n  %% confirmed: Tidings is a queue');
      equal(kindsShown(true), ['Confirmed | Tidings | A queue'], 'the list');
    });
    await check('a comment that says nothing is told, with the reason', async () => {
      const said = async (comment) => { await type(BUS('Bus[Hub]', `; %% confirmed: ${comment}`)); kindsShown(); return standardNotes().filter((one) => one.includes('confirms')); };
      equal(await said('Paymens is a queue'), ['Line 5 confirms nothing: there is no \u201cPaymens\u201d in the diagram; is \u201cPayments\u201d meant?'], 'a wrong name');
      equal(await said('Bus is a thing'), ['Line 5 confirms nothing: \u201ca thing\u201d isn\u2019t known: it can be \u201ca queue\u201d, \u201ca store\u201d or \u201cneither\u201d.'], 'another kind');
      equal(await said('Bus'), ['Line 5 confirms nothing: write it as \u201cBus is a queue because \u2026\u201d.'], 'no kind');
    });
    await check('several at once, and with names in quotes', async () => {
      await type('flowchart LR\n  A["My rail"] --> B\n  C --> D\n  %% confirmed: "My rail", C are queues because they are');
      equal(kindsShown(true), ['Confirmed | My rail | A queue', 'Confirmed | C | A queue'], 'the list');
    });
  });

  test('Reading: random diagrams, one answer for the rules and the failures', { saved: {} }, async (check) => {
    await ready();
    await type(BUS('Bus'));
    await takesRuleset(TWO_RULES);
    const chance = (n) => Math.floor(Math.random() * n), pick = (list) => list[chance(list.length)];
    await check('who takes from what the rules call a queue isn\u2019t passed on by a failure', async () => {
      const seen = { queue: 0, other: 0 };
      for (let round = 0; round < 40; round++) {
        const form = pick(['Bus', 'Bus[Hub]', 'Bus[(Bus)]', 'Bus[Kafka]', 'Bus(["Night queue"])', 'Bus[[Rail]]', 'Bus@{ shape: h-cyl }']) + pick(['', '', '; Bus:::queue', '; Bus:::store', '; Bus:::service', '; Bus@{ type: broker }', '; Bus@{ type: service }', '; %% confirmed: Bus is a queue', '; %% confirmed: Bus is neither']);
        const arrows = [pick(['publishes', 'sends', '']), pick(['delivers', 'calls', ''])].map((says) => (says ? `-->|${says}|` : '-->'));
        const text = chart(`${form}; Orders ${arrows[0]} Bus; Bus ${arrows[1]} Payments`);
        await type(text);
        if (!isOpen('review')) $('btn-review').click();
        const isInRules = standards()[0].startsWith('Error');
        await fails('Payments');
        const passes = reaches().some((one) => one.includes('| Orders |'));
        $('failure-close').click();
        if (isInRules) equal(passes, false, `the failure going through a queue in ${show(text)}`);
        seen[isInRules ? 'queue' : 'other']++;
      }
      ok(seen.queue > 8 && seen.other > 5, `too few of a kind: ${JSON.stringify(seen)}`);
      return JSON.stringify(seen);
    });
  });

  test('Reading: in the comparison', onDisk, async (check) => {
    await begin();
    await check('that something counts as something else is told, however it was changed', async () => {
      await compares(BUS('Bus:::queue'), BUS('Bus:::queue', '; %% confirmed: Bus is neither because we say so'));
      ok(changeOf('No longer counts as a queue'), show(changeRows()));
      ok(aboutRow('No longer counts as a queue').includes('It counts as neither a queue nor a store, as line 5 says that it is neither a queue nor a store. Before, it counted as a queue, as its class is \u201cqueue\u201d.'), aboutRow('No longer counts as a queue'));
      await compares(BUS('Bus[Hub]'), BUS('Bus[Hub]; Bus:::queue'));
      ok(changeOf('Counts as a queue now'), show(changeRows()));
    });
    await check('and not when it is only drawn in another way', async () => {
      await compares(BUS('Bus:::queue'), BUS('Bus@{ shape: h-cyl }'));
      equal(changeRows().filter((one) => /ounts as/.test(one)), [], 'the rows about it');
    });
  });

  /* ---------- Comparing two versions ---------- */
  // What the panel shows: the table, and each row as "chip | title | line below".
  // Without the last part, on what a failure reaches: `fallRows` has that.
  const rowsOf = () => [...$('compare-list').querySelectorAll('[data-row]')].filter((li) => !li.dataset.row.startsWith('x'));
  const fallRows = () => [...$('compare-list').querySelectorAll('[data-row^="x"]')];
  const changeText = (li) => `${li.querySelector('.cp-chip').textContent} | ${li.querySelector('b').textContent} | ${li.querySelector('small').textContent}`;
  const changeRows = () => rowsOf().map(changeText);
  const changeTable = () => Object.fromEntries([...$('compare-list').querySelectorAll('.cp-table:not(.cp-numbers) tbody tr')].map((tr) => [tr.cells[0].textContent, [...tr.cells].slice(1).map((td) => td.textContent).join(' ')]));
  const changeNotes = () => [...$('compare-list').querySelectorAll('.rv-note')].map((one) => one.textContent);
  const changeOf = (text) => rowsOf().find((li) => changeText(li).includes(text));
  const act = (name, li = $('compare-list')) => li.querySelector(`[data-act="${name}"]`).click();
  const opensRow = (text) => { const li = changeOf(text); ok(li, `no row for ${text} in ${show(changeRows())}`); if (li.querySelector('[data-act="open"]').getAttribute('aria-expanded') !== 'true') act('open', li); return changeOf(text); };
  const aboutRow = (text) => opensRow(text).querySelector('.rv-more').innerText.replace(/\s+/g, ' ').trim();
  // Shows `now` in the editor, and compares it with the file that has `was`.
  const compares = async (was, now, name = 'approved.mmd') => {
    await setTo(now);
    await disk.write(name, was);
    window.showOpenFilePicker = async () => [new DiskFile(name)];
    if (!isOpen('compare')) $('btn-compare').click();
    if ($('compare-list').querySelector('[data-act="again"]')) act('again');
    const before = $('compare-list').innerHTML;
    act('file');
    await until(() => isOpen('modal-blocks') || ($('compare-list').innerHTML !== before && ($('compare-list').querySelector('table') || /can\u2019t be compared/.test($('compare-list').textContent))), 'the comparison');
  };
  test('Compare: a rule about a failure, and what gets around it', onDisk, async (check) => {
    await begin();
    const was = chart('%% rule: a failure of Payments must not reach Customer; Customer --> Orders; Orders -->|publishes| Bus:::queue; Bus --> Payments');
    await check('a change that lets it through breaks the rule of the version before', async () => {
      await compares(was, `${was.replace(/  %% rule.*\n/, '')}\n  Orders --> Payments`);
      equal(changeRows()[0], 'Broken | a failure of Payments must not reach Customer | Broken by this change', 'the first row');
      ok(aboutRow('a failure of Payments').includes('A failure of Payments reaches Customer: Customer depends on Orders and Orders on Payments'), aboutRow('a failure of Payments'));
    });
    await check('a mark that keeps it is told as a new exception', async () => {
      await compares(was, `${was}\n  Orders --> Payments\n  %% not essential: Payments for Orders because they can pay later`);
      equal(changeRows().filter((one) => /^(?:Broken|Marked)/.test(one)), ['Marked | Orders goes on without Payments | A new exception'], 'the rows');
      ok(aboutRow('Orders goes on without Payments').includes('The reason given: they can pay later'), aboutRow('Orders goes on without Payments'));
    });
    await check('and one that was there before isn\u2019t', async () => {
      await compares(`${was}\n  Orders --> Payments\n  %% not essential: Payments for Orders`, `${was}\n  Orders --> Payments\n  Orders --> Mail\n  %% not essential: Payments for Orders`);
      equal(changeRows().filter((one) => one.startsWith('Marked')), [], 'the rows');
    });
  });

  const BYPASS_RULE = '  %% rule: Client must go through Gateway to DB because it checks who is asking';
  const APPROVED = ['flowchart LR', BYPASS_RULE, '  Client --> Gateway', '  Gateway --> Orders', '  Orders --> DB[(Orders DB)]'].join('\n');
  const PROPOSED = APPROVED + '\n  Client -.-> Cache\n  Cache -.-> DB';

  test('Compare: a way around the gateway', onDisk, async (check) => {
    await begin();
    await check('without a version to compare with, it asks for one', async () => {
      await type(PROPOSED);
      $('btn-compare').click();
      equal([isOpen('compare'), $('btn-compare').getAttribute('aria-pressed'), [...$('compare-list').querySelectorAll('button')].map((b) => b.textContent)], [true, 'true', ['Checkpoints\u2026', 'Another file\u2026']], 'the panel');
    });
    await compares(APPROVED, PROPOSED);
    await check('the numbers', () => equal(changeTable(), { Elements: '4 5 +1', Links: '3 5 +2', 'Broken rules': '0 1 +1' }, 'the table'));
    await check('the rows, with the rule first', () => equal(changeRows(), [
      'Broken | Client must go through Gateway to DB | Broken by this change', 'Reading | New: shared store | DB', 'Added | Client \u2192 Cache | dotted', 'Added | Cache \u2192 DB | dotted', 'Added | Cache | Element'
    ], 'the rows'));
    await check('what was added stands out, and nothing else', () => {
      equal([...document.querySelectorAll('.ed-line.in-finding')].map((row) => [...row.parentNode.children].indexOf(row) + 1), [6, 7], 'the lines');
    });
    await check('the rule says which way breaks it, and why it is there', () => {
      const says = aboutRow('Broken |');
      ok(says.includes('This change breaks it. Client \u2192 Cache \u2192 DB goes around Gateway (lines 6 and 7). Its reason: it checks who is asking.') && says.includes('Before, line 2:'), `it says ${says}`);
    });
    await check('a row leads to its line', () => {
      act('line', opensRow('Cache \u2192 DB'));
      equal([$('code').selectionStart, $('code').selectionEnd], [PROPOSED.lastIndexOf('\n') + 1, PROPOSED.length], 'what is selected');
    });
    for (const link of ['Client \u2192 Cache', 'Cache \u2192 DB']) {
      await check(`without ${link}, the rule holds, and the text stays`, () => {
        act('without', opensRow(link));
        equal([changeTable(), source(), changeRows()], [{ Elements: '4 5 +1', Links: '3 4 +1', 'Broken rules': '0 0 0' }, PROPOSED, [...(link.startsWith('Client') ? ['Reading | New: shared store | DB'] : []), 'Added | Client \u2192 Cache | dotted', 'Added | Cache \u2192 DB | dotted', 'Added | Cache | Element']], 'the table, the text and the rows');
        ok(changeNotes().some((note) => note.startsWith(`As if ${link} wasn\u2019t there. Your text is as it was.`)), `it says ${changeNotes()}`);
        equal([changeOf(link).className.includes('is-out'), changeOf(link).querySelector('[data-act="without"]').getAttribute('aria-pressed')], [true, 'true'], 'the row');
        act('all');
        equal(changeTable()['Broken rules'], '0 1 +1', 'the broken rules after that');
      });
    }
    await check('taking a link out for good is an edit, which undo brings back', async () => {
      act('without', opensRow('Client \u2192 Cache'));
      act('cut', changeOf('Client \u2192 Cache'));
      await until(() => source() !== PROPOSED && $('st-rules').textContent === '1 rule kept', 'the edit');
      equal([source().includes('Client -.->'), $('st-rules').textContent, !!changeOf('Client \u2192 Cache'), changeTable().Links], [false, '1 rule kept', false, '3 4 +1'], 'the text, the rule, the row and the links');
      document.execCommand('undo');
      await until(() => source() === PROPOSED && isSettled(), 'the text to be back');
      await until(() => changeTable().Links === '3 5 +2', 'the comparison');
    });
    await check('it follows the text', async () => {
      await type(PROPOSED.replace('Client -.-> Cache', 'Gateway -.-> Cache'));
      equal([changeTable()['Broken rules'], !!changeOf('Added | Gateway \u2192 Cache')], ['0 0 0', true], 'the broken rules and the row');
      enter('flowchart LR\n  A[');
      await until(() => liveState() === 'error', 'the error');
      equal(changeNotes(), ['The comparison comes back once the diagram can be drawn.'], 'the note while there is an error');
      await type(PROPOSED);
      equal(changeTable().Links, '3 5 +2', 'the links after that');
    });
    await check('only one of the panels is open', () => {
      $('btn-review').click();
      equal([isOpen('compare'), isOpen('review')], [false, true], 'the panels');
      $('btn-compare').click();
      equal([isOpen('compare'), isOpen('review'), changeTable().Links], [true, false, '3 5 +2'], 'the panels, and the comparison that is kept');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', code: 'KeyG', altKey: true, bubbles: true, cancelable: true }));
      equal([isOpen('compare'), document.querySelectorAll('.ed-line.in-finding').length], [false, 0], 'the panel and the lines that stand out');
    });
  });

  // A change can't get around a rule by changing the rule, or the names in it.
  test('Compare: the rules of the version before count', onDisk, async (check) => {
    await begin();
    const cases = {
      'the rule taken out': [PROPOSED.replace(BYPASS_RULE + '\n', ''), /This version doesn\u2019t have the rule any more/],
      'the rule made softer': [PROPOSED.replace(' because it', ', ignoring dotted links because it'), /This version has another rule instead: \u201cClient must go through Gateway to DB, ignoring dotted links\u201d \(line 2\)/],
      'the rule about something else': [PROPOSED.replace('to DB because', 'to Orders because'), /This version has another rule instead/],
      'the gateway renamed, and its name given to another': [PROPOSED.replace(/Gateway(?=\n|  *-->)/g, 'Entrance["Gateway"]').replace('Client -.-> Cache', 'Client -.-> Gateway["Cache"]').replace('Cache -.-> DB', 'Gateway -.-> DB'), /goes around/],
      'the gateway taken out': [PROPOSED.replace('  Client --> Gateway\n  Gateway --> Orders', '  Client --> Orders'), /\u201cGateway\u201d isn\u2019t there any more/]
    };
    for (const [what, [now, says]] of Object.entries(cases)) {
      await check(`${what}: it is still broken`, async () => {
        await compares(APPROVED, now);
        equal(changeTable()['Broken rules'], '0 1 +1', 'the broken rules');
        const about = aboutRow('Client must go through Gateway to DB | Broken by this change');
        ok(says.test(about) && /This change breaks it/.test(about), `it says ${about}`);
      });
    }
    await check('taken out, but not broken: it says so', async () => {
      await compares(APPROVED, APPROVED.replace(BYPASS_RULE + '\n', ''));
      equal([changeRows(), changeTable()['Broken rules']], [['Taken out | Client must go through Gateway to DB | Rule taken out'], '0 0 0'], 'the rows and the broken rules');
      ok(aboutRow('Taken out').includes('It still holds. This version doesn\u2019t have the rule any more.'), `it says ${aboutRow('Taken out')}`);
    });
    await check('another reason, and a rule kept again', async () => {
      await compares(PROPOSED, APPROVED.replace('it checks who is asking', 'of the logs'));
      const about = aboutRow('Kept again |');
      ok(about.includes('It was broken, and holds now.') && about.includes('gives another reason'), `it says ${about}`);
    });
    await check('broken before as well is not blamed on the change', async () => {
      await compares(PROPOSED, PROPOSED + '\n  DB --> Backup');
      equal([changeRows()[0], changeTable()['Broken rules']], ['Broken | Client must go through Gateway to DB | Broken before as well', '1 1 0'], 'the row and the numbers');
    });
    await check('new rules and exceptions are named', async () => {
      const [cycle, shared] = ['flowchart LR\n  A --> B\n  C --> S[(Store)]', ''];
      await compares(cycle, `${cycle}\n  B --> A\n  B --> S\n  %% rule: A must not reach S\n  %% accepted: cycle A, B because they are one team${shared}`);
      equal(changeRows(), ['New rule | A must not reach S | It is broken', 'Fact | New: circular dependency | A, B', 'Reading | New: shared store | S', 'Accepted | cycle A, B | A new exception', 'Added | B \u2192 A | Link', 'Added | B \u2192 S | Link'], 'the rows');
      ok(aboutRow('Fact').includes('It is accepted: they are one team.'), `it says ${aboutRow('Fact')}`);
      ok(changeNotes().includes('The version before has no rules to check.'), `the notes are ${changeNotes()}`);
    });
    await check('a rule that couldn\u2019t be checked before is not said to hold', async () => {
      await compares('flowchart LR\n  %% rule: A must go through X\n  A --> B', 'flowchart LR\n  %% rule: A must go through X\n  A --> B\n  B --> X');
      equal(changeRows()[0], 'Not checked | A must go through X | Rule', 'the row');
    });
  });

  test('Compare: what kinds of change there are', onDisk, async (check) => {
    await begin();
    const f = (text) => 'flowchart LR\n' + text.split('; ').map((line) => `  ${line}`).join('\n');
    const cases = {
      'nothing, in another order and with other styles': ['A --> B; B --> C[Shop]', 'classDef hot fill:#f00; C[Shop]; B --> C; %% a comment; A --> B; class A hot', []],
      'an element and a link': ['A --> B', 'A --> B; B --> C', ['Added | B \u2192 C | Link', 'Added | C | Element']],
      'a link that is gone': ['A --> B; B --> C', 'A --> B; C', ['Removed | B \u2192 C | Link']],
      'turned around': ['A --> B', 'B --> A', ['Changed | B \u2192 A | Turned around']],
      'written the other way, but the same': ['A --> B', 'B <-- A', null],
      'both ways now': ['A --> B', 'A <--> B', ['Changed | A \u2194 B | Another direction']],
      'both ways, written from the other end': ['A <--> B', 'B <--> A', []],
      'no arrow any more': ['A --> B', 'A --- B', ['Changed | A \u2014 B | Another direction']],
      'dotted, with a text': ['A --> B', 'A -. asks .-> B', ['Changed | A \u2192 B | Link']],
      'one of two links between the same': ['A -->|reads| B; A -->|writes| B', 'A -->|writes| B', ['Removed | A \u2192 B | \u201creads\u201d']],
      'a second link between the same': ['A --> B', 'A --> B; A --> B', ['Added | A \u2192 B | Link']],
      'another label and shape': ['A[Shop] --> B', 'A[(Store)] --> B', ['Changed | A \u201cStore\u201d | Another shape', 'Changed | A | Another label']],
      'into a group': ['A --> B; subgraph G; B; end', 'A --> B; subgraph G; A; B; end', ['Moved | A | Into G']],
      'from one group to another, together': ['subgraph G; A; B; end; subgraph H; C; end', 'subgraph G; D; end; subgraph H; C; A; B; end', ['Added | D | Element in G', 'Moved | A and B | From G to H']],
      'a group that is gone': ['subgraph G; A --> B; end', 'A --> B', ['Removed | G | Group']],
      'a new group around them': ['A --> B', 'subgraph G[My group]; A --> B; end', ['Added | My group | Group', 'Moved | A and B | Into My group']],
      'groups without a name of their own, in another order': ['subgraph "One thing"; A; end; subgraph "Another"; B; end', 'subgraph "Another"; B; end; subgraph "One thing"; A; end', []],
      'a chain written apart': ['A --> B --> C & D', 'A --> B; B --> D; B --> C', []]
    };
    for (const [what, [was, now, rows]] of Object.entries(cases)) {
      if (!rows) continue;   // this one is no Mermaid
      await check(what, async () => {
        await compares(f(was), f(now));
        equal(changeRows().filter((row) => !/^(?:Fact|Reading|Gone) \|/.test(row)), rows, 'the rows');
        equal(changeNotes().includes('Nothing is different, apart from styles and comments.'), !rows.length, 'the note that nothing is different');
      });
    }
    await check('what a changed link was', async () => {
      await compares(f('A -->|asks| B'), f('A -. tells .-> B'));
      const says = aboutRow('Changed |');
      ok(says.includes('It is dotted now, was plain, and says \u201ctells\u201d now, was \u201casks\u201d.') && says.includes('Before, line 2: A -->|asks| B'), `it says ${says}`);
      await compares(f('A --> B'), f('B --> A'));
      ok(aboutRow('Turned around').includes('It was turned around: it was A \u2192 B.'), `it says ${aboutRow('Turned around')}`);
    });
    await check('a new name with the same label is taken for the same, until the user says no', async () => {
      const [was, now] = [f('Web --> DB[(Orders DB)]; Shop --> DB'), f('Web --> OrdersDB[(Orders DB)]; Shop --> OrdersDB')];
      await compares(was, now);
      equal([changeRows(), changeTable()], [['Likely | DB is now OrdersDB | Renamed'], { Elements: '3 3 0', Links: '2 2 0', 'Broken rules': '0 0 0' }], 'the rows and the numbers');
      ok(aboutRow('Likely').includes('Both have the same label, so they are taken for one element.'), `it says ${aboutRow('Likely')}`);
      act('apart', changeOf('Likely'));
      equal(changeRows().filter((row) => !/^(?:Reading|Gone)/.test(row)), ['Added | Web \u2192 OrdersDB | Link', 'Added | Shop \u2192 OrdersDB | Link', 'Added | OrdersDB \u201cOrders DB\u201d | Element', 'Removed | Web \u2192 DB | Link', 'Removed | Shop \u2192 DB | Link', 'Removed | DB \u201cOrders DB\u201d | Element'], 'the rows after that');
    });
    await check('so is one with the same links, but not one with a single link', async () => {
      await compares(f('A --> Bus; Bus --> C; Bus --> D'), f('A --> Broker; Broker --> C; Broker --> D'));
      equal(changeRows(), ['Likely | Bus is now Broker | Renamed'], 'the rows');
      await compares(f('A --> Bus'), f('A --> Broker'));
      equal(changeRows(), ['Added | A \u2192 Broker | Link', 'Added | Broker | Element', 'Removed | A \u2192 Bus | Link', 'Removed | Bus | Element'], 'the rows with a single link');
    });
    await check('a rule about a renamed element is still checked', async () => {
      const rule = '%% rule: Web must not reach DB; ';
      await compares(f(rule + 'Web --> Shop; Shop; DB[(Orders DB)]'), f('Web --> Shop; Shop --> OrdersDB[(Orders DB)]'));
      ok(aboutRow('Broken').includes('Web \u2192 Shop \u2192 OrdersDB leads there') && aboutRow('Broken').includes('OrdersDB is taken for DB here, as it is likely the same.'), `it says ${aboutRow('Broken')}`);
      act('apart', opensRow('Likely'));
      equal(changeRows()[0], 'Taken out | Web must not reach DB | Rule taken out', 'the rule, once they are two different ones');
      ok(aboutRow('Taken out').includes('\u201cDB\u201d isn\u2019t there any more.'), `it says ${aboutRow('Taken out')}`);
    });
  });

  test('Compare: with the saved version, and what can\u2019t be compared', onDisk, async (check) => {
    await begin();
    disk.permission = 'granted';
    await opensOther('orders.mmd', APPROVED);
    $('btn-compare').click();
    await check('the saved version, as it was when it was chosen', async () => {
      equal($('compare-list').querySelector('[data-act="saved"]').textContent, 'The saved version of \u201corders.mmd\u201d', 'the button');
      act('saved');
      await until(() => $('compare-list').querySelector('table'), 'the comparison');
      ok(changeNotes()[0].startsWith('Compared with the saved version of \u201corders.mmd\u201d.') && changeNotes().includes('Nothing is different, apart from styles and comments.'), `it says ${changeNotes()}`);
      await type(PROPOSED);
      equal(changeTable().Links, '3 5 +2', 'the links');
      save();
      await until(() => $('st-doc').textContent === 'Saved to file', 'the save');
      await type(PROPOSED + '\n  DB --> Backup');
      equal(changeTable().Links, '3 6 +3', 'the links after a save');
      ok(changeNotes()[0].startsWith('Compared with an earlier version of \u201corders.mmd\u201d.'), `it says ${changeNotes()[0]}`);
    });
    await check('another document ends it', async () => {
      await opensOther('reviews.mmd', REVIEWS);
      equal(isOpen('compare'), false, 'the panel');
      $('btn-compare').click();
      ok($('compare-list').querySelector('[data-act="saved"]').textContent.includes('reviews.mmd'), 'it isn\u2019t offered for the new one');
    });
    for (const [what, text, says] of [
      ['another kind of diagram', 'sequenceDiagram\n  A->>B: hi', 'it isn\u2019t a flowchart'], ['a text with an error', 'flowchart LR\n  A[', 'Mermaid can\u2019t read it'], ['an empty file', '  \n', 'it is empty']
    ]) {
      await check(`${what}: it says why, and offers another`, async () => {
        await compares(text, REVIEWS);
        const note = changeNotes()[0];
        ok(note.startsWith('\u201capproved.mmd\u201d can\u2019t be compared: ') && note.includes(says) && $('compare-list').querySelector('[data-act="file"]'), `it says ${note}`);
      });
    }
    await check('no file chosen changes nothing', async () => {
      window.showOpenFilePicker = async () => { throw new DOMException('Cancelled', 'AbortError'); };
      const before = $('compare-list').innerHTML;
      act('file');
      await wait(100);
      equal($('compare-list').innerHTML === before, true, 'the panel being as it was');
    });
    await check('a diagram of a Markdown file', async () => {
      await compares(`# Now\n\n\`\`\`mermaid\n${REVIEWS}\n\`\`\`\n\n# Before\n\n\`\`\`mermaid\n${ORDERS}\n\`\`\`\n`, REVIEWS, 'versions.md');
      blocks()[1].click();
      await until(() => $('compare-list').querySelector('table'), 'the comparison');
      ok(changeNotes()[0].startsWith('Compared with \u201cBefore\u201d in \u201cversions.md\u201d.'), `it says ${changeNotes()[0]}`);
      equal([changeRows(), disk.read('versions.md').includes(ORDERS)], [['Changed | A1 | Another label'], true], 'the rows, and the file');
    });
    await check('another kind of diagram here', async () => {
      await type('sequenceDiagram\n  A->>B: hi');
      equal(changeNotes(), ['Only flowcharts can be compared so far.'], 'the note');
    });
  });

  test('Compare: the report', onDisk, async (check) => {
    await begin();
    const today = new Date().toLocaleDateString('en-CA');
    await compares(APPROVED, PROPOSED);
    await check('as Markdown', async () => {
      const { text } = await output(() => act('copy'), 'the report');
      equal(text.split('\n'), [
        '# Changes in \u201cdiagram.mmd\u201d', '', `Compared with \u201capproved.mmd\u201d, on ${today}.`, '',
        '**This change breaks a rule of the version before.**', '',
        '| | Before | Now | Change |', '| --- | ---: | ---: | ---: |', '| Elements | 4 | 5 | +1 |', '| Groups | 0 | 0 | 0 |', '| Links | 3 | 5 | +2 |', '| Broken rules | 0 | 1 | +1 |', '',
        '## Rules of the version before', '',
        '- **Broken:** Client must go through Gateway to DB (lines 6, 7), broken by this change. This change breaks it. Client \u2192 Cache \u2192 DB goes around Gateway (lines 6 and 7). Its reason: it checks who is asking.', '',
        '## What stands out', '',
        '- **Reading:** New: shared store (lines 5, 7). Orders and Cache lead to DB (lines 5 and 7).', '',
        '## Added', '', '- **Added:** Client \u2192 Cache (line 6), dotted.', '- **Added:** Cache \u2192 DB (line 7), dotted.', '- **Added:** Cache (line 6).', '',
        '## What a failure reaches', '', '- **More:** If Orders DB fails, affects 4 now, 3 before. Only now: Cache (new).', '- **New:** If Cache fails, new, and affects 1. It affects Client.', '',
        '## In numbers', '', '| | Before | Now | Change | Now at |', '| --- | ---: | ---: | ---: | --- |',
        '| Highest fan-in | 1 | 2 | +1 | Orders DB, from Orders and Cache |', '| Highest fan-out | 1 | 2 | +1 | Client, to Gateway and Cache |', '| Cycles | none | none | 0 | No arrows lead back |',
        '| Longest chain of calls | 3 | 3 | 0 | Client \u2192 Gateway \u2192 Orders \u2192 Orders DB |', '| Largest blast radius | 3 | 4 | +1 | Orders DB, for 4 of 4 others |', '| Single points | none | none | 0 | None cuts others off |', '| Shared stores | 0 of 1 | 1 of 1 | +1 | DB |',
        '| Lines across boundaries | not said | not said |  | No groups are drawn |', '| Protocols named | not said | not said |  | No line names one |', '| Lines without words | 3 of 3 | 5 of 5 | +2 | Client \u2192 Gateway and 4 more |',
        '| Elements with a decision | not said | not said |  | The diagram names no decision |', '| Calls with failure handling | not said | not said |  | None of 3 says how |', '',
        'The longest chain takes for granted that each solid arrow waits for an answer. \u201cNot said\u201d means that the diagram says nothing about it, and not that there is none.', '',
        'This compares two drawings. It can\u2019t tell whether the system is built that way.', ''
      ], 'the report');
    });
    await check('a trial is called one', async () => {
      act('without', opensRow('Client \u2192 Cache'));
      const file = await output(() => act('download'), 'the file');
      ok(file.name === 'diagram-changes.md' && file.text.includes('**Only a trial:** as if Client \u2192 Cache wasn\u2019t there. The diagram still has it.') && file.text.includes('This change breaks no rule of the version before.'), `${file.name} has ${file.text}`);
    });
    await check('nothing in a name can become Markdown or HTML', async () => {
      await compares('flowchart LR\n  A', 'flowchart LR\n  A --> B["<img src=x> | *bold* `code` [link](x)"]');
      const { text } = await output(() => act('copy'), 'the report');
      ok(text.includes('B \u201c\\<img src=x\\> \\| \\*bold\\* \\`code\\` \\[link\\](x)\u201d'), `the report is ${text}`);
      ok(!$('compare-list').querySelector('img') && changeOf('Added | B').textContent.includes('<img src=x>'), 'the panel shows it as HTML');
    });
  });

  // Two versions made at random. What is different is known from how they were made, and the rules are checked
  // by the editor on the new version alone as well, as it has them too here.
  // A comparison that says nothing is taken for an approval, so what it can't be sure of has to be said.
  test('Compare: new circles beside known ones, and what isn\u2019t certain', onDisk, async (check) => {
    await begin();
    const both = (a, b) => `${a} --> ${b}; ${b} --> ${a}`;
    const TWO = chart([both('A', 'B'), both('C', 'D'), 'A --> C'].join('; '));
    const reported = async () => (await output(() => act('copy'), 'the report')).text;
    const circles = () => changeRows().filter((one) => /circular/.test(one));
    await check('one that shares its elements with two that were there', async () => {
      await compares(TWO, `${TWO}\n  C --> A`);
      equal(circles(), ['Fact | New: circular dependency | A, C'], 'the rows');
      ok(aboutRow('New: circular').startsWith('A \u2192 C \u2192 A (lines 6 and 7).'), aboutRow('New: circular'));
      await compares(`${TWO}\n  C --> A`, TWO);
      equal(circles(), ['Gone | No longer: circular dependency | A, C'], 'the rows the other way round');
    });
    await check('one arrow that closes many: some are named, and the others counted', async () => {
      const names = [...'ABCDE'];
      const down = chart(names.flatMap((a, i) => names.slice(i + 1).map((b) => `${a} --> ${b}`)).join('; '));
      await compares(down, `${down}\n  E --> A`);
      equal(circles(), ['Fact | New: circular dependency | A, E', 'Fact | New: circular dependency | B, E, A', 'Fact | New: circular dependency | C, E, A', 'Fact | New: circular dependency | D, E, A', 'New | 4 more circular dependencies | By the same changes'], 'the rows');
      ok((await reported()).includes('- **New:** 4 more circular dependencies, by the same changes.'), await reported());
    });
    await check('a new circle breaks the ruleset, though the old ones are approved', async () => {
      const approved = `${TWO}\n  %% approved: R1 for A, B by Ann until 2099-01-01 because so\n  %% approved: R1 for C, D by Ann until 2099-01-01 because so`;
      await takesRuleset(oneRule('no cycles'));
      $('btn-review').click();
      await compares(approved, `${approved}\n  C --> A`);
      equal([changeTable()['Ruleset cases'], changeRows()[0]], ['0 1 +1', 'Error | R1 | Broken by this change'], 'the table and the row');
      ok((await reported()).includes('**This change breaks a rule of the ruleset Test.**'), await reported());
    });
    await check('rules that can\u2019t be checked are told, in the panel and the report', async () => {
      await takesRuleset('architecture:\n  name: Ours\n  rules:\n    - id: A1\n      check: no cycles\n    - id: A2\n      description: Be good\n');
      $('btn-review').click();
      await compares(chart('A --> B; %% rule: A must not reach X'), chart('A --> B; B --> C; %% rule: A must not reach X'));
      const text = await reported();
      ok(changeNotes().includes('A2 of the ruleset Ours isn\u2019t checked in this version: the review says why.'), `the notes are ${show(changeNotes())}`);
      for (const line of ['This change breaks no rule of the version before that could be checked.', '**A rule of the version before couldn\u2019t be checked.**', 'This change breaks no rule of the ruleset Ours that could be checked.', '**Not checked:** A2 of the ruleset Ours isn\u2019t checked in this version.']) ok(text.split('\n').includes(line), `${line} isn\u2019t in ${text}`);
    });
    await check('a line that isn\u2019t drawn, and too many ways round, are told as well', async () => {
      await compares(chart('A --> B'), chart('A --> B; X["Set direction LR"] --> A; B --> C'));
      const text = await reported();
      ok(text.includes('**Not certain:** A line is missing from one of the drawings, so there can be more than this report says.') && text.includes('No rule of the ruleset Ours was found to be broken by this change.') && !/breaks no rule/.test(text), text);
      const names = Array.from({ length: 12 }, (_, i) => `N${i}`);
      const web = chart(names.flatMap((a) => names.filter((b) => b !== a).map((b) => `${a} --> ${b}`)).join('; '));
      await compares(chart('A --> B'), web);
      const many = await reported();
      ok(/\| Ruleset cases, at least \| 0 \| \d{3} \|  \|/.test(many) && many.includes('**Not certain:** There are more ways round than can be looked at, so there can be more than this report says.'), many.slice(0, 1500));
      await compares(web, `${web}\n  N0 --> Z`);
      const same = await reported();
      ok(!/breaks no rule/.test(same) && same.includes('No rule of the ruleset Ours was found to be broken by this change.') && same.includes('**Not certain:** There are more ways round'), same.slice(0, 1500));
      await compares(chart('A --> B'), web);
      ok(changeNotes().includes('There are more ways round than can be looked at, so there can be more differences.') && aboutRow('Error | A1').includes('There are more ways round than can be looked at, so these aren\u2019t all, and which ones are new isn\u2019t certain.'), `the notes are ${show(changeNotes())}`);
    });
  });
  test('Compare: random changes', onDisk, async (check) => {
    await begin();
    let seed = 20261224;
    const chance = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    const seen = { nothing: 0, broken: 0, kept: 0 };
    const text = ({ links, rules }) => ['flowchart LR', ...rules.map((r) => `  %% rule: ${r}`), ...links.map(([a, way, b]) => `  ${a} ${way} ${b}`)].join('\n');
    const sign = ([a, way, b]) => (way === '-->' || way === '-.->' ? `${a} \u2192 ${b}` : way === '<-->' ? `${[a, b].sort().join(' \u2194 ')}` : `${[a, b].sort().join(' \u2014 ')}`);
    const count = (list) => list.reduce((all, one) => all.set(one, (all.get(one) || 0) + 1), new Map());
    await check('60 of them', async () => {
      for (let round = 0; round < 60; round++) {
        const size = 4 + chance(5), name = () => `N${chance(size)}`;
        const link = () => { for (;;) { const [a, b] = [name(), name()]; if (a !== b) return [a, ['-->', '-->', '-->', '-.->', '<-->', '---'][chance(6)], b]; } };
        const was = { links: Array.from({ length: size + chance(size) }, link), rules: [] };
        const used = [...new Set(was.links.flatMap(([a, , b]) => [a, b]))];
        const some = () => used[chance(used.length)];
        for (let i = 0; i < 3; i++) { const [a, b, c] = [some(), some(), some()]; if (new Set([a, b, c]).size === 3) was.rules.push([`${a} must go through ${b} to ${c}`, `${a} must not reach ${c}`, 'no cycles', `${a} must go through ${b}`][chance(4)]); }
        was.rules = [...new Set(was.rules)];
        const now = { links: was.links.map((l) => [...l]), rules: was.rules };
        for (let k = chance(4); k > 0; k--) { if (chance(2)) now.links.splice(chance(now.links.length + 1), 0, link()); else if (now.links.length > 2) now.links.splice(chance(now.links.length), 1); }
        for (let k = now.links.length - 1; k > 0; k--) { const j = chance(k + 1); [now.links[k], now.links[j]] = [now.links[j], now.links[k]]; }
        const at = `round ${round}: ${show(text(was))} and ${show(text(now))}`;
        await compares(text(was), text(now));
        const table = changeTable();
        const [before, after] = [was, now].map(({ links }) => count(links.map(sign)));
        const extra = (a, b) => [...a].flatMap(([one, n]) => Array(Math.max(0, n - (b.get(one) || 0))).fill(one)).sort();
        const [more, less] = [extra(after, before), extra(before, after)];
        const names = ({ links }) => new Set(links.flatMap(([a, , b]) => [a, b]));
        equal([table.Links, table.Elements], [`${was.links.length} ${now.links.length} ${now.links.length === was.links.length ? 0 : now.links.length > was.links.length ? '+' + (now.links.length - was.links.length) : '\u2212' + (was.links.length - now.links.length)}`.trim(), `${names(was).size} ${names(now).size} ${(() => { const d = names(now).size - names(was).size; return d > 0 ? '+' + d : d < 0 ? '\u2212' + -d : 0; })()}`], `the numbers in ${at}`);
        const rows = changeRows();
        const told = (chip) => rows.filter((r) => r.startsWith(chip + ' |') && / [\u2192\u2194\u2014] /.test(r)).map((r) => { const [, title] = r.split(' | '); const m = / ([\u2194\u2014]) /.exec(title); return m ? title.split(m[0]).sort().join(m[0]) : title; }).sort();
        // A link that is only another way round now is one change, and not one more and one less.
        const turned = rows.filter((r) => /Turned around|Another direction/.test(r)).length;
        if (!rows.some((r) => r.startsWith('Likely'))) {
          equal([told('Added').length + turned, told('Removed').length + turned], [more.length, less.length], `the links added and removed in ${at}`);
          ok(told('Added').every((one) => more.includes(one)) && told('Removed').every((one) => less.includes(one)), `${show(rows)} in ${at}`);
          if (!more.length && !less.length) { seen.nothing++; equal(rows.filter((r) => !/^(?:Broken|Changed) /.test(r)), [], `the rows in ${at}`); }
        }
        const tip = $('st-rules').hidden ? '' : $('st-rules').dataset.tip;
        const own = (tip.match(/: broken/g) || []).length;
        // One that names an element that is gone can't be checked by the new version alone.
        if (!/not checked/.test(tip)) { equal(Number(table['Broken rules'].split(' ')[1]), own, `the broken rules in ${at}`); if (own) seen.broken++; else if (was.rules.length) seen.kept++; }
      }
      ok(seen.nothing > 4 && seen.broken > 10 && seen.kept > 5, `too few of a kind: ${JSON.stringify(seen)}`);
    });
    await check('a large one takes little time', async () => {
      const big = (n, more = '') => 'flowchart LR\n  %% rule: N0 must not reach N5\n' + Array.from({ length: n }, (_, i) => `  N${i} --> N${(i * 7 + 11) % n}\n  N${i} --> M${i % 40}`).join('\n') + more;
      await compares(big(600), big(600, '\n  N3 --> N9\n  Extra --> N4'));
      equal([changeTable().Links, changeRows().filter((r) => r.startsWith('Added')).length], ['1200 1202 +2', 3], 'the links and the rows');
      const t = performance.now();
      for (let i = 0; i < 5; i++) { $('btn-compare').click(); $('btn-compare').click(); }
      const ms = (performance.now() - t) / 5;
      ok(ms < 1500, `it takes ${Math.round(ms)} ms`);
    });
  });

  /* ---------- Both drawings, side by side ---------- */
  const inBefore = (id) => [...$('before-out').querySelectorAll(`[data-ast="${CSS.escape(id)}"]`)];
  const isBeforeDrawn = () => isOpen('before') && !!$('before-out').querySelector('svg') && !$('before').classList.contains('is-busy');
  const showsBoth = async () => { if (!isOpen('before')) act('beside'); await until(isBeforeDrawn, 'the version before'); };
  const heads = () => [$('before-name').textContent, ...['before-keys', 'now-keys'].map((id) => [...$(id).children].map((one) => one.textContent).join(', '))];
  // The colour that a shape has a glow in, or how faint it is: of the last mark that was put on it.
  const colourOn = (els) => { const last = els.flatMap((el) => el.getAnimations()).map((a) => a.effect.getKeyframes()[0]).pop(); return !last ? '' : last.filter && last.filter !== 'none' ? /--([\w-]+)/.exec(last.filter)[1] : `opacity ${last.opacity}`; };
  const coloursIn = (root) => Object.fromEntries([...new Set([...$(root).querySelectorAll('[data-ast]')].map((el) => el.dataset.ast))].sort().map((id) => [id, colourOn([...$(root).querySelectorAll(`[data-ast="${CSS.escape(id)}"]`)])]).filter(([, colour]) => colour));
  // Waits until nothing moves any more.
  const isStill = async () => { await wait(260); for (let last = '', same = 0; same < 3;) { await wait(30); const next = $('stage').style.transform + $('before-stage').style.transform; same = next === last ? same + 1 : 0; last = next; } };
  const zooms = () => ['stage', 'before-stage'].map((id) => Number(/scale\(([\d.e-]+)\)/.exec($(id).style.transform)[1]));
  const boxOf = (els) => { const all = els.map((el) => el.getBoundingClientRect()).filter((r) => r.width || r.height); return { left: Math.min(...all.map((r) => r.left)), top: Math.min(...all.map((r) => r.top)), right: Math.max(...all.map((r) => r.right)), bottom: Math.max(...all.map((r) => r.bottom)) }; };
  // How far the middle of a shape is from the middle of its canvas, across and down.
  const offMiddle = (canvas, els) => { const [a, b] = [$(canvas).getBoundingClientRect(), boxOf(els)]; return [(b.left + b.right) / 2 - (a.left + a.right) / 2, (b.top + b.bottom) / 2 - (a.top + a.bottom) / 2]; };
  const isWithin = (canvas, els) => { const [a, b] = [$(canvas).getBoundingClientRect(), boxOf(els)]; return b.left >= a.left && b.right <= a.right && b.top >= a.top && b.bottom <= a.bottom; };
  // Drags a canvas in steps, from its middle, and tells how far the other one went in the longest of them.
  const drags = (canvas, dx, dy, steps = 10) => {
    const el = $(canvas), box = el.getBoundingClientRect(), [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
    const other = canvas === 'viewport' ? 'before-stage' : 'stage';
    el.setPointerCapture = () => {};
    const send = (type, clientX, clientY) => el.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', button: 0, clientX, clientY, bubbles: true, cancelable: true }));
    const at = () => /translate\((-?\d+)px, (-?\d+)px\)/.exec($(other).style.transform).slice(1).map(Number);
    let most = 0, was = at();
    send('pointerdown', x, y);
    for (let i = 1; i <= steps; i++) { send('pointermove', x + dx * i / steps, y + dy * i / steps); const now = at(); most = Math.max(most, Math.hypot(now[0] - was[0], now[1] - was[1])); was = now; }
    send('pointerup', x + dx, y + dy);
    return most;
  };
  const wheels = (canvas, deltaY) => { const box = $(canvas).getBoundingClientRect(); $(canvas).dispatchEvent(new WheelEvent('wheel', { deltaY, clientX: (box.left + box.right) / 2, clientY: (box.top + box.bottom) / 2, bubbles: true, cancelable: true })); };
  const clickBefore = (els) => {
    $('before-view').setPointerCapture = () => {};
    for (const el of els.flatMap((one) => [one, ...one.querySelectorAll('*')])) {
      const box = el.getBoundingClientRect(), points = [[(box.left + box.right) / 2, (box.top + box.bottom) / 2]];
      if (el.getPointAtLength && el.getTotalLength() > 0) { const p = el.getPointAtLength(el.getTotalLength() / 2).matrixTransform(el.getScreenCTM()); points.unshift([p.x, p.y]); }
      for (const [clientX, clientY] of points) {
        const top = document.elementFromPoint(clientX, clientY);
        if (!top || !els.some((one) => one.contains(top))) continue;
        for (const type of ['pointerdown', 'pointerup']) top.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', button: 0, clientX, clientY, bubbles: true, cancelable: true }));
        return;
      }
    }
    throw new Error('there is no point to click at');
  };
  const PAID_WAS = chart('U[Customer] --> G[API Gateway]; G --> O[Order Service]; O --> P[Payment Service]; P --> D[(Payment Database)]; O --> N[Notification Service]; N --> M[Mail]');
  const PAID_NOW = chart('U[Customer] --> G[API Gateway]; G --> O[Order Service]; O -.->|publishes| Q[(Payment Queue)]; Q --> P[Payment Service]; P --> D[(Payment Database)]; O --> N[Notification Service]');

  test('Both: the version before beside this one', onDisk, async (check) => {
    await begin();
    await compares(PAID_WAS, PAID_NOW);
    await check('a button shows both, with the room of the text', async () => {
      equal([isOpen('before'), $('compare-list').querySelector('[data-act="beside"]').textContent, chosen('seg-layout')], [false, 'Show both drawings', 'split'], 'before that');
      await showsBoth();
      equal([isOpen('now-head'), $('compare-list').querySelector('[data-act="beside"]').textContent, chosen('seg-layout')], [true, 'Show only this version', 'preview'], 'after that');
      ok(squeeze($('before-out').textContent).includes('Mail') && !drawn('Mail'), 'the drawings aren\u2019t the two versions');
      equal(zooms()[0], zooms()[1], 'the zoom');
      for (const [canvas, out] of [['viewport', 'output'], ['before-view', 'before-out']]) ok(isWithin(canvas, [$(out).querySelector('svg')]), `not all of ${out} can be seen`);
      const [a, b] = ['before', 'canvas'].map((id) => $(id).getBoundingClientRect());
      ok(a.right <= b.left + 1 || a.bottom <= b.top + 1, 'the canvases lie over each other');
    });
    await check('what was removed is marked in the one before, what was added in this one, and what was changed in both', () => {
      equal(coloursIn('before-out'), { 'e:N>M': 'danger', 'e:O>P': 'danger', 'n:M': 'danger' }, 'the marks before');
      equal(coloursIn('output'), { 'e:O>Q': 'accent', 'e:Q>P': 'accent', 'n:Q': 'accent' }, 'the marks now');
      equal(heads(), ['\u201capproved.mmd\u201d', '3 removed', '3 added'], 'the words at the top');
    });
    await check('an open row stands out in both', () => {
      opensRow('Removed | O \u2192 P');
      equal([coloursIn('before-out'), coloursIn('output')], [{ 'e:O>P': 'danger' }, { 'n:O': 'fg-1', 'n:P': 'fg-1' }], 'a removed link');
      opensRow('Added | Q \u2192 P');
      equal([coloursIn('before-out'), coloursIn('output')], [{ 'n:P': 'fg-1' }, { 'e:Q>P': 'accent' }], 'an added link');
      act('open', changeOf('Added | Q \u2192 P'));
      equal(Object.keys(coloursIn('before-out')).length, 3, 'the marks once it is closed');
    });
    await check('a click in the version before opens its row, and chooses the same shape in both', async () => {
      clickBefore(inBefore('n:M'));
      equal([changeOf('Removed | M').querySelector('[data-act="open"]').getAttribute('aria-expanded'), isOpen('shape-tools'), colourOn(inBefore('n:M'))], ['true', false, 'accent'], 'one that is gone');
      await isStill();
      clickBefore(inBefore('n:P'));
      equal([isOpen('shape-tools'), glowing().includes('n:P'), colourOn(inBefore('n:P')), selected()], [true, true, 'accent', 'P[Payment Service]'], 'one that is still there');
      press('Escape');
      equal([isOpen('shape-tools'), colourOn(inBefore('n:P'))], [false, ''], 'after Escape');
      act('open', changeOf('Removed | M'));
    });
    await check('it follows the text while the version before stays', async () => {
      const was = $('before-out').innerHTML;
      await type(PAID_NOW + '\n  N --> M[Mail]');
      equal([heads(), coloursIn('before-out')], [['\u201capproved.mmd\u201d', '1 removed', '3 added'], { 'e:O>P': 'danger' }], 'the words and the marks');
      enter('flowchart LR\n  A[');
      await until(() => liveState() === 'error', 'the error');
      ok(isOpen('before') && isOpen('stale'), 'the drawings went away with an error');
      await type(PAID_NOW);
      equal([heads()[1], $('before-out').innerHTML.replace(/ style="[^"]*"/g, '') === was.replace(/ style="[^"]*"/g, '')], ['3 removed', true], 'the words, and the version before');
    });
    await check('another look is for both', async () => {
      const was = $('before-out').innerHTML;
      await pick('seg-look', 'handDrawn');
      await until(() => isBeforeDrawn() && $('before-out').innerHTML !== was && coloursIn('before-out')['n:M'], 'the version before in the other look');
      await pick('seg-look', 'classic');
      await until(() => isBeforeDrawn() && coloursIn('before-out')['n:M'], 'the look as it was');
    });
    await check('the text comes back with the end, and both with the comparison', async () => {
      await isDrafted();
      equal(saved().layoutMode, 'split', 'the layout in the draft, for the next time');
      $('btn-compare').click();
      equal([isOpen('before'), isOpen('now-head'), chosen('seg-layout'), Object.keys(coloursIn('output')).filter((id) => !glowing().includes(id) || id === 'n:Q')], [false, false, 'split', []], 'once the comparison is closed');
      $('btn-compare').click();
      await until(isBeforeDrawn, 'the version before');
      $('before-close').click();
      equal([isOpen('before'), isOpen('compare'), chosen('seg-layout')], [false, true, 'split'], 'after its own button');
      await showsBoth();
      choose('seg-layout', 'split');
      $('before-close').click();
      choose('seg-layout', 'preview');
      await showsBoth();
      $('before-close').click();
      equal(chosen('seg-layout'), 'preview', 'the layout that was there before');
      choose('seg-layout', 'split');
    });
    await check('a new diagram ends it', async () => {
      await showsBoth();
      command('file.new');
      await until(() => isOpen('modal-confirm'), 'the question about the text');
      await rendered(() => $('confirm-ok').click());
      equal([isOpen('before'), $('before-out').innerHTML, chosen('seg-layout')], [false, '', 'split'], 'what is left of it');
    });
  });

  test('Both: moving together', onDisk, async (check) => {
    await begin();
    // The same elements, but laid out in another order, so that they are elsewhere.
    const names = Array.from({ length: 14 }, (_, i) => `S${i}[Service number ${i}]`);
    const was = chart(names.map((one, i) => `${one} --> S${(i * 3 + 2) % 14}`).join('; '));
    const now = chart(`Edge[A new gateway in front] --> S0; Edge --> S5; ${names.map((one, i) => `${one} --> S${(i * 3 + 2) % 14}`).filter((_, i) => i !== 4).join('; ')}`);
    await compares(was, now);
    await showsBoth();
    const ids = [1, 6, 9, 12].map((i) => `n:S${i}`);
    const goesTo = async (canvas, els) => { for (let i = 0; i < 3; i++) { const [dx, dy] = offMiddle(canvas, els()); drags(canvas, -dx, -dy, 12); } await isStill(); };
    await check('what is in the middle of the one is in the middle of the other, whichever is moved', async () => {
      wheels('viewport', -900);
      await isStill();
      for (const id of ids) {
        await goesTo('viewport', () => shapes(id));
        ok(Math.hypot(...offMiddle('before-view', inBefore(id))) < 6, `${id} is ${offMiddle('before-view', inBefore(id)).map(Math.round)} off the middle before`);
        await goesTo('before-view', () => inBefore(ids[(ids.indexOf(id) + 1) % 4]));
        const next = ids[(ids.indexOf(id) + 1) % 4];
        ok(Math.hypot(...offMiddle('viewport', shapes(next))) < 6, `${next} is ${offMiddle('viewport', shapes(next)).map(Math.round)} off the middle now`);
      }
    });
    await check('nothing jumps at the start, or when the other one is taken', async () => {
      $('zoom-fit').click();
      await isStill();
      const steps = [];
      for (const canvas of ['viewport', 'before-view', 'viewport', 'before-view']) steps.push(Math.round(drags(canvas, 60, 24, 30)));
      ok(Math.max(...steps) < 30, `the other one went ${steps} pixels in one step of 2`);
      return `at most ${steps} pixels in a step of 2`;
    });
    await check('one zoom for both, from either of them', async () => {
      for (const [canvas, by] of [['viewport', -300], ['before-view', -300], ['before-view', 900], ['viewport', 200]]) {
        const [a] = zooms();
        wheels(canvas, by);
        const [b, c] = zooms();
        ok(b === c && (by < 0 ? b > a : b < a), `${canvas} by ${by}: from ${a} to ${b} and ${c}`);
      }
      $('before-view').focus();
      press('+', $('before-view'));
      await isStill();
      equal(zooms()[0], zooms()[1], 'the zoom by a key');
      press('0', $('before-view'));
      await isStill();
      for (const [canvas, out] of [['viewport', 'output'], ['before-view', 'before-out']]) ok(isWithin(canvas, [$(out).querySelector('svg')]), `not all of ${out} can be seen after fitting`);
    });
    await check('an open row brings what it is about into view in both', async () => {
      wheels('viewport', -2600);
      drags('viewport', 900, 900);
      await isStill();
      opensRow('Removed | S4 \u2192 S0');
      await isStill();
      ok(isWithin('before-view', inBefore('e:S4>S0')), 'the removed link can\u2019t be seen before');
      ok(isWithin('viewport', [...shapes('n:S4'), ...shapes('n:S0')]), 'its ends can\u2019t be seen now');
      opensRow('Added | Edge \u2192 S5');
      await isStill();
      ok(isWithin('viewport', shapes('e:Edge>S5')), 'the added link can\u2019t be seen now');
      ok(isWithin('before-view', inBefore('n:S5')), 'its end can\u2019t be seen before');
    });
    await check('wide ones are one above the other, and high ones side by side', async () => {
      const chain = (way) => `flowchart ${way}\n  ${Array.from({ length: 12 }, (_, i) => `W${i}[A service with a name]`).join(' --> ')}`;
      for (const [way, isAbove] of [['LR', true], ['TB', false]]) {
        await compares(chain(way), `${chain(way)}\n  W3 --> New`);
        await until(isBeforeDrawn, 'the version before');
        const [a, b] = ['before', 'canvas'].map((id) => $(id).getBoundingClientRect());
        equal([a.bottom <= b.top + 1, a.right <= b.left + 1], [isAbove, !isAbove], `whether ${way} is above and beside`);
      }
    });
    await check('nothing in common: it is still shown', async () => {
      await compares(chart('A --> B'), chart('X --> Y; Y --> Z'));
      await until(isBeforeDrawn, 'the version before');
      drags('viewport', 40, 30);
      drags('before-view', -40, -30);
      equal([heads(), zooms().every((z) => z > 0)], [['\u201capproved.mmd\u201d', '3 removed', '5 added'], true], 'the words and the zoom');
    });
    await check('its own theme, and an image from elsewhere', async () => {
      const asked = [];
      const seen = new PerformanceObserver((list) => asked.push(...list.getEntries().map((one) => one.name)));
      seen.observe({ type: 'resource' });
      await compares('%%{init: {"theme": "forest"}}%%\nflowchart LR\n  A@{ img: "https://example.com/a.png", label: "Logo" } --> B', chart('A --> B; B --> C'));
      await until(isBeforeDrawn, 'the version before');
      equal([$('before').dataset.backdrop, $('before-out').querySelectorAll('.held-image').length, asked.filter((one) => /example\.com/.test(one))], ['light', 1, []], 'the backdrop, the placeholder, and what was asked for');
      seen.disconnect();
    });
  });

  const bothTable = () => Object.fromEntries([...$('failure-list').querySelectorAll('.cp-table tbody tr')].map((tr) => [tr.cells[0].textContent, [...tr.cells].slice(1).map((td) => td.textContent).join(' ')]));
  const reachParts = () => { const parts = {}; let own = null; for (const li of $('failure-list').children) { if (li.className === 'rv-part') own = parts[li.textContent] = []; else if (li.dataset.row) own.push(reachText(li)); } return parts; };
  test('Both: the same failure in both versions', onDisk, async (check) => {
    await begin();
    await compares(PAID_WAS, PAID_NOW);
    const fallOf = (text) => fallRows().find((li) => changeText(li).includes(text));
    await check('the comparison names the failures that reach others than before', () => {
      equal(fallRows().map(changeText), [
        'New | If Payment Queue fails | New, and affects 3', 'Gone | If Mail fails | Taken out, and affected 4', 'Fewer | If Payment Service fails | Affects none now, 3 before', 'Fewer | If Payment Database fails | Affects 1 now, 4 before'
      ], 'the rows');
      act('open', fallOf('Payment Service'));
      ok(fallOf('Payment Service').querySelector('.rv-more').textContent.startsWith('No longer: Order Service, API Gateway and Customer.'), fallOf('Payment Service').querySelector('.rv-more').textContent);
      const own = Object.fromEntries(['n:P', 'n:O', 'n:G', 'n:U', 'n:N', 'n:M'].map((id) => [id, isOpen('before') ? colourOn(inBefore(id)) : '']));
      equal(Object.values(own).join(''), '', 'the version before, which isn\u2019t shown yet');
    });
    await check('from there, it is shown in both drawings', async () => {
      act('fail', fallOf('Payment Service'));
      await until(isBeforeDrawn, 'the version before');
      equal([isOpen('failure'), isOpen('compare'), bothTable()], [true, false, { Affected: '3 0 \u22123', Waiting: '0 1 +1', Idle: '1 1 0', 'Not reached': '2 4 +2', 'Elements in all': '7 7 0' }], 'the panels and the table');
      equal(reachParts(), {
        'It no longer reaches': ['Not reached | Customer | Was affected: Through API Gateway', 'Not reached | API Gateway | Was affected: Through Order Service', 'Not reached | Order Service | Was affected: Calls Payment Service'],
        'New elements it reaches': ['Waiting | Payment Queue | Messages pile up'], 'It reaches as before': ['Idle | Payment Database | Nothing uses it']
      }, 'the rows');
      ok(reachNotes()[0].startsWith('As if Payment Service failed. Of the 5 other elements in both versions, it no longer reaches 3.'), reachNotes()[0]);
      ok(reachNotes().some((note) => note.includes('so this doesn\u2019t say which version is better')), show(reachNotes()));
    });
    await check('with the colours of each', () => {
      equal([coloursIn('before-out'), coloursIn('output')], [
        { 'e:G>O': 'warn', 'e:O>P': 'warn', 'e:U>G': 'warn', 'n:D': 'opacity 0.35', 'n:G': 'warn', 'n:O': 'warn', 'n:P': 'danger', 'n:U': 'warn' }, { 'n:D': 'opacity 0.35', 'n:P': 'danger', 'n:Q': 'info' }
      ], 'the marks');
      equal(heads(), ['\u201capproved.mmd\u201d', '3 affected, 1 idle', '1 waiting, 1 idle'], 'the words at the top');
    });
    await check('each row has both reasons', () => {
      const about = [...opensReach('Order Service').querySelectorAll('.rv-more p')].map((p) => p.textContent);
      equal(about, ['Before: Order Service depends on Payment Service (line 4).', 'Now: It isn\u2019t reached.'], 'one that isn\u2019t reached any more');
      equal([...opensReach('Payment Queue').querySelectorAll('.rv-more p')].map((p) => p.textContent), ['Now: What is for Payment Service waits in it, for as long as it keeps messages (line 5).'], 'a new one');
    });
    await check('as a report', async () => {
      const { text } = await output(() => $('failure-list').querySelector('[data-act="copy"]').click(), 'the report');
      const today = new Date().toLocaleDateString('en-CA');
      equal(text.split('\n').slice(0, 16), ['# If Payment Service fails', '', `\u201cdiagram.mmd\u201d compared with \u201capproved.mmd\u201d, on ${today}.`, '', 'Of the 5 other elements in both versions, it no longer reaches 3.', '',
        '| | Before | Now | Change |', '| --- | ---: | ---: | ---: |', '| Affected | 3 | 0 | \u22123 |', '| Waiting | 0 | 1 | +1 |', '| Idle | 1 | 1 | 0 |', '| Not reached | 2 | 4 | +2 |', '| Elements in all | 7 | 7 | 0 |', '', '## It no longer reaches', ''], 'the start of the report');
      ok(text.includes('- **Order Service.** Before: Order Service depends on Payment Service (line 4). Now: It isn\u2019t reached.') && text.includes('It doesn\u2019t run your system'), text);
    });
    await check('its end leads back to the comparison, as it was', () => {
      press('Escape');
      equal([isOpen('failure'), isOpen('compare'), isOpen('before'), fallOf('Payment Service').querySelector('[data-act="open"]').getAttribute('aria-expanded')], [false, true, true, 'true'], 'the panels, and the row');
    });
    await check('what only the version before has can fail as well', async () => {
      clickBefore(inBefore('n:M'));
      altW();
      await until(() => isOpen('failure'), 'the panel');
      ok(reachNotes()[0].startsWith('As if Mail failed. It isn\u2019t in this version, so this failure can\u2019t happen here.'), reachNotes()[0]);
      equal([bothTable().Affected, bothTable()['Not reached'], heads().slice(1)], ['4 \u2013 ', '2 \u2013 ', ['4 affected', 'What fails isn\u2019t in it']], 'the table and the words');
      equal(Object.keys(reachParts()), ['It no longer reaches'], 'the parts');
      $('failure-close').click();
    });
    await check('and what only this one has', async () => {
      clickAt(pointOn('n:Q'));
      altW();
      await until(() => isOpen('failure') && reachNotes()[0].includes('Payment Queue'), 'the panel');
      ok(reachNotes()[0].includes('It wasn\u2019t in the version before, so there is nothing to compare this failure with.'), reachNotes()[0]);
      equal(bothTable().Affected, '\u2013 3 ', 'the table');
    });
    await check('a trial goes with it, and comes back', async () => {
      press('Escape');
      act('without', opensRow('Added | O \u2192 Q'));
      act('open', fallOf('Payment Queue') || fallRows()[0]);
      clickAt(pointOn('n:P'));
      altW();
      await until(() => isOpen('failure'), 'the panel');
      ok(reachNotes().includes('As if O \u2192 Q wasn\u2019t there now, as in the comparison.'), show(reachNotes()));
      equal(colourOn(shapes('e:O>Q')), 'opacity 0.2', 'the link that is left out');
      press('Escape');
      ok(changeNotes().some((note) => note.startsWith('As if O \u2192 Q wasn\u2019t there.')), show(changeNotes()));
      act('all');
    });
    await check('an arrow, all between two groups, and one that is the same in both', async () => {
      const groups = (more) => chart(`subgraph Edge; W[Web] --> G[Gateway]; end; subgraph Core; O[Orders]; S[Stock]; end; G --> O; G --> S${more}`);
      await compares(groups(''), groups('; O --> S'));
      await until(isBeforeDrawn, 'the version before');
      clickAt(pointOn('e:G>O'));
      altW();
      await until(() => isOpen('failure'), 'the panel');
      ok(reachNotes()[0].startsWith('As if nothing got from Gateway to Orders'), reachNotes()[0]);
      equal([bothTable().Affected, bothTable().Idle], ['2 2 0', '1 1 0'], 'one arrow');
      $('failure-list').querySelector('[data-act="wide"]').click();
      equal([bothTable().Affected, bothTable().Idle, reachNotes()[0].endsWith('For the 4 other elements that are in both versions, it makes no difference.')], ['2 2 0', '2 2 0', true], 'both arrows');
      $('failure-list').querySelector('[data-act="beside"]').click();
      equal([isOpen('before'), $('failure-list').querySelector('[data-act="beside"]').textContent, reaches().length], [false, 'Compare with the version before', 4], 'only this version');
      $('failure-close').click();
    });
    await check('a new name for it makes no difference', async () => {
      const f = (name) => chart(`A[Shop] --> ${name}[Broker]; B[Mail] --> ${name}; C[Log] --> ${name}`);
      await compares(f('Bus'), f('Broker'));
      equal(fallRows().map(changeText), [], 'the failures that differ');
      await showsBoth();
      clickAt(pointOn('n:Broker'));
      altW();
      await until(() => isOpen('failure'), 'the panel');
      equal([bothTable(), Object.keys(reachParts())], [{ Affected: '3 3 0', 'Not reached': '0 0 0', 'Elements in all': '4 4 0' }, ['It reaches as before']], 'the table and the parts');
    });
  });

  // Each version alone is checked against a search of its own above. So the two together have to say what each says alone.
  test('Both: random failures', onDisk, async (check) => {
    await begin();
    let seed = 20261225;
    const chance = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    const seen = { come: 0, gone: 0, other: 0, same: 0, added: 0, removed: 0 };
    await check('80 of them', async () => {
      for (let round = 0; round < 80; round++) {
        const size = 5 + chance(4);
        const shape = (i) => (i === 1 ? `N1[(N1)]` : i === 2 ? `N2[(N2 queue)]` : `N${i}`);
        const link = () => { const a = chance(size); return [a, (a + 1 + chance(size - 1)) % size]; };
        const links = Array.from({ length: size + chance(size) }, link);
        const text = (all, own) => ['flowchart LR', ...own.map((i) => `  ${shape(i)}`), ...all.map(([a, b]) => `  N${a} --> N${b}`)].join('\n');
        const all = Array.from({ length: size }, (_, i) => i);
        const out = chance(3) ? -1 : 3 + chance(size - 3);
        const after = links.filter(([a, b]) => a !== out && b !== out);
        for (let k = 1 + chance(3); k > 0; k--) { if (chance(2)) after.push(link().map((i) => (i === out ? 0 : i))); else after.splice(chance(after.length), 1); }
        const nowLinks = [...after.filter(([a, b]) => a !== b), ...(chance(2) ? [[size, 0]] : [])];
        const [was, now] = [text(links, all), text(nowLinks, all.filter((i) => i !== out))];
        const what = [0, 1, 2, 4][chance(4)];
        if (what === out) continue;
        const at = `round ${round}, N${what} in ${show(was)} and ${show(now)}`;
        const alone = async (one) => { await type(one); await fails(`  ${shape(what)}`, 3); const found = new Map(reachRows().map((li) => [li.dataset.row, li.querySelector('.cp-chip').textContent])); $('failure-close').click(); return found; };
        const [before, after2] = [await alone(was), await alone(now)];
        await compares(was, now);
        await showsBoth();
        cursorAt(`  ${shape(what)}`, 3);
        altW();
        await until(() => isOpen('failure'), 'the panel');
        const units = [...new Set([...all, ...nowLinks.flat()])].filter((i) => i !== what);
        const expected = { come: [], gone: [], other: [], same: [], added: [], removed: [] };
        for (const i of units) {
          const id = `n:N${i}`, [a, b] = [before.get(id), after2.get(id)];
          if (i === out) { if (a) expected.removed.push(id); } else if (i === size) { if (b) expected.added.push(id); }
          else if (a && b) expected[a === b ? 'same' : 'other'].push(id); else if (a) expected.gone.push(id); else if (b) expected.come.push(id);
        }
        const titles = { come: 'It reaches only now', gone: 'It no longer reaches', other: 'It reaches in another way', same: 'It reaches as before', added: 'New elements it reaches', removed: 'Elements it reached that are gone' };
        const got = Object.fromEntries(Object.keys(titles).map((kind) => [kind, []]));
        let own = null;
        for (const li of $('failure-list').children) { if (li.className === 'rv-part') own = Object.keys(titles).find((kind) => titles[kind] === li.textContent); else if (li.dataset.row) got[own].push(li.dataset.row.replace(/^gone /, '')); }
        for (const kind of Object.keys(titles)) { equal(got[kind].sort(), expected[kind].sort(), `${titles[kind]} in ${at}`); seen[kind] += got[kind].length; }
        for (const [title, chip] of [['Affected', 'Affected'], ['Waiting', 'Waiting'], ['Idle', 'Idle'], ['Limited', 'Limited']]) {
          const counts = [before, after2].map((one) => [...one.values()].filter((c) => c === chip).length);
          equal((bothTable()[title] || '0 0 0').split(' ').slice(0, 2).map(Number), counts, `${title} in ${at}`);
        }
        $('failure-close').click();
        $('btn-compare').click();
      }
      ok(Object.values(seen).every((n) => n > 2), `too few of a kind: ${show(seen)}`);
      return show(seen);
    });
    await check('a large one takes little time', async () => {
      const big = (n, more = '') => 'flowchart LR\n' + Array.from({ length: n }, (_, i) => `  N${i} --> N${(i * 7 + 11) % n}`).join('\n') + more;
      await compares(big(400), big(400, '\n  N3 --> N9\n  Extra --> N4'));
      await showsBoth();
      const took = (work) => { const t = performance.now(); work(); return Math.round(performance.now() - t); };
      wheels('viewport', -900);
      const step = took(() => drags('viewport', 200, 100, 50)) / 50;
      const row = took(() => act('open', changeOf('Added | N3 \u2192 N9')));
      ok(step < 30 && row < 1500, `a step takes ${step} ms, and a row opens in ${row} ms`);
      return `a step takes ${step} ms, and a row opens in ${row} ms`;
    });
  });

  /* ---------- Checkpoints ---------- */
  const altK = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', altKey: true, bubbles: true, cancelable: true }));
  const checkpointRows = () => [...$('checkpoints-list').querySelectorAll('[data-row]')];
  const checkpointNames = () => checkpointRows().map((li) => li.querySelector('b').textContent);
  // The names under each heading.
  const checkpointParts = () => { const parts = {}; let own = null; for (const li of $('checkpoints-list').children) { if (li.className === 'rv-part') own = parts[li.textContent] = []; else if (li.dataset.row) own.push(li.querySelector('b').textContent); } return parts; };
  const checkpointNote = () => ($('checkpoints-note').hidden ? '' : $('checkpoints-note').textContent);
  // What the database itself has.
  const keptCheckpoints = async () => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('mermaidac-checkpoints', 1); request.onupgradeneeded = () => request.result.createObjectStore('checkpoints'); request.onsuccess = () => resolve(request.result); request.onerror = reject; });
    const all = await new Promise((resolve) => { db.transaction('checkpoints').objectStore('checkpoints').getAll().onsuccess = (e) => resolve(e.target.result); });
    db.close();
    return all.sort((a, b) => a.at - b.at).map(({ name, note, text }) => ({ name, note, text }));
  };
  const listsCheckpoints = async () => { if (!isOpen('modal-checkpoints')) altK(); await until(() => isOpen('modal-checkpoints') && !/^Reading/.test($('checkpoints-list').textContent), 'the list'); };
  const keeps = async (name, note = '') => {
    await listsCheckpoints();
    clearToasts();
    $('checkpoint-name').value = name;
    $('checkpoint-note').value = note;
    $('checkpoint-form').requestSubmit();
    await until(() => toasts().includes(`Kept as \u201c${name}\u201d`) || checkpointNote(), 'the checkpoint');
  };
  const inCheckpoint = (name, what) => {
    const own = () => checkpointRows().find((li) => li.querySelector('b').textContent === name);
    ok(own(), `no checkpoint ${name} in ${show(checkpointNames())}`);
    if (own().querySelector('.rv-row').getAttribute('aria-expanded') !== 'true') act('open', own());
    return what ? own().querySelector(`[data-act="${what}"]`) : own();
  };
  const CK_ONE = 'flowchart LR\n  A[Shop] --> B[(Orders)]', CK_TWO = CK_ONE + '\n  A --> C[Mail]';
  const LONG_NAME = `Approved by the board <img src=x onerror="document.title='run'"> & "all" others, ${'with everything that was said about it, '.repeat(6)}\u{1F44D}\u{1F3FD}`;

  test('Checkpoints: a version kept under a name', onDisk, async (check) => {
    await begin();
    await type(CK_ONE);
    await check('it asks for a name, and keeps nothing without one', async () => {
      await listsCheckpoints();
      equal([document.activeElement.id, $('checkpoints-list').textContent], ['checkpoint-name', 'There are none yet.'], 'the focus and the list');
      $('checkpoint-name').value = '   ';
      $('checkpoint-form').requestSubmit();
      await wait(100);
      equal(await keptCheckpoints(), [], 'what was kept');
    });
    await check('it has exactly the text, and stays as it is while the diagram goes on', async () => {
      await keeps('Approved', 'Anna, for release 1');
      equal([await keptCheckpoints(), $('checkpoint-name').value, checkpointNote()], [[{ name: 'Approved', note: 'Anna, for release 1', text: CK_ONE }], '', ''], 'what was kept, the field and a message');
      equal(inCheckpoint('Approved').querySelector('.cp-chip').textContent, 'As now', 'the mark of the text that is open');
      $('checkpoints-close').click();
      await type(CK_TWO);
      await keeps('Proposed');
      equal([(await keptCheckpoints()).map((one) => one.text), checkpointParts(), !inCheckpoint('Approved').querySelector('.cp-chip')], [[CK_ONE, CK_TWO], { 'Of \u201cdiagram.mmd\u201d': ['Proposed', 'Approved'] }, true], 'the texts, the list and the mark');
    });
    await check('a long name stays whole, and is text', async () => {
      await keeps(LONG_NAME.trim(), LONG_NAME.trim());
      const row = inCheckpoint(LONG_NAME.trim());
      equal([row.querySelectorAll('img').length, row.querySelector('small').textContent.endsWith(LONG_NAME.trim()), (await keptCheckpoints())[2].name], [0, true, LONG_NAME.trim()], 'images, the note and the name');
    });
    await check('its name can be changed, its text can\u2019t', async () => {
      inCheckpoint(LONG_NAME.trim(), 'edit').click();
      const form = $('checkpoints-list').querySelector('form');
      equal([form.elements.name.value, document.activeElement === form.elements.name], [LONG_NAME.trim(), true], 'the field');
      form.elements.name.value = 'Second thoughts';
      form.elements.note.value = '';
      form.requestSubmit();
      await until(() => checkpointNames().includes('Second thoughts'), 'the new name');
      equal((await keptCheckpoints())[2], { name: 'Second thoughts', note: '', text: CK_TWO }, 'what was kept');
    });
    await check('it is there to compare with, by its name and time', async () => {
      inCheckpoint('Approved', 'compare').click();
      await until(() => isOpen('compare') && $('compare-list').querySelector('table'), 'the comparison');
      const stamp = /^Compared with the checkpoint \u201cApproved\u201d of (\d{4}-\d\d-\d\d \d\d:\d\d)\./.exec(changeNotes()[0]);
      ok(stamp && Math.abs(new Date(stamp[1].replace(' ', 'T')) - Date.now()) < 180000, changeNotes()[0]);
      equal([isOpen('modal-checkpoints'), changeRows()], [false, ['Added | A \u2192 C | Link', 'Added | C \u201cMail\u201d | Element']], 'the list, and the rows');
      const { text } = await output(() => act('copy'), 'the report');
      ok(text.includes(`Compared with the checkpoint \u201cApproved\u201d of ${stamp[1]}, on `), text.slice(0, 300));
    });
    await check('the comparison offers those with another text by itself', async () => {
      act('again');
      equal([...$('compare-list').querySelectorAll('button')].map((b) => b.textContent.replace(/, \d{4}.*/, '')), ['\u201cApproved\u201d', 'All 3 checkpoints\u2026', 'Another file\u2026'], 'the choices');
      act('checkpoint');
      await until(() => $('compare-list').querySelector('table'), 'the comparison');
      equal(changeRows().length, 2, 'the rows');
      act('checkpoints');
      ok(isOpen('modal-checkpoints'), 'the list isn\u2019t open');
      $('checkpoints-close').click();
      $('btn-compare').click();
    });
    await check('opened again, it is a diagram of its own, and nothing is lost', async () => {
      await isDrafted();
      await listsCheckpoints();
      await rendered(() => inCheckpoint('Approved', 'draft').click());
      const day = new Date().toLocaleDateString('en-CA');
      equal([source(), $('doc-name').textContent, isOpen('modal-checkpoints'), isOpen('modal-confirm'), asideTitle()], [CK_ONE, `diagram-approved-${day}.mmd`, false, false, '\u201cdiagram.mmd\u201d is kept'], 'the diagram, and the one before');
      await type(CK_ONE + '\n  B --> Z');
      await isDrafted();
      equal((await keptCheckpoints())[0].text, CK_ONE, 'the checkpoint after an edit');
      $('aside-open').click();
      await until(() => source() === CK_TWO, 'the diagram before');
    });
    await check('as a file, it has exactly its text, and replaces none', async () => {
      const day = new Date().toLocaleDateString('en-CA'), name = `diagram-approved-${day}.mmd`;
      await disk.write(`folder/${name}`, 'mine');
      window.showDirectoryPicker = async () => { disk.permission = 'granted'; return new DiskFolder('folder', 'folder'); };
      await listsCheckpoints();
      clearToasts();
      inCheckpoint('Approved', 'file').click();
      equal(await putsCopy(), name, 'the name offered');
      await until(() => toasts().some((t) => t.startsWith('Saved as')), 'the file');
      equal([disk.read(`folder/${name}`), disk.read(`folder/${name.replace('.mmd', '-2.mmd')}`), isOpen('modal-checkpoints')], ['mine', CK_ONE, true], 'the file that was there, the new one, and the list');
    });
    await check('removing asks first', async () => {
      inCheckpoint('Second thoughts', 'remove').click();
      await until(() => isOpen('modal-confirm'), 'the question');
      ok($('confirm-title').textContent === 'Remove the checkpoint \u201cSecond thoughts\u201d?' && $('confirm-body').textContent.includes('can\u2019t be brought back'), $('confirm-body').textContent);
      $('confirm-cancel').click();
      await wait(50);
      equal((await keptCheckpoints()).length, 3, 'after Cancel');
      inCheckpoint('Second thoughts', 'remove').click();
      await until(() => isOpen('modal-confirm'), 'the question');
      $('confirm-ok').click();
      await until(() => checkpointRows().length === 2, 'the row to go');
      equal([(await keptCheckpoints()).map((one) => one.name), source()], [['Approved', 'Proposed'], CK_TWO], 'what is left, and the diagram');
      press('Escape');
      equal(isOpen('modal-checkpoints'), false, 'the list after Escape');
    });
    await isDrafted();
  }, async (check) => {
    await begin();
    await check('they outlast a restart, and belong to this diagram still', async () => {
      await listsCheckpoints();
      equal(checkpointParts(), { 'Of \u201cdiagram.mmd\u201d': ['Proposed', 'Approved'] }, 'the list');
      $('checkpoints-close').click();
    });
    await check('for another diagram, they are under others', async () => {
      command('file.new');
      await until(() => isOpen('modal-confirm'), 'the question about the text');
      await rendered(() => $('confirm-ok').click());
      await listsCheckpoints();
      equal(checkpointParts(), { 'Of other diagrams': ['Proposed', 'Approved'] }, 'the list');
      $('checkpoints-close').click();
    });
    await check('a file that is opened again has its own by its name', async () => {
      await disk.write('shop.mmd', CK_ONE);
      window.showOpenFilePicker = async () => [new DiskFile('shop.mmd')];
      const opens = async () => { command('file.open'); await wait(100); if (isOpen('modal-confirm')) $('confirm-ok').click(); await until(() => $('doc-name').textContent === 'shop.mmd' && isSettled(), 'the file'); };
      await opens();
      await keeps('In the file');
      $('checkpoints-close').click();
      command('file.new');
      await until(() => $('doc-name').textContent === 'diagram.mmd', 'the new diagram');
      await opens();
      await listsCheckpoints();
      equal(checkpointParts(), { 'Of \u201cshop.mmd\u201d': ['In the file'], 'Of other diagrams': ['Proposed', 'Approved'] }, 'the list');
      $('checkpoints-close').click();
    });
    await check('any kind of diagram can be kept, also one with an error, and an empty one can\u2019t', async () => {
      await type('sequenceDiagram\n  Anna->>Ben: hi');
      await keeps('A sequence');
      equal([inCheckpoint('A sequence', 'compare'), inCheckpoint('A sequence').querySelector('.rv-more p').textContent], [null, '2 lines, kept from \u201cshop.mmd\u201d. Only flowcharts can be compared so far.'], 'the button, and what is said');
      $('checkpoints-close').click();
      enter('flowchart LR\n  A[');
      await until(() => liveState() === 'error', 'the error');
      await keeps('Not ready');
      equal((await keptCheckpoints()).pop(), { name: 'Not ready', note: '', text: 'flowchart LR\n  A[' }, 'the one with an error');
      $('checkpoints-close').click();
      enter('');
      await wait(300);
      await listsCheckpoints();
      equal($('checkpoint-keep').disabled, true, 'whether nothing can be kept');
      $('checkpoints-close').click();
    });
    await check('one with an error can be opened, and is told of when it is compared', async () => {
      await type(CK_ONE);
      await listsCheckpoints();
      inCheckpoint('Not ready', 'compare').click();
      await until(() => /can\u2019t be compared/.test($('compare-list').textContent), 'the reason');
      ok(changeNotes()[0].includes('the checkpoint \u201cNot ready\u201d') && changeNotes()[0].includes('Mermaid can\u2019t read it'), changeNotes()[0]);
    });
  });

  test('Checkpoints: when the browser doesn\u2019t keep them', { saved: {} }, async (check) => {
    await ready();
    await type(CK_ONE);
    const { put, get } = IDBObjectStore.prototype;
    const isTheirs = (store) => store.name === 'checkpoints';
    const refused = async () => {
      await keeps('Approved', 'by Anna');
      ok(checkpointNote().startsWith('\u201cApproved\u201d couldn\u2019t be kept') && checkpointNote().includes('Save this version as a file'), `it says ${checkpointNote()}`);
      equal([checkpointRows().length, $('checkpoint-name').value, $('checkpoint-note').value, $('checkpoint-keep').disabled, toasts().some((t) => t.startsWith('Kept'))], [0, 'Approved', 'by Anna', false, false], 'the list, what was typed, the button, and a message that it was kept');
      $('checkpoints-close').click();
    };
    await check('a full storage is told, and what was typed stays', async () => {
      IDBObjectStore.prototype.put = function (...args) { if (isTheirs(this)) throw new DOMException('Full', 'QuotaExceededError'); return put.apply(this, args); };
      await refused();
    });
    await check('so is one that takes it and doesn\u2019t have it', async () => {
      IDBObjectStore.prototype.put = function (...args) { return isTheirs(this) ? this.count() : put.apply(this, args); };
      await refused();
    });
    await check('or has another text', async () => {
      IDBObjectStore.prototype.put = put;
      IDBObjectStore.prototype.get = function (...args) { return isTheirs(this) ? this.count() : get.apply(this, args); };
      await keeps('Approved');
      ok(checkpointNote().startsWith('\u201cApproved\u201d couldn\u2019t be kept'), `it says ${checkpointNote()}`);
      IDBObjectStore.prototype.get = get;
      $('checkpoints-close').click();
    });
    await check('once it works again, it is kept', async () => {
      const before = (await keptCheckpoints()).length;
      await keeps('Approved again');
      equal([checkpointNames().includes('Approved again'), (await keptCheckpoints()).length], [true, before + 1], 'the list and what was kept');
      $('checkpoints-close').click();
    });
    await check('a new name doesn\u2019t bring back one that was removed a moment ago', async () => {
      await listsCheckpoints();
      inCheckpoint('Approved again', 'edit').click();
      const db = await new Promise((resolve) => { indexedDB.open('mermaidac-checkpoints', 1).onsuccess = (e) => resolve(e.target.result); });
      await new Promise((resolve) => { const all = db.transaction('checkpoints', 'readwrite'); all.objectStore('checkpoints').clear(); all.oncomplete = resolve; });
      db.close();
      const form = $('checkpoints-list').querySelector('form');
      form.elements.name.value = 'Back again';
      form.requestSubmit();
      await until(() => checkpointNote(), 'the message');
      await until(() => !checkpointRows().length, 'the row to go');
      equal([checkpointNote(), await keptCheckpoints()], ['This checkpoint is gone: it was removed in another tab.', []], 'the message, and what is kept');
      $('checkpoints-close').click();
    });
  });
  test('Checkpoints: without a storage', { before: () => { Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Access is denied', 'SecurityError'); } }); } }, async (check) => {
    await ready();
    if (isOpen('modal-start')) press('Escape');
    await check('it says so at once', async () => {
      altK();
      await until(() => checkpointNote(), 'the message');
      ok(checkpointNote().startsWith('The checkpoints can\u2019t be read now') && checkpointNote().includes('Save a copy'), checkpointNote());
    });
  });

  /* ---------- Decisions (ADRs) ---------- */
  // A stand-in for a folder with Markdown files. It outlasts a reload like the files do, and asks for permission again.
  class AdrFolder extends DiskFolder {
    async queryPermission() { return disk.permission; }
    async requestPermission() { disk.asked++; if (disk.answer === 'granted') disk.permission = 'granted'; return disk.answer; }
    async *entries() {
      if (disk.permission !== 'granted') throw new DOMException('Not allowed', 'NotAllowedError');
      const start = `disk:${this.path}/`, folders = new Set();
      for (const key of Object.keys(sessionStorage).filter((one) => one.startsWith(start)).sort()) {
        const [name, ...rest] = key.slice(start.length).split('/');
        if (rest.length) { if (!folders.has(name)) { folders.add(name); yield [name, new AdrFolder(name, `${this.path}/${name}`)]; } continue; }
        yield [name, { kind: 'file', name, getFile: async () => {
          adrs.reads++;
          if (adrs.held === name) throw new DOMException('It is held', 'NotReadableError');
          return new File([sessionStorage.getItem(key)], name, { lastModified: Number(sessionStorage.getItem(`at:${key}`)) });
        } }];
      }
    }
  }
  const adrs = {
    reads: 0, held: '', at: 1.7e12,
    write(name, text) { const key = `disk:adr/${name}`; sessionStorage.setItem(key, text); sessionStorage.setItem(`at:${key}`, String(Date.now() + adrs.at++ % 1000)); },
    remove(name) { sessionStorage.removeItem(`disk:adr/${name}`); }
  };
  const useAdrs = () => {
    useDisk();
    window.showDirectoryPicker = async () => { disk.permission = 'granted'; return new AdrFolder('adr', 'adr'); };
    const { put } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.put = function (record, ...rest) { return put.call(this, record && record.handle instanceof AdrFolder ? { ...record, handle: { adrFolder: record.handle.path } } : record, ...rest); };
    const result = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'result');
    Object.defineProperty(IDBRequest.prototype, 'result', { configurable: true, get() {
      const value = result.get.call(this);
      return value && value.handle && value.handle.adrFolder ? { ...value, handle: new AdrFolder(value.handle.adrFolder, value.handle.adrFolder) } : value;
    } });
  };
  const withAdrs = { saved: { showStart: true }, before: useAdrs };
  // In Firefox, the files of the test before can still be there.
  const beginEmpty = async () => { for (const key of Object.keys(sessionStorage)) if (/^(?:at:)?disk:/.test(key)) sessionStorage.removeItem(key); await begin(); };
  const altA = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', altKey: true, bubbles: true, cancelable: true }));
  const opensDecisions = async () => { if (!isOpen('decisions')) { if (document.activeElement) document.activeElement.blur(); altA(); await until(() => isOpen('decisions'), 'the panel'); } };
  // Opens the folder by the panel.
  const takesFolder = async () => {
    await opensDecisions();
    clearToasts();
    act('folder', $('decisions-list'));
    await until(() => toasts().length, 'the folder, or a message');
  };
  const decisionRows = () => [...$('decisions-list').querySelectorAll('[data-row]')];
  const decisionText = (li) => `${li.querySelector('.cp-chip').textContent} | ${li.querySelector('b').textContent} | ${li.querySelector('small').textContent}`;
  const decided = () => decisionRows().map(decisionText);
  const decisionNotes = () => [...$('decisions-list').querySelectorAll('.rv-note')].map((one) => one.textContent.trim());
  const opensDecision = (id) => {
    const own = () => decisionRows().find((li) => li.querySelector('b').textContent.split(':')[0] === id);
    ok(own(), `no row for ${id} in ${show(decided())}`);
    if (own().querySelector('[data-act="decision"]').getAttribute('aria-expanded') !== 'true') act('decision', own());
    return own();
  };
  // The table of a decision, and what is said above it.
  const factsOf = (id) => { const li = opensDecision(id); return Object.fromEntries([...li.querySelectorAll('dt')].map((dt) => [dt.textContent, [...dt.nextElementSibling.querySelectorAll('li')].map((one) => one.textContent).join(' | ') || dt.nextElementSibling.textContent])); };
  const saidOf = (id) => [...opensDecision(id).querySelectorAll('.ad-says')].map((p) => p.textContent);
  const decisionBar = () => ($('st-decisions').hidden ? null : $('st-decisions').textContent);
  const ADR14 = `---
status: accepted
date: 2026-12-23
assumes:
  - Order Service must go through "Message broker" to Payment Service
  - Payment Service must declare confirmation = asynchronous
  - Order Service must declare peak below 5000
revisit: Ordering requirements change
---

# ADR-014: Adopt asynchronous communication

## Context and Problem Statement

Orders wait for the payment provider.

## Considered Options

* REST
* Database polling
* A message broker

## Decision Outcome

Decouple **payment processing**, because:

* orders go on when payments are down,
  also at night
* [the provider](https://example.com) is slow

### Consequences

- Eventual consistency
- A broker to run
`;
  const BROKERED = ['flowchart LR', '  O[Order Service] -->|Publish| Q@{ shape: h-cyl, label: "Message broker" }', '  Q -->|Consume| P[Payment Service]', '  O@{ peak: 3000 }', '  P@{ confirmation: asynchronous }'].join('\n');
  const DIRECT = ['flowchart LR', '  O[Order Service] -->|HTTP| P[Payment Service]', '  O@{ peak: 3000 }', '  P@{ confirmation: immediate }'].join('\n');
  const LINKED = `${BROKERED}\n  %% decision: ADR-014 for "Message broker"`;

  test('Decisions: from a shape to its ADR, and to one that needs another look', withAdrs, async (check) => {
    await beginEmpty();
    adrs.write('0014-adopt-asynchronous-communication.md', ADR14);
    await type(BROKERED);
    await check('at first there is nothing in the way', () => {
      clickAt(pointOn('n:Q'));
      equal([$('shape-decisions').hidden, decisionBar()], [true, null], 'the button and the status bar');
      press('Escape');
    });
    await check('the panel offers to open the folder, and an example', async () => {
      await opensDecisions();
      equal([[...$('decisions-list').querySelectorAll('button')].map((b) => b.textContent), decisionNotes()], [['Open their folder', 'get an example', 'Weigh alternatives'], ['About Message broker.', 'No decision is linked to it.']], 'the buttons and the notes');
      await takesFolder();
      equal(toasts(), ['adr: 1 decision'], 'the message');
      press('Escape');
      ok(!isOpen('decisions'), 'Escape leaves it open');
    });
    await check('a decision is linked to the picked shape, in a comment', async () => {
      clickAt(pointOn('n:Q'));
      equal([$('shape-decisions').hidden, $('shape-decisions').textContent], [false, 'Decisions'], 'the button');
      $('shape-decisions').click();
      await until(() => isOpen('decisions'), 'the panel');
      const form = $('decisions-list').querySelector('form');
      equal([form.querySelector('label').firstChild.data, [...form.elements.adr.options].map((o) => o.textContent)], ['Link a decision to Message broker', ['ADR-014: Adopt asynchronous communication']], 'the form');
      await rendered(() => form.querySelector('button').click());
      equal([source(), decided(), decisionBar()], [`${BROKERED}\n  %% decision: ADR-014 for Q`, ['Holds | ADR-014: Adopt asynchronous communication | All 3 assumptions hold'], '1 decision'], 'the text, the row and the status bar');
    });
    await check('its table', () => {
      equal(factsOf('ADR-014'), {
        Status: 'accepted', Rationale: 'Decouple payment processing, because: orders go on when payments are down, also at night; the provider is slow', Alternatives: 'REST; Database polling; A message broker', Consequences: 'Eventual consistency; A broker to run',
        Assumptions: '\u2713 Holds: Order Service must go through "Message broker" to Payment Service | \u2713 Holds: Payment Service must declare confirmation = asynchronous | \u2713 Holds: Order Service must declare peak below 5000',
        'Revisit when': 'Ordering requirements change', About: 'Message broker', File: '0014-adopt-asynchronous-communication.md'
      }, 'the facts');
      equal(markOn('n:Q') !== '', true, 'the mark in the drawing');
    });
    await check('the requirement changes', async () => {
      await type(LINKED.replace('asynchronous', 'immediate'));
      equal([decided(), decisionBar(), $('st-decisions').classList.contains('is-error')], [['Reconsider | ADR-014: Adopt asynchronous communication | Payment Service says \u201cconfirmation: immediate\u201d, and not \u201casynchronous\u201d.'], '1 decision: 1 to reconsider', true], 'the row and the status bar');
      equal(saidOf('ADR-014'), ['It assumes \u201cPayment Service must declare confirmation = asynchronous\u201d. Payment Service says \u201cconfirmation: immediate\u201d, and not \u201casynchronous\u201d. That is on line 5.'], 'what it says');
      equal([...opensDecision('ADR-014').querySelectorAll('[data-act="line"]')].map((b) => b.textContent), ['Line 5', 'Line 6'], 'the lines');
    });
    await check('the load grows', async () => {
      await type(LINKED.replace('3000', '6,000 events/s'));
      equal(saidOf('ADR-014'), ['It assumes \u201cOrder Service must declare peak below 5000\u201d. Order Service says \u201cpeak: 6,000 events/s\u201d, which isn\u2019t below 5000. That is on line 4.'], 'what it says');
    });
    await check('the broker is taken out', async () => {
      await type(`${DIRECT}\n  %% decision: ADR-014 for "Message broker"`);
      equal(saidOf('ADR-014'), [
        'It assumes \u201cOrder Service must go through "Message broker" to Payment Service\u201d. O \u2192 P goes around \u201cMessage broker\u201d (line 2). There is no \u201cMessage broker\u201d in the diagram.',
        'It assumes \u201cPayment Service must declare confirmation = asynchronous\u201d. Payment Service says \u201cconfirmation: immediate\u201d, and not \u201casynchronous\u201d. That is on line 4.',
        'It is about \u201cMessage broker\u201d (line 5), and there is no \u201cMessage broker\u201d in the diagram.'
      ], 'what it says');
    });
    await check('a value that isn\u2019t given is a doubt, and no contradiction', async () => {
      await type(LINKED.replace('  O@{ peak: 3000 }\n', ''));
      equal([decided()[0].split(' | ')[0], saidOf('ADR-014'), decisionBar()], ['Not certain', ['Whether \u201cOrder Service must declare peak below 5000\u201d holds can\u2019t be told. Order Service doesn\u2019t say its \u201cpeak\u201d.'], '1 decision: 1 not certain'], 'the row, the words and the status bar');
    });
    await check('what the diagram doesn\u2019t show is neither', async () => {
      await type('flowchart LR\n  O[Order Service] --> Q[Message broker]\n  O@{ peak: 3000 }\n  %% decision: ADR-014 for Q');
      equal([decided(), decisionBar()], [['Linked | ADR-014: Adopt asynchronous communication | Of 3 assumptions, 1 holds and 2 can\u2019t be seen in this diagram'], '1 decision'], 'the row and the status bar');
      ok(factsOf('ADR-014').Assumptions.includes('Not shown here: Payment Service must declare confirmation = asynchronous There is no \u201cPayment Service\u201d in the diagram.'), `the facts are ${show(factsOf('ADR-014'))}`);
    });
    await check('with a line that isn\u2019t drawn, nothing is said to hold', async () => {
      await type(`${LINKED}\n  A["Set direction LR"] --> B`);
      equal([decided()[0].split(' | ')[0], saidOf('ADR-014')], ['Not certain', ['A line is missing from the drawing, so whether its assumptions hold isn\u2019t certain.']], 'the row and what it says');
    });
    await check('the link is taken out again', async () => {
      await type(LINKED);
      opensDecision('ADR-014');
      await rendered(() => act('unlink', decisionRows()[0]));
      equal([source(), decided(), decisionBar()], [BROKERED, [], null], 'the text, the rows and the status bar');
    });
    await check('an arrow has decisions too', async () => {
      await type(DIRECT);
      cursorAt('HTTP');
      altA();
      await until(() => $('decisions-list').querySelector('form'), 'the form');
      equal($('decisions-list').querySelector('label').firstChild.data, 'Link a decision to Order Service \u2192 Payment Service', 'the form');
      await rendered(() => $('decisions-list').querySelector('form button').click());
      ok(source().endsWith('\n  %% decision: ADR-014 for O to P'), `the text is ${source()}`);
      equal(factsOf('ADR-014').About, 'Order Service to Payment Service', 'what it is about');
      await type(source().replace('O[Order Service] -->|HTTP| P', 'P -->|HTTP| O[Order Service]\n  P'));
      ok(saidOf('ADR-014').includes('It is about \u201cOrder Service to Payment Service\u201d (line 6), and no arrow leads from Order Service to Payment Service.'), `it says ${show(saidOf('ADR-014'))}`);
    });
    await check('of two comments, the one about the shape is taken out', async () => {
      await type(`${BROKERED}\n  %% decision: ADR-014 for O\n  %% decision: ADR-014 for P`);
      clickAt(pointOn('n:P'));
      $('shape-decisions').click();
      await until(() => decisionNotes()[0] === 'About Payment Service.', 'the shape');
      opensDecision('ADR-014');
      await rendered(() => act('unlink', decisionRows()[0]));
      equal(source(), `${BROKERED}\n  %% decision: ADR-014 for O`, 'the text');
      press('Escape');
      await opensDecisions();
    });
    await check('its assumptions can speak of the kinds in a ruleset', async () => {
      adrs.write('0018-kinds.md', '---\nstatus: accepted\nassumes: every worker must declare tier = gold\n---\n# Kinds\n');
      await takesFolder();
      await type('flowchart LR\n  A[Mill] --> B[Lathe]\n  A@{ tier: silver }\n  %% decision: 18');
      const own = [decisionBar()];
      await takesRuleset('architecture:\n  kinds:\n    worker: [Mill]\n  rules:\n    - id: R\n      check: no cycles\n');
      own.push(decisionBar());
      $('review-list').querySelector('[data-act="no-ruleset"]').click();
      own.push(decisionBar());
      equal(own, ['1 decision', '1 decision: 1 to reconsider', '1 decision'], 'the status bar before, with it and after');
      await opensDecisions();
    });
    await check('names in all kinds of comments', async () => {
      const about = {
        '%% decision: ADR-014': ['ADR-014', 'The whole diagram'], '%% decision: adr-14 for O, P': ['ADR-014', 'Order Service and Payment Service'], '%% Decision: 14: for "Order Service" to Q': ['ADR-014', 'Order Service to Message broker'],
        '%%decision: ADR 0014 for S': ['ADR-014', 'S']
      };
      for (const [comment, [id, expected]] of Object.entries(about)) {
        await type(`${BROKERED}\n  subgraph S\n    Z[Zone]\n  end\n  ${comment}`);
        equal([decided().length, factsOf(id).About], [1, expected], comment);
      }
      await type(`${BROKERED}\n  %% decision: we took a broker because it is faster`);
      equal([decided(), decisionNotes().slice(-1), decisionBar()], [[], ['Line 6 names no decision: write it as \u201cADR-014 for Broker\u201d.'], null], 'a comment in plain words');
      await type(`${BROKERED}\n  %% decision: ADR-099 for Q`);
      equal(saidOf('ADR-099'), ['It isn\u2019t among the decisions in \u201cadr\u201d.'], 'one that isn\u2019t there');
    });
    await check('only for flowcharts, and it says so', async () => {
      await type('sequenceDiagram\n  A->>B: Hi\n  %% decision: ADR-014 for A');
      equal([decisionNotes()[0], decisionBar()], ['Decisions can only be linked in flowcharts so far.', null], 'the note and the status bar');
    });
  });

  test('Decisions: how ADRs are written', withAdrs, async (check) => {
    await beginEmpty();
    const passed = '2020-01-31';
    const files = {
      '0001-nygard.md': '# 1. Record decisions\n\nDate: 2016-02-12\n\n## Status\n\nAccepted\n\n## Context\n\nWe need to.\n\n## Decision\n\nWe will write them down.\n\n## Consequences\n\nSee above.\n',
      '0002-old-spelling.md': '# 2. Use scripts\n\n## Status\n\nSuperceded by [3. Use a tool](0003-madr2.md)\n\n## Decision\n\nScripts.\n',
      '0003-madr2.md': '# Use a tool\n\n* Status: accepted <!-- optional -->\n* Deciders: Ann\n* Date: 2020-01-01\n\n## Considered Options <!-- optional -->\n\n* A tool\n* None\n\n## Decision Outcome\n\nChosen option: "A tool", because it is **there**.\n\n### Positive Consequences <!-- optional -->\n\n* Less work\n',
      '0004-no-status.md': '---\nparent: Decisions\nnav_order: 4\n---\n# Use Dashes\n\n## Context and Problem Statement\n\nWhich?\n\n## Decision Outcome\n\nDashes.\n',
      '0005-windows.md': '\uFEFF---\r\nstatus: "superseded by ADR-0123"\r\n---\r\n\r\n# Use *Windows* line ends\r\n\r\n## Decision Outcome\r\n\r\nYes.\r\n',
      '0006-broken-head.md': '---\nstatus: accepted\ntags: [a, b\n---\n# Odd head\n\n## Decision\n\nYes.\n',
      '0007-look-again.md': `---\nstatus: accepted\nrevisit: ${passed}\n---\n# Look again\n`,
      '0008-proposed.md': '---\nstatus: proposed\n---\n# Not yet\n',
      '0009-prose.md': '# 9. In words\n\n## Status\n\nAccepted\n\n## Assumptions\n\n- The team stays small\n- Order Service must declare peak below 5000\n\n## Decision\n\nYes.\n',
      '0010-odd-status.md': '---\nstatus: on ice\n---\n# Odd status\n',
      '0011-code.md': '---\nstatus: accepted\n---\n# With code\n\n## Decision Outcome\n\nThis.\n\n```yaml\n# no heading\nstatus: rejected\n```\n',
      '0012-choose-a-template.md': '---\nstatus: accepted\n---\n# Choose a template\n',
      '0013-replaces.md': '# 13. One that replaces another\n\n## Status\n\nAccepted\n\nSupercedes [2. Use scripts](0002-old-spelling.md)\n\n## Decision\n\nYes.\n',
      '0015-by-its-file.md': '# 15. Replaced\n\n## Status\n\nSuperseded by [the new way](./0013-replaces.md)\n\n## Decision\n\nNo.\n',
      'adr016-at-the-top.md': '---\nid: adrs-adr016\ntitle: \'ADR016: Titled at the top\'\n---\n\n## Decision\n\nYes.\n',
      '20200925-day-as-number.md': '# Day as number\n\n- Status: accepted\n\n## Decision Outcome\n\nYes.\n',
      '2026-10-01-by-date.md': '---\nstatus: accepted\n---\n# By date\n',
      '2026-10-02-by-date-too.md': '---\nstatus: deprecated\n---\n# By date too\n',
      'more/deeper/0020-deeper.md': '---\nstatus: rejected\n---\n# Deeper\n',
      'with-id.md': '---\nid: SEC-7\nstatus: accepted\nassumes: One gateway for all\n---\n# With an id\n',
      '0120-later.md': '# 120. Later\n\n## Status\n\nUndecided\n\n## Decision\n\nOpen.\n', '0121-by-number.md': '---\nstatus: superseded by ADR-0120 on 2 May\n---\n# By number\n',
      '0014-first.md': ADR14, '0014-second.md': ADR14.replace('Adopt', 'Avoid'),
      'README.md': '# Decisions\n\nAll of them.\n', '0000-template.md': '# {short title}\n\n## Decision Outcome\n', 'adr-template.md': '---\nstatus: accepted\n---\n# Title\n', '0098-x.md': '# [short title]\n\n* Status: [proposed | accepted]\n\n## Decision\n', '01-introduction.md': '# 1. Introduction\n\nSome text.\n', 'notes.txt': 'status: accepted',
      '.git/0030-hidden.md': ADR14, 'node_modules/x/0031-package.md': ADR14
    };
    for (const [name, text] of Object.entries(files)) adrs.write(name, text);
    adrs.write('0040-large.md', `${ADR14}${'x'.repeat(210 * 1024)}`);
    adrs.write('a/b/c/d/0041-too-deep.md', ADR14);
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '15', '16', '20200925-day-as-number', '2026-10-01-by-date', '2026-10-02-by-date-too', '20', 'SEC-7', '120', '121'];
    await type(`${BROKERED}\n${keys.map((key) => `  %% decision: ${key} for Q`).join('\n')}`);
    await check('all are found, and nothing else', async () => {
      adrs.held = '0008-proposed.md';
      await takesFolder();
      equal(toasts(), ['adr: 22 decisions'], 'the message while one can\u2019t be read');
      adrs.held = '';
      await takesFolder();
      equal(toasts(), ['adr: 23 decisions'], 'the message');
    });
    await check('what is left out is said', () => equal(decisionNotes(), ['ADR-014 is in two files. 0014-first.md is used, and 0014-second.md isn\u2019t.', '1 Markdown file of more than 200 KB was left out.', '1 folder more than 3 deep was left out.'], 'the notes'));
    await check('how each stands, the ones to look at first', () => {
      const all = Object.fromEntries(decided().map((row) => row.split(' | ')).map(([chip, title, text]) => [title, `${chip}: ${text}`]));
      equal(all, {
        'ADR-0007: Look again': 'Reconsider: The day to look at it again, 2020-01-31, has come.',
        'ADR-0002: Use scripts': 'Outdated: It is superseded by ADR-0003: Use a tool, and this diagram still names it.',
        'ADR-0005: Use Windows line ends': 'Outdated: It is superseded by ADR-0123, and this diagram still names it.',
        'ADR-0015: Replaced': 'Outdated: It is superseded by ADR-0013: One that replaces another, and this diagram still names it.',
        '2026-10-02-by-date-too: By date too': 'Outdated: It is deprecated, and this diagram still names it.',
        'ADR-0020: Deeper': 'Outdated: It is rejected, and this diagram still names it.',
        'ADR-0121: By number': 'Outdated: It is superseded by ADR-0120: Later, and this diagram still names it.',
        'ADR-0006: Odd head': all['ADR-0006: Odd head'],

        'ADR-0010: Odd status': 'Not certain: Its status is \u201con ice\u201d, which isn\u2019t known here.',
        'ADR-0008: Not yet': 'Proposed: It is only proposed, and not decided yet.', 'ADR-0120: Later': 'Proposed: It is only proposed, and not decided yet.',
        'ADR-0001: Record decisions': 'Linked: It names no assumptions', 'ADR-0003: Use a tool': 'Linked: It names no assumptions', 'ADR-0004: Use Dashes': 'Linked: It names no assumptions',
        'ADR-0009: In words': 'Linked: Of 2 assumptions, 1 holds and 1 can only be read',
        'ADR-0011: With code': 'Linked: It names no assumptions', 'ADR-0012: Choose a template': 'Linked: It names no assumptions',
        'ADR-0013: One that replaces another': 'Linked: It names no assumptions', 'ADR-016: Titled at the top': 'Linked: It names no assumptions', '20200925-day-as-number: Day as number': 'Linked: It names no assumptions', '2026-10-01-by-date: By date': 'Linked: It names no assumptions', 'SEC-7: With an id': 'Linked: Its assumption can only be read'
      }, 'the rows');
      ok(/^Not certain: Line 3 of 0006-broken-head\.md can\u2019t be read: /.test(all['ADR-0006: Odd head']), `it says ${all['ADR-0006: Odd head']}`);
      equal(decisionBar(), '22 decisions: 1 to reconsider, 6 outdated, 2 not certain', 'the status bar');
    });
    await check('their tables', () => {
      equal(factsOf('ADR-0001'), { Status: 'Accepted', Rationale: 'We will write them down.', Consequences: 'See above.', About: 'Message broker', File: '0001-nygard.md' }, 'as Michael Nygard writes them');
      equal(factsOf('ADR-0003'), { Status: 'accepted', Rationale: 'Chosen option: "A tool", because it is there.', Alternatives: 'A tool; None', Consequences: 'Less work', About: 'Message broker', File: '0003-madr2.md' }, 'as in MADR 2');
      equal([factsOf('ADR-0006').Status, factsOf('ADR-0011').Status, factsOf('ADR-0004').Status, factsOf('ADR-0007')['Look again']], ['accepted', 'accepted', undefined, passed], 'a status, and a date');
      equal(factsOf('SEC-7').Assumptions, 'To be read: One gateway for all', 'an assumption in words');
    });
    await check('a file can\u2019t bring markup or a directive with it', async () => {
      adrs.write('0050-odd.md', '---\nid: "X %%{init: {}}%%"\nstatus: accepted <b>now</b>\nassumes: <img src=x onerror="window.hit = 1">\n---\n# Use <img src=x onerror="window.hit = 1">\n\n## Decision\n\n<script>window.hit = 1</script>\n');
      await takesFolder();
      await type('flowchart LR\n  A --> B\n  %% decision: X-init:-- for A');
      cursorAt('A -->');
      if (!$('decisions-list').querySelector('form')) { press('Escape'); await opensDecisions(); }
      const { adr } = $('decisions-list').querySelector('form').elements;
      const odd = [...adr.options].find((o) => o.textContent.startsWith('X-'));
      ok(odd, `the options are ${show([...adr.options].map((o) => o.textContent).slice(-3))}`);
      adr.value = odd.value;
      await rendered(() => $('decisions-list').querySelector('form button').click());
      ok(/\n  %% decision: X-[^\s{}%]+ for A$/.test(source()), `the text is ${source()}`);
      const row = decisionRows().find((li) => li.textContent.includes('Use <img'));
      ok(row && row.textContent.includes('accepted <b>now</b>'), `the rows are ${show(decided())}`);
      equal([$('decisions-list').querySelectorAll('img, script, dd b:not([data-state])').length, window.hit], [0, undefined], 'markup in the panel');
      adrs.remove('0050-odd.md');
      await takesFolder();
    });
    await check('a day to look again has to be in the calendar', async () => {
      const again = (day) => `---\nstatus: accepted\nrevisit: ${day}\n---\n# On ${day}\n`;
      adrs.write('0061-no-day.md', again('2099-02-31'));
      adrs.write('0062-no-day-in-the-past.md', again('2020-02-30'));
      adrs.write('0063-leap-day.md', again('2020-02-29'));
      adrs.write('0064-later.md', again('2099-06-30'));
      await takesFolder();
      await type('flowchart LR\n  A --> B\n  %% decision: 61 for A\n  %% decision: 62 for A\n  %% decision: 63 for A\n  %% decision: 64 for A');
      equal(decided(), [
        'Reconsider | ADR-0063: On 2020-02-29 | The day to look at it again, 2020-02-29, has come.',
        'Not certain | ADR-0061: On 2099-02-31 | When to look at it again can\u2019t be told: \u201c2099-02-31\u201d is no date, as February 2099 has 28 days.',
        'Not certain | ADR-0062: On 2020-02-30 | When to look at it again can\u2019t be told: \u201c2020-02-30\u201d is no date, as February 2020 has 29 days.',
        'Linked | ADR-0064: On 2099-06-30 | It names no assumptions'
      ], 'the rows');
      for (const name of ['0061-no-day.md', '0062-no-day-in-the-past.md', '0063-leap-day.md', '0064-later.md']) adrs.remove(name);
      await takesFolder();
    });
    await check('without the picker for folders, the files are picked', async () => {
      const { click } = HTMLInputElement.prototype;
      window.showDirectoryPicker = undefined;
      HTMLInputElement.prototype.click = function () {
        if (this.type !== 'file') { click.call(this); return; }
        equal([this.multiple, this.accept], [true, '.md,.markdown'], 'the input');
        Object.defineProperty(this, 'files', { value: [new File([ADR14], '0014-a.md'), new File(['x'], 'README.md')] });
        this.onchange();
      };
      try { await takesFolder(); } finally { HTMLInputElement.prototype.click = click; }
      equal(toasts(), ['2 files: 1 decision'], 'the message');
    });
    await check('files without a decision change nothing', async () => {
      window.showDirectoryPicker = async () => { disk.permission = 'granted'; return new AdrFolder('other', 'other'); };
      await takesFolder();
      ok(toasts()[0].startsWith('No decisions were found in \u201cother\u201d'), `it says ${show(toasts())}`);
      ok($('decisions-list').querySelector('.rs-offer').textContent.startsWith('1 decision from \u201c2 files\u201d'), 'the ones before are gone');
    });
  });

  test('Decisions: the folder across restarts', withAdrs, async (check) => {
    await beginEmpty();
    adrs.write('0014-async.md', ADR14);
    adrs.write('README.md', '# Decisions\n');
    await type(LINKED);
    await takesFolder();
    await check('a file that changed is read when the window is used again', async () => {
      equal(decided()[0].split(' | ')[0], 'Holds', 'before');
      adrs.write('0014-async.md', ADR14.replace('status: accepted', 'status: superseded by ADR-020'));
      window.dispatchEvent(new Event('focus'));
      await until(() => decided()[0].startsWith('Outdated'), 'the new status');
    });
    await check('nothing is written, and one that is the same is kept as it was', async () => {
      const row = $('decisions-list').innerHTML;
      window.dispatchEvent(new Event('focus'));
      await new Promise((resolve) => setTimeout(resolve, 200));
      equal([$('decisions-list').innerHTML === row, disk.writes], [true, 0], 'the panel and the writes');
    });
  }, async (check) => {
    await begin();
    await check('after a restart, what was read last is there, and says from when it is', async () => {
      await until(() => decisionBar() === '1 decision: 1 outdated', 'the decision');
      equal(disk.asked, 0, 'the questions');
      await opensDecisions();
      const foot = $('decisions-list').querySelector('.rs-offer').textContent;
      ok(/^1 decision from \u201cadr\u201d, as they were on \d+ \w+.* \d\d:\d\d\. Read again Other folder\u2026 Forget$/.test(foot), `the foot is ${foot}`);
    });
    await check('refusing the question changes nothing', async () => {
      disk.answer = 'denied';
      clearToasts();
      act('reread', $('decisions-list'));
      await until(() => toasts().length, 'a message');
      equal([toasts(), decisionBar()], [['The browser didn\u2019t allow reading the folder. Open it again.'], '1 decision: 1 outdated'], 'the message and the status bar');
    });
    await check('allowing it reads what changed meanwhile', async () => {
      adrs.write('0014-async.md', ADR14);
      disk.answer = 'granted';
      act('reread', $('decisions-list'));
      await until(() => decisionBar() === '1 decision', 'the new status');
      ok(!$('decisions-list').querySelector('[data-act="reread"]'), 'it still offers to read again');
    });
    await check('another tab takes another folder', async () => {
      const db = await new Promise((resolve) => { indexedDB.open('mermaidac-decisions', 1).onsuccess = (e) => resolve(e.target.result); });
      const files = [{ name: '0014-x.md', at: 1, size: 1, text: '---\nstatus: deprecated\n---\n# From the other tab\n' }];
      await new Promise((resolve) => { const t = db.transaction('folder', 'readwrite'); t.objectStore('folder').put({ name: 'theirs', handle: null, at: Date.now(), files, left: {} }, 'last'); t.oncomplete = resolve; });
      db.close();
      window.dispatchEvent(new StorageEvent('storage', { key: 'mermaid_studio_decisions' }));
      await until(() => decided()[0] && decided()[0].includes('From the other tab'), 'the other folder');
    });
    await check('forgetting them', async () => {
      act('no-folder', $('decisions-list'));
      equal([decided(), saidOf('ADR-014')], [['Not certain | ADR-014 | The folder with the decisions isn\u2019t open, so nothing is known about it.'], ['The folder with the decisions isn\u2019t open, so nothing is known about it.']], 'the row');
      await until(() => localStorage.getItem('mermaid_studio_decisions'), 'the other tabs to be told');
    });
  }, async (check) => {
    await begin();
    await check('they stay forgotten', async () => {
      await opensDecisions();
      ok($('decisions-list').querySelector('.rs-offer').textContent.includes('Open their folder'), 'a folder is still open');
    });
  });

  test('Decisions: in the comparison, the report and a refactoring', withAdrs, async (check) => {
    await beginEmpty();
    adrs.write('0014-async.md', ADR14);
    adrs.write('0015-one-region.md', '---\nstatus: accepted\nassumes: One region is enough\nrevisit: We sell abroad\n---\n# One region\n');
    await type(LINKED);
    await takesFolder();
    const now = `${DIRECT}\n  %% decision: ADR-014 for "Message broker"`;
    const rowsFor = (id) => changeRows().filter((row) => row.includes(id));
    await check('a change that an assumption doesn\u2019t survive comes first', async () => {
      await compares(LINKED, now);
      equal([changeTable()['Decisions to reconsider'], changeRows()[0]], ['0 1 +1', 'Reconsider | ADR-014: Adopt asynchronous communication | Because of this change'], 'the table and the row');
      ok(aboutRow('ADR-014').startsWith('It assumes \u201cOrder Service must go through "Message broker" to Payment Service\u201d. O \u2192 P goes around \u201cMessage broker\u201d (line 2).'), `it says ${aboutRow('ADR-014')}`);
      ok(changeRows().includes('Changed | P \u201cPayment Service\u201d | Another property'), `the rows are ${show(changeRows())}`);
      ok(aboutRow('Another property').startsWith('\u201cconfirmation\u201d is immediate now, and was asynchronous.'), `it says ${aboutRow('Another property')}`);
    });
    await check('the report says it at the top', async () => {
      const { text } = await output(() => act('copy'), 'the report');
      ok(text.includes('**A decision has to be reconsidered because of it: ADR-014: Adopt asynchronous communication.**') && text.includes('## Decisions') && text.includes('| Decisions to reconsider | 0 | 1 | +1 |'), `the report is ${text}`);
    });
    await check('taking out the comment as well doesn\u2019t hide it', async () => {
      await compares(LINKED, DIRECT);
      equal(rowsFor('ADR-014'), ['Reconsider | ADR-014: Adopt asynchronous communication | Because of this change'], 'the row');
      ok(aboutRow('ADR-014').includes('This version doesn\u2019t name the decision any more.'), `it says ${aboutRow('ADR-014')}`);
    });
    await check('in prose, what it is about was changed: to be read again', async () => {
      const was = `${BROKERED}\n  %% decision: ADR-015 for P`;
      await compares(was, was.replace('asynchronous', 'immediate'));
      equal(rowsFor('ADR-0015'), ['Read again | ADR-0015: One region | What it is about was changed'], 'the row');
      ok(aboutRow('ADR-0015').startsWith('Payment Service was changed. It assumes: One region is enough. It is to be revisited when: We sell abroad.'), `it says ${aboutRow('ADR-0015')}`);
      equal(changeTable()['Decisions to reconsider'], '0 0 0', 'the table');
      await compares(was, was.replace('peak: 3000', 'peak: 4000'));
      equal(rowsFor('ADR-0015'), [], 'the rows after a change to something else');
    });
    await check('what can\u2019t be told any more is told', async () => {
      await compares(`${LINKED}\n  Q --> S[Stock]`, 'flowchart LR\n  O[Order Service] -->|Publish| Q@{ shape: h-cyl, label: "Message broker" }\n  Q --> S[Stock]\n  O@{ peak: 3000 }\n  %% decision: ADR-014 for Q');
      ok(rowsFor('ADR-014')[0].startsWith('Read again') && aboutRow('ADR-014').includes('Whether \u201cPayment Service must declare confirmation = asynchronous\u201d holds can\u2019t be told any more. There is no \u201cPayment Service\u201d in the diagram.'), `it says ${show(rowsFor('ADR-014'))}: ${aboutRow('ADR-014')}`);
    });
    await check('nothing changed: nothing is said', async () => {
      await compares(LINKED, `${LINKED}\n  S[Stock]`);
      equal(rowsFor('ADR-014'), [], 'the rows');
    });
    await check('a refactoring says what it does to a decision', async () => {
      adrs.write('0016-direct.md', '---\nstatus: accepted\nassumes:\n  - Payment Service must have one user\n---\n# Call it directly\n');
      adrs.write('0017-http.md', '---\nstatus: accepted\nassumes: The provider answers fast\n---\n# HTTP is enough\n');
      await type(`${DIRECT}\n  %% decision: ADR-017 for O to P`);
      window.dispatchEvent(new Event('focus'));
      await until(() => decisionBar() === '1 decision', 'the new files');
      await refactors('HTTP');
      ok(whatItDoes().some((line) => line.startsWith('likely: ADR-0017 has to be looked at: It is about \u201cOrder Service to Payment Service\u201d')), `it says ${show(whatItDoes())}`);
      $('advice-cancel').click();
    });
  });

  /* ---------- Anti-patterns ---------- */
  const FOUND_AS = { 'distributed-monolith': 'Reads like a distributed monolith', 'shared-database': 'Shared store', 'chatty-services': 'Chatty calls', 'god-service': 'In the centre of the others', 'cyclic-dependencies': 'Circular dependency' };
  const opensAnti = (id) => { if (isOpen('modal-templates')) $('tpl-close').click(); $('btn-templates').click(); tab('anti').click(); document.querySelector(`#tpl-grid [data-tpl="anti/${id}"]`).click(); };
  const openRow = () => { const li = parts().find((one) => rowOf(one) && rowOf(one).getAttribute('aria-expanded') === 'true'); return li ? li.querySelector('b').textContent : null; };
  const opensFinding = (kind) => { const li = says(kind); ok(li, `no ${kind} in ${show(found())}`); if (rowOf(li).getAttribute('aria-expanded') !== 'true') rowOf(li).click(); return says(kind).querySelector('.rv-more'); };

  test('Anti-patterns: the catalogue', { saved: {} }, async (check) => {
    await ready();
    const ANTI = PatternLibrary.ANTI_PATTERNS.groups.flatMap((g) => g.patterns);
    await check('five, apart from the patterns, each with all it has to say', () => {
      equal(ANTI.map((p) => p.id), Object.keys(FOUND_AS), 'the anti-patterns');
      for (const p of ANTI) {
        ok(!PatternLibrary.BY_ID.has(p.id), `${p.id} is among the patterns`);
        for (const part of ['desc', 'when', 'gains', 'costs', 'fine']) ok(/[.]$/.test(p[part] || ''), `${p.id} has no ${part}, or it is no sentence`);
        ok(p.see.length > 2 && p.see.every(([id, why]) => PatternLibrary.BY_ID.has(id) && why), `the ways out of ${p.id} are ${show(p.see)}`);
      }
    });
    await type(chart('A[Orders] --> B[Payments]'));
    await check('the details ask other questions, and nothing can be inserted', () => {
      opensAnti('god-service');
      equal([...$('tpl-notes').querySelectorAll('dt')].map((dt) => (dt.parentElement.hidden ? '' : dt.textContent)), ['How to recognise it', 'Why it happens', 'What it costs', 'Fine when'], 'the questions');
      equal([$('tpl-see').querySelector('h3').textContent, $('tpl-heading').textContent, $('tpl-from').textContent], ['Ways out', 'God Service', 'Anti-patterns \u00b7 Between services'], 'the headings');
      equal([...document.querySelectorAll('.tpl-actions button')].filter((b) => !b.hidden).map((b) => b.textContent), ['Look for it in my diagram', 'New diagram'], 'the buttons');
      equal([isOpen('tpl-into'), document.activeElement.id], [false, 'tpl-look'], 'the choices for inserting, and where the keyboard is');
    });
    await check('a way out is a pattern as ever, and the way back is an anti-pattern again', () => {
      $('tpl-see-list').querySelector('[data-see="pattern/bounded-context"]').click();
      equal([...$('tpl-notes').querySelectorAll('dt')].map((dt) => (dt.parentElement.hidden ? '' : dt.textContent)), ['When to use it', 'What you gain', 'What it costs', ''], 'the questions about a pattern');
      equal([...document.querySelectorAll('.tpl-actions button')].filter((b) => !b.hidden).map((b) => b.textContent), ['Insert into my diagram', 'New diagram'], 'the buttons for a pattern');
      $('tpl-back').click();
      equal([$('tpl-heading').textContent, $('tpl-fine').textContent], ['God Service', 'It only passes things on, as a gateway, a bus or a registry does.'], 'the anti-pattern');
      $('tpl-close').click();
    });
    for (const { id, title } of ANTI) {
      await check(`${id}: the review finds it in its own drawing, and leads back to it`, async () => {
        opensAnti(id);
        await rendered(async () => { $('tpl-new').click(); await until(() => isOpen('modal-confirm') || !isOpen('modal-templates'), 'the question about the text'); if (isOpen('modal-confirm')) $('confirm-ok').click(); });
        equal([liveState(), isOpen('problem')], ['ok', false], 'the drawing');
        if (isOpen('review')) $('btn-review').click();
        opensAnti(id);
        $('tpl-look').click();
        await until(() => isOpen('review') && openRow(), 'the finding');
        equal([openRow(), document.activeElement.closest('li') === says(FOUND_AS[id]), isOpen('modal-templates')], [FOUND_AS[id], true, false], 'the finding that is open');
        const link = says(FOUND_AS[id]).querySelector('[data-anti]');
        equal(link.textContent, title, 'the link in the review');
        link.click();
        equal([isOpen('modal-templates'), $('tpl-heading').textContent], [true, title], 'the catalogue');
        $('tpl-close').click();
      });
    }
    await check('odd names and numbers of parts still draw', async () => {
      for (const p of ANTI) for (const raw of [{}, { services: 'One' }, { services: 'A, A, B', others: '', calls: '"x"; [y], end' }, { view: 'sequence', calls: 'a, b' }]) {
        const { text } = PatternLibrary.build(p, raw);
        await type(text);
        equal([liveState(), isOpen('problem')], ['ok', false], `${p.id} with ${show(raw)}:\n${text}`);
      }
    });
    await check('when it isn\u2019t there, and when nothing can be looked at', async () => {
      const looks = async (id) => { clearToasts(); opensAnti(id); $('tpl-look').click(); await until(() => toasts().length, 'a message'); return toasts()[0]; };
      await type(chart('A --> B'));
      equal(await looks('god-service'), 'No god service can be seen in this diagram', 'the message for one that isn\u2019t there');
      await type('sequenceDiagram\n  A->>B: Hi');
      equal(await looks('chatty-services'), 'The review is only for flowcharts so far', 'the message for a sequence diagram');
      await type('');
      equal(await looks('chatty-services'), 'There is no diagram to look at yet', 'the message without a diagram');
    });
  });

  test('Anti-patterns: in the review', { saved: {} }, async (check) => {
    await ready();
    $('btn-review').click();
    const [MONOLITH, CHATTY, CENTRE] = ['Reads like a distributed monolith', 'Chatty calls', 'In the centre of the others'];
    const others = (from, n) => Array.from({ length: n }, (_, i) => `${from} --> U${i}[Part ${'ABCDEFGHIJ'[i]}]`).join('; ');
    const TIED = 'W[Web] --> O[Orders]; O --> P[Payments]; P --> S[Stock]; S --> O; O --> D[(Data)]; P --> D; S --> D';
    // What is found of the three, besides circles, stores and single points.
    const cases = {
      'three services in a circle with one store': [TIED, [`${MONOLITH}: O, P, S`]],
      'a chain with one store': [TIED.replace('S --> O; ', ''), [`${MONOLITH}: O, P, S`]],
      'with something asynchronous between them': [TIED.replace('P --> S', 'P -.-> S'), []],
      'with a queue': [`${TIED}; S --> Q@{ shape: h-cyl, label: "Queue" }`, []],
      'without the store': [TIED.replace(/; \w --> D(?:\[\(Data\)\])?/g, ''), []],
      'without the calls': ['O[Orders] --> D[(Data)]; P[Payments] --> D; S[Stock] --> D; W[Web] --> O; W --> P; W --> S', []],
      'only two services': ['W[Web] --> O[Orders]; O --> P[Payments]; P --> O; O --> D[(Data)]; P --> D', []],
      'parts of one program': [`subgraph Shop application; O[Orders]; P[Payments]; S[Stock]; end; ${TIED}`, []],
      'a gateway is none of the services': ['W[Web] --> G[API gateway]; G --> O[Orders]; G --> P[Payments]; O --> P; P --> O; O --> D[(Data)]; P --> D', []],
      'three calls to the same one': ['A[Orders] -->|get name| B[Customers]; A -->|get address| B; A -->|get discount| B', [`${CHATTY}: A, B`]],
      'two calls': ['A[Orders] -->|get name| B[Customers]; A -->|get address| B', []],
      'three, but one is an event': ['A[Orders] -->|get name| B[Customers]; A -->|get address| B; A -->|publish change| B', []],
      'three, but one is the answer': ['A[Orders] -->|get name| B[Customers]; A -->|get address| B; B -->|reply| A', []],
      'three to a store': ['A[Orders] -->|a| B[(Data)]; A -->|b| B; A -->|c| B', []],
      'one for each item': ['A[Orders] -->|price for each item| B[Prices]', [`${CHATTY}: A, B`]],
      'one for each item, from a store': ['A[Orders] -->|SELECT per row| B[(Data)]', [`${CHATTY}: A, B`]],
      'one for all items': ['A[Orders] -->|prices for all items| B[Prices]', []],
      'one that is connected to all': [`W[Web] --> M[Order service]; ${others('M', 5)}`, [`${CENTRE}: M`]],
      'a gateway': [`W[Web] --> M[API gateway]; ${others('M', 5)}`, []],
      'one with four others': [`W[Web] --> M[Order service]; ${others('M', 3)}`, []],
      'one with few of many': [`W[Web] --> M[Order service]; ${others('M', 4)}; ${Array.from({ length: 6 }, (_, i) => `X${i} --> Y${i}`).join('; ')}`, []],
      'one that nobody calls': [others('M', 6), []]
    };
    for (const [what, [text, expected]] of Object.entries(cases)) await check(what, async () => {
      await type(chart(text));
      const { out, known } = found();
      equal([...out, ...known].filter((one) => [MONOLITH, CHATTY, CENTRE].some((title) => one.startsWith(title))), expected, 'what is found');
      ok(!known.some((one) => /^(?:Reads|Chatty)/.test(one)) && !out.some((one) => one.startsWith(CENTRE)), 'it is in the wrong part');
    });
    await check('what each says, with its lines', async () => {
      await type(chart(TIED));
      const more = opensFinding(MONOLITH).innerText.replace(/\s+/g, ' ');
      ok(more.startsWith('Three signs come together: O, P and S call each other in a circle, O, P and S share D, and nothing between them is asynchronous (lines 3, 4, 5, 6, 7 and 8). It rests on a reading: they are tied by their calls and by their data, and nothing loosens it.'), `it says ${more}`);
      equal(inFinding(), [3, 4, 5, 6, 7, 8], 'the lines');
      await type(chart(cases['three calls to the same one'][0]));
      ok(opensFinding(CHATTY).textContent.startsWith('Orders calls Customers by 3 arrows: \u201cget name\u201d, \u201cget address\u201d and \u201cget discount\u201d (lines 2, 3 and 4).'), 'the calls aren\u2019t told');
      await type(chart(`W[Web] --> M[Order service]; ${others('M', 5)}; M --> D[(Data)]`));
      const asks = opensFinding(CENTRE).innerText.replace(/\s+/g, ' ');
      ok(asks.startsWith('Order service is connected to all 7 others, and uses Data as well. Does it only pass things on, or does it also decide? Only you can say: a gateway and a service that does everything have the same shape, so a drawing can\u2019t tell them apart.'), `it says ${asks}`);
      equal(says(CENTRE).querySelector('.rv-basis').textContent, 'Question', 'what it is');
    });
    await check('each can be accepted with a reason, and stands out again with one more', async () => {
      for (const [kind, text, comment, more] of [
        [MONOLITH, chart(TIED), 'accepted: distributed monolith O, P, S because we said so', '\n  S --> T[Tax]\n  T --> D'], [CHATTY, chart(cases['one for each item'][0]), 'accepted: chatty A, B because we said so', '\n  A -->|for each line| C[Taxes]'],
        [CENTRE, chart(`W[Web] --> M[Order service]; ${others('M', 5)}`), 'accepted: centre M because we said so', '']
      ]) {
        await type(text);
        opensFinding(kind);
        await accept(kind, 'we said so');
        ok(source().endsWith(`  %% ${comment}`), `the text is ${source()}`);
        equal([found().accepted.filter((one) => one.startsWith(kind)).length, [...found().out, ...found().known].filter((one) => one.startsWith(kind)).length], [1, 0], `${kind}, accepted`);
        if (more) { await type(source() + more); equal(found().out.filter((one) => one.startsWith(kind)).length, 1, `${kind}, with one more`); }
      }
    });
    await check('no change is offered that isn\u2019t there', async () => {
      await type(chart(TIED));
      equal([opensFinding(MONOLITH).querySelector('[data-advice]'), !!opensFinding('Circular dependency').querySelector('[data-advice]')], [null, true], 'the buttons');
    });
    await check('few of the library\u2019s own patterns', async () => {
      const seen = { [MONOLITH]: [], [CHATTY]: [], [CENTRE]: [] };
      for (const c of PatternLibrary.COLLECTIONS) for (const g of c.groups) for (const p of g.patterns) {
        const { text } = PatternLibrary.build(p);
        if (!/^\s*flowchart/m.test(text)) continue;
        await type(text);
        const { out, known } = found();
        for (const title of Object.keys(seen)) if ([...out, ...known].some((one) => one.startsWith(title))) seen[title].push(p.id);
      }
      equal([seen[MONOLITH], seen[CHATTY]], [[], []], 'those that stand out');
      ok(seen[CENTRE].length <= 6, `asked about ${show(seen[CENTRE])}`);
      return `asked about ${seen[CENTRE].join(', ')}`;
    });
  });

  // Against searches written here on their own, on random diagrams of services, stores and queues.
  test('Anti-patterns: random diagrams', { saved: {} }, async (check) => {
    await ready();
    $('btn-review').click();
    let seed = 20261226;
    const chance = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    const WORDS = ['Amber', 'Birch', 'Cedar', 'Dune', 'Ember', 'Fjord', 'Grove', 'Heath', 'Islet', 'Jetty'];
    const seen = { monolith: 0, chatty: 0, centre: 0, nothing: 0 };
    await check('150 of them', async () => {
      for (let round = 0; round < 150; round++) {
        const n = 4 + chance(6), isLoose = !chance(3);
        const kind = Array.from({ length: n }, (_, i) => (i > 1 && !chance(5) ? 'store' : isLoose && i > 1 && !chance(5) ? 'queue' : 'service'));
        const middle = chance(3) ? -1 : 0;
        const links = Array.from({ length: n + chance(2 * n) }, () => {
          for (;;) {
            const a = middle === 0 && chance(2) ? 0 : chance(n), b = !chance(4) ? 1 : chance(n);
            if (a !== b && kind[a] === 'service') return { a, b, dotted: isLoose && !chance(4), says: ['', '', '', 'go', 'for each item', isLoose ? 'notify' : ''][chance(6)] };
          }
        });
        const text = ['flowchart LR', ...kind.map((k, i) => `  N${i}${k === 'store' ? `[(${WORDS[i]})]` : k === 'queue' ? `@{ shape: h-cyl, label: "${WORDS[i]} queue" }` : `[${WORDS[i]}]`}`), ...links.map((l) => `  N${l.a} ${l.dotted ? '-.->' : '-->'}${l.says ? `|${l.says}|` : ''} N${l.b}`)].join('\n');
        await type(text);
        const { out, known } = found();
        const own = (title, list) => list.filter((one) => one.startsWith(title)).map((one) => one.slice(title.length + 2).split(', ').sort().join()).sort();

        const waits = links.filter((l) => !l.dotted && l.says !== 'notify' && kind[l.b] !== 'queue');
        const chatty = new Set();
        for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
          const both = waits.filter((l) => l.a === a && l.b === b);
          if ((kind[b] === 'service' && both.length > 2) || both.some((l) => l.says === 'for each item')) chatty.add([`N${a}`, `N${b}`].sort().join());
        }
        // Two pairs that call each other both ways have the same two names.
        equal([...new Set(own('Chatty calls', out))], [...chatty].sort(), `the chatty calls in\n${text}`);

        const near = (i) => new Set(links.flatMap((l) => (l.a === i ? [l.b] : l.b === i ? [l.a] : [])));
        const centre = kind.map((_, i) => i).filter((i) => kind[i] === 'service' && near(i).size >= 5 && near(i).size >= (n - 1) / 2 && links.some((l) => l.b === i)).sort((a, b) => near(b).size - near(a).size).slice(0, 3);
        equal(own('In the centre of the others', known), centre.map((i) => `N${i}`).sort(), `those in the centre of\n${text}`);

        const services = kind.map((_, i) => i).filter((i) => kind[i] === 'service' && waits.some((l) => l.b === i));
        const isShared = kind.some((k, s) => k === 'store' && new Set(links.filter((l) => l.b === s).map((l) => l.a)).size > 1 && new Set(links.filter((l) => l.b === s && services.includes(l.a)).map((l) => l.a)).size > 1);
        const isDirect = !kind.includes('queue') && links.every((l) => waits.includes(l));
        const downOf = (i) => { const all = new Set([i]); for (const one of all) for (const l of links) if (l.b === one) all.add(l.a); return all; };
        const isRound = kind.some((_, i) => links.some((l) => l.b === i && l.a !== i && downOf(l.a).has(i)));
        const share = services.reduce((sum, i) => sum + services.filter((j) => j !== i && downOf(i).has(j)).length, 0);
        const isTied = services.length > 2 && isShared && isDirect && (isRound || share >= services.length * (services.length - 1) / 2);
        equal(own('Reads like a distributed monolith', out), isTied ? [services.map((i) => `N${i}`).sort().join()] : [], `the distributed monolith in\n${text}`);
        if (isTied) seen.monolith++; if (chatty.size) seen.chatty++; if (centre.length) seen.centre++; if (!isTied && !chatty.size && !centre.length) seen.nothing++;
      }
      ok(Object.values(seen).every((count) => count > 12), `too few of a kind: ${show(seen)}`);
      return show(seen);
    });
    await check('a thousand services on one store take little time', async () => {
      $('btn-review').click();
      await type(`flowchart LR\n  D[(Data)]\n${Array.from({ length: 1000 }, (_, i) => `  N${i} --> N${i + 1}\n  N${i} --> D`).join('\n')}`);
      const t = performance.now();
      $('btn-review').click();
      const ms = Math.round(performance.now() - t);
      ok(found().out.some((one) => one.startsWith('Reads like a distributed monolith')) && ms < 6000, `it takes ${ms} ms, and finds ${show(found().out).slice(0, 200)}`);
      return `the review opens in ${ms} ms`;
    });
  });

  /* ---------- In numbers ---------- */
  const numberRows = () => [...$('review-list').querySelectorAll('[data-row^="measure "]')];
  const showsNumbers = () => { if (!isOpen('review')) $('btn-review').click(); if (!numberRows().length) act('measures', $('review-list')); };
  // Each number as "value | where", by its title.
  const inNumbers = () => { showsNumbers(); return Object.fromEntries(numberRows().map((li) => [li.querySelector('b').textContent, `${li.querySelector('.cp-chip').textContent} | ${li.querySelector('small').textContent}`])); };
  const valueOf = (title) => inNumbers()[title].split(' | ')[0];
  const opensNumber = (title) => { showsNumbers(); const own = () => numberRows().find((li) => li.querySelector('b').textContent === title); ok(own(), `no number ${title}`); if (own().querySelector('.rv-row').getAttribute('aria-expanded') !== 'true') own().querySelector('.rv-row').click(); return own(); };
  const partsOf = (title) => [...opensNumber(title).querySelectorAll('.rv-more > ul > li')].map((li) => li.textContent);
  const RICH = ['flowchart LR', '  C[Customer] -->|HTTPS| G[API Gateway]', '  subgraph EU', '    O[Order Service] -->|SQL| ODB[(Orders DB)]', '    O -->|Publish| Q@{ shape: h-cyl, label: "Message broker" }', '  end', '  subgraph US', '    P[Payment Service] -->|JDBC| PDB[(Payments DB)]', '  end',
    '  G -->|gRPC, timeout 2 s| O', '  G --> P', '  Q -->|Consume, AMQP| P', '  P -.-> M[Mail]', '  P@{ retry: 3 }', '  %% decision: ADR-014 for Q', '  %% decision: ADR-014 for US'].join('\n');

  test('Numbers: what they say, and what a diagram doesn\u2019t', withAdrs, async (check) => {
    await beginEmpty();
    adrs.write('0014-async.md', ADR14);
    await type(RICH);
    await takesFolder();
    await check('they are only there when they are asked for', () => {
      $('btn-review').click();
      equal([numberRows().length, $('review-list').querySelector('[data-act="measures"]').textContent], [0, 'Show it in numbers'], 'the numbers and the button');
      $('review-list').querySelector('[data-act="measures"]').focus();
      act('measures', $('review-list'));
      equal([numberRows().length, document.activeElement.dataset.act, document.activeElement.textContent], [12, 'measures', 'Hide the numbers'], 'the numbers and where the keyboard is');
    });
    await check('all twelve, with where they are', () => equal(inNumbers(), {
      'Highest fan-in': '2 | Payment Service, from API Gateway and Message broker', 'Highest fan-out': '2 | API Gateway, Order Service and Payment Service', Cycles: 'none | No arrows lead back',
      'Longest chain of calls': '3 | Customer \u2192 API Gateway \u2192 Order Service \u2192 Orders DB', 'Largest blast radius': '3 | Orders DB, Message broker and 2 more, for 3 of 7 others', 'Single points': '1 | API Gateway', 'Shared stores': '0 of 2 | None is used by several',
      'Lines across boundaries': '4 of 8 | outside \u2192 EU: 1, outside \u2192 US: 1 and 2 more', 'Protocols named': '4 | HTTP, SQL, gRPC and AMQP, on 5 of 8 lines', 'Lines without words': '2 of 8 | API Gateway \u2192 Payment Service and Payment Service \u2192 Mail',
      'Elements with a decision': '3 of 8 | Without: Customer, API Gateway, Order Service and 2 more', 'Calls with failure handling': '2 of 5 | Without: Customer \u2192 API Gateway, Order Service \u2192 Orders DB and API Gateway \u2192 Payment Service'
    }, 'the numbers'));
    await check('the parts behind them, with their lines', () => {
      equal(partsOf('Longest chain of calls'), ['Customer \u2192 API Gateway \u2192 Order Service \u2192 Orders DB (lines 2, 4 and 10)'], 'the chain');
      equal([...document.querySelectorAll('.ed-line.in-finding')].map((row) => [...row.parentNode.children].indexOf(row) + 1), [2, 4, 10], 'the lines that stand out');
      equal(['C', 'G', 'O', 'ODB', 'P'].map((id) => markOn(`n:${id}`) !== ''), [true, true, true, true, false], 'the marks in the drawing');
      equal([...opensNumber('Longest chain of calls').querySelectorAll('[data-act="rule-line"]')].map((b) => b.textContent), ['Line 2', 'Line 4', 'Line 10'], 'the buttons');
      equal(partsOf('Calls with failure handling'), ['Payment Service \u2192 Payments DB: Payment Service has \u201cretry: 3\u201d (line 8)', 'API Gateway \u2192 Order Service: \u201cgRPC, timeout 2 s\u201d (line 10)', 'Without: Customer \u2192 API Gateway, Order Service \u2192 Orders DB and API Gateway \u2192 Payment Service'], 'the calls');
      equal(partsOf('Elements with a decision'), ['Message broker: ADR-014', 'Payments DB: ADR-014', 'Payment Service: ADR-014', 'Without: Customer, API Gateway, Order Service, Orders DB and Mail'], 'the decisions');
      equal(partsOf('Lines across boundaries'), ['outside \u2192 EU: API Gateway \u2192 Order Service (line 10)', 'outside \u2192 US: API Gateway \u2192 Payment Service (line 11)', 'EU \u2192 US: Message broker \u2192 Payment Service (line 12)', 'US \u2192 outside: Payment Service \u2192 Mail (line 13)'], 'the boundaries');
    });
    await check('a finding and a number aren\u2019t open at once', async () => {
      await type(`${RICH}\n  M --> G`);
      opensNumber('Cycles');
      const finding = () => $('review-list').querySelector('[data-finding]');
      finding().click();
      equal([finding().getAttribute('aria-expanded'), numberRows().some((li) => li.querySelector('.rv-row').getAttribute('aria-expanded') === 'true')], ['true', false], 'the finding and the numbers');
      opensNumber('Cycles');
      equal(finding().getAttribute('aria-expanded'), 'false', 'the finding');
    });
    await check('what a diagram doesn\u2019t say is no 0', async () => {
      await type(chart('A --> B; B --> C'));
      const all = inNumbers();
      equal(Object.entries(all).filter(([, text]) => text.startsWith('not said')), [['Shared stores', 'not said | No store is drawn'], ['Lines across boundaries', 'not said | No groups are drawn'], ['Protocols named', 'not said | No line names one'], ['Elements with a decision', 'not said | The diagram names no decision'], ['Calls with failure handling', 'not said | None of 2 says how']], 'those it says nothing about');
      equal([all.Cycles, all['Single points'], all['Largest blast radius']], ['none | No arrows lead back', 'none | None cuts others off', '2 | C, for 2 of 2 others'], 'those that are none, and one that isn\u2019t');
    });
    await check('cycles: every one counts, also when two that are accepted share its elements', async () => {
      const text = chart('A --> B; B --> A; C --> D; D --> C; A --> C; C --> A; %% accepted: cycle A, B because so; %% accepted: cycle C, D because so');
      await type(text);
      equal(inNumbers().Cycles, '3 | A, B and 2 more', 'the number');
      ok(opensNumber('Cycles').textContent.includes('2 of them are accepted in the diagram.'), opensNumber('Cycles').textContent);
      await type(`${text}\n  %% accepted: cycle A, C because so`);
      ok(opensNumber('Cycles').textContent.includes('All are accepted in the diagram.'), opensNumber('Cycles').textContent);
      const names = Array.from({ length: 12 }, (_, i) => `N${i}`);
      await type(chart(names.flatMap((a) => names.filter((b) => b !== a).map((b) => `${a} --> ${b}`)).join('; ')));
      ok(/^\d{3} or more \|/.test(inNumbers().Cycles) && opensNumber('Cycles').textContent.includes('There are more than can be counted.'), `it says ${inNumbers().Cycles}`);
    });
    await check('without lines, and with groups that have none', async () => {
      await type('flowchart LR\n  A\n  subgraph G\n    B\n  end');
      const all = inNumbers();
      equal(['Highest fan-in', 'Longest chain of calls', 'Lines across boundaries', 'Lines without words', 'Calls with failure handling'].map((title) => all[title]), ['none | There are no arrows', 'none | No call that waits is drawn', 'none | None leaves its group', 'none | There are no lines', 'not said | No call that waits is drawn'], 'the numbers');
    });
    const chains = {
      'dotted arrows don\u2019t wait': ['A --> B; B -.-> C; C --> D', '1'], 'nor do those at a queue': ['A --> Q@{ shape: h-cyl, label: "Queue" }; Q --> B; B --> C', '1'], 'nor those that speak of events': ['A -->|Publish event| B; B --> C', '1'], 'nor replies': ['A --> B; B -->|reply| A', '1'],
      'an arrow at a group leads to all in it': ['A --> G; subgraph G; B --> C; end; C --> D', '3'], 'and one from it leads on from all in it': ['subgraph G; A --> B; end; G --> C', '2'], 'an arrow both ways is used once': ['A <--> B; B <--> C', '2'], 'calls that lead back have no longest chain': ['A --> B; B --> A; B --> C', 'goes round'], 'unless one of them is dotted': ['A --> B; B -.-> A; B --> C', '2']
    };
    for (const [what, [text, expected]] of Object.entries(chains)) await check(`the chain: ${what}`, async () => { await type(chart(text)); equal(valueOf('Longest chain of calls'), expected, 'the length'); });
    await check('words that only look like a protocol', async () => {
      await type(chart('A -->|the rest of it| B; B -->|soap and water| C; C -->|https://x| D; D -->|SFTP and JDBC| E'));
      equal(inNumbers()['Protocols named'], '3 | HTTP, SQL and FTP, on 2 of 4 lines', 'the protocols');
    });
    await check('outdated decisions, and what was accepted, are told', async () => {
      adrs.write('0014-async.md', ADR14.replace('status: accepted', 'status: deprecated'));
      await type(chart('A --> B; B --> A; %% decision: 14 for A; %% accepted: cycle A, B because so'));
      window.dispatchEvent(new Event('focus'));
      await until(() => decisionBar() === '1 decision: 1 outdated', 'the new status');
      if (isOpen('review')) $('btn-review').click();
      equal(inNumbers()['Elements with a decision'], '0 of 2 | Without: A and B', 'the decisions');
      ok(opensNumber('Elements with a decision').textContent.includes('ADR-014 is outdated, and not counted.'), 'the outdated one isn\u2019t told');
      ok(opensNumber('Cycles').textContent.includes('It is accepted in the diagram.') && valueOf('Cycles') === '1', 'the accepted one isn\u2019t told');
    });
    await check('a line that isn\u2019t drawn, and another type of diagram', async () => {
      await type('flowchart LR\n  A["Set direction LR"] --> B\n  B --> C');
      showsNumbers();
      ok($('review-list').textContent.includes('A line is missing from the diagram, so the numbers can be too low.'), 'it doesn\u2019t say that a line is missing');
      await type('sequenceDiagram\n  A->>B: Hi');
      equal([numberRows().length, $('review-list').querySelector('[data-act="measures"]')], [0, null], 'the numbers of a sequence diagram');
    });
    await check('a large diagram takes little time', async () => {
      await type('flowchart LR\n  A --> B');
      showsNumbers();
      act('measures', $('review-list'));
      await type('flowchart LR\n' + Array.from({ length: 1000 }, (_, i) => `  N${i} --> N${i + 1}\n  N${i} --> N${i + 3}`).join('\n'));
      const t = performance.now();
      act('measures', $('review-list'));
      const ms = Math.round(performance.now() - t);
      equal([valueOf('Longest chain of calls'), valueOf('Largest blast radius')], ['1000', '1000'], 'the numbers');
      ok(ms < 4000, `they take ${ms} ms`);
      return `a thousand elements take ${ms} ms`;
    });
  });

  test('Numbers: between two versions', onDisk, async (check) => {
    await begin();
    const WAS = chart('C[Client] -->|HTTPS| G[Gateway]; G --> O[Orders]; O --> D[(Orders DB)]');
    const NOW = `${WAS}\n  O -->|gRPC| P[Payments]\n  P --> D\n  P --> R[Rates]`;
    const table = () => Object.fromEntries([...$('compare-list').querySelectorAll('table')].pop().querySelectorAll('tbody tr').values().map((tr) => [tr.cells[0].firstChild.data, [...tr.cells].slice(1).map((td) => td.textContent).join(' ')]));
    const others = () => changeNotes().find((note) => /numbers are as they were/.test(note)) || '';
    await check('those that changed, before and now', async () => {
      await compares(WAS, NOW);
      const wide = $('compare-list').scrollWidth - $('compare-list').clientWidth;
      equal(wide, 0, 'how much the panel is too narrow by');
      equal(table(), { 'Highest fan-in': '1 2 +1', 'Highest fan-out': '1 2 +1', 'Longest chain of calls': '3 4 +1', 'Largest blast radius': '3 4 +1', 'Single points': 'none 1 +1', 'Shared stores': '0 of 1 1 of 1 +1', 'Protocols named': '1 2 +1', 'Lines without words': '2 of 3 4 of 6 +2' }, 'the table');
      ok(others().startsWith('The other 4 numbers are as they were.'), `it says ${show(changeNotes())}`);
    });
    await check('without a new link, they are as they would be', () => {
      act('without', opensRow('O \u2192 P'));
      equal([table()['Longest chain of calls'], table()['Protocols named']], [undefined, undefined], 'what is as it was then');
      act('all');
      equal(table()['Longest chain of calls'], '3 4 +1', 'with it again');
    });
    await check('the report has all of them', async () => {
      const { text } = await output(() => act('copy'), 'the report');
      for (const line of ['## In numbers', '| Longest chain of calls | 3 | 4 | +1 | Client \u2192 Gateway \u2192 Orders \u2192 Payments \u2192 Orders DB |', '| Cycles | none | none | 0 | No arrows lead back |', '| Lines across boundaries | not said | not said |  | No groups are drawn |', '\u201cNot said\u201d means that the diagram says nothing about it, and not that there is none.']) ok(text.includes(line), `${show(line)} isn\u2019t in ${text}`);
    });
    await check('nothing is made up when a version says nothing', async () => {
      await compares(WAS, `${WAS}\n  D --> C\n  subgraph S\n    O\n  end`);
      equal([table()['Longest chain of calls'], table()['Lines across boundaries']], ['3 goes round ', 'not said 2 of 4 '], 'those that can\u2019t be compared');
    });
    await check('a part of more', async () => {
      await compares(chart('A -->|HTTP| B; B --> C'), chart('A -->|HTTP| B; B --> C; C -->|SQL| D'));
      equal([table()['Lines without words'], table()['Protocols named']], ['1 of 2 1 of 3 0', '1 2 +1'], 'the lines');
    });
    await check('the same diagram', async () => {
      await compares(WAS, `${WAS}\n  %% a comment`);
      ok(others().startsWith('All 12 numbers are as they were.'), `it says ${show(changeNotes())}`);
    });
  });

  // Against counts written here on their own, on random diagrams with groups and all kinds of arrows.
  test('Numbers: random diagrams against plain counts', { saved: {} }, async (check) => {
    await ready();
    let seed = 20261225;
    const chance = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    const seen = { round: 0, chain: 0, across: 0, handled: 0, protocols: 0, both: 0, blast: 0 };
    await check('110 of them', async () => {
      for (let round = 0; round < 110; round++) {
        const n = 4 + chance(4), groups = chance(3);
        const units = Array.from({ length: n }, (_, i) => ({ name: `N${i}`, group: groups ? chance(groups + 1) : 0, isQueue: !chance(6), retry: !chance(5) }));
        for (let g = 1; g <= groups; g++) units[g - 1].group = g;   // none is empty
        const WORDS = ['', '', '', 'HTTP', 'gRPC and SQL', 'retry twice', 'publish it', 'reply', 'AMQP, timeout'];
        const links = Array.from({ length: n - 1 + chance(5) }, (_, i) => {
          for (;;) {
            const pick = () => (groups && !chance(6) ? `G${1 + chance(groups)}` : `N${chance(n)}`);
            const [from, to] = [pick(), pick()];
            const inside = (a, b) => a[0] === 'G' && b[0] === 'N' && units[b.slice(1)].group === Number(a.slice(1));
            if (from === to || inside(from, to) || inside(to, from)) continue;
            return { i, from, to, way: ['-->', '-->', '-->', '-.->', '<-->', '---'][chance(6)], says: WORDS[chance(WORDS.length)] };
          }
        });
        const line = (u) => `  ${u.name}${u.isQueue ? `@{ shape: h-cyl, label: "Queue ${u.name}" }` : u.retry ? `@{ retry: 2 }` : ''}`;
        const text = ['flowchart LR', ...[...Array(groups + 1).keys()].flatMap((g) => [...(g ? [`  subgraph G${g}`] : []), ...units.filter((u) => u.group === g).map(line), ...(g ? ['  end'] : [])]), ...links.map((l) => `  ${l.from} ${l.way}${l.says ? `|${l.says}|` : ''} ${l.to}`)].join('\n');
        await type(text);
        const all = inNumbers(), value = (title) => all[title].split(' | ')[0];
        const is = (title, expected) => equal(value(title), expected, `${title} in\n${text}`);
        const none = (count) => (count ? String(count) : 'none'), part = (a, of) => (of ? `${a} of ${of}` : 'none');

        const arrows = links.filter((l) => l.way !== '---' && l.says !== 'reply');
        const ends = arrows.flatMap((l) => (l.way === '<-->' ? [[l.from, l.to], [l.to, l.from]] : [[l.from, l.to]]));
        const most = (side) => Math.max(0, ...[...new Set(ends.flat())].map((e) => new Set(ends.filter((one) => one[side] === e).map((one) => one[1 - side])).size));
        is('Highest fan-in', none(most(1)));
        is('Highest fan-out', none(most(0)));

        const homeOf = (e) => (e[0] === 'G' ? Number(e.slice(1)) : units[e.slice(1)].group);
        const lines = links.filter((l) => l.says !== 'reply'), across = lines.filter((l) => homeOf(l.from) !== homeOf(l.to)).length;
        is('Lines across boundaries', groups ? part(across, lines.length) : 'not said');
        if (across) seen.across++;
        is('Lines without words', part(links.filter((l) => !l.says).length, links.length));
        const named = new Set(links.flatMap((l) => ({ HTTP: ['HTTP'], 'gRPC and SQL': ['gRPC', 'SQL'], 'AMQP, timeout': ['AMQP'] }[l.says] || [])));
        is('Protocols named', named.size ? String(named.size) : 'not said');
        if (named.size > 1) seen.protocols++;

        const isQueue = (e) => e[0] === 'N' && units[e.slice(1)].isQueue;
        const waits = arrows.filter((l) => l.way !== '-.->' && l.says !== 'publish it' && !isQueue(l.from) && !isQueue(l.to));
        const handled = waits.filter((l) => /retry|timeout/.test(l.says) || (l.from[0] === 'N' && units[l.from.slice(1)].retry && !units[l.from.slice(1)].isQueue)).length;
        is('Calls with failure handling', handled ? part(handled, waits.length) : 'not said');
        if (handled) seen.handled++;

        // Every way through the calls, each used once.
        const members = (e) => (e[0] === 'N' ? [Number(e.slice(1))] : units.map((_, i) => i).filter((i) => units[i].group === Number(e.slice(1))));
        const steps = waits.flatMap((l) => (l.way === '<-->' ? [[l.from, l.to], [l.to, l.from]] : [[l.from, l.to]]).flatMap(([a, b]) => members(a).flatMap((x) => members(b).map((y) => ({ x, y, i: l.i })))));
        let longest = 0, isRound = false;
        const walk = (start, at, used) => { longest = Math.max(longest, used.length); for (const s of steps) if (s.x === at && !used.includes(s.i)) { if (s.y === start) isRound = true; else if (!isRound) walk(start, s.y, [...used, s.i]); } };
        for (let i = 0; i < n && !isRound; i++) walk(i, i, []);
        is('Longest chain of calls', isRound ? 'goes round' : none(longest));
        if (isRound) seen.round++; else if (longest > 1) seen.chain++;
        if (waits.some((l) => l.way === '<-->') && !isRound) seen.both++;

        // The largest one, as the failure of that element shows it.
        const blast = Number(value('Largest blast radius')) || 0;
        const worst = Math.max(...await units.reduce(async (list, u) => { const own = await list; if (round % 8) return own; await fails(`  ${u.name}`, 2); return [...own, reaches().filter((row) => row.startsWith('Affected')).length]; }, Promise.resolve([0])));
        if (!(round % 8)) { equal(blast, worst, `the blast radius in\n${text}`); if (worst) seen.blast++; }
      }
      ok(Object.values(seen).every((count) => count > 5), `too few of a kind: ${show(seen)}`);
      return show(seen);
    });
  });

  /* ---------- A project: one component in many diagrams ---------- */
  // A stand-in for the folder of a project, whose files can be opened and written like those of `disk`.
  class ProjectFolder extends DiskFolder {
    constructor(name, path) { super(name, path); this.isProject = true; }
    async queryPermission() { return disk.permission; }
    async requestPermission() { disk.asked++; if (disk.answer === 'granted') disk.permission = 'granted'; return disk.answer; }
    async *entries() {
      if (disk.permission !== 'granted') throw new DOMException('Not allowed', 'NotAllowedError');
      const start = `disk:${this.path}/`, folders = new Set();
      for (const key of Object.keys(sessionStorage).filter((one) => one.startsWith(start)).sort()) {
        const [name, ...rest] = key.slice(start.length).split('/');
        if (!rest.length) yield [name, new DiskFile(name, this.path)];
        else if (!folders.has(name)) { folders.add(name); yield [name, new ProjectFolder(name, `${this.path}/${name}`)]; }
      }
    }
  }
  const useProject = () => {
    useDisk();
    window.showDirectoryPicker = async () => { disk.permission = 'granted'; return new ProjectFolder('shop', 'shop'); };
    // What is kept comes back as what it was, as handles do in a browser.
    const result = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'result');
    Object.defineProperty(IDBRequest.prototype, 'result', { configurable: true, get() {
      const value = result.get.call(this);
      if (!value || !value.handle || !value.handle.isProject) return value;
      return { ...value, handle: new ProjectFolder(value.handle.name, value.handle.path), files: value.files.map((file) => (file.handle ? { ...file, handle: Object.setPrototypeOf({ ...file.handle }, DiskFile.prototype) } : file)) };
    } });
  };
  const withProject = { saved: { showStart: true }, before: useProject };
  const SHOP_FILES = {
    'overview.mmd': 'flowchart LR\n  W[Web shop] --> C[Checkout]\n  M[Mobile app] --> C\n  C --> P[Payments<br/>takes cards]\n  C --> S[Stock]\n  C --> D[(Database)]\n',
    'payments/payments.mmd': 'flowchart TB\n  C[Checkout] -->|HTTPS| API\n  subgraph PAY[Payments]\n    API[Payment API] --> L[(Payment ledger)]\n    API --> Q@{ shape: h-cyl, label: "Payment events" }\n  end\n  API --> B[Bank gateway]\n  %% decision: ADR-014 for Q\n  %% rule: Checkout must go through API to L because it checks the amount\n',
    'shipping.mmd': 'flowchart LR\n  E@{ shape: h-cyl, label: "Payment events" } --> S[Shipping]\n  S --> K[Stock]\n  S --> D[(Database)]\n  S --> R[Carrier]\n',
    'docs/flows.md': '# Flows\n\n## Paying\n\n```mermaid\nsequenceDiagram\n  actor U as Customer\n  participant W as Web shop\n  participant C as Checkout\n  participant A as Payment API\n  participant B as Bank gateway\n  U->>W: Buy\n  W->>C: Order\n  C->>A: Pay\n  A->>B: Charge\n  B-->>A: Done\n  A-->>C: Paid\n```\n\n## Plan\n\n```mermaid\ngantt\n  title Plan\n  section A\n  One :a1, 2026-01-01, 3d\n```\n',
    'docs/notes.md': '# Notes\n\nNo diagram here.\n',
    'old/broken.mmd': 'flowchart LR\n  A[One --> B\n'
  };
  const putsProject = (files = SHOP_FILES) => { for (const [name, text] of Object.entries(files)) disk.write(`shop/${name}`, text); };
  const altP = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', code: 'KeyP', altKey: true, bubbles: true, cancelable: true }));
  const opensProject = async () => { if (!isOpen('project')) { if (document.activeElement) document.activeElement.blur(); altP(); await until(() => isOpen('project'), 'the panel'); } };
  const inPanel = () => $('project-list').innerText.replace(/\s+/g, ' ').trim();
  const projectRows = () => [...$('project-list').querySelectorAll('.rv-item')].map(changeText);
  const projectNotes = () => [...$('project-list').querySelectorAll('.rv-note')].map((one) => one.textContent.trim());
  // Opens the folder by the panel.
  const takesProject = async () => {
    await opensProject();
    clearToasts();
    act('folder', $('project-list'));
    await until(() => toasts().length, 'the project, or a message', 20000);
  };
  const opensShopFile = async (name) => {
    window.showOpenFilePicker = async () => [new DiskFile(...name.split('/').reverse().slice(0, 1), ['shop', ...name.split('/').slice(0, -1)].join('/'))];
    disk.permission = 'granted';
    await rendered(() => command('file.open'));
  };
  const allComponents = () => { const b = $('project-list').querySelector('[data-act="all"]'); if (b) b.click(); };
  const aboutComponentOf = (title) => {
    allComponents();
    $('project-search').value = title;
    $('project-search').dispatchEvent(new Event('input', { bubbles: true }));
    const row = [...$('project-list').querySelectorAll('.rv-row')].find((b) => b.querySelector('b').textContent === title);
    ok(row, `no component ${title} in ${show(projectRows())}`);
    row.click();
    $('project-search').value = '';
    return projectFacts();
  };
  // The lists about a component, each entry in one line.
  const projectFacts = () => Object.fromEntries([...$('project-list').querySelectorAll('.pj-facts dt')].map((dt) => [dt.textContent, [...dt.nextElementSibling.querySelectorAll('li')].map((li) => {
    const places = [...li.querySelectorAll('.pj-at > span')].map((one) => one.textContent.trim()).join('; ');
    const copy = li.cloneNode(true);
    copy.querySelectorAll('.pj-at').forEach((one) => one.remove());
    return `${copy.textContent.trim()}${places ? ` [${places}]` : ''}`;
  })]));
  const beginShop = async (files) => { await beginEmpty(); putsProject(files); };

  test('Project: a component in all diagrams of a folder', withProject, async (check) => {
    await beginShop();
    await check('the panel offers to open a folder, and Escape closes it', async () => {
      await opensProject();
      ok(inPanel().includes('They are only read, and stay on this computer. Open the folder'), inPanel());
      equal($('project-find').hidden, true, 'the search');
      press('Escape');
      ok(!isOpen('project'), 'it is still open');
    });
    await takesProject();
    await check('what is in two diagrams or more is listed, by the first line of its label', () => {
      equal([toasts(), projectRows()], [['shop: 4 diagrams'], ['3 diagrams | Checkout | 2 depend on it', '2 diagrams | Bank gateway | 1 depends on it', '2 diagrams | Payment API | 1 depends on it', '2 diagrams | Payment events | 2 depend on it',
        '2 diagrams | Payments | 1 depends on it', '2 diagrams | Stock | 2 depend on it', '2 diagrams | Web shop | 1 depends on it']], 'the message and the rows');
    });
    await check('nothing is left out without a word', () => {
      const notes = projectNotes().join(' ');
      for (const part of ['Not told apart, as many things are called so: “Database” (2 diagrams).', 'Mermaid can’t read 1 diagram, so it isn’t looked at: old/broken.mmd, line 2.', '1 diagram of other types isn’t looked at', 'The open diagram isn’t one of them, as far as can be told.']) ok(notes.includes(part), `“${part}” isn’t in ${notes}`);
    });
    await opensShopFile('overview.mmd');
    await until(() => projectRows()[0].endsWith('also in this diagram') && !inPanel().includes('isn’t one of them'), 'the open diagram to be found in the folder');
    await check('the open diagram is found among them, and counts once', () => equal(projectRows()[0], '3 diagrams | Checkout | 2 depend on it, also in this diagram', 'the first row'));
    await check('a picked shape shows where else it is, and who depends on it', () => {
      clickAt(pointOn('n:P'));
      equal([$('shape-project').hidden, $('shape-project').textContent], [false, 'In 2 diagrams'], 'the button');
      equal(projectFacts(), {
        'Drawn in': ['here, line 4', 'payments/payments.mmd, line 3'],
        'Depends on it': ['Checkout calls it [here, line 4; payments/payments.mmd, line 2 at Payment API; docs/flows.md, “Paying”, line 14 at Payment API]', 'Shipping gets messages from it [shipping.mmd, line 2 at Payment events]'],
        'Depends on it through others': ['Web shop, through Checkout', 'Mobile app, through Checkout', 'Customer, through Web shop and Checkout'],
        'It depends on': ['It calls Bank gateway [payments/payments.mmd, line 7 at Payment API; docs/flows.md, “Paying”, line 15 at Payment API]'],
        Decisions: ['ADR-014 [payments/payments.mmd, line 8]'], Rules: ['Checkout must go through API to L [payments/payments.mmd, line 9]']
      }, 'what it says');
      ok(inPanel().includes('That is a reading: another thing can have the same name.'), inPanel());
    });
    await check('it stands out in the diagram and in the text', () => equal([[...document.querySelectorAll('.in-finding')].length, glowing().length > 0], [1, true], 'the marks'));
    await check('from one component to the next, also those of other diagrams', () => {
      const own = aboutComponentOf('Payment API');
      equal(own['Depends on it'], ['Checkout calls it [docs/flows.md, “Paying”, line 14; payments/payments.mmd, line 2]', 'Shipping gets its messages through Payment events [shipping.mmd, line 2]'], 'who depends on it');
      ok(!$('project-list').querySelector('form'), 'it offers to name what isn’t in this diagram');
    });
    await check('one that many have the name of isn’t looked for elsewhere', () => {
      clickAt(pointOn('n:D'));
      equal(projectFacts(), { 'Drawn in': ['here, line 6'], 'Depends on it': ['Checkout calls it [here, line 6]'], 'Depends on it through others': ['Web shop, through Checkout', 'Mobile app, through Checkout', 'Customer, through Web shop and Checkout'] }, 'what it says');
      ok(inPanel().includes('Many things are called “Database”, so it isn’t looked for in the other diagrams. 2 diagrams have one.'), inPanel());
    });
    await check('it can be copied', async () => {
      clickAt(pointOn('n:P'));
      const { text } = await output(() => act('copy', $('project-list')), 'the copy');
      for (const part of ['# Payments in shop', 'From 4 diagrams', '- **Checkout** calls it (overview.mmd, line 4; payments/payments.mmd, line 2, drawn at Payment API; docs/flows.md, “Paying”, line 14, drawn at Payment API)', '- **Customer**, through Web shop and Checkout', '- ADR-014 (payments/payments.mmd, line 8)']) ok(text.includes(part), `“${part}” isn’t in ${text}`);
    });
    await check('nothing was written, and other panels take its place', async () => {
      altA();
      await until(() => isOpen('decisions'), 'the decisions');
      equal([disk.writes, isOpen('project'), isOpen('decisions')], [0, false, true], 'the writes and the panels');
    });
  });

  test('Project: what a change means for the other diagrams', withProject, async (check) => {
    await beginShop();
    await check('without a project, the comparison says how to get to it', async () => {
      await opensShopFile('overview.mmd');
      await compares(SHOP_FILES['overview.mmd'], SHOP_FILES['overview.mmd'].replace('Stock', 'Store room'));
      ok(changeNotes().includes('What this means for other diagrams shows once you open their folder.'), show(changeNotes()));
    });
    clearToasts();
    act('project');
    await until(() => toasts().some((one) => one.startsWith('shop')), 'the project');
    const rows = () => { const all = [...$('compare-list').children], at = all.findIndex((li) => li.classList.contains('rv-part') && li.textContent === 'In the other diagrams'); if (at < 0) return []; const own = []; for (const li of all.slice(at + 1)) { if (li.classList.contains('rv-part')) break; own.push(changeText(li)); } return own; };
    await check('a new name, something taken out, and who depends on what now', async () => {
      await compares(SHOP_FILES['overview.mmd'], 'flowchart LR\n  W[Web shop] --> C[Checkout]\n  M[Mobile app] --> C\n  C --> P[Billing<br/>takes cards]\n  C --> D[(Database)]\n  P --> K[Carrier]\n');
      equal(rows(), ['Name | Payments is Billing here now | Still “Payments” in 1 other diagram', 'Drawn | Stock isn’t here any more | Still in 1 other diagram', 'More | 1 more depends on Carrier | Elsewhere: Customer', 'Fewer | 1 fewer depends on Stock | Elsewhere: Customer',
        'Decision | ADR-014 | Linked in another diagram', 'Rule | Checkout must go through API to L | A rule of another diagram'], 'the rows');
      equal(aboutRow('Stock isn’t here'), 'It is still drawn in shipping.mmd, line 3. There, Shipping calls it. That it is the same is a reading of the names.', 'what is said about one');
      equal(aboutRow('1 more depends on Carrier'), 'Because of this change, these depend on it in other diagrams as well: Customer (through Web shop, Checkout and Billing).', 'and about another');
    });
    await check('the report has them', async () => {
      const { text } = await output(() => act('copy'), 'the report');
      ok(text.includes('## In the other diagrams') && text.includes('- **Name:** Payments is Billing here now'), text);
    });
    await check('another label below the name is no change for them', async () => {
      await compares(SHOP_FILES['overview.mmd'], SHOP_FILES['overview.mmd'].replace('takes cards', 'cards and transfers'));
      equal(rows(), [], 'the rows');
      ok(changeNotes().includes('As far as the names tell, this changes nothing that the 4 other diagrams in “shop” show.') || changeNotes().includes('As far as the names tell, this changes nothing that the 3 other diagrams in “shop” show.'), show(changeNotes()));
    });
    await check('arrows that others still have, have the other way round, or show without', async () => {
      const was = 'flowchart LR\n  C[Checkout] --> A[Payment API]\n  A --> B[Bank gateway]\n  S[Shipping] --> K[Stock]\n  W[Web shop] --> C';
      await compares(was, 'flowchart LR\n  C[Checkout]\n  A[Payment API]\n  B[Bank gateway] --> A\n  S[Shipping] --> K[Stock]\n  W[Web shop] --> C\n  W --> B');
      equal(rows().filter((one) => one.startsWith('Arrow')), ['Arrow | Checkout → Payment API isn’t here any more | Still drawn in 2 other diagrams', 'Arrow | Bank gateway → Payment API is turned around here | The other way round in 2 other diagrams'], 'the arrows');
      await compares(was, was.replace('S[Shipping] --> K[Stock]', 'S[Shipping] --> K[Stock]\n  K --> R[Carrier]'));
      equal(rows().filter((one) => one.startsWith('Arrow')), ['Arrow | Stock → Carrier is only here | Another diagram shows both without it'], 'a new one');
    });
    await check('a property that others give another value', async () => {
      await disk.write('shop/limits.mmd', 'flowchart LR\n  P[Payments] --> B[Bank gateway]\n  P@{ timeout: 5s }\n');
      window.dispatchEvent(new Event('focus'));
      await compares('flowchart LR\n  C[Checkout] --> P[Payments]\n  P@{ timeout: 5s }', 'flowchart LR\n  C[Checkout] --> P[Payments]\n  P@{ timeout: 3s }');
      await until(() => rows().some((one) => one.startsWith('Value')), 'the row');
      equal([rows()[0], aboutRow('timeout of Payments')], ['Value | timeout of Payments is 3s here now | Another value in 1 other diagram', 'limits.mmd, line 3 says 5s. That it is the same is a reading of the names. Line 2'], 'the value');
      await opensProject();
      allComponents();
      ok(projectRows().includes('Differs | Payments: timeout | 3s and 5s'), show(projectRows()));
    });
  });

  test('Project: a queue in one diagram, and none in another', withProject, async (check) => {
    await beginShop({ 'one.mmd': 'flowchart LR\n  A[Orders] --> T[Tidings]\n', 'two.mmd': 'flowchart LR\n  T[Tidings]:::queue --> B[Shipping]\n' });
    await takesProject();
    await check('the diagrams don\u2019t agree, and both places are named', () => {
      equal(aboutComponentOf('Tidings')['The diagrams don\u2019t agree'], ['its kind is neither a queue nor a store [one.mmd, line 2]', 'its kind is a queue [two.mmd, line 2]'], 'what differs');
    });
  });

  test('Project: a name says for certain what is one component', withProject, async (check) => {
    await beginShop({
      'a.mmd': 'flowchart LR\n  O[Orders] --> D[(Database)]\n  O --> PSP[Payment provider]\n',
      'b.mmd': 'flowchart LR\n  R[Reports] --> D[(Database)]\n  R --> T[Team site]\n  %% component: orders-database for D\n',
      'c.mmd': 'flowchart LR\n  X[Acme Pay] --> Y[Bank]\n  T[Team site] --> Y\n'
    });
    await takesProject();
    await opensShopFile('a.mmd');
    await until(() => !inPanel().includes('isn’t one of them'), 'the open diagram to be found');
    const names = async (id, name) => {
      clickAt(pointOn(id));
      const { id: field } = $('project-list').querySelector('form').elements;
      const offered = field.value;
      field.value = name;
      await rendered(() => $('project-list').querySelector('form').requestSubmit());
      return offered;
    };
    await check('two databases are one once both have the name', async () => {
      equal(await names('n:D', 'orders-database'), '', 'the name offered for one of many');
      ok(source().includes('%% component: orders-database for D'), source());
      equal([projectFacts()['Depends on it'], inPanel().includes('All 2 diagrams name it “orders-database”, so it is certain that it is one component.')], [['Orders calls it [here, line 2]', 'Reports calls it [b.mmd, line 2]'], true], 'who depends on it');
    });
    await check('one that is called something else elsewhere is joined by its name there', async () => {
      equal(await names('n:PSP', 'acme pay'), 'payment-provider', 'the name offered');
      equal([projectFacts()['Drawn in'], projectFacts()['It depends on']], [['here, line 3', 'c.mmd, line 2'], ['It calls Bank [c.mmd, line 2]']], 'where it is, and what it needs');
      ok(inPanel().includes('It is named “acme pay” in 1 of 2 diagrams. In the others it is called so, and that it is the same is a reading.'), inPanel());
    });
    await check('the name can be taken out again', async () => {
      await rendered(() => act('unname', $('project-list')));
      equal([source().includes('acme pay'), source().includes('orders-database'), projectFacts()['Drawn in']], [false, true, ['here, line 3']], 'the text, and where it is');
    });
    await check('with a name of its own, one that is called the same is another one', async () => {
      await type(`${source().trimEnd()}\n  O --> T[Team site]\n`);
      clickAt(pointOn('n:T'));
      equal(projectFacts()['Drawn in'].length, 3, 'the places by its name');
      await names('n:T', 'public-site');
      equal(projectFacts()['Drawn in'], ['here, line 5'], 'the places with a name of its own');
      equal(aboutComponentOf('Team site')['Drawn in'], ['b.mmd, line 3', 'c.mmd, line 3'], 'those of the other');
    });

    await check('a comment that names nothing is told of', async () => {
      await type('flowchart LR\n  A[Orders] --> B[Mail]\n  %% component: orders\n  %% component: mail for C\n  %% component: one for B\n  %% component: two for B');
      allComponents();
      const said = projectNotes().filter((one) => one.startsWith('Line'));
      equal(said, ['Line 3 names no component: write it as “payment-service for Pay”.', 'Line 4 names no component: there is no “C” in the diagram.', 'Line 6 names no component: line 5 gives it another name.'], 'the notes');
    });
  });

  test('Project: another diagram is opened from it', withProject, async (check) => {
    await beginShop();
    await takesProject();
    await opensShopFile('overview.mmd');
    await until(() => !inPanel().includes('isn’t one of them'), 'the open diagram to be found');
    const goes = async (text) => { const b = [...$('project-list').querySelectorAll('[data-act="place"]')].find((one) => one.textContent === text); ok(b, `no place ${text} in ${inPanel()}`); b.click(); };
    await check('at its line, and the panel stays at the component', async () => {
      clickAt(pointOn('n:P'));
      await rendered(() => goes('payments/payments.mmd, line 7'));
      equal([source(), $('doc-name').textContent, isOpen('project')], [SHOP_FILES['payments/payments.mmd'], 'payments.mmd', true], 'the diagram');
      await until(() => inPanel().includes('here, line 3'), 'the panel to know where it is');
      equal(projectFacts()['Drawn in'], ['here, line 3', 'overview.mmd, line 4'], 'the places');
    });
    await check('one of several in a Markdown file is known without a question', async () => {
      await rendered(() => goes('docs/flows.md, “Paying”, line 15'));
      ok(source().startsWith('sequenceDiagram') && !isOpen('modal-blocks'), source());
      await until(() => inPanel().includes('About'), 'the panel');
    });
    await check('changes that aren’t saved are asked about', async () => {
      await type(source().replace('Charge', 'Take the money'));
      goes('overview.mmd, line 4');
      await until(() => isOpen('modal-confirm'), 'the question');
      press('Escape');
      await until(() => !isOpen('modal-confirm'), 'the question to go');
      ok(source().includes('Take the money'), 'the text is lost');
    });
    await check('saving writes to that file alone, and the project knows of it', async () => {
      const others = Object.keys(SHOP_FILES).filter((name) => name !== 'docs/flows.md');
      save();
      await until(() => (disk.read('shop/docs/flows.md') || '').includes('Take the money'), 'the file to be written');
      equal([others.map((name) => disk.read(`shop/${name}`) === SHOP_FILES[name]), disk.read('shop/docs/flows.md') === SHOP_FILES['docs/flows.md'].replace('Charge', 'Take the money')], [others.map(() => true), true], 'the files');
      await until(() => !inPanel().includes('isn’t one of them'), 'the diagram to be found again');
    });
    await check('what was saved is there for the other diagrams as well', async () => {
      await type(source().replace('A->>B: Take the money', 'A->>B: Take the money\n  A->>N: Tell').replace('participant B as Bank gateway', 'participant B as Bank gateway\n  participant N as Notifier'));
      save();
      await until(() => disk.read('shop/docs/flows.md').includes('Notifier'), 'the file to be written');
      await opensShopFile('overview.mmd');
      const finds = () => { allComponents(); $('project-search').value = 'Notifier'; $('project-search').dispatchEvent(new Event('input', { bubbles: true })); return projectRows().length === 1; };
      await until(finds, 'what was added to be known');
      equal(aboutComponentOf('Notifier')['Depends on it'], ['Payment API calls it [docs/flows.md, “Paying”, line 17]'], 'who depends on what was added');
    });
  });

  test('Project: across restarts, and when its files change', withProject, async (check) => {
    await beginShop();
    await takesProject();
    await check('it is kept', async () => equal(inPanel().includes('4 diagrams from “shop”.'), true, 'the project'));
  }, async (check) => {
    await begin();
    await opensProject();
    await until(() => projectRows().length, 'the project');
    await check('after a restart it is as it was read, until the browser lets it be read again', () => {
      equal([projectRows().length, /4 diagrams from “shop”, as they were on .+\. Read again/.test(inPanel())], [7, true], 'the rows and the note');
    });
    await disk.write('shop/new.mmd', 'flowchart LR\n  N[Newsletter] --> W[Web shop]\n');
    await check('then changed and new files are taken in', async () => {
      act('reread', $('project-list'));
      await until(() => inPanel().includes('5 diagrams from “shop”. Open another'), 'the new file');
      equal([disk.asked, projectRows().find((one) => one.includes('Web shop'))], [1, '3 diagrams | Web shop | 2 depend on it'], 'the question to the browser, and the row');
    });
    await check('so are they when the window is in front again', async () => {
      disk.remove('shop/shipping.mmd');
      window.dispatchEvent(new Event('focus'));
      await until(() => inPanel().includes('4 diagrams from “shop”'), 'the file to be gone');
      ok(!projectRows().some((one) => one.includes('Stock')), show(projectRows()));
    });
    await check('it can be closed', async () => {
      act('no-folder', $('project-list'));
      ok(inPanel().includes('Open the folder') && !$('project-list').querySelector('.rv-item'), inPanel());
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
  }, async (check) => {
    await begin();
    await new Promise((resolve) => setTimeout(resolve, 600));
    await opensProject();
    await check('and stays closed', () => ok(inPanel().includes('A project is a folder with diagrams'), inPanel()));
  });

  // Fires the focus twice: the folder is looked through for the first one, and held there, when `change` happens.
  const changesMeanwhile = async (Folder, change) => {
    const { entries } = Folder.prototype;
    let free, isThrough = false;
    const held = new Promise((resolve) => { free = resolve; });
    Folder.prototype.entries = async function* () { for await (const one of entries.call(this)) yield one; isThrough = true; await held; };
    window.dispatchEvent(new Event('focus'));
    await until(() => isThrough, 'the folder to be looked through');
    Folder.prototype.entries = entries;
    change();
    window.dispatchEvent(new Event('focus'));
    free();
  };
  test('Project: a file that changes while the folder is read', withProject, async (check) => {
    await beginShop({ 'a.mmd': 'flowchart LR\n  A[Orders] --> B[Mail]\n', 'b.mmd': 'flowchart LR\n  B[Mail] --> C[Carrier]\n' });
    await takesProject();
    await check('is taken in after that', async () => {
      await changesMeanwhile(ProjectFolder, () => disk.write('shop/c.mmd', 'flowchart LR\n  D[Reports] --> B[Mail]\n'));
      await until(() => inPanel().includes('3 diagrams from “shop”'), 'the new file', 5000);
      equal(projectRows(), ['3 diagrams | Mail | 2 depend on it'], 'the rows');
    });
  });
  test('Decisions: a file that changes while the folder is read', withAdrs, async (check) => {
    await beginEmpty();
    adrs.write('0014-adopt-asynchronous-communication.md', ADR14);
    await takesFolder();
    await check('is taken in after that', async () => {
      await changesMeanwhile(AdrFolder, () => adrs.write('0015-keep-orders.md', '---\nstatus: accepted\n---\n\n# ADR-015: Keep orders for a year\n'));
      await until(() => $('decisions-list').textContent.includes('2 decisions from “adr”'), 'the new file', 5000);
    });
  });

  test('Project: sequence, C4 and architecture diagrams', withProject, async (check) => {
    await beginShop({
      'context.mmd': 'C4Container\n  Person(c, "Customer")\n  System_Boundary(b, "Bank") {\n    Container(api, "Payment API", "Java")\n    ContainerDb(db, "Payment ledger", "SQL")\n  }\n  Rel(c, api, "Pays")\n  Rel(api, db, "Reads")\n  Rel_Back(api, c, "Asks")\n',
      'cloud.mmd': 'architecture\n  group g(cloud)[Cloud]\n  service api(server)[Payment API] in g\n  service mail(server)[Mail sender] in g\n  api:R --> L:mail\n',
      'flow.mmd': 'sequenceDiagram\n  participant A as Payment API\n  participant F as Fraud check\n  A->>F: Check\n  F-->>A: Fine\n  A-)F: Done\n  F->>F: Think\n'
    });
    await takesProject();
    await check('all three are read, with who asks whom', () => {
      equal(aboutComponentOf('Payment API'), {
        'Drawn in': ['cloud.mmd, line 3', 'context.mmd, line 4', 'flow.mmd, line 2'], 'Depends on it': ['Customer calls it [context.mmd, line 7; context.mmd, line 9]', 'Fraud check gets messages from it [flow.mmd, line 6]'],
        'It depends on': ['It calls Mail sender [cloud.mmd, line 5]', 'It calls Payment ledger [context.mmd, line 8]', 'It calls Fraud check [flow.mmd, line 4]']
      }, 'what it says');
    });
    for (const [name, id, title] of [['flow.mmd', 'p:F', 'Fraud check'], ['context.mmd', 'element:db', 'Payment ledger'], ['cloud.mmd', 'service:mail', 'Mail sender']]) {
      await check(`a shape in ${name} can be picked`, async () => {
        await opensShopFile(name);
        await until(() => !inPanel().includes('isn’t one of them'), 'the open diagram to be found');
        clickAt(pointOn(id));
        ok(inPanel().startsWith(`About ${title}`), inPanel());
        equal(projectFacts()['Depends on it'].map((one) => one.split(' calls')[0]), ['Payment API'], 'who depends on it');
      });
    }
  });

  test('Project: when a folder can’t be used', withProject, async (check) => {
    await beginEmpty();
    await check('one without diagrams is told of, and the one before stays', async () => {
      putsProject({ 'notes.md': '# Nothing\n' });
      await takesProject();
      ok(toasts()[0].startsWith('No diagrams with components were found in “shop”'), show(toasts()));
      putsProject();
      await takesProject();
      equal(toasts(), ['shop: 4 diagrams'], 'the message');
      const { showDirectoryPicker } = window;
      window.showDirectoryPicker = async () => new ProjectFolder('empty', 'empty');
      await takesProject();
      ok(toasts()[0].startsWith('No diagrams') && inPanel().includes('4 diagrams from “shop”'), show([toasts(), inPanel()]));
      window.showDirectoryPicker = async () => { throw new DOMException('Cancelled', 'AbortError'); };
      clearToasts();
      act('folder', $('project-list'));
      await new Promise((resolve) => setTimeout(resolve, 200));
      equal(toasts(), [], 'the messages after a cancelled choice');
      window.showDirectoryPicker = showDirectoryPicker;
    });
    await check('without a storage it is there until the tab is closed', async () => {
      const { put } = IDBObjectStore.prototype;
      IDBObjectStore.prototype.put = function (...args) { if (this.name === 'folder') throw new DOMException('No room', 'QuotaExceededError'); return put.apply(this, args); };
      await takesProject();
      IDBObjectStore.prototype.put = put;
      ok(toasts()[0].includes('but only until this tab is closed'), show(toasts()));
    });
    await check('a browser without a choice of folders hands over the files', async () => {
      window.showDirectoryPicker = undefined;
      const { click } = HTMLInputElement.prototype;
      HTMLInputElement.prototype.click = function () {
        if (!this.webkitdirectory) return click.call(this);
        const files = Object.entries(SHOP_FILES).concat([['.git/x.mmd', 'flowchart LR\n  A[Hidden one] --> B[Hidden two]']]).map(([path, text]) => Object.defineProperty(new File([text], path.replace(/^.*\//, '')), 'webkitRelativePath', { value: `store/${path}` }));
        Object.defineProperty(this, 'files', { value: files });
        this.onchange();
      };
      await takesProject();
      HTMLInputElement.prototype.click = click;
      equal([toasts(), projectRows().length, aboutComponentOf('Payments')['Drawn in'], inPanel().includes('Read again')], [['store: 4 diagrams'], 7, ['payments/payments.mmd, line 3', 'overview.mmd, line 4'].sort(), false], 'the project');
    });
  });

  test('Project: many diagrams', withProject, async (check) => {
    await beginEmpty();
    const checks = ArchitectureChecks;
    await check('cut into parts, a diagram gives the same as in one piece', async () => {
      let seed = 11;
      const rnd = (n) => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; };
      const NAMES = ['Orders', 'Payments', 'Shipping', 'Catalogue', 'Pricing', 'Basket', 'Invoices', 'Customers', 'Ledger', 'Search', 'Reviews', 'Offers'];
      let n = 0, across = 0;
      for (let round = 0; round < 60; round++) {
        const size = 4 + rnd(9), links = Array.from({ length: size + rnd(size) }, () => [rnd(size), rnd(size)]).filter(([a, b]) => a !== b).map((l) => l.map((i) => NAMES[i]));
        const stores = new Set(NAMES.slice(0, size).filter(() => !rnd(5)));
        const parts = Array.from({ length: 1 + rnd(4) }, () => []);
        for (const l of links) parts[rnd(parts.length)].push(l);
        const diagrams = [];
        for (const [k, part] of parts.filter((one) => one.length).entries()) {
          const ids = new Map(), at = (name) => { if (!ids.has(name)) ids.set(name, `${'ABCDEFGHIJKLM'[(ids.size * 5 + k) % 13]}${ids.size}`); return `${ids.get(name)}${stores.has(name) ? `[(${name})]` : `[${name}<br/>${rnd(99)}]`}`; };
          const src = `flowchart LR\n${part.map(([a, b]) => `  ${at(a)} --> ${at(b)}`).join('\n')}`;
          diagrams.push(checks.inProject({ key: `d${k}`, file: `${k}.mmd`, heading: '' }, checks.drawnVersion(src, (await checks.given.prepare(src)).parse, 'flowchart-v2'), 'flowchart-v2'));
        }
        const project = checks.projectOf(diagrams);
        for (const c of project.components.values()) {
          // Backwards along the arrows, by hand. A store asks nobody, and whoever reads it depends on it.
          const want = new Set([c.title]);
          for (const one of want) for (const [a, b] of links) { const [who, on] = stores.has(a) ? [b, a] : [a, b]; if (on === one && !(stores.has(a) && stores.has(b))) want.add(who); }
          want.delete(c.title);
          const { users, further } = checks.aboutComponent(project, c.key);
          equal([...new Set([...users.filter((u) => u.kind !== 'take').map((u) => u.component.title), ...further.map((f) => f.component.title)])].sort(), [...want].sort(), `round ${round}: who depends on ${c.title}`);
          n++;
          if (c.diagrams.length > 1) across++;
        }
      }
      ok(n > 300 && across > 100, `only ${n} components, ${across} in several diagrams`);
      return `${n} components, ${across} of them in several diagrams`;
    });
    await check('a large project is read while the editor stays usable', async () => {
      putsProject(Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`d${i}.mmd`, `flowchart LR\n${Array.from({ length: 12 }, (_, k) => `  N${k}[Unit ${'abcdefghijkl'[k]}${(i * 7 + k * 3) % 90}x] --> M${k}[Part ${(i + k) % 70}y]`).join('\n')}`])));
      await opensProject();
      clearToasts();
      const from = performance.now();
      act('folder', $('project-list'));
      let longest = 0, last = performance.now();
      const timer = setInterval(() => { longest = Math.max(longest, performance.now() - last); last = performance.now(); }, 5);
      await until(() => toasts().length, 'the project', 60000);
      clearInterval(timer);
      const ms = Math.round(performance.now() - from);
      equal(toasts(), ['shop: 300 diagrams'], 'the message');
      ok(ms < 25000 && longest < 1500, `it takes ${ms} ms, and the longest pause is ${Math.round(longest)} ms`);
      const t = performance.now();
      $('project-search').value = 'part 5';
      $('project-search').dispatchEvent(new Event('input', { bubbles: true }));
      return `read in ${ms} ms, longest pause ${Math.round(longest)} ms, a search takes ${Math.round(performance.now() - t)} ms`;
    });
    await check('comparing goes on without a long wait', async () => {
      const was = `flowchart LR\n${Array.from({ length: 40 }, (_, k) => `  A${k}[Unit a${k}x] --> B${k}[Part ${k}y]`).join('\n')}`;
      await compares(was, was.replace('Part 7y', 'Part 8y').replace('  A3[Unit a3x] --> B3[Part 3y]\n', ''));
      const t = performance.now();
      act('again');
      const file = new DiskFile('before.mmd');
      await disk.write('before.mmd', was);
      window.showOpenFilePicker = async () => [file];
      act('file');
      await until(() => changeRows().length, 'the comparison');
      const ms = Math.round(performance.now() - t);
      ok(ms < 3000, `it takes ${ms} ms`);
      const rows = changeRows().length;
      await opensProject();
      allComponents();
      return `${ms} ms with 300 other diagrams, ${rows} rows`;
    });
    await check('a long list says how long it is', async () => {
      $('project-search').value = '';
      $('project-search').dispatchEvent(new Event('input', { bubbles: true }));
      const all = $('project-list').querySelector('[data-list="all"]');
      ok(/^Show all \d+$/.test(all.textContent) && projectRows().length === 50, `${projectRows().length} rows, and ${all.textContent}`);
      const want = Number(all.textContent.replace(/\D/g, ''));
      all.click();
      equal(projectRows().length, want, 'the rows');
    });
  });

  /* ---------- Weighing alternatives ---------- */
  const fieldOf = (f) => $('modal-weigh').querySelector(`[data-f="${f}"]`);
  const setField = (f, value) => { const el = fieldOf(f); ok(el, `no field ${f}`); el.value = value; el.dispatchEvent(new Event(el.localName === 'select' ? 'change' : 'input', { bubbles: true })); };
  const doWeigh = (what) => $('modal-weigh').querySelector(`[data-do="${what}"]`).click();
  const startsFrom = (value) => { $('weigh-start').value = value; $('weigh-start').dispatchEvent(new Event('change')); };
  // What comes out: { said, 'What would change it': [...], ... }, by the headings.
  const weighing = () => {
    const parts = { said: [...$('weigh-result').querySelectorAll('.wg-first')].map((p) => p.textContent)[0] || '' };
    for (const h of $('weigh-result').querySelectorAll('h3')) {
      parts[h.textContent] = [];
      for (let el = h.nextElementSibling; el && el.localName !== 'h3'; el = el.nextElementSibling) parts[h.textContent].push(...(el.localName === 'p' ? [el.textContent] : [...el.querySelectorAll('li')].map((li) => li.textContent)));
    }
    return parts;
  };
  const opensWeighing = async () => { await opensDecisions(); act('weigh', $('decisions-list')); ok(isOpen('modal-weigh'), 'the dialog is closed'); };
  const [IN_MEMORY, IN_DATABASE, WITH_BROKER] = ['In-memory queue', 'Database-backed queue', 'Message broker'];
  const AGAINST = (have) => `Database-backed queue is ahead of Message broker on ${have ? 'No additional infrastructure (yes against no), ' : ''}Infrastructure overhead (low\u2013medium against medium\u2013high) and Operational complexity (medium against high), but behind on Horizontal scaling (medium against high) and Independent consumers (medium against high).`;

  test('Alternatives: from a table to an ADR', withAdrs, async (check) => {
    await beginEmpty();
    adrs.write('0014-async.md', ADR14);
    await type(BROKERED);
    await takesFolder();
    await check('the example starts with what is open, and says each case', async () => {
      await opensWeighing();
      const { said, ...parts } = weighing();
      equal([said, parts], ['', {
        'What comes first depends on what is open': [
          `If \u201cThe broker is set up to be durable\u201d holds and \u201cThere is a database already\u201d holds: Database-backed queue comes first, then Message broker. ${AGAINST(true)}`,
          `If \u201cThe broker is set up to be durable\u201d holds and \u201cThere is a database already\u201d doesn\u2019t hold: Database-backed queue and Message broker are even. ${AGAINST(false)}`,
          'If \u201cThe broker is set up to be durable\u201d doesn\u2019t hold: Only Database-backed queue is left. '
        ],
        Out: ['In-memory queue is out: \u201cRestart durability\u201d is low, and has to be high.', 'Message broker is out if \u201cThe broker is set up to be durable\u201d doesn\u2019t hold: then \u201cRestart durability\u201d is low, and has to be high.'],
        'Worth a second look': ['\u201cInfrastructure overhead\u201d and \u201cNo additional infrastructure\u201d may speak of the same need. If they are one need, it counts twice.', '\u201cHorizontal scaling\u201d and \u201cIndependent consumers\u201d rate all alternatives alike. If they are one need, it counts twice.']
      }], 'what comes out');
      equal([[...$('weigh-choice').options].map((o) => o.textContent), $('weigh-choice').value, $('weigh-short').textContent], [['None yet', IN_MEMORY, IN_DATABASE, WITH_BROKER], '', 'It depends on what is open'], 'the proposals');
    });
    await check('the open diagram gives a hint, and no answer', () => {
      equal([...$('weigh-conditions').querySelectorAll('small')].map((s) => s.textContent), ['In the open diagram: Message broker doesn\u2019t say its \u201cdurable\u201d.', ''], 'the hints');
      equal([fieldOf('condition.0.holds').value, fieldOf('condition.1.holds').value], ['', ''], 'the answers');
    });
    await check('with the answers, what comes first, and what would change it', () => {
      setField('condition.0.holds', 'yes');
      setField('condition.1.holds', 'yes');
      equal(document.activeElement, fieldOf('condition.1.holds'), 'where the keyboard is');
      const { said, ...parts } = weighing();
      equal(said, `Database-backed queue comes first, then Message broker. ${AGAINST(true)}`, 'the result');
      equal(parts['What would change it'], [
        'If \u201cThere is a database already\u201d doesn\u2019t hold: Database-backed queue and Message broker are even.', 'If \u201cNo additional infrastructure\u201d didn\u2019t count: Database-backed queue and Message broker are even.',
        'If \u201cRestart durability\u201d were medium\u2013high instead of high for Database-backed queue: Message broker comes first.', 'If \u201cNo additional infrastructure\u201d were no instead of yes for Database-backed queue: Database-backed queue and Message broker are even.',
        'If \u201cNo additional infrastructure\u201d were yes instead of no for Message broker: Database-backed queue and Message broker are even.'
      ], 'what would change it');
      equal([$('weigh-choice').selectedOptions[0].textContent, $('weigh-short').textContent], ['Database-backed queue, the first', 'Database-backed queue comes first, then Message broker.'], 'the proposal');
    });
    await check('weights that make scaling count more', () => {
      setField('criterion.2.weight', '5');
      setField('criterion.4.weight', '5');
      ok(weighing().said.startsWith('Database-backed queue comes first'), 'with a database, no weight is enough for the broker');
      setField('condition.1.holds', 'no');
      ok(weighing().said.startsWith('Message broker comes first, then Database-backed queue. Message broker is ahead of Database-backed queue on Horizontal scaling (high against medium) and Independent consumers'), `it says ${weighing().said}`);
      setField('criterion.2.weight', '3');
      setField('criterion.4.weight', '3');
      setField('condition.1.holds', 'yes');
    });
    await check('what hangs on an open condition is only perhaps so', () => {
      setField('condition.1.holds', '');
      setField('criterion.1.weight', '5');
      equal([weighing().said, $('weigh-choice').selectedOptions[0].textContent], ['Database-backed queue comes first, then Message broker. Database-backed queue is ahead of Message broker on Infrastructure overhead (low\u2013medium against medium\u2013high) and Operational complexity (medium against high), and perhaps on No additional infrastructure (yes or no against no), but behind on Horizontal scaling (medium against high) and Independent consumers (medium against high).', 'Database-backed queue, the first'], 'the result');
      setField('cell.2.2.level', 'on');
      setField('cell.2.2.on', '1');
      setField('cell.2.2.other', 'low');
      ok(weighing().said.endsWith('Between Database-backed queue and Message broker, Horizontal scaling (medium against high or low) can go either way.'), `it says ${weighing().said}`);
      setField('cell.2.2.on', '');
      setField('criterion.1.weight', '3');
      setField('condition.1.holds', 'yes');
    });
    let text = '';
    await check('it becomes an ADR with the next number, in a new file', async () => {
      clearToasts();
      $('weigh-save').click();
      equal(await putsCopy(), '0015-run-work-in-the-background.md', 'the name');
      await until(() => toasts().length, 'the message');
      equal(toasts(), ['Saved as 0015-run-work-in-the-background.md in \u201cadr\u201d'], 'the message');
      text = disk.read('adr/0015-run-work-in-the-background.md');
      ok(text.startsWith(`---\nstatus: proposed\ndate: ${new Date().toLocaleDateString('en-CA')}\nassumes:\n  - "There is a database already"\n---\n\n# ADR-015: Run work in the background\n`), `it begins with ${text.slice(0, 240)}`);
      for (const part of [`Chosen option: "Database-backed queue", because it comes first in the comparison below. ${AGAINST(true)}`, '* Restart durability: mandatory, has to be high', '| Restart durability | more | mandatory: high | low | high | high if 1, else low |', '| No additional infrastructure | yes | 3 | yes | yes if 2, else no | no |', '1. The broker is set up to be durable: **yes** (check: "Message broker" must declare durable = yes)\n2. There is a database already: **yes**', '* Good: Infrastructure overhead, low\u2013medium. A table, and a process that looks into it.', '* Neutral: Horizontal scaling, medium.', '### In-memory queue\n\n* Restart durability, low. What waits is lost when the process stops.']) ok(text.includes(part), `${show(part)} isn\u2019t in ${text}`);
      equal(disk.read('adr/0014-async.md'), ADR14, 'the other ADR');
    });
    await check('it can be linked, and says that it is only proposed', async () => {
      $('weigh-close').click();
      await type(`${BROKERED}\n  %% decision: 15 for Q`);
      if ($('decisions-list').querySelector('[data-act="all-decisions"]')) act('all-decisions', $('decisions-list'));
      await until(() => decided().length === 1 && decided()[0].startsWith('Proposed'), 'the new one');
      const facts = factsOf('ADR-015');
      equal([facts.Status, facts.Alternatives, facts.Assumptions], ['proposed', `${IN_MEMORY}; ${IN_DATABASE}; ${WITH_BROKER}`, 'To be read: There is a database already'], 'the facts');
    });
    await check('its comparison opens again, just as it was', async () => {
      await opensDecisions();
      act('weigh', $('decisions-list'));
      startsFrom('empty');
      equal([weighing().said, $('weigh-save').disabled], ['4 ratings are missing, so nothing is said yet: Criterion 1 of Alternative 1, Criterion 1 of Alternative 2, Criterion 2 of Alternative 1 and Criterion 2 of Alternative 2.', true], 'an empty one');
      $('weigh-close').click();
      if ($('decisions-list').querySelector('[data-act="all-decisions"]')) act('all-decisions', $('decisions-list'));
      act('weigh-it', opensDecision('ADR-015'));
      const { text: again } = await output(() => $('weigh-copy').click(), 'the text');
      equal(again, text.replace('ADR-015', 'ADR-016'), 'the ADR from it');
    });
    await check('another choice than the first one says so', async () => {
      $('weigh-choice').value = '2';
      $('weigh-choice').dispatchEvent(new Event('change'));
      const { text: own } = await output(() => $('weigh-copy').click(), 'the text');
      ok(own.includes('Chosen option: "Message broker".\n\nIn the comparison below, it isn\u2019t the first:\n\nDatabase-backed queue comes first') && own.includes('Say here why it is chosen all the same.'), `it says ${own}`);
      ok(own.includes('assumes:\n  - "\\"Message broker\\" must declare durable = yes"\n  - "There is a database already"\n'), 'the assumptions are left out');
      $('weigh-choice').value = 'none';
      $('weigh-choice').dispatchEvent(new Event('change'));
      ok((await output(() => $('weigh-copy').click(), 'the text')).text.includes('No option is chosen yet.\n\nDatabase-backed queue comes first'), 'none is chosen, and it doesn\u2019t say so');
    });
    await check('the check of a condition holds in a diagram that says so', async () => {
      $('weigh-close').click();
      await type(BROKERED.replace('"Message broker" }', '"Message broker", durable: yes }'));
      await opensDecisions();
      act('weigh', $('decisions-list'));
      equal($('weigh-conditions').querySelector('small').textContent, 'In the open diagram: it holds.', 'the hint');
      setField('condition.0.check', 'it is fast');
      equal($('weigh-conditions').querySelector('small').textContent, 'This isn\u2019t a check that is understood, so it can only be read.', 'the hint for one that isn\u2019t');
    });
  });

  test('Alternatives: changing the table', withAdrs, async (check) => {
    await beginEmpty();
    await opensWeighing();
    const state = () => { const { now } = JSON.parse(localStorage.getItem('mermaid_studio_alternatives')); return now; };
    await check('from an empty table to a result', () => {
      startsFrom('empty');
      setField('option.0', 'Buy');
      setField('option.1', 'Build');
      setField('criterion.0.name', 'Cost');
      setField('criterion.0.better', 'less');
      setField('criterion.1.name', 'Fits our way of working');
      setField('criterion.1.better', 'yes');
      for (const [f, level] of [['0.0', 'low'], ['0.1', 'high'], ['1.0', 'no'], ['1.1', 'yes']]) setField(`cell.${f}.level`, level);
      equal(weighing().said, 'Buy and Build are even. Buy is ahead of Build on Cost (low against high), but behind on Fits our way of working (no against yes).', 'the result');
      equal(weighing()['What would change it'], ['If \u201cCost\u201d had a weight of 4 instead of 3: Buy comes first.', 'If \u201cFits our way of working\u201d had a weight of 4 instead of 3: Build comes first.', 'If any rating of theirs that has a weight were a step higher or lower: they aren\u2019t even any more.'], 'what would change it');
      equal([fieldOf('cell.0.1.level').getAttribute('aria-label'), fieldOf('criterion.0.weight').getAttribute('aria-label')], ['Cost, Build', 'Cost: importance'], 'the names of the fields');
    });
    await check('what is mandatory, with its limit', () => {
      setField('criterion.0.weight', 'must');
      setField('criterion.0.least', 'medium');
      equal([weighing().said, weighing().Out], ['Only Buy is left. ', ['Build is out: \u201cCost\u201d is high, and has to be at most medium.']], 'the result');
      equal(weighing()['What would change it'], ['No single weight, no rating by one step, and no answer to a condition.'], 'what would change it');
      setField('criterion.1.weight', 'must');
      equal([weighing().said, weighing().Out], ['None of them meets all that is mandatory. ', ['Buy is out: \u201cFits our way of working\u201d is no, and has to be yes.', 'Build is out: \u201cCost\u201d is high, and has to be at most medium.']], 'none is left');
      setField('criterion.1.weight', '0');
      ok(fieldOf('criterion.1.name').closest('tr').classList.contains('is-off'), 'one that doesn\u2019t count looks like the others');
    });
    await check('a rating that depends on something new', () => {
      setField('cell.0.1.level', 'on');
      equal(document.activeElement, fieldOf('condition.0.text'), 'where the keyboard is');
      setField('condition.0.text', 'We have the people');
      setField('cell.0.1.level', 'medium');
      setField('cell.0.1.other', 'high');
      equal([weighing()['What comes first depends on what is open'], fieldOf('cell.0.1.on').selectedOptions[0].textContent], [['If \u201cWe have the people\u201d holds: Buy and Build are even. Buy and Build are rated alike in all that counts.', 'If \u201cWe have the people\u201d doesn\u2019t hold: Only Buy is left. '], '1: We have the people'], 'the cases');
    });
    await check('more alternatives and criteria, and without them again', () => {
      doWeigh('add-option');
      equal([document.activeElement, weighing().said], [fieldOf('option.2'), 'One rating is missing, so nothing is said yet: Cost of Alternative 3.'], 'the new one');
      setField('option.2', 'build');
      doWeigh('add-criterion');
      equal(state().criteria.map((c) => c.cells.length), [3, 3, 3], 'the ratings');
      equal(fieldOf('cell.0.2.level').getAttribute('aria-label'), 'Cost, build (2)', 'a name that is there twice');
      doWeigh('option.0');
      doWeigh('criterion.2');
      equal([state().options, state().criteria.length, state().criteria[0].cells.map((c) => c.on)], [['Build', 'build'], 2, [0, null]], 'the rest');
      doWeigh('condition.0');
      equal([state().conditions, state().criteria[0].cells[0].on], [[], null], 'without the condition');
    });
    await check('what was removed comes back, one after the other, and nothing is lost on the way', () => {
      const seen = [];
      const steps = JSON.parse(localStorage.getItem('mermaid_studio_alternatives')).past.length + 1;
      for (let i = 0; i < steps; i++) { seen.push(JSON.stringify(state())); $('weigh-back').click(); }
      equal([JSON.stringify(state()), new Set(seen).size, seen.some((one) => one.includes('"Buy"') && one.includes('We have the people'))], [seen[0], steps, true], 'all of them');
    });
    await check('no more than fits, and the buttons show it', () => {
      startsFrom('empty');
      for (let i = 0; i < 4; i++) doWeigh('add-option');
      for (let i = 0; i < 18; i++) doWeigh('add-criterion');
      equal([state().options.length, state().criteria.length, $('weigh-add-option').disabled, $('weigh-add-criterion').disabled], [6, 20, true, true], 'the table');
      for (let i = 0; i < 6; i++) { if (i) { setField(`cell.${i}.0.level`, 'on'); setField(`cell.${i}.0.on`, 'new'); } else setField(`cell.${i}.0.level`, 'on'); }
      setField('cell.7.0.level', 'on');
      equal([state().conditions.length, [...fieldOf('cell.7.0.on').options].some((o) => o.value === 'new')], [6, false], 'the conditions');
    });
    await check('a large one with six open conditions follows quickly', () => {
      const all = JSON.parse(localStorage.getItem('mermaid_studio_alternatives'));
      all.now.criteria.forEach((c, k) => c.cells.forEach((cell, i) => Object.assign(cell, { level: ['low', 'medium', 'high'][(k * 7 + i * 5) % 3], ...((k + i) % 4 ? { on: null, other: '' } : { on: (k + i) % 6, other: ['high', 'low'][k % 2] }) })));
      for (const q of all.now.conditions) q.holds = '';
      localStorage.setItem('mermaid_studio_alternatives', JSON.stringify(all));
      $('weigh-close').click();
      let t = performance.now();
      act('weigh', $('decisions-list'));
      const opened = performance.now() - t;
      for (let i = 0; i < 6; i++) setField(`condition.${i}.holds`, 'yes');
      t = performance.now();
      setField('criterion.3.name', 'Something');
      const typed = performance.now() - t;
      ok(opened < 1500 && typed < 400, `it opens in ${opened} ms, and takes ${typed} ms for a letter`);
      return `it opens in ${Math.round(opened)} ms, and takes ${Math.round(typed)} ms for a letter`;
    });
    await check('without storage, it says that it isn\u2019t kept', () => {
      startsFrom('example');
      const { setItem } = Storage.prototype;
      Storage.prototype.setItem = function () { throw new DOMException('Full', 'QuotaExceededError'); };
      try {
        setField('option.0', 'Kept nowhere');
        const isTold = () => isOpen('weigh-note') && $('weigh-note').textContent.startsWith('The browser\u2019s storage takes nothing now');
        ok(isTold(), 'there is no note');
        $('weigh-close').click();
        act('weigh', $('decisions-list'));
        equal([fieldOf('option.0').value, isTold()], ['Kept nowhere', true], 'the change and the note, after the dialog was closed');
      } finally { Storage.prototype.setItem = setItem; }
      setField('option.0', 'Kept again');
      ok(!isOpen('weigh-note'), 'the note stays');
    });
    await check('a table that was changed by hand, or can\u2019t be opened', async () => {
      const table = (options, rows) => `---\nstatus: proposed\n---\n# T\n\n| Criterion | Better | Importance | ${options.join(' | ')} |\n|${'---|'.repeat(3 + options.length)}\n${rows.join('\n')}\n`;
      adrs.write('0001-by-hand.md', table(['A', 'B'], ['|Cost|LESS|2|Low - Medium|cheap|', '| Fits | yes | mandatory | yes | no if 3, else yes |']));
      adrs.write('0002-one.md', table(['A'], ['| Cost | less | 2 | low |']));
      adrs.write('0003-long.md', table(['A', 'B'], Array.from({ length: 23 }, (_, i) => `| C${i} | more | 1 | low | high |`)));
      $('weigh-close').click();
      await takesFolder();
      act('weigh', $('decisions-list'));
      const note = () => ($('weigh-note').hidden ? '' : $('weigh-note').textContent);
      startsFrom('#1');
      equal([note(), state().criteria.map((c) => c.cells.map((one) => one.level)), weighing().said], ['2 entries of its table couldn\u2019t be understood, and are open here.', [['low\u2013medium', ''], ['yes', 'no']], 'One rating is missing, so nothing is said yet: Cost of B.'], 'the one that was changed by hand');
      const before = JSON.stringify(state());
      startsFrom('#2');
      equal([note(), JSON.stringify(state())], ['The table in ADR-0002 can\u2019t be opened here: it needs 2 to 6 alternatives, and a criterion. What was here before is still here.', before], 'the one with a single alternative');
      startsFrom('#3');
      equal([note(), state().criteria.length], ['Only the first 20 criteria of its table are here.', 20], 'the long one');
      startsFrom('example');
      equal(note(), '', 'the note after another start');
      setField('option.0', 'Kept again');
    });
    await check('another tab that changes it is told of', () => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'mermaid_studio_alternatives' }));
      equal($('weigh-note').textContent, 'It was changed in another tab as well. What is changed last is what stays.', 'the note');
    });
  }, async (check) => {
    await begin();
    await check('it is still there after a restart', async () => {
      await opensWeighing();
      equal([fieldOf('option.0').value, $('weigh-title').value, $('weigh-back').hidden], ['Kept again', 'Run work in the background', false], 'the table');
      press('Escape');
      ok(!isOpen('modal-weigh') && isOpen('decisions'), 'Escape closes more than the dialog');
    });
  });

  // Against a calculation written here on its own, on tables that this test writes as Markdown by itself.
  test('Alternatives: random tables', withAdrs, async (check) => {
    await beginEmpty();
    let seed = 20261224;
    const chance = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    const LEVELS = ['low', 'low\u2013medium', 'medium', 'medium\u2013high', 'high'];
    const ODD = ['A | B', 'C\\D', '<b>E</b>', '`F`', '*G*', 'H_i_j', '[K](l)', 'M: n, o', '\u03a5\u03c0\u03b7\u03c1\u03b5\u03c3\u03af\u03b1', 'Q.r. s', '"T"', '#1'];
    const make = () => {
      const n = 2 + chance(3), conditions = Array.from({ length: chance(4) }, (_, i) => ({ text: `Q${i}`, holds: ['open', 'open', 'yes', 'no'][chance(4)] }));
      const rows = Array.from({ length: 2 + chance(4) }, (_, k) => {
        const better = ['more', 'less', 'yes'][chance(3)], words = better === 'yes' ? ['no', 'yes'] : LEVELS;
        const cell = () => (conditions.length && !chance(3) ? { on: chance(conditions.length), a: words[chance(words.length)], b: words[chance(words.length)] } : { a: words[chance(words.length)] });
        return { name: `R${k}`, better, must: !chance(4), least: better === 'yes' ? 'yes' : LEVELS[1 + chance(3)], weight: chance(6), cells: Array.from({ length: n }, cell) };
      });
      return { options: Array.from({ length: n }, (_, i) => `O${i}`), conditions, rows };
    };
    const written = (t) => [`---\nstatus: proposed\n---\n# T\n\n| Criterion | Better | Importance | ${t.options.join(' | ')} |`, `|${'---|'.repeat(3 + t.options.length)}`,
      ...t.rows.map((r) => `| ${r.name} | ${r.better} | ${r.must ? `mandatory: ${r.least}` : r.weight} | ${r.cells.map((c) => (c.on === undefined ? c.a : `${c.a} if ${c.on + 1}, else ${c.b}`)).join(' | ')} |`), '', ...t.conditions.map((q, i) => `${i + 1}. ${q.text}: **${q.holds}**`)].join('\n');
    const points = (r, word) => (r.better === 'yes' ? (word === 'yes' ? 4 : 0) : r.better === 'less' ? 4 - LEVELS.indexOf(word) : LEVELS.indexOf(word));
    // The order for one set of answers, as "O1" or "O0=O2 > O1", and '' when none is left.
    const orderOf = (t, answers) => {
      const word = (r, i) => { const c = r.cells[i]; return c.on === undefined || answers[c.on] ? c.a : c.b; };
      const left = t.options.map((name, i) => ({ name, i })).filter(({ i }) => t.rows.every((r) => !r.must || points(r, word(r, i)) >= points(r, r.least)));
      const total = ({ i }) => t.rows.filter((r) => !r.must).reduce((sum, r) => sum + r.weight * points(r, word(r, i)), 0);
      return [...new Set(left.map(total))].sort((x, y) => y - x).map((sum) => left.filter((o) => total(o) === sum).map((o) => o.name).join('=')).join(' > ');
    };
    const answersOf = (t) => t.conditions.reduce((all, q) => all.flatMap((one) => (q.holds === 'open' ? [[...one, true], [...one, false]] : [[...one, q.holds === 'yes']])), [[]]);
    const firstOf = (t) => [...new Set(answersOf(t).map((answers) => orderOf(t, answers).split(' > ')[0]))].sort().join(' / ');
    // The words of the result, turned back.
    const names = (words) => words.split(/, | and /).join('=');
    const orderSaid = (words) => (/^None of them/.test(words) ? '' : (/^Only (\S+) is left/.exec(words) || [])[1] || ((/^(.+?) are even\.( |$)/.exec(words) || [])[1] ? names(/^(.+?) are even\./.exec(words)[1]) : words.slice(0, words.indexOf('.')).split(/(?: comes| are even, and come) first, then |, then /).map(names).join(' > ')));
    const shows = async (t) => {
      adrs.write('0001-t.md', written(t));
      act('folder', $('decisions-list'));
      await until(() => toasts().length, 'the folder');
      clearToasts();
      if (!isOpen('modal-weigh')) act('weigh', $('decisions-list'));
      ok($('weigh-start').querySelector('option[value="#1"]'), 'the table isn\u2019t offered');
      startsFrom('#1');
      const parts = weighing();
      $('weigh-close').click();
      return parts;
    };
    await opensDecisions();
    const seen = { one: 0, cases: 0, none: 0, even: 0, turns: 0 };
    await check('90 of them: each case, and each change that is named', async () => {
      for (let round = 0; round < 90; round++) {
        const t = make(), parts = await shows(t), text = written(t);
        const cases = parts.said ? [parts.said] : parts['What comes first depends on what is open'];
        for (const answers of answersOf(t)) {
          const own = cases.filter((one) => [...one.matchAll(/\u201cQ(\d)\u201d (holds|doesn\u2019t hold)/g)].every(([, q, says]) => answers[q] === (says === 'holds')));
          equal(own.length, 1, `the cases for ${show(answers)} in\n${text}\n${show(cases)}`);
          equal(orderSaid(own[0].replace(/^If .*?: /, '')), orderOf(t, answers), `the order for ${show(answers)} in\n${text}\n${own[0]}`);
        }
        const base = firstOf(t);
        if (cases.length > 1) seen.cases++; else seen.one++;
        if (!base) seen.none++; if (base.includes('=')) seen.even++;
        const turns = parts['What would change it'];
        equal(!!turns, !base.includes(' / '), `whether changes are named in\n${text}`);
        if (!turns) continue;
        // Every single change, tried here one by one.
        const expected = new Map();
        const tries = (words, change) => { const other = structuredClone(t); change(other); const then = firstOf(other); if (then !== base) expected.set(words, then); return then !== base; };
        t.conditions.forEach((q, i) => { if (q.holds !== 'open') tries(`\u201cQ${i}\u201d ${q.holds === 'yes' ? 'doesn\u2019t hold' : 'holds'}`, (o) => { o.conditions[i].holds = q.holds === 'yes' ? 'no' : 'yes'; }); });
        t.rows.forEach((r, k) => {
          if (r.must) tries(`\u201cR${k}\u201d were very important instead of mandatory`, (o) => { Object.assign(o.rows[k], { must: false, weight: 5 }); });
          else if (r.weight) for (let by = 1, found = false; by <= 5 && !found; by++) for (const weight of [r.weight + by, r.weight - by]) if (!found && weight >= 0 && weight <= 5) found = tries(weight ? `\u201cR${k}\u201d had a weight of ${weight} instead of ${r.weight}` : `\u201cR${k}\u201d didn\u2019t count`, (o) => { o.rows[k].weight = weight; });
        });
        if (!base.includes('=')) t.rows.forEach((r, k) => {
          const words = r.better === 'yes' ? ['no', 'yes'] : LEVELS;
          if (r.must || r.weight) r.cells.forEach((c, i) => { for (const part of c.on === undefined ? ['a'] : { yes: ['a'], no: ['b'], open: ['a', 'b'] }[t.conditions[c.on].holds]) for (const step of [1, -1]) { const to = words[words.indexOf(c[part]) + step]; if (to) tries(`\u201cR${k}\u201d were ${to} instead of ${c[part]} for O${i}`, (o) => { o.rows[k].cells[i][part] = to; }); } });
        });
        const said = new Map(turns.filter((one) => one.startsWith('If ') && !one.startsWith('If any rating')).map((one) => { const [, words, then] = /^If (.*?): (.*)\.$/.exec(one); return [words, then]; }));
        equal([...said.keys()].sort(), [...expected.keys()].sort(), `the changes in\n${text}`);
        for (const [words, then] of said) equal(/hangs on what is open/.test(then) ? 'open' : /^none/.test(then) ? '' : names(then.replace(/ (?:comes first|are even)$/, '')), expected.get(words).includes(' / ') ? 'open' : expected.get(words), `what follows if ${words} in\n${text}`);
        seen.turns += said.size;
      }
      ok(seen.cases > 12 && seen.none > 3 && seen.even > 3 && seen.turns > 150, `too few of a kind: ${show(seen)}`);
      return show(seen);
    });
    await check('30 with odd names go into an ADR and come back the same', async () => {
      for (let round = 0; round < 30; round++) {
        const t = make();
        t.rows.forEach((r) => { r.weight = r.weight || 1; });
        await shows(t);
        act('weigh', $('decisions-list'));
        const odd = () => `${ODD[chance(ODD.length)]} ${round}${chance(9)}`;
        t.options.forEach((_, i) => setField(`option.${i}`, `${i} ${odd()}`));
        t.rows.forEach((_, k) => { setField(`criterion.${k}.name`, `${k} ${odd()}`); setField(`cell.${k}.0.why`, odd()); });
        t.conditions.forEach((_, i) => { if (fieldOf(`condition.${i}.text`)) setField(`condition.${i}.text`, `${i} ${odd()}`); });
        $('weigh-title').value = odd(); $('weigh-title').dispatchEvent(new Event('input'));
        $('weigh-need').value = `# ${odd()}\n--- ${odd()}\n| ${odd()} |`; $('weigh-need').dispatchEvent(new Event('input'));
        const kept = () => { const { now } = JSON.parse(localStorage.getItem('mermaid_studio_alternatives')); for (const c of now.criteria) c.least = c.weight === 'must' && c.better !== 'yes' ? c.least : ''; return now; };
        const before = kept();
        const { text } = await output(() => $('weigh-copy').click(), 'the text');
        $('weigh-close').click();
        adrs.write('0001-t.md', text.replace(/^# ADR-\d+/m, '# ADR-1'));
        act('folder', $('decisions-list'));
        await until(() => toasts().some((one) => one.startsWith('adr:')), 'the folder');
        clearToasts();
        act('weigh', $('decisions-list'));
        startsFrom('#1');
        equal([kept(), isOpen('weigh-note')], [before, false], `the comparison from\n${text}`);
        $('weigh-close').click();
      }
    });
  });

  /* ---------- Rules for an architecture ---------- */
  const rulesSay = () => (isOpen('st-rules') ? $('st-rules').textContent : null);
  const markedLines = () => [...$('ed-lines').children].map((row, i) => (row.classList.contains('breaks-rule') ? i + 1 : 0)).filter(Boolean);
  const GATEWAY = 'flowchart LR\n  %% rule: Client must go through Gateway because it checks who is asking\n  Client --> Gateway\n  Gateway --> Orders\n  Orders --> OrdersDB';
  test('Rules: what they say', {}, async (check) => {
    await ready();
    const BYPASS = GATEWAY + '\n  Client -.-> Cache\n  Cache -.-> OrdersDB';
    await check('a rule that is kept', async () => {
      await type(GATEWAY);
      equal([panel(), rulesSay(), markedLines()], [null, '1 rule kept', []], 'the warning, the status and the marked lines');
    });
    await check('a way around is named, with its lines and the reason', async () => {
      await type(BYPASS);
      equal(panel(), '1 broken rule: \u2022 The rule on line 2, \u201cClient must go through Gateway\u201d, is broken: Client \u2192 Cache \u2192 OrdersDB goes around Gateway (lines 6 and 7). Its reason: it checks who is asking.', 'the warning');
      equal([rulesSay(), markedLines()], ['1 rule: 1 broken', [6, 7]], 'the status and the marked lines');
      const lit = [...drawing().querySelectorAll('[data-ast]')].filter((el) => el.getAnimations().some((a) => JSON.stringify(a.effect.getKeyframes()).includes('drop-shadow'))).map((el) => el.dataset.ast);
      ok(lit.includes('e:Client>Cache') && lit.includes('e:Cache>OrdersDB') && !lit.includes('e:Client>Gateway'), `what glows is ${lit}`);
      ok(!drawing().outerHTML.includes('--warn'), 'the glow is part of the drawing');
    });
    await check('the line button goes from link to link', () => {
      const seen = [];
      for (let i = 0; i < 3; i++) { $('problem-line').click(); seen.push(source().slice($('code').selectionStart, $('code').selectionEnd)); }
      equal(seen, ['Client -.-> Cache', 'Cache -.-> OrdersDB', 'Client -.-> Cache'], 'what it selects');
    });
    await check('a link that breaks two rules is visited once', async () => {
      await type(BYPASS.replace('  Client -->', '  %% rule: Client must not reach Cache\n  Client -->'));
      ok(/^2 broken rules: /.test(panel()), `the warning says ${panel()}`);
      const seen = [];
      for (let i = 0; i < 3; i++) { $('problem-line').click(); seen.push(source().slice($('code').selectionStart, $('code').selectionEnd)); }
      equal(seen, ['Client -.-> Cache', 'Cache -.-> OrdersDB', 'Client -.-> Cache'], 'what it selects');
    });
    await check('the marks go when the rule is kept again, and on an error', async () => {
      await type(GATEWAY);
      equal([panel(), markedLines()], [null, []], 'the warning and the marked lines');
      await type(BYPASS);
      await type(BYPASS + '\n  Client --> [');
      equal([liveState(), rulesSay(), markedLines()], ['error', null, []], 'the state, the status and the marked lines');
    });
    await check('an empty diagram and one without rules say nothing', async () => {
      await type(flow('None'));
      equal([panel(), rulesSay()], [null, null], 'without rules');
      await type(BYPASS);
      await type('');
      equal([rulesSay(), markedLines()], [null, []], 'the empty one');
    });
  });
  test('Rules: each kind', {}, async (check) => {
    await ready();
    const CASES = {
      'to a target: another way out is fine': ['Client must go through Gateway to DB', 'Client --> Gateway --> DB\n  Client --> Login', '1 rule kept', null],
      'to a target: a way around isn\u2019t': ['Client must pass through Gateway to reach DB', 'Client --> Gateway --> DB\n  Client --> Orders --> DB', '1 rule: 1 broken', 'Client \u2192 Orders \u2192 DB goes around Gateway (line 4)'],
      'every way out, each on its own': ['Client must go through Gateway', 'Client --> Gateway --> DB\n  Client --> A --> DB\n  Client --> B', '1 rule: 1 broken', 'Client \u2192 A \u2192 DB goes around Gateway (line 4). Client \u2192 B goes around Gateway (line 5)'],
      'must not reach': ['Web must not reach DB', 'Web --> Api --> DB', '1 rule: 1 broken', 'Web \u2192 Api \u2192 DB leads there (line 3)'],
      'a gateway that a cache goes around, with the styles that show it': ['Client must go through Gateway to OrdersDB', 'Client --> Gateway\n  Gateway --> Orders\n  Orders --> OrdersDB[(Orders DB)]\n  Client -.-> Cache\n  Cache -.-> OrdersDB\n  classDef violation fill:#fee2e2,stroke:#dc2626,color:#991b1b\n  class Cache violation\n  linkStyle 3,4 stroke:#dc2626,stroke-width:3px', '1 rule: 1 broken', 'Client \u2192 Cache \u2192 OrdersDB goes around Gateway (lines 6 and 7)'],
      'the same without one of the two': ['Client must go through Gateway to OrdersDB', 'Client --> Gateway\n  Gateway --> Orders\n  Orders --> OrdersDB[(Orders DB)]\n  Cache -.-> OrdersDB', '1 rule kept', null],
      'an arrow the other way': ['Web must not reach DB', 'DB --> Web', '1 rule kept', null],
      'an arrow both ways': ['Web must not reach DB', 'DB <--> Web', '1 rule: 1 broken', 'Web \u2192 DB'],
      'a line without an arrow, and one that isn\u2019t drawn': ['Web must not reach DB', 'Web --- DB\n  Web ~~~ DB', '1 rule kept', null],
      'dotted links count': ['Web must not reach DB', 'Web -.-> DB', '1 rule: 1 broken', 'Web \u2192 DB'],
      'unless they are ignored': ['Web must not reach DB, ignoring dotted links', 'Web -.-> DB\n  Web --> Api', '1 rule kept', null],
      'by the label, in quotes': ['"Web client" must not reach "Orders DB"', 'W["Web client"] --> D[(Orders DB)]', '1 rule: 1 broken', 'W \u2192 D'],
      'by the label, as it is': ['Web client must not reach Orders DB', 'W["Web client"] --> D[(Orders DB)]', '1 rule: 1 broken', 'W \u2192 D'],
      'Greek names': ['\u03a0\u03b5\u03bb\u03ac\u03c4\u03b7\u03c2 must not reach \u0392\u03ac\u03c3\u03b7', '\u03a0\u03b5\u03bb\u03ac\u03c4\u03b7\u03c2 --> \u0392\u03ac\u03c3\u03b7', '1 rule: 1 broken', '\u03a0\u03b5\u03bb\u03ac\u03c4\u03b7\u03c2 \u2192 \u0392\u03ac\u03c3\u03b7'],
      'a link to a group leads to what is in it': ['Web must not reach DB', 'Web --> S\n  subgraph S [Data tier]\n    subgraph T\n      DB\n    end\n  end', '1 rule: 1 broken', 'Web \u2192 Data tier (contains T) (contains DB) leads there (line 3)'],
      'a link from a group leads on from what is in it': ['A must not reach X', 'subgraph S [Data tier]\n    A\n    B\n  end\n  S --> X', '1 rule: 1 broken', 'A (in Data tier) \u2192 X leads there (line 7)'],
      'being in one group leads nowhere': ['A must not reach B', 'subgraph S\n    A\n    B\n  end\n  S --> X', '1 rule kept', null],
      'groups in the rule': ['"Front end" must go through Edge to "Data tier"', 'subgraph F [Front end]\n    Web --> App\n  end\n  subgraph D [Data tier]\n    DB\n  end\n  Web --> Edge --> DB\n  App --> DB', '1 rule: 1 broken', 'App \u2192 DB goes around Edge (line 10)'],
      'no cycles': ['no cycles', 'A --> B --> C --> A\n  C --> D', '1 rule: 1 broken', 'A \u2192 B \u2192 C \u2192 A goes round (line 3)'],
      'to and fro on one link is no cycle': ['no cycles', 'A <--> B --> C', '1 rule kept', null],
      'a cycle by a link from a group': ['no cycles', 'subgraph S[Services]\n    A[Service A]\n  end\n  S --> B[Service B]\n  B --> A', '1 rule: 1 broken', 'A (in Services) \u2192 B \u2192 A goes round (lines 6 and 7)'],
      'a cycle by a link to a group': ['no cycles', 'B --> S\n  subgraph S[Services]\n    A\n    C\n  end\n  A --> B', '1 rule: 1 broken', 'B \u2192 Services (contains A) \u2192 B goes round (lines 3 and 8)'],
      'groups that lead to each other, once and not for each in them': ['no cycles', 'S --> T\n  T --> S\n  subgraph S\n    A\n    B\n  end\n  subgraph T\n    C\n  end', '1 rule: 1 broken', 'S \u2192 T \u2192 S goes round (lines 3 and 4).'],
      'to and fro on one link at a group is none either': ['no cycles', 'Client <--> S\n  subgraph S[Backend]\n    Api --> Orders --> DB\n  end', '1 rule kept', null],
      'but another link back is': ['no cycles', 'Client <--> S\n  subgraph S[Backend]\n    Api --> Orders\n  end\n  Orders --> Client', '1 rule: 1 broken', 'Client \u2192 Backend (contains Orders) \u2192 Client goes round (lines 3 and 7)'],
      'dotted links that are ignored make none': ['no cycles, ignoring dotted links', 'subgraph S\n    A\n  end\n  S -.-> B\n  B --> A', '1 rule kept', null],
      'several links in one statement': ['Web must not reach DB', 'Web --> Api & Cache --> DB', '1 rule: 1 broken', 'Web \u2192 Api \u2192 DB leads there (line 3)']
    };
    for (const [what, [rule, body, status, says]] of Object.entries(CASES)) {
      await check(what, async () => {
        await type(`flowchart LR\n  %% rule: ${rule}\n  ${body}`);
        equal(rulesSay(), status, 'the status');
        if (says) ok((panel() || '').includes(says), `the warning says ${panel()}`); else equal(panel(), null, 'the warning');
      });
    }
  });
  // A rule that isn't checked would seem to be kept, so it always says so.
  test('Rules: never kept without a check', {}, async (check) => {
    await ready();
    const NOT = '1 rule: 1 not checked';
    const CASES = {
      'a name that isn\u2019t there': ['flowchart LR\n  %% rule: Client must go through Gatway\n  Client --> Gateway', NOT, 'there is no \u201cGatway\u201d in the diagram; is \u201cGateway\u201d meant?'],
      'a label that two have': ['flowchart LR\n  %% rule: Web must not reach DB\n  Web --> A[DB]\n  Web --> B[DB]', NOT, '2 elements are called \u201cDB\u201d: use the name of one, A or B.'],
      'words it doesn\u2019t know': ['flowchart LR\n  %% rule: Client should avoid DB\n  Client --> DB', NOT, 'write it as'],
      'no words at all': ['flowchart LR\n  %% rule:\n  Client --> DB', NOT, 'write it as'],
      'an element and its own group': ['flowchart LR\n  %% rule: S must not reach A\n  subgraph S\n    A\n  end\n  A --> B', NOT, 'or in it'],
      'another type of diagram': ['sequenceDiagram\n  %% rule: no cycles\n  A->>B: Hi', NOT, 'only for flowcharts so far'],
      'nothing to check': ['flowchart LR\n  %% rule: Client must go through Gateway to DB\n  Gateway --> Client\n  Gateway --> DB', '1 rule: 1 with nothing to check', null],
      'a line that is missing from the diagram': ['flowchart LR\n  %% rule: Web must not reach DB\n  Web["Set direction LR"] --> DB\n  Web --> Api\n  Api --> X\n  Y --> DB', '1 rule: not certain', '1 missing line']
    };
    for (const [what, [text, status, says]] of Object.entries(CASES)) {
      await check(what, async () => {
        await type(text);
        equal(rulesSay(), status, 'the status');
        if (says) ok((panel() || '').includes(says), `the warning says ${panel()}`); else equal(panel(), null, 'the warning');
      });
    }
    await check('several rules, each with its own answer', async () => {
      await type('flowchart LR\n  %% rule: A must not reach C\n  %% rule: no cycles\n  %% rule: A must not reach Z\n  A --> B --> C');
      equal(rulesSay(), '3 rules: 1 broken, 1 not checked', 'the status');
      ok(/^1 broken rule \u00b7 1 rule not checked: /.test(panel()), `the warning says ${panel()}`);
      ok($('st-rules').dataset.tip.endsWith('Line 2: broken\nLine 3: kept\nLine 4: not checked'), `the tip says ${$('st-rules').dataset.tip}`);
    });
  });
  test('Rules: what a failure must not reach', {}, async (check) => {
    await ready();
    const CHAIN = 'Customer --> Orders --> Payments';
    const CASES = {
      'one that is reached, with the way': ['a failure of Payments must not reach Customer', CHAIN, '1 rule: 1 broken', 'A failure of Payments reaches Customer: Customer depends on Orders and Orders on Payments (line 3).'],
      'with its reason': ['a failure of Payments must not reach Customer because orders go on', CHAIN, '1 rule: 1 broken', '(line 3). Its reason: orders go on.'],
      'one that it doesn\u2019t reach': ['a failure of Customer must not reach Payments', CHAIN, '1 rule kept', null],
      'other words for it': ['the failure of Payments must never affect Customer', CHAIN, '1 rule: 1 broken', 'A failure of Payments reaches Customer'],
      'a queue in between keeps it': ['a failure of Payments must not reach Customer', 'Customer --> Orders -->|publishes| Bus:::queue\n  Bus --> Payments', '1 rule kept', null],
      'the queue itself doesn\u2019t': ['a failure of Bus must not reach Customer', 'Customer --> Orders -->|publishes| Bus:::queue\n  Bus --> Payments', '1 rule: 1 broken', 'Orders on Bus'],
      'who only waits isn\u2019t affected': ['a failure of Orders must not reach Payments', 'Customer --> Orders -->|publishes| Bus:::queue\n  Bus --> Payments', '1 rule kept', null],
      'a fallback keeps it': ['a failure of Payments must not reach Customer', 'Customer --> Orders\n  Orders -->|circuit breaker| Payments\n  Orders -.->|fallback| Later', '1 rule kept', null],
      'and so does a call that isn\u2019t essential': ['a failure of Payments must not reach Customer', `${CHAIN}\n  %% not essential: Payments for Orders because it can be paid later`, '1 rule kept', null],
      'a group fails as a whole': ['a failure of "Data tier" must not reach Web', 'Web --> Api --> DB[(Data)]\n  subgraph D [Data tier]\n    DB\n  end', '1 rule: 1 broken', 'A failure of Data tier reaches Web'],
      'a group is reached when one in it is': ['a failure of DB must not reach "Front end"', 'subgraph F [Front end]\n    Web\n    Help\n  end\n  Web --> DB[(Data)]', '1 rule: 1 broken', 'reaches Front end: Web depends on Data (line 7)'],
      'the line between two': ['a failure between Orders and Payments must not reach Customer', CHAIN, '1 rule: 1 broken', 'A failure between Orders and Payments reaches Customer: Customer depends on Orders and Orders on Payments'],
      'all lines between two groups, either way': ['a failure between Cloud and Site must not reach Customer', 'Customer --> A\n  subgraph Cloud\n    A\n    B\n  end\n  subgraph Site\n    C\n    D\n  end\n  D --> B\n  A --> C', '1 rule: 1 broken', 'A on C (lines 3 and 13)'],
      'a line that nobody needs': ['a failure between Orders and Mail must not reach Customer', `${CHAIN}\n  Mail --> Orders`, '1 rule kept', null],
      'no line between them': ['a failure between Customer and Payments must not reach Orders', CHAIN, '1 rule: 1 with nothing to check', null],
      'without dotted links': ['a failure of Payments must not reach Customer, ignoring dotted links', 'Customer --> Orders -.-> Payments', '1 rule kept', null],
      'a reply is followed by nobody': ['a failure of Customer must not reach Orders', 'Customer --> Orders\n  Orders -->|reply| Customer', '1 rule kept', null],
      'by the first line of a label, without its tags': ['a failure of "Pay desk" must not reach Shop', 'S["<b>Shop</b><br>sells"] --> P["<b>Pay desk</b><br>takes money"]', '1 rule: 1 broken', 'A failure of Pay desk reaches Shop: Shop depends on Pay desk (line 3)'],
      'a name that isn\u2019t there': ['a failure of Paymens must not reach Customer', CHAIN, '1 rule: 1 not checked', 'is \u201cPayments\u201d meant?'],
      'one that is in the other': ['a failure of S must not reach Orders', `${CHAIN}\n  subgraph S\n    Orders\n  end`, '1 rule: 1 not checked', 'or in it']
    };
    for (const [what, [rule, body, status, says]] of Object.entries(CASES)) {
      await check(what, async () => {
        await type(`flowchart LR\n  %% rule: ${rule}\n  ${body}`);
        equal(rulesSay(), status, `the status, as it warns ${panel()}`);
        if (says) ok((panel() || '').includes(says), `the warning says ${panel()}`); else equal(panel(), null, 'the warning');
      });
    }
    await check('while it isn\u2019t clear what something is, it is never kept', async () => {
      const text = 'flowchart LR\n  %% rule: a failure of Bus must not reach Payments\n  Orders --> Bus@{ shape: h-cyl, label: "Orders DB" }\n  Bus --> Payments';
      await type(text);
      equal(rulesSay(), '1 rule: 1 not checked', 'drawn as a queue, and called a store');
      ok(panel().includes('it hangs on what Orders DB is, and that isn\u2019t clear') && panel().includes('If it is a store, this is broken: A failure of Orders DB reaches Payments'), `the warning says ${panel()}`);
      await type(`${text}\n  %% confirmed: Bus is a queue`);
      equal(rulesSay(), '1 rule kept', 'a queue');
      await type(`${text}\n  %% confirmed: Bus is a store`);
      equal(rulesSay(), '1 rule: 1 broken', 'a store');
    });
    // Against a search that is written here on its own: with nothing but calls, all that lead to it are affected.
    await check('100 random diagrams, against a plain search and the panel', async () => {
      const chance = (n) => Math.floor(Math.random() * n), seen = { broken: 0, kept: 0, idle: 0 };
      for (let round = 0; round < 100; round++) {
        const size = 4 + chance(4), links = Array.from({ length: size + chance(size) }, () => { const a = chance(size); return [a, (a + 1 + chance(size - 1)) % size]; });
        const [x, y, z] = [...Array(size).keys()].sort(() => Math.random() - 0.5), isLine = !chance(3);
        const text = `flowchart LR\n  %% rule: a failure ${isLine ? `between N${x} and N${y} must not reach N${z}` : `of N${x} must not reach N${z}`}\n${Array.from({ length: size }, (_, i) => `  N${i}`).join('\n')}\n${links.map(([a, b]) => `  N${a} ${['-->', '==>', '-.->'][chance(3)]} N${b}`).join('\n')}`;
        const cut = links.filter(([a, b]) => (a === x && b === y) || (a === y && b === x));
        const hit = new Set(isLine ? cut.map(([a]) => a) : [x]);
        for (const one of hit) for (const [a, b] of links) if (b === one) hit.add(a);
        const wanted = isLine && !cut.length ? 'idle' : hit.has(z) ? 'broken' : 'kept';
        await type(text);
        equal(rulesSay(), { broken: '1 rule: 1 broken', kept: '1 rule kept', idle: '1 rule: 1 with nothing to check' }[wanted], `the status in round ${round}, for ${show(text)}`);
        if (!isLine && !(round % 5)) { await fails(`N${x}\n`); equal(reaches().some((one) => one.startsWith(`Affected | N${z} |`)), wanted === 'broken', `the panel for ${show(text)}`); $('failure-close').click(); }
        seen[wanted]++;
      }
      ok(seen.broken > 15 && seen.kept > 15 && seen.idle > 3, `too few of a kind: ${show(seen)}`);
      return show(seen);
    });
    await check('a large diagram with ten of them takes little time', async () => {
      await type('flowchart LR\n' + Array.from({ length: 10 }, (_, i) => `  %% rule: a failure of N${i} must not reach N${i + 300}`).join('\n') + '\n' + Array.from({ length: 700 }, (_, i) => `  N${i} --> N${(i * 7 + 11) % 700}\n  N${i} --> N${(i + 1) % 700}`).join('\n'));
      const parsedAt = performance.now();
      await type(`${source()}\n  N1 --> N5`);
      const ms = Math.round(performance.now() - parsedAt);
      ok(/broken/.test(rulesSay()) && ms < 9000, `${rulesSay()} after ${ms} ms`);
      return `drawn and checked in ${ms} ms`;
    });
  });
  test('Rules: made from a failure', {}, async (check) => {
    await ready();
    const form = () => $('failure-list').querySelector('.fail-rule form');
    const offers = () => [...form().querySelectorAll('optgroup')].map((g) => `${g.label}: ${[...g.children].map((o) => o.textContent).join(', ')}`);
    const makes = (whom) => rendered(() => { const s = form().querySelector('select'); s.value = [...s.options].find((o) => o.textContent === whom).value; form().requestSubmit(); });
    await check('the panel offers whom it must not reach, first those that it doesn\u2019t', async () => {
      await type(PAYS);
      await fails('N[Notification');
      equal([form().querySelector('label').firstChild.textContent + form().querySelector('b').textContent, offers()], ['Make it a rule: a failure of Notification Service', ['Not affected now: Payment Service, Payment Database', 'Affected now, so the rule is broken: Customer, API Gateway, Order Service']], 'the words and the choice');
    });
    await check('it goes into the diagram, and is checked at once', async () => {
      await makes('Payment Service');
      equal([source().split('\n').pop().trim(), rulesSay()], ['%% rule: a failure of N must not reach P', '1 rule kept'], 'the comment and the status');
      clearToasts();
      const s = form().querySelector('select');
      s.value = [...s.options].find((o) => o.textContent === 'Payment Service').value;
      form().requestSubmit();
      equal([toasts(), source().match(/%% rule/g).length], [['This rule is in the diagram already'], 1], 'the same once more');
      await makes('Customer');
      equal(rulesSay(), '2 rules: 1 broken', 'one that is broken');
      await undo();
      equal(rulesSay(), '1 rule kept', 'one step back');
    });
    await check('for an arrow, it is about the line between the two', async () => {
      await type(PAYS);
      await fails('--> P');
      await makes('Customer');
      equal([source().split('\n').pop().trim(), rulesSay()], ['%% rule: a failure between O and P must not reach U', '1 rule: 1 broken'], 'the comment and the status');
    });
  });
  // The same questions, answered in the plainest way: every link becomes one between all that is in its ends.
  test('Rules: against a plain search', {}, async (check) => {
    await ready();
    let seed = 7;
    const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    const tally = {};
    const one = async (padding) => {
      const count = 4 + random(6);
      const names = Array.from({ length: count }, (_, i) => `N${i}`);
      const inside = new Map(names.map((n) => [n, [n]]));
      const groups = [];
      // Some in a group, and some of those in one within it.
      const inner = names.filter(() => random(4) === 0), outer = names.filter((n) => !inner.includes(n) && random(4) === 0);
      if (inner.length) { inside.set('G1', inner); groups.push('G1'); }
      if (inner.length && outer.length) { inside.set('G2', [...inner, ...outer]); groups.push('G2'); }
      const ends = [...names, ...names, ...groups];
      const direct = new Map(names.map((n) => [n, new Set()]));
      const lines = [];
      for (let i = 0; i < count + random(4); i++) {
        const [a, b] = [ends[random(ends.length)], ends[random(ends.length)]];
        if (a === b || inside.get(a).some((x) => inside.get(b).includes(x))) continue;
        const arrow = ['-->', '-->', '-.->', '==>', '<-->', '---'][random(6)];
        lines.push(`  ${a} ${arrow} ${b}`);
        const lead = (from, to) => { for (const x of inside.get(from)) for (const y of inside.get(to)) direct.get(x).add(y); };
        if (arrow !== '---') lead(a, b);
        if (arrow === '<-->') lead(b, a);
      }
      const reached = (from, without) => {
        const seen = new Set(from);
        for (const x of seen) for (const y of direct.get(x)) if (!without.includes(y)) seen.add(y);
        return [...seen].filter((x) => !from.includes(x));
      };
      const pick = names.slice().sort(() => random(3) - 1);
      const [a, b, c] = [pick[0], pick[1], pick[2]].map((n, i) => (i === 0 && random(4) === 0 && groups.length ? 'G1' : n));
      const [A, B, C] = [a, b, c].map((n) => inside.get(n));
      if (A.includes(b) || A.includes(c)) return;
      const kind = random(3);
      const rule = [`${a} must not reach ${b}`, `${a} must go through ${b}`, `${a} must go through ${b} to ${c}`][kind];
      const expected = kind === 0 ? (reached(A, []).some((x) => B.includes(x)) ? 'broken' : 'kept')
        : kind === 1 ? (reached(A, B).length ? 'broken' : reached(A, []).length ? 'kept' : 'idle')
          : reached(A, B).some((x) => C.includes(x)) ? 'broken' : reached(A, []).some((x) => C.includes(x)) ? 'kept' : 'idle';
      const members = (list, indent) => list.map((n) => `${indent}${n}`).join('\n');
      const drawnGroups = !inner.length ? '' : outer.length ? `\n  subgraph G2\n${members(outer, '    ')}\n    subgraph G1\n${members(inner, '      ')}\n    end\n  end` : `\n  subgraph G1\n${members(inner, '    ')}\n  end`;
      const text = `flowchart LR\n  %% rule: ${rule}${drawnGroups}\n${members(names, '  ')}\n${lines.join('\n')}${padding}`;
      await type(text);
      const status = rulesSay();
      const got = { '1 rule kept': 'kept', '1 rule: 1 broken': 'broken', '1 rule: 1 with nothing to check': 'idle' }[status] || status;
      equal(got, expected, `${rule}, in\n${text.slice(0, 900)}\n: the answer`);
      tally[got] = (tally[got] || 0) + 1;
      if (got !== 'broken') return;
      // Each step of the way that is named has to be a link in the text, in the direction of its arrow.
      const lineOf = (n) => text.split('\n')[n - 1];
      for (const n of markedLines()) ok(/-->|-\.->|==>/.test(lineOf(n)), `line ${n} is marked: ${lineOf(n)}`);
    };
    await check('300 random diagrams', async () => {
      for (let i = 0; i < 300; i++) await one('');
      ok(['kept', 'broken', 'idle'].every((s) => tally[s] >= 15), `the answers are ${JSON.stringify(tally)}`);
      return JSON.stringify(tally);
    });
    await check('20 more, drawn by a worker', async () => {
      const padding = '\n' + Array.from({ length: 25 }, (_, i) => `  %% ${'x'.repeat(90)} ${i}`).join('\n');
      for (let i = 0; i < 20; i++) await one(padding);
    });
  });
  // The same meaning of a link at a group everywhere: what goes round, found in the plainest way, by trying each
  // way on with each set of links that were used, and what leads where, by every link between all in its ends.
  test('Rules: groups in the outline, focus and the review as well', {}, async (check) => {
    await ready();
    let seed = 23;
    const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    const tally = { round: 0, none: 0, 'only by groups': 0, 'both ways at a group': 0, focused: 0 };
    const isOn = (id) => $(id).getAttribute('aria-pressed') === 'true';
    const one = async (n) => {
      const names = Array.from({ length: 4 + random(4) }, (_, i) => `N${i}`);
      const places = new Map(names.map((x) => [x, ['', 'G1', 'G2', 'G3', ''][random(5)]]));   // G2 is in G1
      const groups = ['G1', 'G2', 'G3'].filter((g) => g !== 'G3' || random(2));
      for (const x of names) if (!groups.includes(places.get(x))) places.set(x, '');
      places.set('G2', 'G1');
      const all = [...names, ...groups];
      const upFrom = (x) => (x ? [x, ...upFrom(places.get(x))] : []);
      const holds = (g) => all.filter((x) => upFrom(x).includes(g));
      const ends = [...names, ...groups];
      const links = [];
      while (links.length < 5 + random(5)) {
        const [a, b] = [ends[random(ends.length)], ends[random(ends.length)]];
        if ((holds(a).includes(b) || holds(b).includes(a)) && random(8)) continue;   // seldom within itself
        links.push([a, ['-->', '-->', '-->', '-.->', '<-->', '---'][random(6)], b]);
      }
      // Each link by the pairs it joins: { n, from, to }.
      const steps = links.flatMap(([a, arrow, b], n) => (arrow === '---' ? [] : [[a, b], ...(arrow === '<-->' && a !== b ? [[b, a]] : [])])
        .flatMap(([from, to]) => holds(from).flatMap((x) => holds(to).map((y) => ({ n, from: x, to: y })))));
      const goesRound = (x, isOwn = () => true) => {
        const seen = new Set();
        const next = steps.filter((s) => s.from === x && s.to !== x && isOwn(s)).map((s) => [s.to, 1 << s.n]);
        while (next.length) {
          const [at, used] = next.pop();
          if (at === x) return true;
          if (seen.has(at + used)) continue;
          seen.add(at + used);
          for (const s of steps) if (s.from === at && !(used & (1 << s.n)) && isOwn(s)) next.push([s.to, used | (1 << s.n)]);
        }
        return false;
      };
      const round = all.filter((x) => goesRound(x)).sort();
      const drawn = (g, indent) => [`${indent}subgraph ${g}`, ...names.filter((x) => places.get(x) === g).map((x) => `${indent}  ${x}`), ...(g === 'G1' ? drawn('G2', `${indent}  `) : []), `${indent}end`];
      const text = ['flowchart LR', '  %% rule: no cycles', ...groups.filter((g) => g !== 'G2').flatMap((g) => drawn(g, '  ')), ...names.filter((x) => !places.get(x)).map((x) => `  ${x}`), ...links.map((l) => `  ${l.join(' ')}`)].join('\n');
      await type(text);
      const where = `, in\n${text}\n:`;
      equal(rulesSay(), round.length ? '1 rule: 1 broken' : '1 rule kept', `the rule${where} the status`);
      if (round.length) {
        // The first way that is named has as many arrows as links, so that none is used twice.
        const [, words, lines] = /broken: (.+?) goes round \(lines? ([^)]+)\)/.exec(panel());
        equal(words.split(' \u2192 ').length - 1, lines.split(/, | and /).length, `${words} (${lines})${where} its links`);
        for (const l of markedLines()) ok(/-->|-\.->/.test(text.split('\n')[l - 1]), `line ${l} is marked${where}`);
      }
      if (!isOn('btn-review')) $('btn-review').click();
      equal(found().out.some((f) => f.startsWith('Circular dependency')), round.length > 0, `the review finding a cycle${where}`);
      $('btn-outline').click();
      const view = [...$('outline-views').children].find((b) => /cycle/.test(b.textContent));
      if (view) view.click();
      equal(view ? rows().map((r) => r.dataset.shape.slice(2)).sort() : [], round, `the outline\u2019s list${where}`);
      $('outline-views').firstElementChild.click();
      tally[round.length ? 'round' : 'none']++;
      if (round.length && !all.some((x) => goesRound(x, (s) => { const [a, , b] = links[s.n]; return (a === s.from && b === s.to) || (a === s.to && b === s.from); }))) tally['only by groups']++;
      if (links.some(([a, arrow, b]) => arrow === '<-->' && /G/.test(a + b))) tally['both ways at a group']++;
      if (n % 4) return;
      // Focus: lines without an arrow count as well there, both ways.
      const joined = [...steps, ...links.filter(([, arrow]) => arrow === '---').flatMap(([a, , b]) => holds(a).flatMap((x) => holds(b).flatMap((y) => [{ from: x, to: y }, { from: y, to: x }])))];
      const x = names[random(names.length)];
      if (!joined.some((s) => s.from === x || s.to === x)) return;
      const reached = (from, to) => { const seen = new Set([x]); for (const at of seen) for (const s of joined) if (s[from] === at) seen.add(s[to]); return [...seen].filter((s) => /^N/.test(s)).sort(); };
      rows().find((r) => r.dataset.shape === `n:${x}`).click();
      if (isOpen('focusbar')) press('Escape');
      $('shape-focus').click();
      await until(() => isOpen('focusbar'), `the focus on ${x}${where}`);
      const seen = {};
      for (const dir of ['up', 'down']) { choose('seg-focus', dir); seen[dir] = inFocus().filter((s) => /^n:/.test(s)).map((s) => s.slice(2)); }
      choose('seg-focus', 'both');
      $('focus-end').click();
      equal(seen, { up: reached('to', 'from'), down: reached('from', 'to') }, `the focus on ${x}${where}`);
      tally.focused++;
    };
    await check('150 random diagrams', async () => {
      for (let i = 0; i < 150; i++) await one(i);
      ok(Object.values(tally).every((n) => n >= 20), `they are ${JSON.stringify(tally)}`);
      return JSON.stringify(tally);
    });
  });
  test('Rules: a large diagram', {}, async (check) => {
    await ready();
    await check('a thousand elements in groups with links both ways take little time', async () => {
      const groups = Array.from({ length: 20 }, (_, g) => `  subgraph G${g}\n${Array.from({ length: 50 }, (_, i) => `    a${g * 50 + i}${i % 10 ? '' : ` --> a${g * 50 + i + 1}`}`).join('\n')}\n  end`).join('\n');
      const links = Array.from({ length: 19 }, (_, g) => `  G${g} <--> G${g + 1}`).join('\n');
      const took = async (text) => { const t0 = performance.now(); await type(text); return performance.now() - t0; };
      const text = `flowchart LR\n${groups}\n${links}`;
      await took(text);
      const without = await took(`${text}\n  %% again`);
      const kept = await took(`${text}\n  %% rule: no cycles`);
      equal(rulesSay(), '1 rule kept', 'the status');
      const broken = await took(`${text}\n  G19 --> G0\n  %% rule: no cycles`);
      equal(rulesSay(), '1 rule: 1 broken', 'the status with a way back');
      ok(kept - without < 600 && broken - without < 900, `without the rule it takes ${Math.round(without)} ms, kept ${Math.round(kept)} ms, broken ${Math.round(broken)} ms`);
      return `${Math.round(without)} ms without the rule, ${Math.round(kept)} ms kept, ${Math.round(broken)} ms broken`;
    });
    await check('twenty rules take little time', async () => {
      // 1,500 links in 30 rows that cross, with ways round.
      const body = Array.from({ length: 1500 }, (_, i) => `  a${i % 700} --> a${(i * 7 + 1 + Math.floor(i / 700)) % 700}`).join('\n');
      const rules = Array.from({ length: 20 }, (_, i) => `  %% rule: ${[`a${i} must not reach a${600 + i}`, `a${i} must go through a${300 + i}`, 'no cycles', `a${i} must go through a${300 + i} to a${500 + i}`][i % 4]}`).join('\n');
      const took = async (text) => { const t0 = performance.now(); await type(text); return performance.now() - t0; };
      await took(`flowchart LR\n${body}\n  %% warm`);
      const without = [], withRules = [];
      for (let i = 0; i < 3; i++) { without.push(await took(`flowchart LR\n${body}\n  %% ${i}`)); withRules.push(await took(`flowchart LR\n${rules}\n${body}\n  %% ${i}`)); }
      const middle = (list) => Math.round(list.sort((a, b) => a - b)[1]);
      ok(/^20 rules: /.test(rulesSay()) && !/not checked/.test(rulesSay()), `the status is ${rulesSay()}`);
      ok(middle(withRules) - middle(without) < 600, `with rules it takes ${middle(withRules)} ms, without ${middle(without)} ms`);
      return `${middle(without)} ms without rules, ${middle(withRules)} ms with 20: ${rulesSay()}`;
    });
  });
  // Mermaid 13.0.0 takes a whole line for a setting when it has "direction LR" anywhere in it.
  // Every kind of line that goes missing: whether the repair is offered, and what it gives.
  // Two lines go missing, each for its own reason, beside a real setting and a comment that stay as they are.
  // Each can be repaired, or left; both together are one undo.
  test('Warnings: repairing some of the lines', {}, async (check) => {
    await ready();
    const around = (a, b) => `flowchart TB\n  A["${a}"] --> B\n  B --> C["${b}"]\n  subgraph S\n    direction LR\n    C --> D\n  end\n  %% direction BT is a comment`;
    const KINDS = {
      'two labels': ['Set direction LR', 'Turn direction TB'],
      'wrapped labels': ['Display direction RL', 'Display direction LR'],
      'repeated words': ['direction direction LR', 'Turn direction TB'],
      'Greek words': ['Ορισμός direction LR', 'Στροφή direction TB, πάντα']
    };
    const boxes = () => [...document.querySelectorAll('#repair-lines input[type=checkbox]')];
    const ready_ = () => until(() => !$('repair-ok').disabled && $('repair-preview').querySelector('svg'), 'the checked preview');
    const opened = async () => { $('problem-fix').click(); await until(() => isOpen('modal-repair'), 'the preview'); };
    for (const [what, [a, b]] of Object.entries(KINDS)) {
      const text = around(a, b);
      const fixed = (words) => words.replace(/direction (LR|RL|TB|BT)(?![\s\S]*direction (LR|RL|TB|BT))/, 'direction#32;$1');
      await check(`${what}: only the first one`, async () => {
        await type(text);
        await until(() => /2 missing lines/.test(panel() || ''), 'the warning about two lines');
        await opened();
        equal([boxes().length, boxes().every((box) => box.checked), $('repair-title').textContent], [2, true, 'Repair 2 lines?'], 'the choices');
        boxes()[1].click();
        equal([$('repair-ok').disabled, $('repair-title').textContent], [true, 'Repair 1 line?'], 'Repair while it is checked again');
        await ready_();
        await rendered(() => $('repair-ok').click());
        equal(source(), around(fixed(a), b), 'the text');
        await until(() => /^1 missing line/.test(panel() || ''), 'the warning about the other line');
        ok(panel().includes('Line 3 is missing') && !panel().includes('Line 2'), `the warning says ${panel()}`);
        document.execCommand('undo');
        await until(() => source() === text, 'the text after one undo');
      });
      await check(`${what}: both, as one undo`, async () => {
        await until(() => /2 missing lines/.test(panel() || ''), 'the warning about two lines');
        await opened();
        await ready_();
        await rendered(() => $('repair-ok').click());
        equal(source(), around(fixed(a), fixed(b)), 'the text');
        equal(panel(), null, 'the warning');
        document.execCommand('undo');
        await until(() => source() === text, 'the text after one undo');
      });
    }
    await check('neither: nothing to repair', async () => {
      await until(() => /2 missing lines/.test(panel() || ''), 'the warning');
      await opened();
      boxes().forEach((box) => box.click());
      await wait(200);
      equal([$('repair-ok').disabled, $('repair-title').textContent, $('repair-preview').textContent], [true, 'Repair nothing?', 'Nothing is chosen.'], 'the preview');
      $('repair-cancel').click();
    });
    await check('an edit while a choice is checked again repairs nothing', async () => {
      const before = source();
      await opened();
      boxes()[0].click();
      enter(before + '\n  D --> E');
      await until(() => !isOpen('modal-repair'), 'the preview to close');
      await until(() => toasts().some((t) => /changed meanwhile/.test(t)), 'the message');
      equal(source(), before + '\n  D --> E', 'the text');
      clearToasts();
    });
  });
  test('Warnings: repairing lines that go missing', {}, async (check) => {
    await ready();
    const CASES = {
      'a label': 'flowchart TB\n  A["Set direction LR"] --> B\n  B --> C',
      'a label without quotes': 'flowchart TB\n  A[Set direction LR] --> B\n  B --> C',
      'the text of a link': 'flowchart TB\n  B --> C\n  A -->|direction TD| B',
      'a comment after a link': 'flowchart TB\n  A --> B %% direction  RL\n  B --> C',
      'part of a word': 'flowchart TB\n  A["redirection BT"] --> B\n  B --> C',
      'two lines': 'flowchart TB\n  A["direction LR"] --> B\n  B --> C\n  C["direction RL"] --> D',
      'after front matter': '---\ntitle: T\n---\nflowchart TB\n  A["direction LR"] --> B\n  B --> C',
      'a class diagram': 'classDiagram\n  A --> B : set direction LR\n  B --> C',
      'a state diagram': 'stateDiagram-v2\n  B --> C\n  A --> B : direction TB',
      'an ER diagram': 'erDiagram\n  A ||--o{ B : "direction LR"\n  B ||--o{ C : has',
      'an agent flow': 'agentflow\n  a["direction LR"] --> b\n  b --> c',
      'a diagram in the diagram': 'flowchart TB\n  X --> blk\n  mermaid blk["In"] {\n    flowchart TB\n      A["Set direction LR"] --> B\n      B --> C\n  }',
      'a drawing by a worker': 'flowchart TB\n  A["Set direction LR"] --> B\n  B --> C' + '\n'.repeat(2100),
      'an error further down': 'flowchart TB\n  subgraph S [Flow direction LR]\n    A --> B\n  end',
      'a Markdown label': 'flowchart TB\n  A["`Set **direction LR**`"] --> B\n  B --> C',
      'a note in a class diagram': 'classDiagram\n  note for A "direction LR"\n  A --> B',
      'a link label in quotes': 'flowchart TB\n  A -- "direction LR" --> B\n  B --> C',
      // Mermaid breaks these labels after "direction": its two letters go on a line of their own.
      'a label that is wrapped': 'flowchart TB\n  A["Display direction RL"] --> B\n  B --> C',
      'a round shape, wrapped': 'flowchart TB\n  A("Display direction RL") --> B\n  B --> C',
      'a diamond, wrapped, from left to right': 'flowchart LR\n  A{"Display direction TB"} --> B\n  B --> C',
      'a state that is described, wrapped': 'stateDiagram-v2\n  state "Display direction RL" as A\n  A --> B',
      'an agent flow, wrapped': 'agentflow\n  A["Display direction RL"] --> B\n  B --> C',
      'two wrapped labels on one line': 'flowchart TB\n  A["Display direction RL"] --> D["Display direction LR"]\n  B --> C'
    };
    const results = [];
    for (const [what, text] of Object.entries(CASES)) {
      await check(what, async () => {
        await type(text);
        await until(() => isOpen('problem-fix'), 'the button');
        $('problem-fix').click();
        await until(() => isOpen('modal-repair') || toasts().some((t) => /can.t be repaired/.test(t)), 'the preview or a reason');
        if (!isOpen('modal-repair')) { const said = toasts().find((t) => /can.t be repaired/.test(t)); clearToasts(); throw new Error(said); }
        const lines = $('repair-lines').innerText;
        const isFine = /#32;/.test(lines) || /\+ .*\n\+ %% direction/.test(lines);
        if (!isFine || !$('repair-preview').querySelector('svg')) { $('repair-cancel').click(); throw new Error(`the preview shows ${lines}`); }
        await rendered(() => $('repair-ok').click());
        const repaired = source();
        equal(repaired.replace(/#32;/g, ' ').replace(/\n[ \t]*%%/, ' %%'), text, 'the text apart from the code for the space, and the comment on its own line');
        equal(panel(), null, 'the warning after the repair');
        if (!/error/.test(what)) ok(drawn(/direction (LR|RL|TB|TD|BT)/.exec(text.replace(/  +/g, ' '))[0]) || /%%/.test(text), 'the words are not drawn');
        ok(!/#32;/.test(drawing().textContent), 'the drawing shows the code');
        document.execCommand('undo');
        await until(() => source() === text, 'one undo to bring the text back');
        await until(isSettled, 'the drawing');
      });
    }
    const MISSING = 'flowchart TB\n  A["Set direction LR"] --> B\n  B --> C';
    const opened = async () => { $('problem-fix').click(); await until(() => isOpen('modal-repair'), 'the preview'); };
    await check('Cancel changes nothing', async () => {
      await type(MISSING);
      await opened();
      $('repair-cancel').click();
      await wait(100);
      equal([source(), isOpen('problem-fix')], [MISSING, true], 'the text, and the button');
    });
    await check('what is typed while the preview is open is not overwritten', async () => {
      await opened();
      enter(MISSING + '\n  C --> D');
      $('repair-ok').click();
      await until(() => toasts().some((t) => /changed meanwhile/.test(t)), 'the message');
      equal(source(), MISSING + '\n  C --> D', 'the text');
      clearToasts();
    });
    await check('nor what is typed while it is being prepared', async () => {
      await type(MISSING);
      $('problem-fix').click();
      enter(MISSING + '\n  C --> E');
      await wait(600);
      equal([source(), isOpen('modal-repair')], [MISSING + '\n  C --> E', false], 'the text, and the preview');
    });
    await check('it is offered for lines that go missing, and nothing else', async () => {
      await type(flow('Alpha'));
      equal(isOpen('problem-fix'), false, 'the button without a warning');
      await type('flowchart TB\n  Core --> WorkerA[Reader]\n  WrokerA --> Queue');
      equal([!!panel(), isOpen('problem-fix')], [true, false], 'a warning about a typo, and the button');
    });
  });
  test('Warnings: lines that go missing', {}, async (check) => {
    await ready();
    const MISSING = {
      'a label': ['flowchart TB\n  A["Set direction LR"] --> B\n  B --> C', 2, 'direction LR', 'left to right'],
      'the text of a link': ['flowchart TB\n  B --> C\n  A -->|direction TD| B', 3, 'direction TD', 'top to bottom'],
      'a comment after a link': ['flowchart TB\n  A --> B %% direction  RL\n  B --> C', 2, 'direction RL', 'right to left'],
      'part of a word': ['flowchart TB\n  A["redirection BT"] --> B\n  B --> C', 2, 'direction BT', 'bottom to top'],
      'after front matter': ['---\ntitle: T\n---\nflowchart TB\n  A["direction LR"] --> B\n  B --> C', 5, 'direction LR', 'left to right'],
      'a class diagram': ['classDiagram\n  A --> B : set direction LR\n  B --> C', 2, 'direction LR', 'left to right'],
      'a state diagram': ['stateDiagram-v2\n  B --> C\n  A --> B : direction TB', 3, 'direction TB', 'top to bottom'],
      'an ER diagram': ['erDiagram\n  A ||--o{ B : "direction LR"\n  B ||--o{ C : has', 2, 'direction LR', 'left to right'],
      'an agent flow': ['agentflow\n  a["direction LR"] --> b\n  b --> c', 2, 'direction LR', 'left to right'],
      'a drawing by a worker': ['flowchart TB\n  A["Set direction LR"] --> B\n  B --> C' + '\n'.repeat(2100), 2, 'direction LR', 'left to right'],
      'a diagram in the diagram': ['flowchart TB\n  X --> blk\n  mermaid blk["In"] {\n    flowchart TB\n      A["Set direction LR"] --> B\n      B --> C\n  }', 5, 'direction LR', 'left to right'],
      'one in that': ['flowchart TB\n  X --> blk\n  mermaid blk["In"] {\n    flowchart TB\n      B --> C\n      mermaid deep["Deep"] {\n        classDiagram\n          P --> Q : direction TB\n          Q --> R\n      }\n  }', 8, 'direction TB', 'top to bottom']
    };
    for (const [what, [text, line, words, other]] of Object.entries(MISSING)) {
      await check(what, async () => {
        await type(text);
        const said = panel() || '';
        ok(said.startsWith(`1 missing line: \u2022 Line ${line} is missing`) && said.includes(`\u201c${words}\u201d`) && said.includes(`\u201c${other}\u201d`), `the panel says ${said}`);
        equal([$('live-text').textContent, isOpen('problem-ignore')], ['Live \u00b7 1 warning', false], 'the status, and Ignore being there');
        $('problem-line').click();
        equal(source().slice($('code').selectionStart, $('code').selectionEnd), text.split('\n')[line - 1].trim(), 'the selection');
      });
    }
    for (const [what, text] of Object.entries({
      'settings': 'flowchart TB\n  direction LR\n  subgraph S\n    direction BT %% upwards\n    A --> B\n  end\n  subgraph T\n    direction RL;\n    C --> D\n  end',
      'a comment on a line of its own': 'flowchart TB\n  %% direction LR\n  A --> B',
      'settings of a diagram in the diagram': 'flowchart TB\n  X --> blk\n  mermaid blk["In"] {\n    flowchart TB\n      direction LR\n      B --> C\n  }',
      'other words': 'flowchart TB\n  A["direction: LR"] --> B["direction lr"] --> C["left to right"]',
      'diagrams that read it right': 'sequenceDiagram\n  A->>B: direction LR',
      'a class diagram with TD, which it has no setting for': 'classDiagram\n  A --> B : direction TD'
    })) {
      await check(`${what}: no warning`, async () => { await type(text); expectLive(); });
    }
    await check('several, beside a typo', async () => {
      await type('flowchart TB\n  Core --> WorkerA[Reader]\n  A["direction LR"] --> B\n  WrokerA --> Queue\n  C["direction RL"]');
      equal($('problem-title').textContent, '2 missing lines \u00b7 1 possible typo', 'the title');
      const lines = [];
      for (let i = 0; i < 4; i++) { lines.push($('problem-line').textContent); $('problem-line').click(); }
      equal(lines, ['Line 3', 'Line 5', 'Line 4', 'Line 3'], 'where the button leads');
      $('problem-ignore').click();
      equal($('problem-title').textContent, '2 missing lines', 'the title after Ignore');
    });
    await check('when it causes an error further down', async () => {
      await type('flowchart TB\n  subgraph S [Flow direction LR]\n    A --> B\n  end');
      equal([liveState(), $('problem-line').textContent], ['error', 'Line 4'], 'the error');
      await readOn();
      equal([problems(), $('problem-line').textContent, $('live-text').textContent], [['missing 2 (error 4)'], 'Line 2', 'Error on line 2'], 'the line it comes from, and where the button leads');
      ok(/Line 2 isn\u2019t read as it is meant: Mermaid takes .direction LR. in it for a setting/.test(panel()), `the panel says ${panel()}`);
      await type('flowchart TB\n  direction LR\n  A --> B\n  end');
      await readOn();
      equal(problems(), ['error 4'], 'the list, when the line above is a real setting');
    });
    await check('it ends when the line is written in another way', async () => {
      await type('flowchart TB\n  A["Set direction LR"] --> B');
      await type('flowchart TB\n  A["From left to right"] --> B');
      expectLive();
      ok(drawn('From left to right'), 'the line is not drawn');
    });
  });

  /* ---------- The list of problems ---------- */
  // What is listed: the kind and line of each, with what follows from it.
  const problems = () => {
    const name = (li) => `${li.dataset.kind}${/\d+/.test(li.querySelector('.pb-where').textContent) ? ` ${/\d+/.exec(li.querySelector('.pb-where').textContent)[0]}` : ''}`;
    return [...$('problem-body').children].map((li) => { const under = [...li.querySelectorAll('ul > li')].map(name); return name(li) + (under.length ? ` (${under.join(', ')})` : ''); });
  };
  const partSaid = () => [isOpen('problem-part') ? $('problem-part').textContent : null, isOpen('problem-rest') ? $('problem-rest').textContent : null];
  const selection = () => source().slice($('code').selectionStart, $('code').selectionEnd);
  const selectedOn = () => [source().slice(0, $('code').selectionStart).split('\n').length, selection()];
  const pressF8 = (shiftKey = false) => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F8', shiftKey, bubbles: true, cancelable: true }));
  // A statement that is broken, and two lines that go missing for their own reason, with the same label. Beside
  // them a real setting, a comment and Greek words, which all are as they should be.
  const MIXED = 'flowchart TB\n  %% direction LR is only a comment\n  A["Set direction LR"] --> B\n  B --> --> C\n  subgraph S\n    direction LR\n    \u03a0["\u03a0\u03b5\u03bb\u03ac\u03c4\u03b7\u03c2"] --> D\n  end\n  F["Set direction LR"] --> D';
  test('Problems: an error, and two lines that go missing', {}, async (check) => {
    await ready();
    const REST = 'The rest was read without line 4, and checked for lines that go missing and names that look alike. Everything else is checked once the diagram can be drawn.';
    const boxes = () => [...document.querySelectorAll('#repair-lines input[type=checkbox]')];
    const isPreviewed = () => until(() => isOpen('modal-repair') && !$('repair-ok').disabled && $('repair-preview').querySelector('svg'), 'the checked preview');
    const repairOf = (line) => $('problem-body').querySelector(`[aria-label^="Repair line ${line}\u2026"]`);
    const undoes = async (text) => { await rendered(() => document.execCommand('undo')); equal(source(), text, 'the text after one undo'); await readOn(); };
    await check('all three are listed, each on its line, and the rest doesn\u2019t count as checked', async () => {
      await type(MIXED);
      equal(partSaid()[0], 'Reading on\u2026', 'what it says at first');
      await readOn();
      equal([problems(), $('problem-title').textContent, partSaid()], [['error 4', 'missing 3', 'missing 9'], '1 error \u00b7 2 missing lines', ['Partly checked', REST]], 'the list, the title, and what was checked');
      equal([$('live-text').textContent, [...$('ed-lines').children].map((row, i) => (/has-error|is-error/.test(row.className) ? `!${i + 1}` : /has-doubt/.test(row.className) ? i + 1 : 0)).filter(Boolean)], ['Error on line 4', [3, '!4', 9]], 'the status, and the lines that stand out');
      equal($('problem-body').querySelector('.pb-code mark').textContent, '-->', 'the place in the line');
      ok($('problem-says').textContent.startsWith('1 error \u00b7 2 missing lines. Partly checked. Line 4: '), `it reads out ${$('problem-says').textContent}`);
    });
    await check('F8 goes through them, and Shift+F8 back', () => {
      const seen = [];
      for (const back of [false, false, false, false, true, true]) { pressF8(back); seen.push(selectedOn()); }
      equal(seen, [[4, '-->'], [3, 'A["Set direction LR"] --> B'], [9, 'F["Set direction LR"] --> D'], [4, '-->'], [9, 'F["Set direction LR"] --> D'], [3, 'A["Set direction LR"] --> B']], 'the lines and what is selected');
      equal([...$('problem-body').querySelectorAll('.pb-row')].map((row) => row.getAttribute('aria-current')), ['false', 'true', 'false'], 'the one that stands out in the list');
    });
    await check('the list works with the keyboard alone', () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, metaKey: /Mac/.test(navigator.platform), bubbles: true, cancelable: true }));
      $('cmd-input').value = 'List of problems';
      $('cmd-input').dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#cmd-list .cmd').click();
      const rows = [...$('problem-body').querySelectorAll('.pb-row')];
      const at = () => rows.indexOf(document.activeElement);
      const key = (name) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
      const seen = [at()];
      for (const name of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'End', 'ArrowDown', 'Home', 'ArrowDown']) { key(name); seen.push(at()); }
      equal([seen, rows.map((row) => row.tabIndex)], [[1, 0, 0, 1, 2, 2, 0, 1], [-1, 0, -1]], 'where the focus goes, and what Tab leads to');
      document.activeElement.click();   // as Enter does on a button
      equal([document.activeElement.id, selection()], ['code', 'A["Set direction LR"] --> B'], 'the focus, and what is selected');
    });
    await check('an edit above: the places are found again before the text is read anew', () => {
      enter(MIXED.replace('flowchart TB', 'flowchart TB\n  X --> Y\n  Y --> Z'));
      const seen = [];
      for (let i = 0; i < 3; i++) { pressF8(); seen.push(selectedOn()); }
      equal(seen.sort((a, b) => a[0] - b[0]), [[5, 'A["Set direction LR"] --> B'], [6, '-->'], [11, 'F["Set direction LR"] --> D']], 'the lines and what is selected');
    });
    await check('a place that was changed itself is not guessed', async () => {
      await type(MIXED);
      await readOn();
      clearToasts();
      enter(MIXED.replace('B --> --> C', 'B --> C'));
      $('code').setSelectionRange(0, 0);
      $('problem-body').querySelector('.pb-row').click();
      equal([selection(), toasts()], ['', ['This place has changed since it was read, and is being read again']], 'what is selected, and the message');
    });
    await check('one of the lines is repaired while the error is there: the other one stays on its line', async () => {
      await type(MIXED);
      await readOn();
      repairOf(3).click();
      await isPreviewed();
      equal([boxes().map((box) => box.checked), $('repair-title').textContent, $('repair-body').textContent.endsWith('The drawing here is without line 4, which can\u2019t be read yet and stays in your text as it is.')], [[true, false], 'Repair 1 line?', true], 'the choices, the title, and what it says of the error');
      await rendered(() => $('repair-ok').click());
      equal(source(), MIXED.replace('A["Set direction LR"]', 'A["Set direction#32;LR"]'), 'the text');
      await readOn();
      equal([problems(), $('problem-title').textContent], [['error 4', 'missing 9'], '1 error \u00b7 1 missing line'], 'the list and the title');
      await undoes(MIXED);
      equal(problems(), ['error 4', 'missing 3', 'missing 9'], 'the list after one undo');
    });
    await check('both together are one undo', async () => {
      $('problem-fix').click();
      await isPreviewed();
      equal(boxes().map((box) => box.checked), [true, true], 'the choices');
      await rendered(() => $('repair-ok').click());
      equal(source(), MIXED.replace(/Set direction LR/g, 'Set direction#32;LR'), 'the text');
      await undoes(MIXED);
    });
    await check('an edit while the preview is open ends it', async () => {
      clearToasts();
      $('problem-fix').click();
      await isPreviewed();
      enter(MIXED + '\n  D --> G');
      equal([isOpen('modal-repair'), toasts(), source()], [false, ['The text has changed meanwhile, so nothing was repaired'], MIXED + '\n  D --> G'], 'the preview, the message and the text');
      $('repair-ok').click();
      await wait(100);
      equal(source(), MIXED + '\n  D --> G', 'the text after another click');
    });
    await check('the error is corrected by hand: the others stay, and all is checked', async () => {
      await type(MIXED.replace('B --> --> C', 'B --> C'));
      equal([problems(), $('problem-title').textContent, partSaid(), $('live-text').textContent], [['missing 3', 'missing 9'], '2 missing lines', [null, null], 'Live \u00b7 2 warnings'], 'the list, the title, what wasn\u2019t checked, and the status');
      pressF8();
      equal(selection(), 'A["Set direction LR"] --> B', 'what is selected');
    });
    await check('it is copied as text', async () => {
      await type(MIXED);
      await readOn();
      const { writeText } = navigator.clipboard;
      let copied = '';
      navigator.clipboard.writeText = async (text) => { copied = text; };
      $('problem-copy').click();
      await until(() => copied, 'the text');
      navigator.clipboard.writeText = writeText;
      const lines = copied.split('\n');
      equal([lines.length, lines[0], lines[1].startsWith('- Line 4: Expected a node id'), lines[2].startsWith('- Line 3 is missing'), lines[4]], [5, '1 error \u00b7 2 missing lines', true, true, REST], 'the text');
    });
  });

  // An error counts as following from another only when it is gone with it. Each case: the text, what is listed,
  // and part of what is said about the rest.
  test('Problems: what follows from what', {}, async (check) => {
    await ready();
    const CASES = {
      'two that have nothing to do with each other': ['flowchart LR\n  A[One --> B\n  C --> D\n  E --> --> F\n  G --> H', ['error 2', 'error 4'], 'without lines 2 and 4'],
      'an unfinished line, that is noticed on the next one': ['sequenceDiagram\n  A->>B: hi\n  A-> \n  B->>A: ok\n  A->>B: x', ['error 3 (error 4)'], 'without line 3'],
      'a group whose first line is broken: its end is no mistake': ['flowchart LR\n  subgraph S[Shop\n    A --> B\n  end\n  B --> C\n  D["go direction LR now"] --> E', ['error 2', 'missing 6'], 'without lines 2 and 4'],
      'a missing line that opens a group': ['flowchart LR\n  subgraph S["direction LR shop"]\n    A --> B\n  end\n  B --> C', ['missing 2 (error 4)'], 'as if line 2 was read as meant'],
      'that, beside an error of its own': ['flowchart LR\n  subgraph S["direction LR shop"]\n    A --> B\n  end\n  B --> --> C\n  D["direction TB"] --> E', ['missing 2 (error 4)', 'error 5', 'missing 6'], 'without line 5 and as if line 2 was read as meant'],
      'a missing line above that has nothing to do with it': ['flowchart LR\n  A["direction LR"] --> B\n  C --> --> D', ['error 3', 'missing 2'], 'without line 3'],
      'one that hides another': ['erDiagram\n  A ||--o{ B : has\n  C ||--{ D : x\n  E {\n    int id\n    ???\n  }\n  F ||--o{ G : y', ['error 3', 'error 6'], 'without lines 3 and 6'],
      'a group that isn\u2019t closed': ['flowchart LR\n  subgraph S\n    A --> B\n  B --> C', ['error 2'], 'without line 2'],
      'a class that isn\u2019t closed': ['classDiagram\n  class A {\n    +int x\n  A --> B\n  B --> C : direction LR', ['error 2', 'missing 5'], 'without lines 2 and 3'],
      'a name that looks like another, in the rest': ['flowchart LR\n  Core --> WorkerA[Reader]\n  A --> --> B\n  WrokerA --> Queue', ['error 3', 'name 4'], 'without line 3'],
      'JSON, where no line can be left out': ['json\n{ "a": 1,, "b": 2 }', ['error 2'], 'Nothing else in the text was checked.'],
      'a type that isn\u2019t known': ['flowchrt LR\n  A --> B', ['error 1'], 'Nothing else in the text was checked.']
    };
    for (const [what, [text, list, says]] of Object.entries(CASES)) {
      await check(what, async () => {
        await type(text);
        await readOn();
        equal(problems(), list, 'the list');
        const [part, rest] = partSaid();
        ok(rest.includes(says) && part === (says.startsWith('Nothing') ? 'Rest not checked' : 'Partly checked'), `it says ${part}: ${rest}`);
      });
    }
    await check('one that only shows without another says so', async () => {
      await type(CASES['one that hides another'][0]);
      await readOn();
      ok($('problem-body').textContent.includes('This only shows without line 3, so it may be gone once that is right.'), $('problem-body').textContent);
    });
    await check('a hundred and fifty: some are listed, and all are counted', async () => {
      await type('flowchart LR\n' + Array.from({ length: 150 }, (_, i) => `  A${i} --> --> B${i}`).join('\n') + '\n  Z["direction LR"] --> Y');
      await readOn();
      const list = problems();
      equal([list.length, list[0], list[49], list[50], list[51], $('problem-title').textContent, partSaid()[0]], [52, 'error 2', 'error 51', 'error', 'missing 152', '150 errors \u00b7 1 missing line', 'Partly checked'], 'the list, the title, and what was checked');
      ok(panel().includes('100 more errors') && partSaid()[1].includes('without 150 lines'), `it says ${partSaid()[1]}`);
    });
    await check('an edit stops it: the list is about the text that is there', async () => {
      await type(CASES['two that have nothing to do with each other'][0]);
      enter('flowchart LR\n  A --> B\n  B --> --> C');
      await wait(500);
      await until(isSettled, 'the drawing');
      await readOn();
      equal(problems(), ['error 3'], 'the list');
    });
    await check('Ignore works beside an error, and nothing is left over without problems', async () => {
      await type(CASES['a name that looks like another, in the rest'][0]);
      await readOn();
      $('problem-ignore').click();
      equal([problems(), $('problem-title').textContent, isOpen('problem-ignore')], [['error 3'], 'Syntax error', false], 'the list, the title and the button');
      await type(flow('Fine'));
      equal([isOpen('problem'), problems(), $('problem-says').textContent, document.querySelectorAll('.has-error, .has-doubt, .is-error').length], [false, [], '', 0], 'the panel, the list, what is read out, and the lines that stand out');
      clearToasts();
      pressF8();
      equal(toasts(), ['No problem is listed'], 'the message for F8');
    });
  });

  // Whatever the type, and wherever the error: what is said has to leave open what wasn't looked at.
  test('Problems: every template with an error in it', {}, async (check) => {
    await ready();
    const texts = {};
    for (const id of Object.keys(TEMPLATES)) { await openTemplate(id); texts[id] = source(); }
    const counted = { partly: 0, stopped: 0, none: 0, drawn: 0 };
    for (const [id, text] of Object.entries(texts)) {
      await check(id, async () => {
        const lines = text.split('\n');
        lines.splice(Math.ceil(lines.length * .6), 0, '  ??? [ ((');
        await type(lines.join('\n'));
        if (liveState() !== 'error') { counted.drawn++; return; }
        ok(isOpen('problem-part') && isOpen('problem-rest'), 'it doesn\u2019t say what wasn\u2019t checked');
        await readOn();
        const [part, rest] = partSaid();
        counted[$('problem').dataset.part]++;
        if ($('problem').dataset.part !== 'partly') counted.which = [...(counted.which || []), `${id}: ${rest}`];
        ok(problems().length && ['Partly checked', 'Rest not checked'].includes(part) && /without|as if|wasn\u2019t checked|Nothing else/.test(rest), `it says ${part}: ${rest}`);
        equal([isOpen('st-rules'), isOpen('st-names'), $('live-text').textContent.startsWith('Error')], [false, false, true], 'the status of the rules and the names, and of the diagram');
        for (let i = 0; i < problems().length; i++) { pressF8(); ok(selection(), 'a place that is listed selects nothing'); }
      });
    }
    await check('how far it got', () => { ok(counted.partly > 20, JSON.stringify(counted)); return JSON.stringify(counted); });
  });

  // Statements that are right, that are broken and that go missing, in any order. What is listed is known from
  // how the text was made.
  test('Problems: random texts', {}, async (check) => {
    await ready();
    let seed = 20261225;
    const chance = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    const from = (list) => list[chance(list.length)];
    const seen = { errors: 0, missing: 0 };
    await check('40 of them', async () => {
      for (let round = 0; round < 40; round++) {
        const list = [], lines = [from(['flowchart LR', 'flowchart TB', 'graph TD'])];
        for (let i = 0, open = 0; i < 6 + chance(14) || open; i++) {
          const k = i >= 20 ? 9 : chance(10);
          if (k === 0) { lines.push(from([`  N${i} --> --> M${i}`, `  N${i}[One --> M${i}`, `  N${i} -->|yes M${i}`])); list.push(`error ${lines.length}`); }
          else if (k < 3) { lines.push(from([`  N${i}["Set direction LR"] --> M${i}`, `  N${i} -->|direction TB| M${i}`, `  N${i}["\u03a3\u03c4\u03c1\u03bf\u03c6\u03ae direction RL"]`])); list.push(`missing ${lines.length}`); }
          else if (k === 3 && open < 2) { lines.push(`  subgraph S${i}`, '    direction BT', `    P${i}`); open++; }
          else if (k > 7 && open) { lines.push('  end'); open--; }
          else lines.push(from([`  N${i} --> M${i}`, `  N${i}["\u03a0\u03b5\u03bb\u03ac\u03c4\u03b7\u03c2"]`, '  %% direction LR', '', `  N${i}[Set out]`]));
        }
        if (!list.some((one) => one.startsWith('error'))) { lines.push(`  Q --> --> R`); list.push(`error ${lines.length}`); }
        await type(lines.join('\n'));
        await readOn();
        const byLine = (all) => all.map((one) => one.replace(/ \(.*\)$/, '')).sort((a, b) => /\d+/.exec(a)[0] - /\d+/.exec(b)[0]);
        equal(byLine(problems()), byLine(list), `the list in\n${lines.map((l, i) => `${i + 1} ${l}`).join('\n')}`);
        equal(partSaid()[0], 'Partly checked', 'what was checked');
        for (const one of list) seen[one.startsWith('error') ? 'errors' : 'missing']++;
      }
      return JSON.stringify(seen);
    });
  });

  // Every way out of the editor, for a diagram that Mermaid has left a part out of.
  const EXPORTS = { SVG: 'export.svg', PNG: 'export.png', 'copy as image': 'export.copyPng', 'copy SVG': 'export.copySvg', 'copy as text': 'export.copyText', text: 'export.text' };
  test('Export: with parts missing', { saved: {} }, async (check) => {
    await ready();
    const question = () => [$('confirm-title').textContent, $('confirm-body').textContent];
    const answer = async (button) => { await until(() => isOpen('modal-confirm'), 'the question', 5000); const said = question(); $(button).click(); await until(() => !isOpen('modal-confirm'), 'it to close'); return said; };
    const refuses = async (id) => { outbox.length = 0; command(id); const said = await answer('confirm-cancel'); await wait(150); equal(outbox.length, 0, 'what went out after Cancel'); return said; };
    const REPORTED = 'flowchart TB\n  A["Set direction LR"] --> B\n  B --> C';
    await type(REPORTED);
    for (const [what, id] of Object.entries(EXPORTS)) {
      await check(`${what}: asks, and names the line`, async () => {
        const verb = /^copy/.test(what) ? 'Copy' : 'Export';
        const kind = /text/.test(what) ? 'text' : 'image';
        const [title, body] = await refuses(id);
        equal(title, `${verb} an incomplete diagram?`, 'the title');
        ok(body.includes('\u2022 Line 2: A["Set direction LR"] --> B') && body.includes(`so the ${kind} won\u2019t have it`), `the question says ${body}`);
        const item = await output(async () => { command(id); await answer('confirm-ok'); }, what);
        ok(item.blob.size > 20, 'nothing came out after going on');
      });
    }
    for (const [what, [text, part]] of Object.entries({
      'a diagram in the diagram': ['flowchart TB\n  X --> blk\n  mermaid blk["In"] {\n    flowchart TB\n      A["Set direction LR"] --> B\n      B --> C\n  }', 'Line 5: A["Set direction LR"] --> B'],
      'a pie with a section twice': ['pie\n  "x": 1\n  "x": 2\n  "y": 3', 'Section "x" is repeated'],
      'a commit that replaces another': ['gitGraph\n  commit id: "a"\n  commit id: "a"\n  commit id: "b"', 'The commit id `a` is already used'],
      'several lines': ['flowchart TB\n' + ['A', 'B', 'C', 'D', 'E', 'F'].map((n) => `  ${n}1["${n} direction LR"] --> ${n}2`).join('\n') + '\n  G --> H', 'and 2 more'],
      'a drawing by a worker': [REPORTED + '\n'.repeat(2100), 'Line 2: A["Set direction LR"] --> B']
    })) {
      await check(`${what}: asks`, async () => {
        await type(text);
        const body = (await refuses('export.svg'))[1];
        ok(body.includes(part), `the question says ${body}`);
      });
    }
    await check('connections that only text leaves out', async () => {
      await type('yaml\na: &x\n  k: 1\nb: *x');
      ok((await refuses('export.text'))[1].includes('alias edges'), 'the question does not name them');
      await output(() => command('export.svg'), 'the SVG');   // they are in the image
      ok(!isOpen('modal-confirm'), 'the image asks as well');
    });
    await check('as text, it is the source at the click that counts', async () => {
      await type(REPORTED);
      outbox.length = 0;
      command('export.text');
      enter(flow('Later'));
      ok((await answer('confirm-ok'))[1].includes('Line 2'), 'the question does not name the line');
      await until(() => outbox.length, 'the text');
      ok(!/Later/.test(await (await outbox[0]).blob.text()), 'the text is of a later source');
      await until(() => isSettled() && drawn('Later'), 'the later one');
    });
    await check('two at once ask one after the other', async () => {
      await type(REPORTED);
      outbox.length = 0;
      command('export.svg');
      command('export.text');
      await answer('confirm-ok');
      await answer('confirm-ok');
      await until(() => outbox.length === 2, 'both exports');
      ok(!document.querySelector('#app').inert, 'the editor is still behind a dialog');
    });
    await check('an edit that has not been drawn yet counts', async () => {
      await type(flow('Alpha'));
      enter(REPORTED);
      ok((await refuses('export.png'))[1].includes('Line 2'), 'the question does not name the line');
    });
    await check('with an error, it says that the previous version is incomplete too', async () => {
      await type(REPORTED);
      await type(REPORTED + '\n  ??? [');
      const [title, body] = await refuses('export.svg');
      equal(title, 'Export the previous version?', 'the title');
      ok(body.includes('isn\u2019t complete either') && body.includes('\u2022 A["Set direction LR"] --> B'), `the question says ${body}`);
    });
    for (const [what, text] of Object.entries({
      'a whole diagram': flow('Alpha'),
      'a direction that is a setting': 'flowchart TB\n  direction LR\n  A --> B',
      'a setting that is ignored': '---\nconfig:\n  themeCSS: "x"\n---\nflowchart LR\n  A --> B',
      'an icon of another pack': 'flowchart LR\n  A@{ icon: "logos:aws", label: "Aws" } --> B',
      'a key twice, where both are drawn': 'yaml\na: 1\na: 2',
      'a possible typo': 'flowchart TB\n  Core --> WorkerA[Reader]\n  WrokerA --> Queue'
    })) {
      await check(`${what}: does not ask`, async () => {
        await type(text);
        await output(() => command('export.svg'), what);
        ok(!isOpen('modal-confirm'), `it asks ${question()}`);
      });
    }
  });

  /* ============================================================
     CONCURRENCY
     ============================================================ */
  // Waits until the canvas shows `label`, then makes sure that nothing older replaces it.
  async function staysOn(label) {
    await until(() => isSettled() && drawn(label), `"${label}" to be drawn`, 40000);
    for (let i = 0; i < 40; i++) {
      await wait(20);
      ok(drawn(label), `something else replaced "${label}"`);
    }
    expectLive();
    equal($('output').children.length, 1, 'the number of drawings on the canvas');
    equal(document.querySelectorAll('body > [id^="dms-"], body > [id^="ims-"]').length, 0, 'what renders left behind');
  }
  // Resolves as a render starts. It can keep the page busy from then to its end, so polling may miss it.
  const renderStart = () => new Promise((resolve) => {
    const watch = new MutationObserver(() => { if (liveState() === 'busy') { watch.disconnect(); resolve(); } });
    watch.observe($('live'), { attributes: true });
  });
  // The same source and settings drawn again, with nothing else going on.
  async function matchesCleanRender() {
    const before = markup();
    const text = source();
    await type('');
    await type(text);
    equal(before === markup(), true, 'being the drawing these settings give');
  }

  test('Concurrency: edits overtake renders', {}, async (check) => {
    await ready();
    await check('the last of many quick edits', async () => {
      for (let i = 0; i < 60; i++) { enter(flow(`Edit ${i}.`)); await wait(i % 7 * 5); }
      await staysOn('Edit 59.');
    });
    await check('a small diagram typed while a large one renders', async () => {
      const started = renderStart();
      enter(big('Large'));
      await started;
      enter(flow('Small'));
      await staysOn('Small');
    });
    await check('an error that is already fixed', async () => {
      for (let i = 0; i < 10; i++) { enter(flow('Broken') + '\n  ??? ['); await wait(i * 20); enter(flow(`Fixed ${i}.`)); await wait(i * 20); }
      await staysOn('Fixed 9.');
    });
    await check('a template chosen while the previews load', async () => {
      await rendered(() => giveFile('a.mmd', SMALL));
      $('btn-templates').click();
      await until(() => document.querySelectorAll('#tpl-grid .tpl-thumb svg[viewBox]').length > 2, 'the first previews');
      document.querySelector('[data-tpl="pie"]').click();
      $('tpl-new').click();
      await staysOn('Feature requests');
    });
  });

  // The first diagram laid out by ELK has to load ELK, which gives time to overtake it half way.
  test('Concurrency: an overtaken render is never shown', { saved: { uiTheme: 'dark' } }, async (check) => {
    await ready();
    await check('a slow one, overtaken by a quick one', async () => {
      const started = renderStart();
      enter('---\nconfig:\n  layout: elk\n---\n' + big('Slow', 120));
      await started;
      await wait(0);
      ok(!drawn('Slow'), 'the slow render was over too soon for this test');
      let late = 0;
      new MutationObserver(() => { if (drawn('Slow')) late++; }).observe($('output'), { childList: true });
      enter(flow('Quick'));
      setTheme('neo-dark');   // starts the next render at once
      await staysOn('Quick');
      equal(late, 0, 'the times the old diagram was shown');
      await matchesCleanRender();
    });
  });

  // Counts what the engine is asked to do, and makes an edit arrive while it is busy: the edit has to
  // wait, as a key press would, until the editor pauses.
  const engineOf = async () => { const block = $('mermaid-modules'); return (await import(block.dataset.base + block.dataset.entry)).default; };
  async function watchEngine() {
    const engine = await engineOf();
    const seen = { prepare: [], render: [] };
    const during = {};
    for (const stage of ['prepare', 'render']) {
      const work = engine[stage];
      engine[stage] = function (...args) {
        seen[stage].push(args[stage === 'render' ? 1 : 0]);
        if (during[stage]) {
          const { port1, port2 } = new MessageChannel();
          const edit = during[stage];
          delete during[stage];
          port1.onmessage = () => { port1.close(); edit(); };
          port2.postMessage(null);
        }
        return work.apply(this, args);
      };
    }
    const of = (stage, text) => seen[stage].filter((src) => src === text).length;
    return { during, counts: (text) => [of('prepare', text), of('render', text)] };
  }
  test('Concurrency: outdated work is dropped', {}, async (check) => {
    await ready();
    await wait(2500);   // the theme samples, which are drawn once
    const engine = await watchEngine();
    const typo = (label) => flow(label) + '\n  Core --> WorkerA[Reader]\n  WrokerA --> Queue';
    const fixed = (label) => typo(label).replace('WrokerA', 'WorkerA');
    const titles = [];
    const watch = new MutationObserver(() => titles.push(isOpen('problem') ? $('problem-title').textContent : ''));
    watch.observe($('problem'), { attributes: true, childList: true, characterData: true, subtree: true });

    await check('a render parses and draws once', async () => {
      await type(flow('Once'));
      equal(engine.counts(flow('Once')), [1, 1], 'the times it was parsed and drawn');
    });
    await check('an edit while it is parsed stops the drawing', async () => {
      engine.during.prepare = () => enter(flow('Newer'));
      enter(flow('Older'));
      await staysOn('Newer');
      equal([engine.counts(flow('Older')), engine.counts(flow('Newer'))], [[1, 0], [1, 1]], 'the times each was parsed and drawn');
    });
    await check('an edit that is undone at once does not', async () => {
      engine.during.prepare = () => { enter(flow('Typed')); enter(flow('Same')); };
      enter(flow('Same'));
      await staysOn('Same');
      ok(engine.counts(flow('Same'))[1] >= 1, 'it was not drawn');
      equal(engine.counts(flow('Typed')), [0, 0], 'the times the other was parsed and drawn');
    });
    await check('an edit while it is drawn stops the check of its names', async () => {
      titles.length = 0;
      engine.during.render = () => enter(fixed('Names'));
      enter(typo('Names'));
      await until(() => source() === fixed('Names'), 'the edit');
      await staysOn('Names');
      equal([engine.counts(typo('Names')), titles.filter(Boolean)], [[1, 1], []], 'the drawings, and the typos reported');
    });
    await check('a typo stays on show while other text is edited', async () => {
      await type(typo('Shown'));
      equal($('problem-title').textContent, '1 possible typo', 'the warning');
      titles.length = 0;
      engine.during.render = () => enter(typo('Shown again'));
      enter(typo('Shown then'));
      await until(() => source() === typo('Shown again'), 'the edit');
      await until(() => isSettled() && drawn('Shown again'), 'the new text to be drawn');
      equal([isOpen('problem'), titles.filter((t) => t !== '1 possible typo')], [true, []], 'the warning, and the times it went away');
    });
    watch.disconnect();
  });

  test('Concurrency: settings do not mix', { saved: { uiTheme: 'dark' } }, async (check) => {
    await ready();
    await check('themes switched faster than they render', async () => {
      enter(big('Themed', 60));
      for (let round = 0; round < 3; round++) for (const id of THEMES.dark) { setTheme(id); await wait(round * 15); }
      setTheme('neo-dark');
      await staysOn('Themed');
      equal($('style-name').textContent, 'Neo Dark', 'the theme');
      await matchesCleanRender();
    });
    await check('light and dark switched back and forth', async () => {
      enter(big('Switched', 60));
      for (let i = 0; i < 9; i++) { $('btn-theme').click(); await wait(i * 8); }
      await staysOn('Switched');
      equal([uiMode(), $('canvas').dataset.backdrop], ['light', 'light'], 'the mode');
      await matchesCleanRender();
    });
    await check('text and image exports during edits', async () => {
      outbox.length = 0;
      clearToasts();
      await type(flow('Before'));
      command('export.copyText');
      enter(flow('During'));
      command('export.text');
      command('export.copySvg');
      enter(flow('After'));
      await staysOn('After');
      await until(() => outbox.length === 3, 'the three exports');
      const texts = await Promise.all((await Promise.all(outbox)).map((o) => o.blob.text()));
      ok(texts.some((t) => /Before/.test(t)) && texts.some((t) => /During/.test(t)), 'the text exports are not of the source at the time');
      ok(texts.some((t) => t.startsWith('<svg') && /After/.test(t)), 'the image is not of the current source');
      await matchesCleanRender();
    });
  });

  /* ============================================================
     DRAWING IN A WORKER, AND HOW FAST IT IS
     ============================================================ */
  // Counts what workers are given to draw, what they finish, and how many are ended.
  const workers = { sent: 0, drawn: 0, refused: 0, ended: 0, warm: 0, ms: 0 };   // `ms`: what the last drawing took
  const watchWorkers = () => {
    const Real = window.Worker;
    window.Worker = class extends Real {
      constructor(...args) { super(...args); this.addEventListener('message', ({ data }) => { if (data.id === 'ms-warm') workers.warm++; else if (data.id) { workers[data.svg ? 'drawn' : 'refused']++; workers.ms = data.ms || 0; } }); }
      postMessage(data) { if (data.src && data.id !== 'ms-warm') workers.sent++; super.postMessage(data); }
      terminate() { workers.ended++; super.terminate(); }
    };
  };
  const resetWorkers = () => { for (const k of Object.keys(workers)) workers[k] = 0; };
  const net = (n) => Array.from({ length: n }, (_, i) => `  n${i} --> n${(i * 7 + 1) % n}\n  n${i} --> n${(i * 7 + 14) % n}`).join('\n');
  const ELK = '---\nconfig:\n  layout: elk\n---\nflowchart LR\n';
  // How long the page is held up, at most, until the function that this gives is called.
  function watchPauses() {
    let longest = 0;
    let last = performance.now();
    let isOn = true;
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { const now = performance.now(); longest = Math.max(longest, now - last); last = now; if (isOn) port2.postMessage(0); };
    port2.postMessage(0);
    return () => { isOn = false; return Math.round(longest); };
  }
  // Types without a break, and measures from the last edit to the drawing of it.
  async function typeAway(base, edits = 20, gap = 60) {
    resetWorkers();
    const pauses = watchPauses();
    const start = performance.now();
    let last = 0;
    for (let i = 0; i < edits; i++) {
      await wait(Math.max(0, start + i * gap - performance.now()));
      last = start + i * gap;   // when it was due: a page that is held up is late with it
      enter(`${base}\n  n0 --> last[Edit ${i}.]`);
    }
    const before = workers.sent;
    await until(() => isSettled() && drawn(`Edit ${edits - 1}.`), 'the last edit to be drawn', 60000);
    const latency = Math.round(performance.now() - last);
    const pause = pauses();
    expectLive();
    return { latency, pause, late: workers.sent - before };   // `late`: the drawings that began after the last edit
  }

  // What we promise: the time from an edit to its finished preview, in milliseconds, as the median of five in
  // a row. The targets are for the computer they were set on. A fixed piece of work, of the kind that layouts
  // do, tells how fast another one is, or the same one while it is hot, and they are scaled by that.
  const TARGETS = {
    'a small diagram: 10 elements': [flow('Start') + '\n' + Array.from({ length: 8 }, (_, i) => `  B1 --> S${i}[Step ${i}]`).join('\n'), 250],
    'many elements: 300 elements and 300 links': [big('Start', 299), 400],
    'ELK: 40 elements and 80 links': [ELK + net(40), 450],
    'ELK: 110 elements and 220 links': [ELK + net(110), 1400]
  };   // the README lists them
  const REFERENCE_WORK = 40;   // milliseconds, on a laptop with an Intel Core i7-1065G7
  function timeWork() {
    const once = () => {
      const t0 = performance.now();
      const map = new Map();
      let sum = 0;
      for (let r = 0; r < 60; r++) {
        for (let i = 0; i < 3000; i++) map.set((i * 7) % 3001, { i, r });
        for (let i = 0; i < 3000; i++) { const one = map.get(i); if (one) sum += one.i ^ r; }
        sum += Array.from({ length: 3000 }, (_, i) => (i * 7919) % 3001).sort((a, b) => a - b)[r];
      }
      return sum ? performance.now() - t0 : 0;
    };
    return Math.min(...Array.from({ length: 5 }, once));
  }
  test('Performance: targets', { saved: {}, before: watchWorkers }, async (check) => {
    await ready();
    for (const [what, [base, target]] of Object.entries(TARGETS)) {
      await check(what, async () => {
        const before = timeWork();
        for (let i = 0; i < 3; i++) await type(`${base}\n  z1 --> z2[Warm ${i}.]`);
        const times = [];
        for (let i = 0; i < 5; i++) {
          const t0 = performance.now();
          enter(`${base}\n  z1 --> z2[Run ${i}.]`);
          await until(() => isSettled() && drawn(`Run ${i}.`), 'the drawing', 60000);
          drawing().getBoundingClientRect();   // laid out on the page as well
          times.push(Math.round(performance.now() - t0));
        }
        const pace = Math.max(1, Math.max(before, timeWork()) / REFERENCE_WORK);
        const median = [...times].sort((a, b) => a - b)[2];
        const note = `${median} ms (${times.join(', ')}), the target is ${target} ms${pace > 1.05 ? `, here ${Math.round(target * pace)} ms, as this computer takes ${pace.toFixed(2)} times as long now` : ''}`;
        ok(median <= target * pace, `too slow: ${note}`);
        return note;
      });
    }
  });

  test('Performance: typing in a large diagram', { saved: {}, before: watchWorkers }, async (check) => {
    await ready();
    const measured = {};
    const alone = async (base) => { const t0 = performance.now(); await type(`${base}\n  n0 --> one[Alone]`); return Math.round(performance.now() - t0); };
    await check('a layout that takes long', async () => {
      const slow = ELK + net(110);
      await type(slow);
      const once = await alone(slow);
      const { latency, pause } = await typeAway(slow);
      const note = `${latency} ms from the last edit to its preview (${once} ms without typing before), longest pause ${pause} ms, ${workers.drawn} of ${workers.sent} drawings finished`;
      ok(once > 300, `it only takes ${once} ms: too fast for this test`);
      ok(latency < once * 1.6 + 600, `it is slow: ${note}`);
      ok(pause < Math.max(250, once * .35), `it holds up the page: ${note}`);
      ok(workers.sent >= 1 && workers.drawn <= 3, `outdated drawings are finished: ${note}`);
      Object.assign(measured, { once });
      return note;
    });
    await check('edits that keep overtaking a drawing', async () => {
      const slow = ELK + net(110);
      await type(slow);
      const { latency, pause, late } = await typeAway(slow, 6, 900);
      const note = `${latency} ms from the last edit to its preview, longest pause ${pause} ms, ${workers.drawn} of ${workers.sent} drawings finished and ${workers.ended} stopped, ${late} begun after the last edit, which waited ${latency - Math.round(workers.ms)} ms for its own`;
      ok(workers.sent >= 2, `no drawing was overtaken: ${note}`);
      // The one for the edit before may still begin, and what is nearly done may be finished first.
      ok(late <= 2, `outdated drawings wait in line: ${note}`);
      // How long a drawing takes varies with the machine, by more than twice on a laptop that is warm. What
      // the editor decides is how long the last one has to wait until it begins.
      ok(latency - workers.ms < measured.once * .8 + 600, `the last one waits for too long: ${note}`);
      ok(pause < Math.max(250, measured.once * .35), `it holds up the page: ${note}`);
      return note;
    });
    await check('a drawing that has much longer to go is stopped', async () => {
      resetWorkers();
      const pauses = watchPauses();
      enter(ELK + net(260));   // takes many seconds
      await until(() => workers.sent === 1, 'the drawing to begin');
      const t0 = performance.now();
      enter(ELK + net(260) + '\n  n1 --> later[Later]');
      await until(() => workers.ended === 1 && workers.sent === 2, 'it to be stopped for the next one');
      const stopped = Math.round(performance.now() - t0);
      const quick = performance.now();
      enter(flow('After all'));
      await until(() => isSettled() && drawn('After all'), 'a small diagram');
      const latency = Math.round(performance.now() - quick);
      await until(() => workers.ended >= 2, 'the second one to be stopped');
      const note = `stopped ${stopped} ms after the edit, longest pause ${pauses()} ms`;
      equal(workers.drawn, 0, 'the drawings that were finished');
      ok(stopped < 3000, `outdated work goes on: ${note}`);
      ok(latency < Math.max(450, measured.once * .5), `the next diagram took ${latency} ms`);
      await staysOn('After all');
      return note;
    });
    await check('a small diagram while the large one is drawn', async () => {
      resetWorkers();
      enter(ELK + net(110) + '\n  n1 --> never[Never shown]');
      await until(() => workers.sent === 1, 'the large one to start');
      const t0 = performance.now();
      enter(flow('Quick'));
      await until(() => isSettled() && drawn('Quick'), 'the small one');
      const latency = Math.round(performance.now() - t0);
      ok(latency < Math.max(450, measured.once * .5), `it took ${latency} ms, and the large one takes ${measured.once}`);
      await staysOn('Quick');
      equal([workers.ended, workers.drawn], [1, 0], 'the workers that were ended, and the drawings they finished');
      return `${latency} ms from the edit to its preview`;
    });
    await check('many elements', async () => {
      const large = 'flowchart LR\n' + net(500);
      await type(large);
      const once = await alone(large);
      const { latency, pause } = await typeAway(large, 20, 50);
      const note = `${latency} ms from the last edit to its preview (${once} ms without typing before), longest pause ${pause} ms, ${workers.drawn} of ${workers.sent} drawings finished`;
      ok(latency < once * 1.8 + 600, `it is slow: ${note}`);
      ok(pause < once * .9 + 150, `it holds up the page: ${note}`);
      return note;
    });
    await check('a small diagram is drawn on the page', async () => {
      await type(flow('Small'));
      await type(flow('Small again'));
      const { latency, pause } = await typeAway(flow('Small'));
      const note = `${latency} ms from the last edit to its preview, longest pause ${pause} ms`;
      equal(workers.sent, 0, 'the drawings that went to a worker');
      ok(latency < 1000, `it is slow: ${note}`);
      return note;
    });
  });

  // How drawings are shared out among the workers, whatever the speed of this machine. These workers draw
  // nothing, but take exact times: 400 ms to start, 1.6 times as long for the first drawing (1.35 times
  // after practice), and 1.45 times as long while two of them are at work.
  const pretendWorkers = () => {
    window.pretend = { takes: 2000 };
    const all = new Set();
    let before = performance.now();
    const draw = (worker, now) => {
      const { id, src, since } = worker;
      worker.skill = id === 'ms-warm' ? Math.min(worker.skill, 1.35) : 1;
      const text = (/\[([^\]]+)\]\s*$/.exec(src) || [])[1];
      const svg = `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-roledescription="flowchart"><text>${text}</text></svg>`;
      const ast = { id: 'doc', type: 'Document', range: { start: 0, end: 1 }, children: [] };
      worker.onmessage({ data: { id, svg, diagramType: 'flowchart-v2', ms: now - since, warnings: [], parsed: { ast, symbols: [], model: { edges: [] } } } });
    };
    setInterval(() => {
      const now = performance.now();
      const passed = now - before;
      before = now;
      const busy = [...all].filter((worker) => worker.left > 0);
      for (const worker of busy) {
        worker.left -= passed / (busy.length > 1 ? 1.45 : 1);
        if (worker.left <= 0) draw(worker, now);
      }
    }, 4);
    window.Worker = class {
      constructor() { this.left = 0; this.skill = 1.6; all.add(this); }
      postMessage(data) {
        if (data.setup) setTimeout(() => { if (all.has(this)) this.onmessage({ data: { ready: true } }); }, 400);
        if (!data.src) return;
        Object.assign(this, { id: data.id, src: data.src, since: performance.now(), left: data.id === 'ms-warm' ? 1200 : window.pretend.takes * this.skill });
      }
      terminate() { this.left = 0; all.delete(this); }
    };
  };
  test('Performance: sharing out drawings', { saved: {}, before: pretendWorkers }, async (check) => {
    await ready();
    const one = (label) => `${ELK}  a --> b[${label}]`;
    // What a drawing takes, the time between edits, and how many times as long the last one may take.
    for (const [takes, gap, limit] of [[2000, 500, 1.5], [5000, 900, 1.5]]) {
      await check(`drawings of ${takes / 1000} s, and an edit every ${gap / 1000} s`, async () => {
        window.pretend.takes = takes;
        for (const n of [1, 2]) await type(one(`Alone ${n}`));
        await wait(3200);   // for the second worker to practise
        const start = performance.now();
        let last = 0;
        for (let i = 0; i < 6; i++) {
          await wait(Math.max(0, start + i * gap - performance.now()));
          last = performance.now();
          enter(one(`Edit ${i}.`));
        }
        await until(() => isSettled() && drawn('Edit 5.'), 'the last edit to be drawn', 60000);
        const times = (performance.now() - last) / takes;
        ok(times < limit, `the last edit takes ${times.toFixed(2)} times as long as a drawing, and may take ${limit} times`);
        return `the last edit takes ${times.toFixed(2)} times as long as a drawing`;
      });
    }
  });

  test('Worker: the same drawings as on the page', { saved: {}, before: watchWorkers }, async (check) => {
    await ready();
    // Blank lines make the text long enough for a worker, and change nothing in the drawing.
    const longer = (text) => text + '\n'.repeat(2100);
    const compare = async (name, text) => {
      await type(text);
      // The wavy borders of Cynefin follow from the id of the drawing, which is another one each time.
      const look = () => (name === 'cynefin' ? squeeze(drawing().textContent) : markup());
      const onPage = look();
      const before = workers.drawn;
      await type(longer(text));
      equal(workers.drawn, before + 1, `the number of drawings by a worker for ${name}`);
      const isSame = look() === onPage;
      await type(text);   // as it was, so the next template opens without a question
      equal(isSame, true, `${name} being the same`);
    };
    for (const id of Object.keys(TEMPLATES)) {
      if (['json', 'yaml', 'layout-elk'].includes(id)) continue;   // two that fold on the page, and one that never is drawn there
      await check(id, async () => { await openTemplate(id); await compare(id, source()); });
    }
    await check('the hand-drawn look and another theme', async () => {
      await rendered(() => choose('seg-look', 'handDrawn'));
      await compare('a sketch', CLUSTER);
      await rendered(() => choose('seg-look', 'classic'));
      await rendered(() => setTheme(uiMode() === 'dark' ? 'neo-dark' : 'neo'));
      await compare('Neo', CLUSTER);
    });
    await check('an edit on the canvas that another drawing overtakes is still made', async () => {
      const slow = ELK + net(60);
      await type(`${slow}\n  n0 --> last[Last]\n`);
      const isDark = uiMode() === 'dark';
      cursorAt('last[Last]');
      equal(await change(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', altKey: true, bubbles: true, cancelable: true }));
        setTheme(isDark ? 'redux-dark' : 'redux');
      }), '', 'the refusal');
      ok(!source().includes('Last') && source().startsWith(slow), `the text ends in ${source().slice(-40)}`);
      await until(() => isSettled() && !drawn('Last'), 'the preview');
      expectLive();
      await rendered(() => setTheme(isDark ? 'neo-dark' : 'neo'));
    });
    await check('it can be clicked, edited and exported like the others', async () => {
      await type(longer(CLUSTER));
      clickAt(pointOn('n:B'));
      equal(selected(), 'B[Two]', 'the text of a shape');
      await open('n:B', 'shape-rename');
      equal(await fill('Beta'), '', 'the answer to a rename');
      clickAt(pointOn('n:D'));
      equal(await change(() => $('shape-delete').click()), '', 'the answer to deleting');
      const svg = await output(() => command('export.svg'), 'the export');
      ok(/Two/.test(svg.text) && !/Four/.test(svg.text), 'the export is of something else');
    });
  });

  test('Worker: what stays on the page', { saved: {}, before: watchWorkers }, async (check) => {
    await ready();
    const long = '\n'.repeat(2100);
    await check('folding JSON, and HTML labels', async () => {
      await type('json\n{"a": {"b": 1}}' + long);
      expectLive();
      await type('flowchart LR\n  A["<ul><li>First</li></ul>"] --> B');
      await rendered(() => $('sw-html').click());
      await type(source() + long);
      expectLive();
      equal([workers.sent, !!drawing().querySelector('foreignObject')], [0, true], 'the drawings that went to a worker, and HTML in the drawing');
      await rendered(() => $('sw-html').click());
    });
    await check('an error says the same, with its place', async () => {
      const broken = 'flowchart LR\n  A1 --> B1\n  ??? [';
      await type(broken);
      const said = [panel(), $('problem-line').textContent];
      await type(broken + long);
      equal(workers.refused > 0, true, 'a worker having tried');
      equal([panel(), $('problem-line').textContent], said, 'the message');
    });
    await check('names are still checked for typos', async () => {
      await type('flowchart LR\n  Core --> WorkerA[Reader]\n  WrokerA --> Queue' + long);
      equal($('problem-title').textContent, '1 possible typo', 'the warning');
    });
  });

  for (const [how, breakIt] of Object.entries({
    'can not be made': () => { window.Worker = class { constructor() { throw new DOMException('Not allowed', 'SecurityError'); } }; },
    'fails as it starts': () => { const Real = window.Worker; window.Worker = class extends Real { constructor() { super(URL.createObjectURL(new Blob(['throw new Error("broken")'], { type: 'text/javascript' }))); } }; },
    'can not load Mermaid': () => { const Real = window.Worker; window.Worker = class extends Real { postMessage(data) { super.postMessage(data.setup ? { setup: { ...data.setup, entry: 'data:text/javascript,throw 1' } } : data); } }; },
    'does not exist': () => { window.Worker = undefined; }
  })) {
    test(`Worker: one that ${how}`, { saved: {}, before: breakIt }, async (check) => {
      await ready();
      await check('the page draws instead', async () => {
        await type(big('From the page'));
        expectLive();
        ok(drawn('From the page'), 'it drew something else');
        await type(ELK + net(12) + '\n  n0 --> x[With ELK]');
        expectLive();
        ok(drawn('With ELK'), 'it drew something else');
      });
    });
  }

  /* ============================================================
     OFFLINE
     ============================================================ */
  // For Edge and Firefox. app/check-offline.bat runs these, records every connection, and fails when one
  // is tried that the test didn't agree to. ext.invalid can't exist, so nobody is asked for anything.
  const EXT = 'https://ext.invalid/';
  const openCheck = () => { $('about-btn').click(); $('about-ready').click(); };
  const checked = () => until(() => isOpen('modal-ready') && $('ready-list').children.length, 'the check');
  const readiness = async () => {
    openCheck();
    await checked();
    const found = { title: $('ready-title').textContent, rows: [...$('ready-list').children].map((li) => [li.dataset.state, li.querySelector('b').textContent, li.querySelector('span').textContent]) };
    $('ready-close').click();
    return found;
  };
  const outsideNotice = () => (isOpen('outside-notice') ? $('outside-title').textContent + ' ' + $('outside-text').textContent : null);
  const heldImages = () => [...$('output').querySelectorAll('.held-image')];
  const bothExports = async (what) => {
    const svg = await output(() => command('export.svg'), `${what} as SVG`);
    parseSvg(svg.text, `${what} as SVG`);
    const png = await output(() => command('export.png'), `${what} as PNG`);
    const [w, h] = await pngSize(png.blob);
    ok(w > 20 && h > 20, `${what} as PNG has ${w} by ${h} pixels`);
    return svg.text;
  };

  test('Offline: the first start, with nothing saved', { before: () => {} }, async (check) => {
    await ready();
    await check('it opens, and draws the example', async () => {
      ok(isOpen('modal-start'), 'the start screen is not there');
      press('Escape');
      expectLive();
      ok(drawn('Edge API Gateway'), 'the example is not drawn');
    });
    await check('the check finds it ready', async () => {
      await until(() => /\d/.test($('st-engine').textContent), 'the version in the status bar');
      const { title, rows } = await readiness();
      equal(title, 'Ready to work offline', 'the result');
      equal(rows.map((r) => r[0]), ['ok', 'ok', 'ok', 'ok', 'ok'], 'the marks');
      equal(rows.map((r) => r[1]), [`Renderer: ${$('st-engine').textContent}`, 'Icons: Font Awesome 7 and Material Design', 'Fonts: none included, none fetched', 'Connections: refused by the browser', 'This diagram: nothing from elsewhere'], 'what it lists');
      ok(/it has asked for nothing\.$/.test(rows[3][2]), `about connections it says ${rows[3][2]}`);
    });
    await check('it can be copied', async () => {
      openCheck();
      await checked();
      const { text } = await output(() => $('ready-copy').click(), 'the report');
      $('ready-close').click();
      ok(text.startsWith('Ready to work offline.') && /MermaiDaC \d+\.\d+\.\d+/.test(text) && text.includes('Fonts: none included'), `the report is ${text}`);
    });
    await check('it opens from About', async () => {
      $('about-btn').click();
      $('about-ready').click();
      await checked();
      ok(!isOpen('modal-about'), 'About is still open');
      press('Escape');
      ok(!isOpen('modal-ready'), 'Escape does not close it');
    });
  });
  test('Offline: every template opens, draws and exports', { saved: {} }, async (check) => {
    await ready();
    for (const id of Object.keys(TEMPLATES)) {
      await check(id, async () => {
        await openTemplate(id);
        expectLive(id);
        await bothExports(id);
      });
    }
  });
  const INSIDE = {
    'labels in many scripts': 'flowchart LR\n  A["Gr\u00fc\u00dfe, \u4f60\u597d, \u05e9\u05dc\u05d5\u05dd, \u0928\u092e\u0938\u094d\u0924\u0947"] --> B["`**bold** and *italic*`"]',
    icons: 'flowchart LR\n  A["fa:fa-car Car"] --> B@{ icon: "mdi:home", form: "square", label: "Home" }\n  B --> C["fab:fa-github Code"]',
    'architecture icons': 'architecture-beta\n  group api(cloud)[API]\n  service db(database)[Database] in api\n  service web(mdi:web)[Web] in api\n  web:R --> L:db',
    formulas: 'flowchart LR\n  A["$$E = mc^2$$"] --> B["$$\\\\frac{x}{2}$$"]',
    'the hand-drawn look': '---\nconfig:\n  look: handDrawn\n---\nflowchart LR\n  A1[Alpha] --> B1[Beta]',
    ELK: '---\nconfig:\n  layout: elk\n---\nflowchart LR\n  A1[Alpha] --> B1[Beta]',
    'an image inside the text': 'flowchart LR\n  A@{ img: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", label: "Dot", w: 60, h: 60 } --> B',
    links: `flowchart LR\n  A1[Alpha] --> B1[Beta]\n  click A1 href "${EXT}page" _blank`
  };
  for (const html of [false, true]) {
    test(`Offline: labels, icons and formulas${html ? ', with HTML labels' : ''}`, { saved: { htmlLabels: html } }, async (check) => {
      await ready();
      for (const [what, text] of Object.entries(INSIDE)) {
        await check(what, async () => {
          await rendered(() => giveFile('given.mmd', text));
          expectLive(what);
          equal([panel(), outsideNotice(), heldImages().length], [null, null, 0], 'warnings, a notice and placeholders');
          ok(!/fa:fa-|\$\$/.test(drawing().textContent), 'the drawing shows raw markup');
          await bothExports(what);
        });
      }
      await check('a link is only listed as one', async () => {
        const { title, rows } = await readiness();
        equal([title, rows[rows.length - 1].slice(0, 2)], ['Ready to work offline', ['note', 'Links: 1']], 'the result, and the last line');
      });
    });
  }
  test('Offline: a draft after a restart', { saved: {} }, async (check) => {
    await ready();
    await type(flow('Kept'));
    await isDrafted();
  }, async (check) => {
    await ready();
    await check('it is back, and drawn', async () => {
      equal(source(), flow('Kept'), 'the text');
      expectLive();
      await bothExports('the draft');
      equal((await readiness()).title, 'Ready to work offline', 'the check');
    });
  });
  test('Offline: images from elsewhere', { saved: {}, network: 'refused' }, async (check) => {
    await ready();
    const REASON = 'Not loaded: https://ext.invalid/a.png. MermaiDaC doesn\u2019t connect to anything by itself.';
    await check('a placeholder and the reason, for an image shape', async () => {
      await type(`flowchart LR\n  A@{ img: "${EXT}a.png", label: "Img", w: 120, h: 80 } --> B1[Beta]`);
      expectLive();
      equal(heldImages().map((el) => [el.getAttribute('aria-label'), el.textContent]), [[REASON, 'ext.invalid']], 'the placeholder');
      equal($('output').querySelectorAll('image, img').length, 0, 'the number of images');
      equal(outsideNotice(), '1 image not loaded. It would come from ext.invalid, and MermaiDaC doesn\u2019t connect to anything by itself.', 'the notice');
      const box = heldImages()[0].getBoundingClientRect();
      ok(box.width > 20 && box.height > 20, 'the placeholder has no size');
    });
    await check('it leads to the address in the text', () => {
      $('outside-line').click();
      equal(source().slice($('code').selectionStart, $('code').selectionEnd), `${EXT}a.png`, 'what is selected');
    });
    await check('the check names it', async () => {
      const { title, rows } = await readiness();
      equal([title, rows[4][0], rows[4][1]], ['Ready to work offline, without 1 image', 'warn', 'This diagram: 1 image not loaded'], 'the result');
      ok(rows[4][2].startsWith(`line 2: ${EXT}a.png`), `it says ${rows[4][2]}`);
    });
    await check('exports have the placeholder, and ask for nothing', async () => {
      const svg = await bothExports('the diagram');
      ok(svg.includes('held-image') && !/(?:href|src)="https?:/.test(svg), 'the SVG still has the address to load');
    });
    await check('in a diagram in the diagram', async () => {
      await type(`flowchart LR\n  A1 --> blk\n  mermaid blk["In"] {\n    flowchart LR\n      C@{ img: "${EXT}c.png", label: "Img", w: 60, h: 60 }\n  }`);
      equal(heldImages().length, 1, 'the number of placeholders');
    });
    await check('a file next to the page', async () => {
      await type('flowchart LR\n  A@{ img: "pics/a.png", w: 60, h: 60 } --> B1');
      equal([heldImages().length, outsideNotice()], [1, '1 image not loaded. It is outside the diagram, in a file of its own, and MermaiDaC opens nothing by itself.'], 'the placeholder and the notice');
    });
    await check('in an HTML label', async () => {
      await rendered(() => $('sw-html').click());
      await type(`flowchart LR\n  A["<img src='${EXT}a.png' width='40'/> Alpha"] --> B1`);
      equal([heldImages().map((el) => el.getAttribute('aria-label')), $('output').querySelectorAll('img').length], [[REASON], 0], 'the placeholder');
      await bothExports('the diagram');
    });
    await check('the edits on the canvas still work', async () => {
      const before = source();
      $('code').setSelectionRange(before.indexOf('B1'), before.indexOf('B1'));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', code: 'KeyR', altKey: true, bubbles: true, cancelable: true }));
      await until(() => isOpen('shape-form'), 'the field');
      $('shape-field').value = 'Renamed';
      $('shape-field').dispatchEvent(new Event('input', { bubbles: true }));
      $('shape-form').requestSubmit();
      await until(() => source() !== before, 'the change');
      equal(source(), before.replace('B1', 'Renamed'), 'the text');
      await until(isSettled, 'its drawing');
    });
    await check('keeping it out takes the notice away, not the placeholder', async () => {
      $('outside-keep').click();
      equal([outsideNotice(), heldImages().length], [null, 1], 'the notice and the placeholder');
      await type(source() + '\n  C1 --> D1');
      equal([outsideNotice(), heldImages().length], [null, 1], 'the notice and the placeholder after an edit');
    });
    await check('without the image, all is well again', async () => {
      await type(flow('Alpha'));
      equal([outsideNotice(), heldImages().length, (await readiness()).title], [null, 0, 'Ready to work offline'], 'the notice, placeholders and the check');
    });
  });
  test('Offline: anything else that would connect', { saved: {}, network: 'refused' }, async (check) => {
    await ready();
    const add = (tag, attrs) => { document.body.append(Object.assign(document.createElement(tag), attrs)); };
    for (const [what, act] of Object.entries({
      fetch: (url) => { fetch(url).catch(() => {}); },
      XMLHttpRequest: (url) => { const request = new XMLHttpRequest(); request.open('GET', url); request.send(); },
      WebSocket: (url) => { try { new WebSocket(url.replace('https', 'wss')); } catch (_) { /* refused as well */ } },
      EventSource: (url) => { new EventSource(url); },
      beacon: (url) => { navigator.sendBeacon(url, 'x'); },
      image: (url) => { new Image().src = url; },
      script: (url) => add('script', { src: url }),
      'style sheet': (url) => add('link', { rel: 'stylesheet', href: url }),
      'style import': (url) => add('style', { textContent: `@import url("${url}");` }),
      background: (url) => { document.body.style.backgroundImage = `url("${url}")`; },
      font: (url) => { new FontFace('Elsewhere', `url("${url}")`).load().catch(() => {}); },
      video: (url) => add('video', { src: url })
    })) {
      await check(what, async () => {
        const refused = window.mermaidacOutside.blocked;
        const from = refused.length;
        act(`https://${what.replace(/\W/g, '')}.elsewhere.invalid/`);
        await until(() => refused.slice(from).some((one) => /elsewhere\.invalid/.test(one.address)), 'the browser to refuse it', 5000);
      });
    }
    // Edge connects for a frame before it looks at the policy, and only then refuses it. So there must be none.
    await check('a diagram that brings its own page elements', async () => {
      await rendered(() => $('sw-html').click());
      const at = (what) => `https://${what}.elsewhere.invalid/`;
      // What Mermaid doesn't know, it shows as text. That is fine, as long as no element has the address.
      for (const label of [`<iframe src='${at('frame')}'></iframe>`, `<object data='${at('object')}'></object>`, `<embed src='${at('embed')}'>`, `<video src='${at('film')}' poster='${at('poster')}'></video>`,
        `<script src='${at('code')}'></script>`, `<link rel='stylesheet' href='${at('sheet')}'>`, `<link rel='preconnect' href='${at('ahead')}'>`, `<style>@import url(${at('import')});</style>`, `<b style='background:url(${at('back')})'>Bold</b>`]) {
        await type(`flowchart LR\n  A1["${label} Alpha"] --> B1[Beta]`);
        expectLive();
        ok(drawn('Alpha'), `the label with ${label} is not drawn`);
        equal([...$('output').querySelectorAll('iframe, object, embed, video, script, link, img, image')].map((el) => el.localName), [], `what came in with ${label}`);
        const where = [...$('output').querySelectorAll('*')].flatMap((el) => [...el.attributes]).find((one) => /elsewhere/.test(one.value));
        ok(!where, `${label} left ${where && where.name}="${where && where.value}"`);
      }
    });
    await check('a worker', async () => {
      const worker = new Worker(URL.createObjectURL(new Blob(['fetch("https://worker.elsewhere.invalid/").then(() => "it got through", () => "refused").then((said) => postMessage(said))'], { type: 'text/javascript' })));
      equal(await new Promise((resolve) => { worker.onmessage = (e) => resolve(e.data); }), 'refused', 'what became of it');   // and the recorder sees whether it got out
      worker.terminate();
    });
  });
  // The page reloads by itself here, and then this starts again. What goes wrong before is thrown, as the
  // results of earlier rounds would be gone.
  test('Offline: an image that is let in, and kept out again', { saved: {}, network: 'let in' }, async (check) => {
    await ready();
    const text = `flowchart LR\n  A@{ img: "${EXT}let-in.png", label: "Img", w: 120, h: 80 } --> B1[Beta]`;
    const { allowed } = history.state || {};
    const reloads = async () => { await wait(20000); throw new Error('the page did not reload'); };
    if (!allowed) {
      await type(text);
      $('outside-load').click();
      await until(() => isOpen('modal-confirm'), 'the question');
      const asks = $('confirm-title').textContent + ' ' + $('confirm-body').textContent;
      ok(/^Connect to ext\.invalid\?.*your internet address/.test(asks), `it asks ${asks}`);
      $('confirm-ok').click();
      await reloads();
    }
    if (allowed.length) {
      equal([allowed, source(), isOpen('modal-start')], [['https://ext.invalid'], text, false], 'the place, the text, and the start screen');
      await until(() => heldImages().length, 'the placeholder');
      equal([heldImages()[0].getAttribute('aria-label'), outsideNotice()], [`Could not be loaded: ${EXT}let-in.png`, null], 'the reason, and the notice');
      equal((await readiness()).title, 'This diagram needs a connection', 'the check');
      openCheck();
      await checked();
      $('ready-block').click();
      await reloads();
    }
    await check('after that, it is refused again', async () => {
      equal([source(), heldImages().length, !!outsideNotice()], [text, 1, true], 'the text, the placeholder and the notice');
      equal((await readiness()).title, 'Ready to work offline, without 1 image', 'the check');
    });
  });

  /* ============================================================
     SEVERAL TABS
     ============================================================ */
  // Steps run in tab A unless they say otherwise. `go` opens the page in a tab, `on` goes on where the tab
  // is, and `close` closes it as a user does.
  const go = (tab, run) => Object.assign(run, { tab });
  const on = (tab, run) => Object.assign(run, { tab, stay: true });
  const close = (tab) => ({ close: tab });
  const asideTitle = () => ($('aside-notice').hidden ? null : $('aside-title').textContent);
  const FIRST = flow('First'), IN_A = flow('Changed in A'), IN_B = flow('Changed in B');
  const NEWER = 'This diagram was changed in another tab', BOTH = 'This diagram was also changed elsewhere', ANOTHER = 'There is another draft';
  const start = go('A', async () => { await ready(); await type(FIRST); await isDrafted(); });
  const opens = (text) => async (check) => { await ready(); await check('it opens the draft', () => equal([source(), asideText()], [text, null], 'the text, and another draft')); };
  const writes = (text) => async () => { await type(text); await isDrafted(); };

  for (const [what, inB] of Object.entries({
    'left alone': async () => {},
    'with only a setting changed': async () => { $('btn-theme').click(); await wait(600); },
    'that was looked at again': async () => { for (const event of ['blur', 'focus']) window.dispatchEvent(new Event(event)); for (let i = 0; i < 2; i++) document.dispatchEvent(new Event('visibilitychange')); await wait(600); }
  })) {
    test(`Tabs: a second one, ${what}, is closed last`, { saved: { uiTheme: 'dark' } }, start, go('B', opens(FIRST)), on('A', writes(IN_A)), on('B', inB), close('A'), close('B'),
      go('A', async (check) => {
        await ready();
        await check('what was changed in the first one is there', async () => {
          equal([source(), asideText()], [IN_A, null], 'the text, and another draft');
          await inBoth(IN_A);
          equal(await putAside(), [], 'what is put aside');
          equal(uiMode(), /setting/.test(what) ? 'light' : 'dark', 'the setting');
        });
      }));
  }
  test('Tabs: the same diagram changed in both', { saved: {} }, start, go('B', opens(FIRST)), on('A', writes(IN_A)),
    on('B', async (check) => {
      await check('the second one is told, as long as nothing is changed there', async () => {
        await until(() => asideTitle() === NEWER, 'the notice');
        equal([source(), isOpen('aside-discard')], [FIRST, false], 'the text, and the button to discard');
      });
      await type(IN_B);
      await isDrafted();
      await check('after an edit it is a conflict, and both are kept', async () => {
        await until(() => asideTitle() === BOTH, 'the notice');
        await untilAside([IN_A]);
        ok(isOpen('aside-discard'), 'it can not be discarded');
      });
    }),
    on('A', async (check) => {
      await check('the first one is told as well', async () => { await until(() => asideTitle() === BOTH, 'the notice'); equal(source(), IN_A, 'the text'); });
      await type(IN_A + '\n  %% again');
      await isDrafted();
      await check('going on there keeps the newest version of each', () => untilAside([IN_B]));
    }),
    close('B'), close('A'),
    go('A', async (check) => {
      await ready();
      await check('both are there after a restart', async () => {
        equal(source(), IN_A + '\n  %% again', 'the text');
        await until(() => asideTitle() === BOTH, 'the notice');
        $('aside-open').click();
        await standing(IN_B, IN_A + '\n  %% again');
      });
    }));
  test('Tabs: checkpoints', { saved: {} }, start,
    go('B', async () => { await ready(); await listsCheckpoints(); }),
    on('A', async (check) => { await keeps('From A'); await keeps('Another'); await check('they are kept', () => equal(checkpointNames(), ['Another', 'From A'], 'the list')); inCheckpoint('From A', 'edit').click(); $('checkpoints-list').querySelector('[name="name"]').value = 'Typed in A'; }),
    on('B', async (check) => {
      await check('the other tab sees them while its list is open', () => until(() => checkpointNames().length === 2, 'both'));
      inCheckpoint('Another', 'remove').click();
      await until(() => isOpen('modal-confirm'), 'the question');
      $('confirm-ok').click();
      await until(() => checkpointNames().length === 1, 'the row to go');
    }),
    on('A', async (check) => {
      await check('what is typed stays, when the other tab changes the list', async () => {
        await until(() => checkpointNames().length === 1, 'the row to go');
        equal($('checkpoints-list').querySelector('[name="name"]').value, 'Typed in A', 'the field');
      });
    }),
    on('B', async () => {
      inCheckpoint('From A', 'remove').click();
      await until(() => isOpen('modal-confirm'), 'the question');
      $('confirm-ok').click();
      await until(() => !checkpointNames().length, 'the row to go');
    }),
    on('A', async (check) => {
      await check('one that was removed there is gone here, also while its name was being edited', async () => {
        await until(() => !checkpointNames().length, 'the row to go');
        equal(await keptCheckpoints(), [], 'what is kept');
      });
    }),
    close('B'), close('A'));
  test('Tabs: the second one takes over what was changed', { saved: {} }, start, go('B', opens(FIRST)), on('A', writes(IN_A)),
    on('B', async (check) => {
      await until(() => asideTitle() === NEWER, 'the notice');
      $('aside-open').click();
      await check('it shows the change', async () => { equal(source(), IN_A, 'the text'); await standing(IN_A); ok(!asideText(), 'there is another draft'); });
    }),
    on('A', async (check) => { await check('the first one stays as it is', async () => { await wait(600); equal([source(), asideTitle()], [IN_A, null], 'the text, and the notice'); }); }),
    close('A'), close('B'), go('A', opens(IN_A)));
  test('Tabs: two different diagrams', { saved: {} }, start,
    go('B', async () => { await ready(); await rendered(() => giveFile('second.mmd', flow('Second'))); await type(IN_B); await isDrafted(); }),
    on('A', async (check) => {
      await type(IN_A);
      await isDrafted();
      await wait(600);
      await check('they leave each other alone while both are open', () => equal([source(), asideTitle()], [IN_A, null], 'the text, and the notice'));
    }),
    on('B', async (check) => { await wait(600); await check('in the other one, too', () => equal([source(), asideTitle()], [IN_B, null], 'the text, and the notice')); }),
    close('B'),
    on('A', async (check) => {
      // The tab that is closed may still hold its locks when this one is looked at.
      await check('once one is closed, the other offers its draft', async () => {
        window.dispatchEvent(new Event('focus'));
        await until(() => asideTitle() === ANOTHER, 'the notice');
        ok(asideText().includes('second.mmd'), `it says ${asideText()}`);
      });
    }),
    close('A'),
    go('A', async (check) => { await ready(); await check('both are there after a restart', async () => { equal(source(), IN_A, 'the text'); await until(asideText, 'the other draft'); await untilAside([IN_B]); }); }));
  // A tab that is closed may still hold its locks for a while, when the other one is looked at. Here a
  // frame holds them for it, until it is taken away: then the draft is offered without another look.
  test('Tabs: one that is slow to close', { saved: {} }, start,
    go('B', async () => { await ready(); await rendered(() => giveFile('second.mmd', flow('Second'))); await type(IN_B); await isDrafted(); }),
    on('A', async () => {
      await type(IN_A);
      await isDrafted();
      let free;
      await new Promise((granted) => navigator.locks.request('mermaidac-test-probe', () => { granted(); return new Promise((resolve) => { free = resolve; }); }));
      const { held } = await navigator.locks.query();
      const mine = held.find((lock) => lock.name === 'mermaidac-test-probe').clientId;
      free();
      const frame = document.createElement('iframe');
      frame.id = 'slow-tab';
      frame.hidden = true;
      document.body.append(frame);
      const names = [...new Set(held.filter((lock) => lock.clientId !== mine && lock.name.startsWith('mermaidac:')).map((lock) => lock.name)), 'mermaidac-page:slow-tab'];
      for (const name of names) frame.contentWindow.navigator.locks.request(name, { mode: 'shared' }, () => new Promise(() => {}));
      // Another holds the same for the check after that, and lets go of its page first.
      const last = frame.cloneNode();
      last.id = 'slower-tab';
      document.body.append(last);
      window.letGo = { page: [], drafts: [] };
      for (const name of names) {
        const isPage = name.startsWith('mermaidac-page:');
        last.contentWindow.navigator.locks.request(isPage ? 'mermaidac-page:slower-tab' : name, { mode: 'shared' }, () => new Promise((resolve) => { window.letGo[isPage ? 'page' : 'drafts'].push(resolve); }));
      }
      await until(() => window.letGo.page.length + window.letGo.drafts.length === names.length, 'the locks');
      await wait(300);
    }),
    close('B'),
    on('A', async (check) => {
      await check('while the closed one still holds its locks, its draft waits', async () => {
        window.dispatchEvent(new Event('focus'));
        await wait(1500);
        equal(asideTitle(), null, 'the notice');
      });
      await check('and it is offered as soon as they are let go', async () => {
        const from = performance.now();
        $('slow-tab').remove();
        await wait(700);
        equal(asideTitle(), null, 'the notice, while another one holds them');
        // Its page goes first, and the draft long enough after it for the editor to have looked.
        for (const go of window.letGo.page) go();
        await wait(900);
        for (const go of window.letGo.drafts) go();
        await until(() => asideTitle() === ANOTHER, 'the notice');
        const took = Math.round(performance.now() - from);
        ok(asideText().includes('second.mmd'), `it says ${asideText()}`);
        return `after ${took} ms`;
      });
    }));
  test('Tabs: a new diagram in the second one', { saved: {} }, start,
    go('B', async () => {
      await ready();
      command('file.new');
      await until(() => isOpen('modal-confirm'), 'the question');
      await rendered(() => $('confirm-ok').click());
      await type(IN_B);
      await isDrafted();
      await wait(500);
    }),
    close('B'), close('A'),
    go('A', async (check) => {
      await ready();
      await check('does not cost the first one its draft', async () => { equal(source(), IN_B, 'the text'); await until(() => asideTitle() === ANOTHER, 'the notice'); await untilAside([FIRST]); });
    }));
  test('Tabs: each gets its own back after a reload', { saved: {} }, start, go('B', async () => { await ready(); await type(IN_B); await isDrafted(); }), on('A', writes(IN_A)),
    go('B', async (check) => { await ready(); await check('the second one', () => equal(source(), IN_B, 'the text')); }),
    go('A', async (check) => { await ready(); await check('the first one', () => equal(source(), IN_A, 'the text')); }),
    on('B', async (check) => { await check('and nothing is lost', async () => { equal(source(), IN_B, 'the text'); await until(async () => true, ''); equal([...await putAside(), JSON.parse((await secondCopy()).text).code].sort(), [IN_A, IN_B].sort(), 'what the database has'); }); }));
  for (const [what, breakIt] of Object.entries({
    'the database takes nothing': () => { fillDatabase(); },
    'the local storage is full': () => { const { setItem } = Storage.prototype; Storage.prototype.setItem = function (key, value) { if (value.length > 600) throw new DOMException('No room', 'QuotaExceededError'); return setItem.call(this, key, value); }; }
  })) {
    const LONG_A = IN_A + '\n  %% ' + 'a'.repeat(900), LONG_B = IN_B + '\n  %% ' + 'b'.repeat(900);
    const drafted = async () => until(() => $('st-save').textContent === ONE_COPY, 'the draft to be saved');
    test(`Tabs: both changed while ${what}`, { saved: {}, before: breakIt }, go('A', async () => { await ready(); await type(LONG_A); await drafted(); }),
      go('B', async () => { await ready(); await type(LONG_B); await drafted(); }),
      on('A', async () => { await type(LONG_A + ' more'); await drafted(); }),
      close('B'), close('A'),
      go('A', async (check) => {
        await ready();
        await check('both are there after a restart', async () => {
          equal(source(), LONG_A + ' more', 'the text');
          await until(asideText, 'the other draft');
          $('aside-open').click();
          await until(() => source() === LONG_B, 'the other draft');
        });
      }));
  }
  test('Tabs: edits in turn', { saved: {} }, start, go('B', opens(FIRST)),
    ...Array.from({ length: 4 }, (_, i) => [on('A', async () => { enter(`${IN_A}\n  %% ${i}`); await wait(60); }), on('B', async () => { enter(`${IN_B}\n  %% ${i}`); await wait(60); })]).flat(),
    close('A'), close('B'),
    go('A', async (check) => {
      await ready();
      await check('the last version of each is there, and no other', async () => { equal(source(), `${IN_B}\n  %% 3`, 'the text'); await untilAside([`${IN_A}\n  %% 3`]); });
    }));

  /* ---------- One file in several tabs ---------- */
  // The stand-in for a disk is one that all tabs see here: in the database, as the local storage can be a
  // moment behind in another tab. What the checks read is in the local storage, too.
  const sharedDisk = () => {
    useDisk();
    const files = (mode, work) => new Promise((resolve, reject) => {
      const request = indexedDB.open('test-disk', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('all');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, transaction = db.transaction('all', mode), result = work(transaction.objectStore('all'));
        transaction.oncomplete = () => { db.close(); resolve(result.result); };
        transaction.onabort = () => reject(transaction.error);
      };
    });
    disk.read = (name) => localStorage.getItem('disk:' + name);
    disk.fetch = (name) => files('readonly', (all) => all.get(name));
    disk.write = async (name, text) => { await files('readwrite', (all) => all.put(text, name)); localStorage.setItem('disk:' + name, text); };
    // In two steps, a slow tab would empty what another one has written in between.
    disk.create = (name) => files('readwrite', (all) => {
      const had = all.get(name);
      had.onsuccess = () => { if (had.result === undefined) { all.put('', name); localStorage.setItem('disk:' + name, ''); } };
      return had;
    });
    disk.remove = (name) => { localStorage.removeItem('disk:' + name); return files('readwrite', (all) => all.delete(name)); };
    disk.permission = 'granted';
  };
  const SHARED = flow('Shared'), OTHERS = 'Changed in another tab', BUSY = '\u201cshared.mmd\u201d is being saved in another tab';
  const fileStatus = () => $('st-doc').textContent;
  const opensShared = async () => { await ready(); await opensOther('shared.mmd', SHARED); equal([$('doc-name').textContent, fileStatus()], ['shared.mmd', 'Saved to file'], 'the file'); };
  const bothOpen = [go('A', () => opensShared()), go('B', () => opensShared())];
  // In one tab: a save whose write doesn't end until `window.slow` says so.
  const savesSlowly = (text) => async () => { await type(text); window.slow = holdsWrite(); save(); await until(() => disk.held === 1, 'the write to be under way'); };
  const sharedHas = (text) => until(() => disk.read('shared.mmd') === text && fileStatus() === 'Saved to file', 'the save');

  test('Tabs: one file saved in both at once', { saved: {}, before: sharedDisk }, ...bothOpen,
    on('A', savesSlowly(IN_A)),
    on('B', async (check) => {
      await type(IN_B);
      save();
      await check('the second save waits for the first', async () => {
        await wait(700);
        equal([disk.writes, conflict(), fileStatus(), disk.read('shared.mmd')], [0, null, 'Unsaved changes', SHARED], 'the writes, the question, the status and the file');
      });
    }),
    on('A', async (check) => { await check('the first one ends', async () => { window.slow.resolve(); await sharedHas(IN_A); }); }),
    on('B', async (check) => {
      await check('then the second asks, and has written nothing', async () => {
        await until(conflict, 'the question');
        equal([conflict(), disk.writes, disk.read('shared.mmd')], ['\u201cshared.mmd\u201d has changed on disk', 0, IN_A], 'the question, the writes and the file');
        $('conflict-review').click();
        ok($('conflict-diff').innerText.includes('Changed in A'), `it shows ${$('conflict-diff').innerText}`);
      });
      await check('Replace writes its text', async () => { $('conflict-replace').click(); await sharedHas(IN_B); });
    }),
    on('A', async (check) => {
      await check('the first tab no longer says that the file has its text', async () => {
        await until(() => fileStatus() === OTHERS, 'the status');
        equal([source(), $('doc-state').hidden, $('st-doc').dataset.tip], [IN_A, true, 'Another tab has saved something else to this file. Save shows you both'], 'the text, the mark for unsaved edits and the tip');
      });
      await check('its text is not thrown away without a question', async () => {
        command('file.new');
        await until(() => isOpen('modal-confirm'), 'the question');
        ok($('confirm-body').textContent.startsWith('Another tab has saved something else to \u201cshared.mmd\u201d'), `it says ${$('confirm-body').textContent}`);
        $('confirm-cancel').click();
      });
      await check('typing on, it says so as well', async () => {
        await type(IN_A + '\n  %% more');
        equal([fileStatus(), $('doc-state').hidden], [OTHERS, false], 'the status and the mark for unsaved edits');
      });
      await check('Save shows both, and Reload opens what is there', async () => {
        save();
        await until(conflict, 'the question');
        $('conflict-reload').click();
        await until(() => source() === IN_B && fileStatus() === 'Saved to file', 'the file as it is');
      });
    }),
    on('B', async (check) => { await check('the tab that saved last still says so', async () => { await wait(300); equal([source(), fileStatus()], [IN_B, 'Saved to file'], 'the text and the status'); }); }));

  test('Tabs: one file, and a first save that fails', { saved: {}, before: sharedDisk }, ...bothOpen,
    on('A', savesSlowly(IN_A)),
    on('B', async () => { await type(IN_B); save(); await wait(300); }),
    on('A', async () => { window.slow.reject(FULL_DISK()); await until(() => isOpen('modal-copy'), 'the question about a new file'); $('copy-cancel').click(); }),
    on('B', async (check) => { await check('the second one goes on without a question', async () => { await sharedHas(IN_B); equal(conflict(), null, 'the question'); }); }),
    on('A', async (check) => { await check('and the first one says that the file has another text', () => until(() => fileStatus() === OTHERS, 'the status')); }));

  // Each tab has another diagram of the file open. Neither save may undo the other's.
  const CART_A = CART + '\n  Pay --> A', OPENS_B = OPENS + '\n  Closed --> B', OPENS_A = OPENS_B + '\n  Closed --> A';
  test('Tabs: two diagrams of one Markdown file', { saved: {}, before: sharedDisk },
    go('A', async () => { await ready(); noSavePicker(); await opensDiagram(0); }),
    go('B', async () => { await ready(); noSavePicker(); await opensDiagram(2, null); }),
    on('A', savesSlowly(CART_A)),
    on('B', async (check) => {
      await type(OPENS_B);
      save();
      await check('the second save waits for the first', async () => { await wait(500); equal([disk.writes, disk.read('guide.md') === GUIDE], [0, true], 'the writes, and the file being as it was'); });
    }),
    on('A', async () => { window.slow.resolve(); await until(() => fileStatus() === 'Saved to file', 'the first save'); }),
    on('B', async (check) => {
      await check('then both are in the file, and nothing was asked', async () => {
        await guideHas(inGuide(CART, CART_A, inGuide(OPENS, OPENS_B)));
        equal(conflict(), null, 'the question');
      });
    }),
    on('A', async (check) => {
      await check('the first tab has nothing to say about it', async () => { await wait(300); equal([fileStatus(), conflict(), source()], ['Saved to file', null, CART_A], 'the status, the question and the text'); });
      await check('it opens the other diagram as it is now', async () => { altKey('PageDown'); await settledOn(TALK); altKey('PageDown'); await settledOn(OPENS_B); });
      await type(OPENS_A);
      save();
      await guideHas(inGuide(CART, CART_A, inGuide(OPENS, OPENS_A)));
    }),
    on('B', async (check) => {
      await check('the same diagram, saved in the other tab: it says so, and asks', async () => {
        await until(() => fileStatus() === OTHERS, 'the status');
        await type(OPENS_B + '\n  %% mine');
        save();
        await until(conflict, 'the question');
        $('conflict-replace').click();
        await guideHas(inGuide(CART, CART_A, inGuide(OPENS, OPENS_B + '\n  %% mine')));
      });
    }));

  test('Tabs: files that have nothing to do with each other', { saved: {}, before: sharedDisk }, ...bothOpen,
    on('A', savesSlowly(IN_A)),
    on('B', async (check) => {
      await check('another file is saved at once', async () => {
        await opensOther('apart.mmd', flow('Apart'));
        await type(flow('Apart still'));
        save();
        await until(() => disk.read('apart.mmd') === flow('Apart still') && fileStatus() === 'Saved to file', 'the save');
      });
    }),
    on('A', async (check) => { await check('and the first tab says nothing about it', async () => { window.slow.resolve(); await sharedHas(IN_A); await wait(300); equal(fileStatus(), 'Saved to file', 'the status'); }); }));

  test('Tabs: one file, saved with the same text or replaced', { saved: {}, before: sharedDisk }, ...bothOpen,
    on('A', async () => { await type(IN_A); }),
    on('B', async () => { await type(IN_A); save(); await sharedHas(IN_A); }),
    on('A', async (check) => { await check('the same text counts as saved in both', () => until(() => fileStatus() === 'Saved to file', 'the status')); }),
    on('B', async () => {
      await opensOther('apart.mmd', flow('Apart'));
      findsFile('shared.mmd');
      command('file.replace');
      await until(() => conflict() === 'Replace \u201cshared.mmd\u201d?', 'the question');
      $('conflict-replace').click();
      await sharedHas(flow('Apart'));
    }),
    on('A', async (check) => { await check('replacing the file is noticed too', () => until(() => fileStatus() === OTHERS, 'the status')); }));

  // Shorter than the editor waits, for the test.
  test('Tabs: one file that another tab holds for too long', { saved: {}, before: () => { sharedDisk(); const { timeout } = AbortSignal; AbortSignal.timeout = (ms) => timeout.call(AbortSignal, ms === 10000 ? 400 : ms); } }, ...bothOpen,
    on('A', savesSlowly(IN_A)),
    on('B', async (check) => {
      await check('nothing is written, and it says why', async () => {
        await type(IN_B);
        save();
        await until(conflict, 'the question');
        equal([conflict(), disk.writes, fileStatus(), source()], [BUSY, 0, 'Unsaved changes', IN_B], 'the question, the writes, the status and the text');
      });
    }),
    close('A'),
    on('B', async (check) => { await check('once the other tab is closed, Retry saves it', async () => { await wait(500); $('conflict-retry').click(); await sharedHas(IN_B); }); }));

  // A page that gets no locks for files. With `takes`, the browser lets only one tab write to a file at a
  // time; without `channel`, tabs can't tell each other anything. With neither locks nor `takes`, Save suggests a
  // copy: unless the test `asks` about that, the answer is to write to the file itself.
  const HERE = 'Write to the file itself';
  const withoutLocks = ({ takes = false, channel = true, asks = false } = {}) => () => {
    sharedDisk();
    if (!asks) setInterval(() => { const b = document.getElementById('copy-other'); if (b && b.offsetParent && b.textContent === HERE) b.click(); }, 20);
    const { request } = LockManager.prototype;
    const real = request.bind(navigator.locks);
    LockManager.prototype.request = function (name, ...rest) { return String(name).startsWith('mermaidac-file:') ? Promise.reject(new DOMException('Not here', 'SecurityError')) : request.call(this, name, ...rest); };
    if (!channel) window.BroadcastChannel = function () { throw new DOMException('Not here', 'SecurityError'); };
    delete FileSystemWritableFileStream.prototype.mode;
    disk.isAlone = false;
    if (!takes) return;
    disk.takes = onlyOne(real);
    Object.defineProperty(FileSystemWritableFileStream.prototype, 'mode', { configurable: true, get: () => 'exclusive' });   // Firefox has none
  };
  // Two independent copies of the editor, such as the online one and a downloaded one: each has locks, but the
  // other doesn't see them, and no message gets there. And the browser is one that lets both write at a time.
  const locksOnly = () => { sharedDisk(); disk.isAlone = false; delete FileSystemWritableFileStream.prototype.mode; };
  const ownScopes = () => {
    locksOnly();
    const { request } = LockManager.prototype, scope = Math.random().toString(36).slice(2);
    LockManager.prototype.request = function (name, ...rest) { return request.call(this, String(name).startsWith('mermaidac-file:') ? `${scope}:${name}` : name, ...rest); };
    window.BroadcastChannel = function () { throw new DOMException('Not here', 'SecurityError'); };
  };
  const onlyOne = (request) => (path) => new Promise((resolve, reject) => {
    request('disk:' + path, { ifAvailable: true }, (lock) => (lock ? new Promise(resolve)
      : reject(new DOMException('An attempt was made to modify an object where modifications are not allowed.', 'NoModificationAllowedError'))));
  });
  // Where nothing keeps tabs apart, the name of a new file ends with a mark that no other save has, such as -k7m2x9p4.
  const MARKED = /-(?:[a-z][2-9]){4}(?=\.\w+$)/;
  const unmarked = (name) => name.replace(MARKED, '');
  const allFiles = () => Object.keys(localStorage).filter((key) => key.startsWith('disk:')).map((key) => key.slice(5));
  const markedAs = (name) => allFiles().filter((one) => MARKED.test(one) && unmarked(one) === name);
  const landed = (name) => markedAs(name)[0] || name;
  const isOffered = (offered, name) => equal([unmarked(offered), MARKED.test(offered)], [name, true], 'the name offered, and whether it has a mark');
  const ONE_TAB = 'Keep this file in one tab';
  const turnsLabel = () => ($('st-turns').hidden ? null : $('st-turns').textContent);
  const answers = () => [...$('modal-conflict').querySelectorAll('button')].filter((one) => !one.hidden).map((one) => one.textContent);
  const isTold = async (check, label, tip) => {
    await check('the status says whether tabs take turns', () => until(() => turnsLabel() === label && (label ? $('st-turns') : $('st-doc')).dataset.tip.includes(tip), 'the label and its tip'));
  };
  const isBusy = async (writes = 0) => {
    await until(conflict, 'the question');
    equal([conflict(), answers(), disk.writes, fileStatus(), source()], [BUSY, ['Cancel', 'Review changes', 'Save a copy', 'Retry'], writes, 'Unsaved changes', IN_B], 'the question, the answers, the writes, the status and the text');
  };
  const isChanged = async (text) => {
    await until(() => conflict() === '\u201cshared.mmd\u201d has changed on disk', 'the question about the other text');
    $('conflict-review').click();
    ok($('conflict-diff').innerText.includes(text), `it shows ${$('conflict-diff').innerText}`);
  };

  test('Tabs: one file without locks, when the browser lets one tab write at a time', { saved: {}, before: withoutLocks({ takes: true, channel: false }) }, ...bothOpen,
    on('B', (check) => isTold(check, null, 'Tabs take turns writing to it')),
    on('A', savesSlowly(IN_A)),
    on('B', async (check) => {
      await type(IN_B);
      save();
      await check('the second save writes nothing, and asks', () => isBusy());
      await check('the changes so far can be seen', async () => {
        $('conflict-review').click();
        await until(() => $('conflict-diff').innerText.includes('Changed in B'), 'the changes');
        ok(/Changed on disk so far\s+Nothing/.test($('conflict-diff').innerText), `it shows ${$('conflict-diff').innerText}`);
      });
      await check('a copy leaves the file alone', async () => {
        $('conflict-copy').click();
        await putsCopy();
        await until(() => disk.read('shared-copy.mmd') === IN_B, 'the copy');
        equal([disk.read('shared.mmd'), fileStatus(), $('doc-name').textContent], [SHARED, 'Unsaved changes', 'shared.mmd'], 'the file, the status and the name');
      });
      save();
      await isBusy(1);
    }),
    on('A', async () => { window.slow.resolve(); await sharedHas(IN_A); }),
    on('B', async (check) => {
      await check('once it is written, the changes show, and Retry asks about them', async () => {
        $('conflict-review').click();
        await until(() => $('conflict-diff').innerText.includes('Changed in A'), 'the changes of the first tab');
        $('conflict-retry').click();
        await isChanged('Changed in A');
        equal([disk.writes, disk.read('shared.mmd')], [1, IN_A], 'the writes and the file');
      });
      await check('Replace writes it', async () => { $('conflict-replace').click(); await sharedHas(IN_B); });
    }),
    on('A', async (check) => {
      await check('back in the first tab, it says that the file has changed', async () => {
        window.dispatchEvent(new Event('focus'));
        await until(() => fileStatus() === 'Changed on disk', 'the status');
        equal(source(), IN_A, 'the text');
      });
    }));

  test('Tabs: one file, when tabs can only ask each other', { saved: {}, before: withoutLocks() }, ...bothOpen,
    on('B', (check) => isTold(check, ONE_TAB, 'asks the others before it saves')),
    on('A', savesSlowly(IN_A)),
    on('B', async (check) => {
      await type(IN_B);
      save();
      await check('the second save writes nothing, and asks', () => isBusy());
      await check('and again, while the first goes on', async () => { $('conflict-retry').click(); await until(() => !conflict(), 'the new try'); await isBusy(); });
      await check('Cancel leaves all as it is', async () => { $('conflict-cancel').click(); await wait(300); equal([disk.writes, disk.read('shared.mmd'), source(), fileStatus()], [0, SHARED, IN_B, 'Unsaved changes'], 'the writes, the file, the text and the status'); });
      save();
      await isBusy();
    }),
    on('A', async () => { window.slow.resolve(); await sharedHas(IN_A); }),
    on('B', async (check) => {
      await check('Retry then asks about the changes', async () => { $('conflict-retry').click(); await isChanged('Changed in A'); equal([disk.writes, disk.read('shared.mmd')], [0, IN_A], 'the writes and the file'); });
      await check('Replace writes it', async () => { $('conflict-replace').click(); await sharedHas(IN_B); });
    }),
    on('A', async (check) => { await check('the first tab says so', () => until(() => fileStatus() === OTHERS, 'the status')); }),
    on('A', async () => { window.slow = holdsWrite(); save(); await until(conflict, 'the question'); $('conflict-replace').click(); await until(() => disk.held === 1, 'the write to be under way'); }),
    close('A'),
    on('B', async (check) => {
      await check('a tab that is closed while it writes holds up nothing for long', async () => {
        await type(IN_B + '\n  %% more');
        for (const end = Date.now() + 15000; fileStatus() !== 'Saved to file' && Date.now() < end;) { if (conflict()) $(conflict() === BUSY ? 'conflict-retry' : 'conflict-replace').click(); else save(); await wait(300); }
        await sharedHas(IN_B + '\n  %% more');
      });
    }));

  // The second save can't be told of the first. What the tabs say in the end still has to be true.
  test('Tabs: one file, when tabs can\u2019t reach each other at all', { saved: {}, before: withoutLocks({ channel: false }) }, ...bothOpen,
    on('B', (check) => isTold(check, ONE_TAB, 'looks at the file again after each save')),
    on('A', savesSlowly(IN_A)),
    on('B', async () => { await type(IN_B); save(); await sharedHas(IN_B); }),
    on('A', async () => { window.slow.resolve(); await sharedHas(IN_A); }),
    on('B', async (check) => {
      await check('the tab whose text was replaced says so, and keeps it', async () => {
        await until(() => fileStatus() === 'Changed on disk', 'the status');
        equal([source(), $('st-doc').dataset.tip], [IN_B, 'Something else has changed this file. Save shows you both'], 'the text and the tip');
      });
      await check('its text is not thrown away without a question', async () => {
        command('file.new');
        await until(() => isOpen('modal-confirm'), 'the question');
        ok($('confirm-body').textContent.startsWith('Something else has changed \u201cshared.mmd\u201d.'), `it says ${$('confirm-body').textContent}`);
        $('confirm-cancel').click();
      });
      await check('Save shows both, and Replace writes it', async () => { save(); await isChanged('Changed in A'); $('conflict-replace').click(); await sharedHas(IN_B); });
    }),
    on('A', async (check) => { await check('then the first one says so', () => until(() => fileStatus() === 'Changed on disk', 'the status')); }));

  // Both tabs save at about the same time, again and again, and every question is answered at once. A tab that
  // says "Saved to file" has to be right about it.
  for (const [how, options] of [['one writes at a time', { takes: true, channel: false }], ['they ask each other', {}], ['they can\u2019t reach each other', { channel: false }]]) {
    const saves = (tab, round) => on(tab, async () => {
      if (!window.isAnswering) {
        window.isAnswering = true;
        const { write } = disk;
        disk.write = async (...rest) => { await wait(Math.random() * 400); await write(...rest); };
        setInterval(() => { if (conflict()) $(conflict() === BUSY ? 'conflict-retry' : 'conflict-replace').click(); }, 50);
      }
      await type(flow(`${tab} in round ${round}`));
      if (tab === 'A') localStorage.setItem('at', Date.now() + 1500);
      else await until(() => localStorage.getItem('at') > Date.now(), 'the time to save', 1000);
      setTimeout(save, localStorage.getItem('at') - Date.now() + Math.random() * 300);
    });
    const isRight = (round) => on('B', async (check) => {
      await wait(1500);
      await check(`round ${round}`, () => until(() => !conflict() && [flow(`A in round ${round}`), flow(`B in round ${round}`)].includes(disk.read('shared.mmd')), 'one of the texts in the file'));
    });
    const isTrue = (tab, round) => on(tab, async (check) => {
      await check(`round ${round}: what ${tab} says of the file is so`, async () => {
        await until(() => (fileStatus() === 'Saved to file') === (disk.read('shared.mmd') === source()) && fileStatus() !== 'Unsaved changes', 'the status to be right');
      });
    });
    test(`Tabs: one file saved at the same moment, and ${how}`, { saved: {}, before: withoutLocks(options) }, ...bothOpen,
      ...[1, 2, 3].flatMap((round) => [saves('A', round), saves('B', round), isRight(round), isTrue('A', round), isTrue('B', round)]));
  }

  // Two saves at the same moment can't be kept apart here, and looking at the file before and after can come too
  // late. So nothing goes to a file that another tab may have open, unless the user says so.
  for (const [how, options] of [['tabs can only ask each other', { asks: true }], ['tabs can\u2019t reach each other', { asks: true, channel: false }]]) {
    const isAsked = async (name = 'shared.mmd') => {
      await until(() => isOpen('modal-copy'), 'the question');
      equal([$('copy-title').textContent, $('copy-other').textContent, $('copy-body').textContent.startsWith('This browser can\u2019t keep two tabs or two copies of the editor from writing to a file at the same moment'), $('copy-body').textContent.includes(`\u201c${name}\u201d is not touched`)], ['Save a copy', HERE, true, true], 'the title, the other way, and what it says');
    };
    const savesApart = (tab, text) => on(tab, async (check) => {
      await type(text);
      save();
      await check(`${tab} is offered a copy, and nothing is written before that`, async () => { await isAsked(); equal([disk.writes, disk.read('shared.mmd'), fileStatus()], [0, SHARED, 'Unsaved changes'], 'the writes, the file and the status'); });
      await check(`the text of ${tab} goes to a file of its own, and on from there`, async () => {
        const name = await putsCopy();
        isOffered(name, 'shared-copy.mmd');
        await until(() => disk.read(name) === text && fileStatus() === 'Saved to file', 'the copy');
        equal([$('doc-name').textContent, disk.read('shared.mmd')], [name, SHARED], 'the name and the file');
      });
    });
    test(`Tabs: one file saved in both, and ${how}: each gets a copy`, { saved: {}, before: withoutLocks(options) }, ...bothOpen,
      savesApart('A', IN_A), savesApart('B', IN_B),
      ...[['A', IN_A], ['B', IN_B]].map(([tab, text]) => on(tab, async (check) => {
        await check(`the next save in ${tab} goes there, without a question`, async () => {
          const name = $('doc-name').textContent;
          await type(text + '\n  %% more');
          save();
          await until(() => disk.read(name) === text + '\n  %% more' && fileStatus() === 'Saved to file', 'the save');
          equal([isOpen('modal-copy'), disk.read('shared.mmd'), markedAs('shared-copy.mmd').map((one) => /Changed in ([AB])/.exec(disk.read(one))[1]).sort(), allFiles().length], [false, SHARED, ['A', 'B'], 3], 'the question, the file, the text of each tab, and all files');
        });
      })));
    test(`Files: nothing keeps others away, and ${how}: the answers`, { saved: {}, before: withoutLocks(options) }, async (check) => {
      await opensShared();
      await check('nothing to write: nothing to ask', async () => {
        clearToasts();
        save();
        await until(() => toasts().includes('Saved shared.mmd'), 'the message');
        equal([isOpen('modal-copy'), disk.writes], [false, 0], 'the question and the writes');
      });
      await type(IN_A);
      await check('Cancel leaves all as it is, and the next save asks again', async () => {
        save();
        await isAsked();
        $('copy-cancel').click();
        await wait(300);
        equal([disk.writes, disk.read('shared.mmd'), fileStatus(), $('doc-name').textContent], [0, SHARED, 'Unsaved changes', 'shared.mmd'], 'the writes, the file, the status and the name');
        save();
        await isAsked();
      });
      await check('a download is only a copy', async () => {
        const file = await output(() => $('copy-download').click(), 'the download');
        equal([unmarked(file.name), file.text, disk.writes, fileStatus(), $('doc-name').textContent], ['shared-copy.mmd', IN_A, 0, 'Unsaved changes', 'shared.mmd'], 'the download, the writes, the status and the name');
      });
      await check('the file has changed: that is asked first, and Replace doesn\u2019t skip the other question', async () => {
        await disk.write('shared.mmd', IN_B);
        save();
        await isChanged('Changed in B');
        $('conflict-replace').click();
        await isAsked();
        equal([disk.writes, disk.read('shared.mmd')], [0, IN_B], 'the writes and the file');
      });
      await check('written to the file itself, it isn\u2019t asked about again', async () => {
        $('copy-other').click();
        await sharedHas(IN_A);
        await type(IN_A + '\n  %% more');
        save();
        await sharedHas(IN_A + '\n  %% more');
        equal([isOpen('modal-copy'), disk.writes], [false, 2], 'the question and the writes');
      });
      await check('another file is asked about for itself', async () => {
        await opensOther('apart.mmd', flow('Apart'));
        await type(flow('Apart still'));
        save();
        await isAsked('apart.mmd');
        $('copy-cancel').click();
        equal(disk.read('apart.mmd'), flow('Apart'), 'the file');
      });
      await check('replacing a file asks about both, and says when something else has written right after', async () => {
        const mine = source(), { write } = disk;
        findsFile('shared.mmd');
        const there = disk.read('shared.mmd'), writes = disk.writes;
        command('file.replace');
        await until(() => conflict() === 'Replace \u201cshared.mmd\u201d?', 'the question');
        $('conflict-replace').click();
        await isAsked();
        equal([disk.writes - writes, disk.read('shared.mmd')], [0, there], 'the writes and the file');
        disk.write = async (...rest) => { disk.write = write; await write(...rest); await write('shared.mmd', IN_B); };
        $('copy-other').click();
        await until(() => conflict() === '\u201cshared.mmd\u201d has changed meanwhile', 'the question about the other text');
        ok($('conflict-body').textContent.startsWith('It was replaced, but something else has written to it right after.'), `it says ${$('conflict-body').textContent}`);
        equal([disk.read('shared.mmd'), $('doc-name').textContent, fileStatus()], [IN_B, 'apart.mmd', 'Unsaved changes'], 'the file, the document and its status');
        $('conflict-replace').click();
        await sharedHas(mine);
        equal($('doc-name').textContent, 'shared.mmd', 'the document');
      });
      await check('a diagram in a Markdown file: the file stays as it is', async () => {
        await wait(50);
        await opensDiagram(0);
        await type(CART + '\n  Pay --> Mine');
        save();
        await isAsked('guide.md');
        const name = await putsCopy();
        isOffered(name, 'guide-1-copy.mmd');
        await until(() => disk.read(name) === source() && fileStatus() === 'Saved to file', 'the copy');
        equal([disk.read('guide.md') === GUIDE, $('doc-name').textContent, diagramName()], [true, name, null], 'the Markdown file, and the document');
      });
    });
  }
  // Two tabs that make a new file at the same moment, as far apart as the browser keeps them. Each step waits for
  // the other tab, if that gets there at all: the name is free for both, and what they made is empty for both.
  const meets = () => {
    const mine = String(Math.random());
    const met = async (what) => {
      localStorage.setItem(`met:${what}:${mine}`, '1');
      for (const end = Date.now() + 1200; Object.keys(localStorage).filter((key) => key.startsWith(`met:${what}:`)).length < 2 && Date.now() < end;) await wait(10);
    };
    const { getFileHandle } = DiskFolder.prototype, { getFile } = DiskFile.prototype;
    DiskFolder.prototype.getFileHandle = async function (name, options) {
      try { return await getFileHandle.call(this, name, options); } catch (err) { if (err.name === 'NotFoundError') await met(`free ${name}`); throw err; }
    };
    DiskFile.prototype.getFile = async function () {
      const file = await getFile.call(this);
      if (!file.size) await met(`empty ${this.path}`);
      return file;
    };
  };
  for (const [how, before, isNumbered] of [
    ['with locks', sharedDisk, true], ['when one writes at a time', withoutLocks({ takes: true, channel: false }), true],
    ['when they can only ask each other', withoutLocks({ asks: true }), false], ['when they can\u2019t reach each other', withoutLocks({ asks: true, channel: false }), false],
    ['with nothing but locks', locksOnly, false], ['in two editors that don\u2019t know of each other', ownScopes, false]
  ]) {
    const opens = (tab, text, isNew) => go(tab, async () => { if (isNew) await ready(); else await opensShared(); await type(text); if (isNew) save(); else command('file.save'); });
    for (const [what, isNew] of [['a new diagram', true], ['a copy', false]]) {
      if (!isNew && isNumbered) continue;   // then Save writes to the file itself
      const chosen = isNew ? 'fresh' : 'orders-copy';
      // The name is typed as it is in both, whatever was offered.
      const picks = (tab) => on(tab, async () => { meets(); await until(() => isOpen('modal-copy'), 'the question'); $('copy-name').value = `${chosen}.mmd`; setTimeout(() => $('copy-folder').click(), 100); });
      const isKept = (tab) => on(tab, async (check) => {
        await check(`what ${tab} says is saved is in its file`, async () => {
          await until(() => fileStatus() === 'Saved to file', 'the save', 15000);
          const name = $('doc-name').textContent;
          localStorage.setItem(`name:${tab}`, name);
          equal([disk.read(name), name.startsWith(chosen)], [source(), true], 'the file, and its name');
        });
      });
      test(`Tabs: ${what} saved in both under one name, ${how}`, { saved: {}, before }, opens('A', IN_A, isNew), opens('B', IN_B, isNew), picks('A'), picks('B'), isKept('A'), isKept('B'),
        on('A', async (check) => {
          await check('there are two files, one for each', async () => {
            await wait(300);
            const names = ['A', 'B'].map((tab) => localStorage.getItem(`name:${tab}`));
            equal([names.map((name) => disk.read(name)), new Set(names).size], [[IN_A, IN_B], 2], `the texts in ${names.join(' and ')}, and how many files`);
            if (isNumbered) equal([...names].sort(), [`${chosen}-2.mmd`, `${chosen}.mmd`], 'the names');
            equal(fileStatus(), 'Saved to file', 'the status');
          });
        }));
    }
  }
  // Locks only hold among the tabs of one page, so they are no reason to write to a file without a question.
  test('Files: locks, but nothing that keeps another copy of the editor away', { saved: {}, before: locksOnly }, async (check) => {
    await opensShared();
    await isTold(check, ONE_TAB, 'can\u2019t keep out another copy of the editor');
    await check('Save suggests a copy, and writes nothing before that is answered', async () => {
      await type(IN_A);
      save();
      await until(() => isOpen('modal-copy'), 'the question');
      equal([$('copy-other').textContent, disk.writes, disk.read('shared.mmd'), MARKED.test($('copy-name').value)], [HERE, 0, SHARED, true], 'the other way, the writes, the file, and whether the name has a mark');
    });
    await check('the file itself, once that is chosen, and without asking again', async () => {
      $('copy-other').click();
      await sharedHas(IN_A);
      await type(IN_B);
      save();
      await sharedHas(IN_B);
      equal([isOpen('modal-copy'), disk.writes], [false, 2], 'another question, and the writes');
    });
    await check('what another copy of the editor writes right after is noticed', async () => {
      const { write } = disk;
      disk.write = async (name, text) => { await write(name, text); if (text === IN_A) await write(name, flow('Theirs')); };
      await type(IN_A);
      save();
      await until(conflict, 'the question');
      equal([fileStatus() === 'Saved to file', source(), disk.read('shared.mmd')], [false, IN_A, flow('Theirs')], 'whether it counts as saved, the text here, and the file');
      disk.write = write;
    });
  });
  // The browser can say that it lets one write at a time, and then not do it.
  test('Files: a stream that isn\u2019t exclusive after all', { saved: {}, before: () => { withoutLocks({ asks: true, channel: false })(); Object.defineProperty(FileSystemWritableFileStream.prototype, 'mode', { configurable: true, get: () => 'siloed' }); } }, async (check) => {
    await opensShared();
    await check('nothing is written before it asks', async () => {
      await type(IN_A);
      save();
      await until(() => isOpen('modal-copy'), 'the question');
      equal([$('copy-other').textContent, disk.writes, disk.read('shared.mmd'), turnsLabel()], [HERE, 0, SHARED, ONE_TAB], 'the other way, the writes, the file and the status bar');
      $('copy-other').click();
      await sharedHas(IN_A);
    });
  });
  const LETTERS = 'The letters at the end of the name keep the file apart from what another tab or another copy of the editor saves at the same moment.';
  const WHY = '. The letters at the end of its name keep it apart from what other tabs and other copies of the editor save';
  test('Files: a new one, in a stream that isn\u2019t exclusive after all', { saved: {}, before: () => { withoutLocks({ asks: true, channel: false })(); Object.defineProperty(FileSystemWritableFileStream.prototype, 'mode', { configurable: true, get: () => 'siloed' }); } }, async (check) => {
    await ready();
    await check('it goes to a name of its own, and says that the other one was made, too', async () => {
      await type(IN_A);
      save();
      equal([await putsCopy('fresh.mmd'), $('copy-body').textContent.includes(LETTERS)], ['diagram.mmd', false], 'the name offered, and what it says, as nothing is known yet');
      await until(() => fileStatus() === 'Saved to file', 'the save');
      const name = $('doc-name').textContent;
      isOffered(name, 'fresh.mmd');
      equal([allFiles().sort(), disk.read(name), disk.read('fresh.mmd'), disk.writes, turnsLabel()], [[name, 'fresh.mmd'].sort(), IN_A, '', 1, ONE_TAB], 'the files, the text, the other file, the writes and the status bar');
      ok(toasts().includes(`Saved ${name}${WHY}. \u201cfresh.mmd\u201d may still be there, empty`), `it says ${toasts()}`);
    });
  });

  // A name that two tabs could both make is never written to, and what was written counts once it was read again.
  test('Files: a new one, where nothing keeps tabs apart', { saved: {}, before: withoutLocks({ asks: true, channel: false }) }, async (check) => {
    const { write } = disk;
    const isAsked = async () => { await until(() => isOpen('modal-copy'), 'the question'); return $('copy-name').value; };
    const isSaved = async (text) => { await until(() => fileStatus() === 'Saved to file', 'the save'); const name = $('doc-name').textContent; equal(disk.read(name), text, 'the file'); return name; };
    await ready();
    let first;
    await check('the name that is offered has a mark, and a new name keeps it', async () => {
      await type(IN_A);
      save();
      const offered = await isAsked();
      isOffered(offered, 'diagram.mmd');
      equal([offered.slice($('copy-name').selectionStart, $('copy-name').selectionEnd), $('copy-body').textContent.endsWith(LETTERS), isOpen('copy-download')], ['diagram', true, true], 'what is selected, what it says, and the way to download it');
      clearToasts();
      $('copy-name').value = offered.replace('diagram', 'fresh');
      $('copy-folder').click();
      first = await isSaved(IN_A);
      equal([first, allFiles(), toasts()], [offered.replace('diagram', 'fresh'), [first], [`Saved ${first}`]], 'the name, the files and the message');
    });
    await check('Save as offers another mark, not a second one', async () => {
      command('file.saveAs');
      const offered = await isAsked();
      isOffered(offered, 'fresh.mmd');
      ok(offered !== first, 'it is the same mark');
      $('copy-cancel').click();
      await until(() => !isOpen('modal-copy'), 'the end of the question');
      $('draft-copy').click();
      isOffered(await isAsked(), 'fresh-copy.mmd');
      $('copy-cancel').click();
      await until(() => !isOpen('modal-copy'), 'the end of the question');
    });
    await check('taken out of the name, the mark is put back, and it says why', async () => {
      await type(IN_B);
      command('file.saveAs');
      await isAsked();
      clearToasts();
      $('copy-name').value = first;   // even the name of a file that is there
      $('copy-folder').click();
      await until(() => toasts().length, 'the message');
      const second = await isSaved(IN_B);
      isOffered(second, 'fresh.mmd');
      equal([second === first, disk.read(first), toasts()], [false, IN_A, [`Saved ${second}${WHY}`]], 'whether it is the first file, what that has, and the message');
    });
    for (const [what, fault, says] of [
      ['something else writes to it right after', async (name) => { await write(name, SHARED); }, 'it doesn\u2019t have your text'],
      ['it can\u2019t be read right after', async (name) => { const { pause } = disk; disk.pause = async (at, path) => { if (at === 'file' && path === name) throw new DOMException('It is held', 'NotReadableError'); }; window.readable = () => { disk.pause = pause; }; }, 'it can\u2019t be read to check it']
    ]) {
      await check(`${what}: it doesn\u2019t count as saved, and the draft stays`, async () => {
        const text = flow(what), before = $('doc-name').textContent;
        await type(text);
        command('file.saveAs');
        const offered = await isAsked();
        disk.write = async (name, ...rest) => { await write(name, ...rest); if (rest[0]) { disk.write = write; await fault(name); } };
        $('copy-folder').click();
        await until(() => isOpen('modal-copy') && isOpen('copy-note'), 'the reason');
        equal([$('copy-note').textContent, fileStatus(), $('doc-name').textContent, source()], [`\u201c${offered}\u201d was written in \u201cdiagrams\u201d, but ${says}. Choose a folder to try again under another name, or download it instead.`, 'Unsaved changes', before, text], 'the reason, the status, the name and the text');
        await until(() => saved().code === text && saved().lastSavedContent !== text, 'the draft');
        if (window.readable) window.readable();
        $('copy-folder').click();
        const name = await isSaved(text);
        equal([name === offered, unmarked(name)], [false, unmarked(offered)], 'whether it is the same file, and its name');
      });
    }
  });
  test('Files: a new one that another tab has just made', { saved: {}, before: withoutLocks({ takes: true, channel: false }) }, async (check) => {
    const { getFileHandle } = DiskFolder.prototype, { takes } = disk;
    await ready();
    await check('it takes the next name, and leaves the empty file to the one that writes to it', async () => {
      DiskFolder.prototype.getFileHandle = async function (name, options) { if (name === 'fresh.mmd' && !options) throw new DOMException('There is none', 'NotFoundError'); return getFileHandle.call(this, name, options); };
      const free = await takes('fresh.mmd');
      await type(IN_A);
      save();
      equal(await putsCopy('fresh.mmd'), 'diagram.mmd', 'the name offered');
      await until(() => fileStatus() === 'Saved to file', 'the save');
      free();
      equal([$('doc-name').textContent, disk.read('fresh-2.mmd'), disk.read('fresh.mmd')], ['fresh-2.mmd', IN_A, ''], 'the name, its text, and the file of the other tab');
    });
  });

  // A new file whose text can't be written stays where it is, empty as it may be. Something else can have written
  // to it by then, at any moment, and nothing can look at a file and delete it in one step.
  for (const [how, before, isNumbered] of [['with locks', sharedDisk, true], ['when one writes at a time', withoutLocks({ takes: true, channel: false }), true], ['when nothing keeps tabs apart', withoutLocks({ asks: true, channel: false }), false], ['with nothing but locks', locksOnly, false]]) {
    test(`Files: a new one that can\u2019t be written, ${how}`, { saved: {}, before }, async (check) => {
      const { write } = disk, { createWritable, getFile } = DiskFile.prototype, { removeEntry, getFileHandle } = DiskFolder.prototype;
      const NEXT = flow('NextRevision'), removed = [];
      DiskFolder.prototype.removeEntry = async function (name) { removed.push(name); await removeEntry.call(this, name); };
      // The disk is full as the stream is closed. `then` is what goes on right after that.
      const failsAtClose = (then = async () => {}) => { DiskFile.prototype.createWritable = async function (...rest) { const stream = await createWritable.apply(this, rest); return { ...stream, close: async () => { await stream.abort(); await then(this); throw FULL_DISK(); } }; }; };
      const works = () => Object.assign(DiskFile.prototype, { createWritable, getFile });
      const isAsked = async () => { await until(() => isOpen('modal-copy'), 'the question'); return $('copy-name').value; };
      const isLeft = async (name) => {
        await until(() => isOpen('modal-copy') && isOpen('copy-note'), 'the reason');
        equal([$('copy-note').textContent, isOpen('copy-download'), isOpen('copy-folder')], [`Your text couldn\u2019t be written to \u201c${name}\u201d in \u201cdiagrams\u201d. \u201c${name}\u201d may still be there, empty. Choose a folder to try again under another name, or download it instead.`, true, true], 'the reason, and the ways on');
      };
      // The text isn't saved, and its draft is kept.
      const isDraft = async (text) => { equal([source(), fileStatus() === 'Saved to file'], [text, false], 'the text, and whether it counts as saved'); await until(() => saved().code === text && saved().lastSavedContent !== text, 'the draft'); };
      const nameOf = (offered, name) => (isNumbered ? equal(offered, name, 'the name offered') : isOffered(offered, name.replace(/-\d+(?=\.)/, '')));
      await ready();
      let offered;
      await check('something else writes to it after it was seen empty: that stays', async () => {
        await type(IN_A);
        save();
        await isAsked();
        let isLate = false;
        failsAtClose(async () => { isLate = true; });
        DiskFile.prototype.getFile = async function () { const file = await getFile.call(this); if (isLate && !file.size) { isLate = false; await write(this.path, NEXT); } return file; };
        $('copy-name').value = isNumbered ? 'fresh.mmd' : $('copy-name').value.replace('diagram', 'fresh');
        offered = $('copy-name').value;
        $('copy-folder').click();
        await isLeft(offered);
        if (isLate) await write(offered, NEXT);   // nothing looked at it again
        await wait(300);
        equal([disk.read(offered), allFiles(), removed], [NEXT, [offered], []], 'the text of something else, the files, and what was deleted');
        await isDraft(IN_A);
      });
      await check('the next try goes to another name', async () => {
        works();
        const next = await isAsked();
        nameOf(next, 'fresh-2.mmd');
        $('copy-folder').click();
        await until(() => fileStatus() === 'Saved to file', 'the save');
        equal([$('doc-name').textContent, disk.read(next), disk.read(offered), removed], [next, IN_A, NEXT, []], 'the name, its text, the text of something else, and what was deleted');
      });
      await check('one that is really empty stays as well, and each try gets the next name', async () => {
        await type(IN_B);
        failsAtClose();
        command('file.saveAs');
        await isAsked();
        $('copy-name').value = isNumbered ? 'full.mmd' : $('copy-name').value.replace(/^.*(?=-\w{8}\.)/, 'full');
        const tried = [$('copy-name').value];
        $('copy-folder').click();
        for (const name of ['full-2.mmd', 'full-3.mmd']) {
          await isLeft(tried[tried.length - 1]);
          nameOf($('copy-name').value, name);
          tried.push($('copy-name').value);
          clearToasts();
          $('copy-note').textContent = '';
          $('copy-folder').click();
          await until(() => $('copy-note').textContent, 'the next reason');
        }
        await isLeft(tried[2]);
        equal([new Set(tried).size, tried.map((name) => disk.read(name)), removed], [3, ['', '', ''], []], 'the names, what the files have, and what was deleted');
        await isDraft(IN_B);
      });
      await check('Download is a way out', async () => {
        const file = await output(() => $('copy-download').click(), 'the download');
        equal([file.text, removed], [IN_B, []], 'the download, and what was deleted');
        works();
      });
      await check('a folder that may only be read: nothing is made, and it says so', async () => {
        const text = flow('Read-only'), files = allFiles().length;
        await type(text);
        DiskFolder.prototype.getFileHandle = async function (name, options) { if (options && options.create) throw new DOMException('Not allowed', 'NotAllowedError'); return getFileHandle.call(this, name, options); };
        command('file.saveAs');
        const name = await isAsked();
        $('copy-folder').click();
        await until(() => isOpen('modal-copy') && isOpen('copy-note'), 'the reason');
        equal([$('copy-note').textContent, $('copy-name').value, allFiles().length, removed], ['The file couldn\u2019t be written in \u201cdiagrams\u201d. Choose another folder, or download it instead.', name, files, []], 'the reason, the name, the files, and what was deleted');
        await isDraft(text);
        DiskFolder.prototype.getFileHandle = getFileHandle;
        $('copy-folder').click();
        await until(() => fileStatus() === 'Saved to file' && disk.read($('doc-name').textContent) === text, 'the save in another folder');
      });
    });
  }

  test('Files: something else writes in the middle of a save', { saved: {}, before: withoutLocks({ channel: false }) }, async (check) => {
    const { createWritable } = DiskFile.prototype;
    await opensShared();
    await check('after the file was read: nothing is written over it', async () => {
      DiskFile.prototype.createWritable = async function (...rest) { DiskFile.prototype.createWritable = createWritable; await disk.write(this.path, IN_B); return createWritable.apply(this, rest); };
      await type(IN_A);
      save();
      await isChanged('Changed in B');
      equal([disk.writes, disk.read('shared.mmd'), fileStatus()], [0, IN_B, 'Unsaved changes'], 'the writes, the file and the status');
      $('conflict-replace').click();
      await sharedHas(IN_A);
    });
    await check('right after it was written: it doesn\u2019t count as saved', async () => {
      const { write } = disk;
      disk.write = async (...rest) => { disk.write = write; await write(...rest); await write('shared.mmd', IN_B); };
      await type(IN_A + '\n  %% more');
      save();
      await isChanged('Changed in B');
      equal([disk.read('shared.mmd'), fileStatus(), source()], [IN_B, 'Unsaved changes', IN_A + '\n  %% more'], 'the file, the status and the text');
      $('conflict-cancel').click();
    });
    await check('and another document is open by then: the text becomes another draft', async () => {
      const mine = SHARED + '\n  %% mine', { write } = disk;
      await opensOther('apart.mmd', flow('Apart'));
      await opensShared();
      await type(mine);
      const slow = holdsWrite();
      save();
      await until(() => disk.held === 1, 'the write to be under way');
      await opensOther('apart.mmd', flow('Apart'));
      disk.write = async (...rest) => { disk.write = write; await write(...rest); await write('shared.mmd', IN_B); };
      clearToasts();
      slow.resolve();
      await until(() => toasts().length, 'the message');
      equal([toasts(), conflict(), source(), fileStatus(), disk.read('shared.mmd')], [['\u201cshared.mmd\u201d could not be saved. Its text is kept as another draft.'], null, flow('Apart'), 'Saved to file', IN_B], 'the message, the question, the open document, its status and the file');
      ok((await putAside()).includes(mine), 'the text is not kept');
    });
  });

  // A save checks the file while it holds it, and where nothing keeps others away, once more after it. What fails
  // or changes there can go on for ever, so each way ends in a question after a few tries.
  // `fault(when, file)` is asked at each read of shared.mmd: 'free', 'held' while a stream is open, or 'written'
  // after it was closed. What it returns is thrown. `counted` has the streams, and the reads that failed.
  const withFault = (fault) => {
    const { createWritable, getFile } = DiskFile.prototype;
    const counted = { streams: 0, failed: 0 };
    let when = 'free';
    disk.writes = 0;
    DiskFile.prototype.createWritable = async function (...rest) {
      const stream = await createWritable.apply(this, rest);
      if (this.name !== 'shared.mmd') return stream;
      counted.streams++;
      when = 'held';
      return { ...stream, close: async () => { await stream.close(); when = 'written'; }, abort: async () => { when = 'free'; await stream.abort(); } };
    };
    DiskFile.prototype.getFile = async function () {
      const err = this.name === 'shared.mmd' && await fault(when, this);
      if (err) { counted.failed++; throw err; }
      return getFile.call(this);
    };
    return { counted, end: () => Object.assign(DiskFile.prototype, { createWritable, getFile }) };
  };
  const held = () => new DOMException('It is held', 'NotReadableError');
  const CANT_READ = '\u201cshared.mmd\u201d can\u2019t be read', CANT_CHECK = '\u201cshared.mmd\u201d can\u2019t be checked', RESTLESS = '\u201cshared.mmd\u201d keeps changing';
  const BEFORE = 'It could be read at first, but not again right before writing. The browser reports an error. So the editor can\u2019t tell whether something else has changed it meanwhile, and wrote nothing. Your text is still in the editor. Try again, or save a copy.';

  for (const [how, options] of [['the browser lets one write at a time', { takes: true, channel: false }], ['nothing keeps others away', { channel: false }]]) {
    test(`Files: one that can\u2019t be read again right before writing, and ${how}`, { saved: {}, before: withoutLocks(options) }, async (check) => {
      await opensShared();
      let n = 0;
      const next = async (fault) => { const now = withFault(fault); await type(`${IN_A}\n  %% ${++n}`); save(); return now; };
      const asks = async (title) => { await until(conflict, 'the question'); equal([conflict(), fileStatus(), source()], [title, 'Unsaved changes', `${IN_A}\n  %% ${n}`], 'the question, the status and the text'); };
      await check('it asks after one stream, and writes nothing', async () => {
        const { counted, end } = await next((when) => when === 'held' && held());
        await asks(CANT_READ);
        equal([$('conflict-body').textContent, answers()], [BEFORE, ['Cancel', 'Save a copy', 'Retry']], 'what it says, and the answers');
        equal([counted, disk.writes, disk.read('shared.mmd')], [{ streams: 1, failed: 3 }, 0, SHARED], 'the streams and reads, the writes and the file');
        await wait(700);
        equal(counted, { streams: 1, failed: 3 }, 'the streams and reads while it asks');
        for (const streams of [2, 3]) { $('conflict-retry').click(); await until(() => !conflict(), 'the new try'); await asks(CANT_READ); equal(counted.streams, streams, 'one stream for each Retry'); }
        end();
        $('conflict-retry').click();
        await sharedHas(source());
        equal([conflict(), disk.writes], [null, 1], 'the question and the writes, once it can be read');
      });
      await check('Cancel ends it, and the next Save is a new one', async () => {
        const { end } = await next((when) => when === 'held' && held());
        await asks(CANT_READ);
        $('conflict-cancel').click();
        await wait(100);
        equal([conflict(), disk.writes, fileStatus()], [null, 0, 'Unsaved changes'], 'the question, the writes and the status');
        end();
        save();
        await sharedHas(source());
      });
      await check('Save a copy leaves the file alone', async () => {
        const before = disk.read('shared.mmd'), { end } = await next((when) => when === 'held' && held());
        await asks(CANT_READ);
        $('conflict-copy').click();
        await putsCopy('apart-copy.mmd');
        await until(() => disk.read(landed('apart-copy.mmd')) === source(), 'the copy');
        end();
        equal([disk.read('shared.mmd'), $('doc-name').textContent, fileStatus()], [before, 'shared.mmd', 'Unsaved changes'], 'the file, the name and the status');
        disk.remove(landed('apart-copy.mmd'));
      });
      await check('what is over in a moment needs no question', async () => {
        for (const err of [held, () => new DOMException('It is replaced', 'NotFoundError')]) {
          let left = 2;
          const { counted, end } = await next((when) => when === 'held' && left-- > 0 && err());
          await sharedHas(source());
          end();
          equal([conflict(), counted, disk.writes], [null, { streams: 1, failed: 2 }, 1], 'the question, the streams and reads, and the writes');
        }
      });
      await check('a change is a change, also when it can be read only later', async () => {
        let left = 1;
        const { end } = await next(async (when) => { if (when === 'held' && left-- > 0) { await disk.write('shared.mmd', IN_B); return held(); } });
        await isChanged('Changed in B');
        end();
        equal([disk.writes, answers()], [0, ['Cancel', 'Review changes', 'Save a copy', 'Reload', 'Replace']], 'the writes and the answers');
        $('conflict-replace').click();
        await sharedHas(source());
      });
      await check('no permission any more: it asks at once, and Retry asks the browser', async () => {
        const { counted, end } = await next((when) => when === 'held' && new DOMException('Not allowed', 'NotAllowedError'));
        await asks(CANT_READ);
        ok($('conflict-body').textContent.includes('right before writing. The browser doesn\u2019t allow it now. So'), `it says ${$('conflict-body').textContent}`);
        equal(counted, { streams: 1, failed: 1 }, 'the streams and reads');
        end();
        const { asked } = disk;
        $('conflict-retry').click();
        await sharedHas(source());
        equal(disk.asked - asked, 1, 'the questions of the browser');
      });
      await check('one that changes all the time: it asks after four streams', async () => {
        const flips = async (when, { path }) => { if (when === 'held') { const text = disk.read(path); await disk.write(path, text.includes('\r') ? text.replace(/\r/g, '') : text.replace(/\n/g, '\r\n')); } };
        const { counted, end } = await next(flips);
        await asks(RESTLESS);
        equal([counted.streams, disk.writes, answers()], [4, 0, ['Cancel', 'Review changes', 'Save a copy', 'Retry']], 'the streams, the writes and the answers');
        ok($('conflict-body').textContent.startsWith('Something else changed the file each time the editor was about to write, so nothing was written.'), `it says ${$('conflict-body').textContent}`);
        $('conflict-retry').click();
        await until(() => !conflict(), 'the new try');
        await asks(RESTLESS);
        equal(counted.streams, 8, 'the streams after Retry');
        end();
        $('conflict-retry').click();
        await sharedHas(source());
      });
      await check('another document is open by then: the text becomes another draft', async () => {
        const before = disk.read('shared.mmd'), { counted, end } = await next((when) => when === 'held' && held());
        const mine = source();
        await until(() => counted.failed, 'the first read that fails');
        await opensOther('apart.mmd', flow('Apart'));
        clearToasts();
        await until(() => toasts().length, 'the message');
        end();
        equal([toasts(), conflict(), source(), fileStatus(), disk.read('shared.mmd')], [['\u201cshared.mmd\u201d could not be saved. Its text is kept as another draft.'], null, flow('Apart'), 'Saved to file', before], 'the message, the question, the open document, its status and the file');
        ok((await putAside()).includes(mine), 'the text is not kept');
      });
      await check('it is gone for good: it says so', async () => {
        await opensShared();
        const { end } = await next((when, { path }) => { if (when === 'held') disk.remove(path); });
        await until(linkNotice, 'the notice');
        end();
        equal([linkNotice(), conflict(), disk.writes, source()], ['\u201cshared.mmd\u201d was not saved', null, 0, `${IN_A}\n  %% ${n}`], 'the notice, the question, the writes and the text');
      });
    });
  }

  test('Files: one that can\u2019t be read right after it was written', { saved: {}, before: withoutLocks({ channel: false }) }, async (check) => {
    await opensShared();
    let n = 0;
    const next = async (fault) => { const now = withFault(fault); await type(`${IN_A}\n  %% ${++n}`); save(); return now; };
    await check('it was written once, and doesn\u2019t count as saved', async () => {
      const { counted, end } = await next((when) => when === 'written' && held());
      await until(conflict, 'the question');
      equal([conflict(), answers(), fileStatus()], [CANT_CHECK, ['Cancel', 'Save a copy', 'Retry'], 'Unsaved changes'], 'the question, the answers and the status');
      ok($('conflict-body').textContent.startsWith('Your text was written, but the file can\u2019t be read now. The browser reports an error.'), `it says ${$('conflict-body').textContent}`);
      equal([counted, disk.writes, disk.read('shared.mmd')], [{ streams: 1, failed: 3 }, 1, source()], 'the streams and reads, the writes and the file');
      $('conflict-retry').click();
      await until(() => !conflict(), 'the new try');
      await until(conflict, 'the question while it can\u2019t be read');
      equal([conflict(), $('conflict-body').textContent.startsWith('Your text was written, but'), disk.writes], [CANT_CHECK, true, 1], 'the question, what it says, and the writes');
      end();
      $('conflict-retry').click();
      await sharedHas(source());
      equal(disk.writes, 1, 'the writes, as Retry finds the text there');
    });
    await check('Retry asks when something else has written to it', async () => {
      const { end } = await next((when) => when === 'written' && held());
      await until(conflict, 'the question');
      await disk.write('shared.mmd', IN_B);
      end();
      $('conflict-retry').click();
      await isChanged('Changed in B');
      equal(disk.writes, 1, 'the writes');
      $('conflict-replace').click();
      await sharedHas(source());
    });
    await check('a folder that writes line ends in its own way: once is enough', async () => {
      const { counted, end } = await next(async (when, { path }) => { if (when === 'written') await disk.write(path, disk.read(path).replace(/\r?\n/g, '\r\n')); });
      await until(() => fileStatus() === 'Saved to file', 'the save');
      end();
      equal([conflict(), counted, disk.writes, disk.read('shared.mmd')], [null, { streams: 1, failed: 0 }, 1, source().replace(/\n/g, '\r\n')], 'the question, the streams and reads, the writes and the file');
    });
    await check('a folder that puts the old text back each time: it asks after four writes', async () => {
      const old = disk.read('shared.mmd');
      const { counted, end } = await next(async (when, { path }) => { if (when === 'written') await disk.write(path, old); });
      await until(conflict, 'the question');
      equal([conflict(), counted.streams, disk.writes, fileStatus(), answers()], [RESTLESS, 4, 4, 'Unsaved changes', ['Cancel', 'Review changes', 'Save a copy', 'Retry']], 'the question, the streams, the writes, the status and the answers');
      ok($('conflict-body').textContent.startsWith('Your text was written, but the file was different right after, also when that was tried again.'), `it says ${$('conflict-body').textContent}`);
      end();
      $('conflict-retry').click();
      await sharedHas(source());
    });
  });

  test('Files: a diagram in a Markdown file that changes, or can\u2019t be read, while it is saved', { saved: {}, before: withoutLocks({ takes: true, channel: false }) }, async (check) => {
    await opensDiagram(1);
    const { getFile, createWritable } = DiskFile.prototype;
    const during = (work) => {
      let streams = 0, isHeld = false;
      DiskFile.prototype.createWritable = async function (...rest) { const stream = await createWritable.apply(this, rest); streams++; isHeld = true; return { ...stream, abort: async () => { isHeld = false; await stream.abort(); } }; };
      DiskFile.prototype.getFile = async function () { const other = isHeld ? await work(this) : null; return other || getFile.call(this); };
      return { streams: () => streams, end: () => Object.assign(DiskFile.prototype, { getFile, createWritable }) };
    };
    await check('the text around it changes each time: it asks after four streams, and keeps those changes', async () => {
      disk.writes = 0;
      const now = during(async ({ path }) => { await disk.write(path, `${disk.read(path)}One more line.\n`); });
      await type(`${source()}\n  %% mine`);
      save();
      await until(conflict, 'the question');
      now.end();
      equal([conflict(), now.streams(), disk.writes], ['\u201cguide.md\u201d keeps changing', 4, 0], 'the question, the streams and the writes');
      $('conflict-retry').click();
      await until(() => fileStatus() === 'Saved to file', 'the save');
      const all = disk.read('guide.md');
      equal([all.split('One more line.').length - 1, all.includes('%% mine')], [4, true], 'the lines that were added, and the diagram');
    });
    await check('it isn\u2019t UTF-8 any more: that is a change, and it says so', async () => {
      disk.writes = 0;
      const bytes = new Uint8Array([0x23, 0x20, 0xff, 0xfe, 0xe9]);
      const now = during(() => { DiskFile.prototype.getFile = async function () { return new File([bytes], this.name); }; return new File([bytes], 'guide.md'); });
      await type(`${source()}\n  %% more`);
      save();
      await until(conflict, 'the question');
      equal([conflict(), now.streams(), disk.writes], ['\u201cguide.md\u201d can\u2019t be read', 1, 0], 'the question, the streams and the writes');
      ok($('conflict-body').textContent.startsWith('It isn\u2019t text in UTF-8 any more.'), `it says ${$('conflict-body').textContent}`);
      now.end();
      $('conflict-cancel').click();
    });
  });

  // Such as the online version and a downloaded one: they share no locks and no messages, only the browser.
  test('Files: another copy of the editor is writing to the file', { saved: {}, before: () => { sharedDisk(); disk.takes = onlyOne(navigator.locks.request.bind(navigator.locks)); } }, async (check) => {
    await opensShared();
    await isTold(check, null, 'Tabs take turns writing to it');
    let end = await disk.takes('shared.mmd');
    await type(IN_B);
    save();
    await check('nothing is written, and it asks', () => isBusy());
    await check('Retry asks about what the other one wrote', async () => {
      await disk.write('shared.mmd', IN_A);
      end();
      $('conflict-retry').click();
      await isChanged('Changed in A');
      equal([disk.writes, disk.read('shared.mmd')], [0, IN_A], 'the writes and the file');
      $('conflict-replace').click();
      await sharedHas(IN_B);
    });
    await check('a short write is waited for, without a question', async () => {
      end = await disk.takes('shared.mmd');
      setTimeout(end, 700);
      await type(IN_B + '\n  %% more');
      save();
      await sharedHas(IN_B + '\n  %% more');
      equal(conflict(), null, 'the question');
    });
  });

  test('Files: a write that ends early leaves the file free', { saved: {}, before: withoutLocks({ takes: true }) }, async (check) => {
    await opensShared();
    await check('after a failure, the next save goes through', async () => {
      const slow = holdsWrite();
      await type(IN_A);
      save();
      await until(() => disk.held === 1, 'the write to be under way');
      slow.reject(FULL_DISK());
      await until(() => isOpen('modal-copy'), 'the question about a new file');
      $('copy-cancel').click();
      save();
      await sharedHas(IN_A);
    });
    await check('a file that may only be read is no other tab', async () => {
      disk.takes = async () => { throw new DOMException('Cannot write to a read-only file.', 'NoModificationAllowedError'); };
      await type(IN_B);
      save();
      await until(() => isOpen('modal-copy'), 'the question about a new file', 1500);
      equal([conflict(), fileStatus(), disk.read('shared.mmd')], [null, 'Unsaved changes', IN_A], 'the question about another tab, the status and the file');
    });
  });

  // The save dialog of a browser empties the file that is picked in it. A copy never goes through it: only new
  // files are made for one, whatever is there, and whatever happens to the file it is a copy of.
  for (const [how, options] of [['the browser lets one write at a time', { takes: true, channel: false }], ['tabs ask each other', {}]]) {
    const isNumbered = !!options.takes;   // or else each new file gets a mark
    test(`Files: a copy never touches a file that is there, and ${how}`, { saved: {}, before: withoutLocks(options) }, async (check) => {
      const { write } = disk, { getFileHandle } = DiskFolder.prototype, { createWritable } = DiskFile.prototype;
      const picked = [], wrote = [];
      window.showSaveFilePicker = async () => { picked.push('the save dialog'); return await pickedFile('shared.mmd'); };
      disk.write = async (name, text) => { wrote.push(name); await write(name, text); };
      const copies = (name = '') => { wrote.length = 0; $('draft-copy').click(); return putsCopy(name); };
      const has = (name, text) => until(() => disk.read(isNumbered ? name : landed(name)) === text, `the copy in ${name}`);
      const offers = (offered, name) => (isNumbered ? equal(offered, name, 'the name offered') : isOffered(offered, name));
      // The original has this text still, and nothing was written to it from here.
      const isUntouched = (text) => equal([disk.read('shared.mmd'), wrote.includes('shared.mmd'), picked], [text, false, []], 'the original, whether it was written, and the save dialogs');
      const isNoted = async (note) => { await until(() => isOpen('modal-copy') && isOpen('copy-note'), 'the reason'); equal($('copy-note').textContent, note, 'the reason'); };
      await opensShared();
      await type(IN_A);

      await check('a folder where no new file is empty: it makes three, and asks for another folder', async () => {
        let made = 0;
        DiskFolder.prototype.getFileHandle = async function (name, options) { const file = await getFileHandle.call(this, name, options); if (options) { made++; await write(file.path, 'Header'); } return file; };
        await copies('odd.mmd');
        await isNoted('The file couldn\u2019t be written in \u201cdiagrams\u201d. Choose another folder, or download it instead.');
        DiskFolder.prototype.getFileHandle = getFileHandle;
        const odd = allFiles().filter((name) => name.startsWith('odd')).sort();
        equal([made, isNumbered ? odd : odd.map(unmarked), odd.map(disk.read)], [3, isNumbered ? ['odd-2.mmd', 'odd-3.mmd', 'odd.mmd'] : ['odd.mmd', 'odd.mmd', 'odd.mmd'], ['Header', 'Header', 'Header']], 'how many it made, the files and what they have');
        odd.forEach(disk.remove);
        $('copy-cancel').click();
        await until(() => !isOpen('modal-copy'), 'the end of the question');
        isUntouched(SHARED);
      });
      await check('the original can\u2019t be read: the copy is made, and it stays as it was', async () => {
        const { pause } = disk;
        disk.pause = async (at, name) => { if (at === 'file' && name === 'shared.mmd') throw new DOMException('It is held', 'NotReadableError'); };
        offers(await copies(), 'shared-copy.mmd');
        await has('shared-copy.mmd', IN_A);
        disk.pause = pause;
        isUntouched(SHARED);
        disk.remove(landed('shared-copy.mmd'));
      });
      await check('the original changes while the folder is being chosen: the newer text stays', async () => {
        window.showDirectoryPicker = async () => { await write('shared.mmd', IN_B); return new DiskFolder(); };
        await copies();
        await has('shared-copy.mmd', IN_A);
        isUntouched(IN_B);
        window.showDirectoryPicker = async () => new DiskFolder();
      });
      await check('a name that is taken gets a number, also the name of the original', async () => {
        clearToasts();
        const second = isNumbered ? (await copies(), 'shared-copy-2.mmd') : await copies();
        await until(() => disk.read(second) === IN_A, 'the second copy');
        // The message about the copy before this one can still be on its way.
        await until(() => toasts().includes(`Saved a copy as ${second} in \u201cdiagrams\u201d`), 'the message');
        equal(allFiles().filter((name) => name.startsWith('shared-copy')).length, 2, 'the copies');
        await copies('shared.mmd');
        await has(isNumbered ? 'shared-2.mmd' : 'shared.mmd', IN_A);
        await until(() => toasts().includes(isNumbered ? 'Saved a copy as shared-2.mmd in \u201cdiagrams\u201d' : `Saved a copy as ${landed('shared.mmd')} in \u201cdiagrams\u201d${WHY}`), 'the message about the copy with the name of the original');
        isUntouched(IN_B);
      });
      await check('a file that something else makes at that moment stays as well', async () => {
        DiskFolder.prototype.getFileHandle = async function (name, options) { const file = await getFileHandle.call(this, name, options); if (options) { DiskFolder.prototype.getFileHandle = getFileHandle; await write(name, IN_B); } return file; };
        await copies('late.mmd');
        const late = () => allFiles().filter((name) => name.startsWith('late'));
        await until(() => late().map(disk.read).includes(IN_A), 'the copy');
        equal([late().map(disk.read).sort(), isNumbered ? late().sort() : late().map(unmarked)], [[IN_A, IN_B].sort(), isNumbered ? ['late-2.mmd', 'late.mmd'] : ['late.mmd', 'late.mmd']], 'the texts, also of something else, and the names');
      });
      // Nothing is deleted: something else may have written to it by then.
      await check('a write that fails leaves the empty file, says so, and can be a download', async () => {
        DiskFile.prototype.createWritable = async function () { throw new DOMException('The disk is full', 'QuotaExceededError'); };
        await copies('full');
        await until(() => isOpen('modal-copy') && isOpen('copy-note'), 'the reason');
        const full = landed('full.mmd');
        await isNoted(`Your text couldn\u2019t be written to \u201c${full}\u201d in \u201cdiagrams\u201d. \u201c${full}\u201d may still be there, empty. Choose a folder to try again under another name, or download it instead.`);
        equal([allFiles().filter((name) => name.startsWith('full')), disk.read(full)], [[full], ''], 'the files, and what is in it');
        offers($('copy-name').value, isNumbered ? 'full-2.mmd' : 'full.mmd');
        ok($('copy-name').value !== full, 'it offers the same name');
        const file = await output(() => $('copy-download').click(), 'the download');
        equal([unmarked(file.name), file.text], [isNumbered ? 'full-2.mmd' : 'full.mmd', IN_A], 'the download');
        DiskFile.prototype.createWritable = createWritable;
        isUntouched(IN_B);
      });
      await check('a name that can\u2019t be is asked for again', async () => {
        await copies('con.mmd');
        await isNoted('A file can\u2019t have the name \u201ccon.mmd\u201d.');
        $('copy-name').value = 'a/b: c';
        press('Enter', $('copy-name'));
        await has('ab c.mmd', IN_A);
        for (const nothing of ['  ', '..', '.mmd']) {
          while (allFiles().some((name) => name.startsWith('shared-copy.') || markedAs('shared-copy.mmd').includes(name))) disk.remove(landed('shared-copy.mmd'));
          await copies(nothing);
          await has('shared-copy.mmd', IN_A);
        }
      });
      await check('no folder opens: the next try doesn\u2019t ask for the folder of the file', async () => {
        const asked = [];
        window.showDirectoryPicker = async ({ mode, startIn }) => { asked.push([mode, startIn ? startIn.name : null]); if (startIn) throw new TypeError('It is gone'); return new DiskFolder(); };
        await copies('again.mmd');
        await isNoted('The browser didn\u2019t open a folder. Try again, or download the file instead.');
        $('copy-folder').click();
        await has('again.mmd', IN_A);
        equal(asked, [['readwrite', 'shared.mmd'], ['readwrite', null]], 'what the browser was asked for');
      });
      await check('Cancel makes no file, and the document goes on as it was', async () => {
        const before = Object.keys(localStorage).filter((key) => key.startsWith('disk:')).length;
        $('draft-copy').click();
        await until(() => isOpen('modal-copy'), 'the question');
        equal([document.activeElement.id, $('copy-name').value.slice($('copy-name').selectionStart, $('copy-name').selectionEnd), $('copy-body').textContent],
          ['copy-name', 'shared-copy', `It goes to a folder you choose, or to your downloads. \u201cshared.mmd\u201d is not touched, and no other file is replaced.${isNumbered ? '' : ` ${LETTERS}`}`], 'the focus, what is selected, and the text');
        $('copy-cancel').click();
        await wait(50);
        equal([isOpen('modal-copy'), Object.keys(localStorage).filter((key) => key.startsWith('disk:')).length, $('doc-name').textContent, source()], [false, before, 'shared.mmd', IN_A], 'the question, the files and the document');
      });
    });
  }

  test('Files: a page without locks', { saved: {}, before: withoutLocks() }, async (check) => {
    await ready();
    await check('nothing is said about it before there is a file', async () => { await wait(300); equal(turnsLabel(), null, 'the label'); });
    await opensShared();
    await check('saves as before', async () => { await type(IN_A); save(); await sharedHas(IN_A); equal([disk.writes, turnsLabel()], [1, ONE_TAB], 'the writes and the label'); });
    await check('and still asks about changes', async () => {
      await disk.write('shared.mmd', IN_B);
      await type(IN_A + '\n  %% more');
      save();
      await until(conflict, 'the question');
      equal([disk.writes, disk.read('shared.mmd')], [1, IN_B], 'the writes and the file');
    });
  });

  // Drafts of version 2.4: one under "last", and a list of those put aside.
  test('Draft: kept by version 2.4', { saved: {} }, async () => {
    await ready();
    await type(FIRST);
    await isDrafted();
    const plain = (code, savedAt) => { const { id, from, root, ...draft } = saved(); return JSON.stringify({ ...draft, code, lastSavedContent: code, savedAt }); };
    const now = Date.now();
    const { put } = IDBObjectStore.prototype;
    const request = indexedDB.open('mermaidac-draft', 1);
    await new Promise((resolve) => {
      request.onsuccess = () => {
        const transaction = request.result.transaction('draft', 'readwrite');
        const store = transaction.objectStore('draft');
        store.clear();
        put.call(store, { at: now, text: plain(LATEST, now) }, 'last');
        put.call(store, [{ at: now - 9000, text: plain(IN_A, now - 9000) }], 'aside');
        transaction.oncomplete = resolve;
      };
    });
    request.result.close();
    localStorage.setItem(STORAGE_KEY, plain(OTHER, now - 5000));
    history.replaceState(null, '');
    neverCloses();
  }, async (check) => {
    await ready();
    await check('the latest is open, and the other one offered', async () => { equal(source(), LATEST, 'the text'); await until(() => asideTitle() === ANOTHER, 'the notice'); await untilAside([IN_A]); });
    await check('edits replace it', async () => { await type(LATEST + '\n  %% on'); await standing(LATEST + '\n  %% on', IN_A); });
    await check('they change places', async () => { $('aside-open').click(); await standing(IN_A, LATEST + '\n  %% on'); });
  }, async (check) => {
    await ready();
    await check('also after a restart', () => standing(IN_A, LATEST + '\n  %% on'));
  });

  /* ============================================================
     RUNNING
     ============================================================ */
  const query = new URLSearchParams(location.search);
  const current = query.has('test') ? tests[Number(query.get('test'))] : null;
  // Nothing here may touch the page's storage: this runs so early that the browser can hand out
  // storage that is empty and isn't kept. The runner puts each test's draft in place beforehand.
  const step = Number(location.hash.replace('#step-', ''));
  const broken = [];   // errors nothing caught
  if (current) {
    window.addEventListener('error', (e) => broken.push(`error: ${e.message}`));
    window.addEventListener('unhandledrejection', (e) => broken.push(`unhandled rejection: ${(e.reason && e.reason.message) || e.reason}`));
    catchOutput();

    if (current.options.before) current.options.before();
  }

  window.mermaidacTests = {
    step,
    async prepare(index) {
      const { saved: start, before } = tests[index].options;
      await new Promise((resolve) => { indexedDB.deleteDatabase('mermaidac-draft').onsuccess = resolve; });
      await new Promise((resolve) => { indexedDB.deleteDatabase('mermaidac-decisions').onsuccess = resolve; });
      await new Promise((resolve) => { indexedDB.deleteDatabase('mermaidac-checkpoints').onsuccess = resolve; });
      await new Promise((resolve) => { indexedDB.deleteDatabase('mermaidac-project').onsuccess = resolve; });
      await new Promise((resolve) => { indexedDB.deleteDatabase('test-disk').onsuccess = resolve; });   // the files of `sharedDisk`
      localStorage.clear();
      sessionStorage.clear();
      if (typeof start === 'string') localStorage.setItem(STORAGE_KEY, start);
      else if (start || !before) localStorage.setItem(STORAGE_KEY, JSON.stringify({ showStart: false, ...start }));
      return 'true';
    },
    list: () => JSON.stringify(tests.map((t, index) => ({ index, name: t.name, steps: t.steps.length, plan: t.steps.map((s) => ({ tab: s.tab || 'A', stay: !!s.stay, close: s.close || '' })), network: t.options.network || '' }))),
    async run(n = step) {
      const results = [];
      const attempt = async (name, fn) => {
        try { const note = await fn(); results.push(typeof note === 'string' ? { name, note } : { name }); } catch (err) { results.push({ name, error: (err && err.message) || String(err) }); }
      };
      if (document.readyState !== 'complete') await new Promise((resolve) => window.addEventListener('load', resolve, { once: true }));
      try { await current.steps[n](attempt); } catch (err) { results.push({ name: `step ${n + 1}`, error: (err && err.message) || String(err) }); }
      await attempt('no errors in the page', () => equal(broken.filter((one) => !(current.options.breaks && current.options.breaks.test(one))), [], 'the list of errors'));
      if (!current.options.network) await attempt('no network requests', () =>
        equal(performance.getEntriesByType('resource').map((e) => e.name).filter((n) => !/^(?:blob|data):/.test(n)), [], 'the list of requests'));
      // The page saves its draft as it closes, which can be after the next test has started.
      if (n === current.steps.length - 1) {
        Storage.prototype.setItem = () => {};
        IDBObjectStore.prototype.put = function () { return this.get('nothing'); };
      }
      return JSON.stringify(results);
    }
  };
})();
