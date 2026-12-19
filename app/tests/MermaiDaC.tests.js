/* Copyright (C) 2026 Konstantinos Mavridis - SPDX-License-Identifier: AGPL-3.0-only

   Regression tests for the built page, run by app/test-MermaiDaC.bat.

   The runner puts this script into the page ahead of the editor's own, once per step. The tests
   use the editor as a person does: they type, click and read what the page shows. Only what
   leaves the page is replaced: downloads, the clipboard and the file pickers.

   test(name, options, step, step, ...)   Each test starts in a fresh page with nothing saved.
                                          The page is reloaded between steps.
     options.saved    the draft and settings found in the browser (an object, or raw text)
     options.before   runs ahead of the editor, to change what it finds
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
  const panel = () => ($('problem').hidden ? null : `${$('problem-title').textContent}: ${$('problem-body').textContent}`);
  const toasts = () => [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent);
  const clearToasts = () => document.querySelectorAll('#toasts .toast').forEach((t) => t.remove());
  const isOpen = (id) => !$(id).hidden;
  const command = (id) => document.querySelector(`[data-cmd="${id}"]`).click();
  const choose = (group, value) => document.querySelector(`#${group} [data-value="${value}"]`).click();
  const chosen = (group) => document.querySelector(`#${group} [aria-checked="true"]`).dataset.value;
  const saved = () => JSON.parse(localStorage.getItem(STORAGE_KEY));

  const ready = () => until(isSettled, 'the first render');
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
    'layout-tidy': ['Mindmap', 'Interviews'],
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
    'railroad': ['Railroad', 'digit']
  };
  const cards = () => [...document.querySelectorAll('#tpl-grid .tpl')];
  async function openTemplate(id) {
    $('btn-templates').click();
    document.querySelector('#tpl-tabs [data-tab="templates"]').click();
    document.querySelector(`#tpl-grid [data-tpl="${id}"]`).click();
    await rendered(() => $('tpl-new').click());
  }

  for (const mode of ['dark', 'light']) {
    test(`Templates: all 40, ${mode} mode`, { saved: { uiTheme: mode } }, async (check) => {
      await ready();
      await rendered(() => setTheme(mode === 'dark' ? 'dark' : 'default'));   // the one that previews have
      const previews = new Map();
      await check('the gallery has the templates in this list, with previews', async () => {
        $('btn-templates').click();
        equal(cards().map((c) => c.dataset.tpl).sort(), Object.keys(TEMPLATES).sort(), 'the gallery');
        equal(cards().length, 40, 'the number of templates');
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
    await check('the filter works within a family', () => {
      pills.find((p) => p.dataset.family === 'Charts').click();
      const filter = (text) => { $('tpl-search').value = text; $('tpl-search').dispatchEvent(new Event('input', { bubbles: true })); };
      filter('sankey');
      equal(cards().map((c) => c.dataset.tpl), ['sankey'], 'the match');
      filter('json');
      ok($('tpl-grid').textContent.includes('No templates in Charts match'), 'nothing says that no template matches');
    });
    await check('it opens on All again', () => {
      $('tpl-close').click();
      $('btn-templates').click();
      equal(cards().length, 40, 'the number of templates shown');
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
      templates: ['Diagram types', 40], enterprise: ['Enterprise views', 3], styles: ['Architecture styles', 10], domain: ['Domain-Driven Design DDD', 17], services: ['Microservices', 15],
      integration: ['Enterprise Integration Patterns EIP', 52], application: ['Enterprise application patterns PoEAA', 17], design: ['Design Patterns GoF', 23],
      cloud: ['Cloud availability', 3], data: ['Data architecture', 4], security: ['Security', 3]
    };
    await check('the catalogues, each with what it is about', () => {
      equal([...$('tpl-tabs').children].map((b) => [b.dataset.tab, b.querySelector('b').textContent, Number(b.lastElementChild.textContent)]),
        Object.entries(CATALOGUES).map(([id, [name, n]]) => [id, name, n]), 'the catalogues');
      const texts = new Set();
      for (const id of Object.keys(CATALOGUES)) {
        tab(id).click();
        equal(cards().length, CATALOGUES[id][1], `the cards in ${id}`);
        equal([...$('tpl-pills').children].length > 2, isOpen('tpl-pills'), `the pills for ${id} being there`);
        ok(id === 'templates' || $('tpl-source').textContent, `${id} does not say where it is from`);
        texts.add($('tpl-about').textContent);
      }
      equal(texts.size, 11, 'the number of introductions');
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
      equal(Object.keys(now).length, 187, 'the number of previews');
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
      $('tpl-close').click();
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

  test('Labels: HTML, icons and maths', {}, async (check) => {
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
      window.showSaveFilePicker = undefined;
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
  async function fillStorage() {
    await ready();
    await type(SMALL);
    await until(() => $('st-save').textContent === 'Draft saved locally', 'the draft to be saved');
    for (let size = 1 << 20; size >= 1;) {
      try { localStorage.setItem(`fill${size}-${Math.random()}`, 'x'.repeat(size)); } catch (_) { size >>= 1; }
    }
  }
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
      ok(isOpen('draft-notice'), 'the warning went away');
    });
    const written = [];
    let write = async (t) => { written.push(t); };
    const picker = async () => ({ name: 'copy.mmd', createWritable: async () => ({ write: (t) => write(t), close: async () => {} }) });
    await check('a copy that is cancelled leaves the warning', async () => {
      let asked = 0;
      window.showSaveFilePicker = async () => { asked++; throw new DOMException('Cancelled', 'AbortError'); };
      outbox.length = 0;
      $('draft-copy').click();
      await wait(100);
      equal([asked, outbox.length, isOpen('draft-notice'), $('draft-notice-title').textContent, asksToStay()], [1, 0, true, 'Draft could not be saved', true], 'the warning');
    });
    await check('a copy that is written ends it', async () => {
      window.showSaveFilePicker = picker;
      $('draft-copy').click();
      await until(() => !isOpen('draft-notice'), 'the warning to go');
      equal([written, asksToStay(), $('doc-name').textContent, $('st-doc').textContent], [[longer], false, 'diagram.mmd', 'Unsaved changes'], 'the document');
      await type(longer + '\n  C1 --> D1');
      await until(() => isOpen('draft-notice'), 'the warning after another edit');
    });
    await check('a copy that can not be written becomes a download to check', async () => {
      write = async () => { throw new DOMException('The disk is full', 'QuotaExceededError'); };
      equal((await output(() => $('draft-copy').click(), 'the download')).text, source(), 'the download');
      equal([isOpen('draft-notice'), $('draft-notice-title').textContent, asksToStay()], [true, 'Check your download', true], 'the warning');
    });
    await check('it recovers when there is room', () => {
      for (const key of Object.keys(localStorage)) if (key.startsWith('fill')) localStorage.removeItem(key);
      window.dispatchEvent(new Event('focus'));
      equal([isOpen('draft-notice'), $('st-save').textContent, saved().code === source()], [false, 'Draft saved locally', true], 'the draft');
    });
  });

  test('Draft: a download may not arrive', { before: () => { window.showSaveFilePicker = undefined; } }, async (check) => {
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
      equal([file.name, file.text], ['diagram.mmd', long(1)], 'the copy');
      equal([warning(), asksToStay(), buttons()], [CHECK, true, ['It\u2019s there', 'Download again']], 'the warning');
      ok($('draft-notice-text').textContent.includes('\u201cdiagram.mmd\u201d'), 'it does not name the file');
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
  const noPickers = () => { window.showSaveFilePicker = undefined; window.showOpenFilePicker = undefined; };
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
        ok(/Decision/.test(source()), 'there is no new diagram');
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

  test('Replacing: a file that is certain', { saved: {}, before: () => {
    window.showSaveFilePicker = async () => ({ name: 'sure.mmd', createWritable: async () => ({ write: async () => {}, close: async () => {} }) });
  } }, async (check) => {
    await ready();
    await check('no question after the file was written', async () => {
      await type(work('Written'));
      $('btn-save').click();
      await until(() => $('st-doc').textContent === 'Saved to file', 'the file');
      await rendered(() => command('file.new'));
      equal([isOpen('modal-confirm'), $('doc-name').textContent], [false, 'diagram.mmd'], 'the question, and the document');
    });
  });

  test('Draft: storage is blocked', {
    before: () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Access is denied', 'SecurityError'); } })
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
      equal($('doc-name').textContent, 'diagram.mmd', 'the new name');
      expectLive();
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
    await check('saving writes back to the same file', async () => {
      const written = [];
      let asked = 0;
      window.showSaveFilePicker = async () => { asked++; return { name: 'kept.mmd', createWritable: async () => ({ write: async (t) => { written.push(t); }, close: async () => {} }) }; };
      await type(flow('One'));
      $('btn-save').click();
      await until(() => written.length === 1 && $('st-doc').textContent === 'Saved to file', 'the first save');
      await type(flow('Two'));
      $('btn-save').click();
      await until(() => written.length === 2 && $('st-doc').textContent === 'Saved to file', 'the second save');
      equal([written, asked, $('doc-name').textContent], [[flow('One'), flow('Two')], 1, 'kept.mmd'], 'the file');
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
    permission: 'prompt',
    answer: 'granted',     // to the browser's question
    asked: 0,
    picked: 0
  };
  class DiskFile {
    constructor(name) { this.name = name; this.kind = 'file'; }
    async queryPermission() { return disk.permission; }
    async requestPermission() { disk.asked++; if (disk.answer === 'granted') disk.permission = 'granted'; return disk.answer; }
    async getFile() {
      if (disk.read(this.name) === null) throw new DOMException('It is gone', 'NotFoundError');
      return new File([disk.read(this.name)], this.name);
    }
    async createWritable() {
      if (disk.permission !== 'granted') throw new DOMException('Not allowed', 'NotAllowedError');
      let text = '';
      return { write: async (t) => { text = t; }, close: async () => { disk.write(this.name, text); } };
    }
  }
  function useDisk() {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (record, ...rest) {
      return put.call(this, record.handle instanceof DiskFile ? { ...record, handle: record.handle.name } : record, ...rest);
    };
    const result = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'result');
    Object.defineProperty(IDBRequest.prototype, 'result', { configurable: true, get() {
      const value = result.get.call(this);
      return value && typeof value.handle === 'string' ? { ...value, handle: new DiskFile(value.handle) } : value;
    } });
    // Picking a place to save gives permission for it, as in a browser.
    window.showSaveFilePicker = async () => { disk.picked++; disk.permission = 'granted'; return new DiskFile('plan.mmd'); };
  }
  const save = () => $('btn-save').click();
  const inFile = (text) => until(() => disk.read('plan.mmd') === text && $('st-doc').textContent === 'Saved to file', 'the file to be saved');
  const linkNotice = () => (isOpen('link-notice') ? $('link-notice-title').textContent : null);
  const linkChecked = () => until(() => $('st-doc').dataset.tip.includes('Save writes to the file'), 'the link to be found');
  const saveFirst = async () => {
    await ready();
    await type(flow('One'));
    save();
    await inFile(flow('One'));
    await type(flow('Two'));
  };
  // The start screen shows in these, as it does for most people.
  const onDisk = { saved: { showStart: true }, before: useDisk };
  const begin = async () => { await ready(); if (isOpen('modal-start')) press('Escape'); };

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
      await until(() => isOpen('modal-confirm'), 'the question');
      $('confirm-cancel').click();
      await wait(50);
      equal([disk.read('plan.mmd'), source()], [flow('Changed elsewhere'), flow('Mine')], 'the file and the draft after Cancel');
      save();
      await until(() => isOpen('modal-confirm'), 'the question again');
      $('confirm-ok').click();
      await inFile(flow('Mine'));
    });
  }, async (check) => {
    await begin();
    await check('a saved file is still shown as saved', () => equal([$('st-doc').textContent, linkNotice()], ['Saved to file', null], 'the status'));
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
      equal(disk.picked, 0, 'the places asked for');
      $('link-save').click();
      await inFile(flow('Three'));
      equal([disk.picked, linkNotice()], [1, null], 'the result of saving again');
    });
  });

  test('Files: the text of a file that is gone', onDisk, async (check) => {
    await begin();
    await type(flow('Last copy'));
    save();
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
        equal([linkNotice(), source()], ['\u201cplan.mmd\u201d needs a new place to save', flow('Two')], 'the recovered draft');
      });
    }, async (check) => {
      await begin();
      await check('Save asks for a place', async () => {
        save();   // at once: it has to wait for the link, but not for ever
        await until(() => disk.picked, 'the file picker', 5000);
        await inFile(flow('Two'));
        equal(linkNotice(), null, 'the notice after saving');
      });
    });
  }

  test('Files: without file pickers', { before: () => { window.showSaveFilePicker = undefined; window.showOpenFilePicker = undefined; } }, async (check) => {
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
        for (const point of points) {
          if (ownerAt(...point) !== id) continue;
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
    'journey': 'label name', 'architecture': 'label name', 'block': 'label name', 'mindmap': 'label name', 'layout-tidy': 'label name',
    'gantt': 'label name', 'kanban': 'label name', 'radar': 'label name', 'venn': 'label name', 'wardley': 'label name',
    'requirement': 'name', 'usecase': 'label name', 'eventmodeling': 'label name',
    'tree': 'name', 'treemap': 'name', 'gitgraph': 'name', 'pie': 'name', 'sankey': 'name', 'railroad': 'name',
    'packet': 'label', 'timeline': 'label', 'xychart': 'label', 'quadrant': 'label', 'ishikawa': 'label', 'cynefin': 'label link',
    'json': '', 'yaml': ''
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
    ...Object.fromEntries(['flowchart', 'icons-math', 'layout-elk', 'layout-grid', 'sketch', 'swimlane', 'agentflow', 'sequence', 'state', 'usecase', 'class', 'er', 'c4', 'architecture']
      .map((id) => [id, 'connect delete'])),
    'requirement': 'delete', 'mindmap': 'connect', 'layout-tidy': 'connect'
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

  test('Exploring: focus', still('dark'), async (check) => {
    await ready();
    await type(SYSTEM);
    const name = (ids) => ids.map((id) => id.slice(2)).join(' ');
    await check('both ways, with the frame around what is left', async () => {
      await focusOn('n:db');
      equal(name(inFocus()), 'api backup db web ops', 'what stays');
      equal([$('focus-name').textContent, $('focus-count').textContent], ['Orders', '4 of 11'], 'the bar');
    });
    await check('upstream, downstream and direct', () => {
      choose('seg-focus', 'up');
      equal(name(inFocus()), 'api db web ops', 'what leads to it');
      choose('seg-focus', 'down');
      equal(name(inFocus()), 'backup db ops', 'what it leads to');
      choose('seg-focus', 'both');
      $('focus-direct').click();
      equal([name(inFocus()), $('focus-direct').getAttribute('aria-pressed')], ['api backup db ops', 'true'], 'its neighbours');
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
    await check('it stays while the text is edited, and ends with its element', async () => {
      await focusOn('n:db');
      await type(SYSTEM + '\n  backup --> tape');
      equal(name(inFocus()), 'api backup db tape web ops', 'what stays');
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
  async function watchEngine() {
    const block = $('mermaid-modules');
    const engine = (await import(block.dataset.base + block.dataset.entry)).default;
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
  const workers = { sent: 0, drawn: 0, refused: 0, ended: 0, warm: 0 };
  const watchWorkers = () => {
    const Real = window.Worker;
    window.Worker = class extends Real {
      constructor(...args) { super(...args); this.addEventListener('message', ({ data }) => { if (data.id === 'ms-warm') workers.warm++; else if (data.id) workers[data.svg ? 'drawn' : 'refused']++; }); }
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
    await until(() => isSettled() && drawn(`Edit ${edits - 1}.`), 'the last edit to be drawn', 60000);
    const latency = Math.round(performance.now() - last);
    const pause = pauses();
    expectLive();
    return { latency, pause };
  }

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
      const { latency, pause } = await typeAway(slow, 6, 900);
      const note = `${latency} ms from the last edit to its preview, longest pause ${pause} ms, ${workers.drawn} of ${workers.sent} drawings finished and ${workers.ended} stopped`;
      ok(workers.sent >= 2, `no drawing was overtaken: ${note}`);
      ok(latency < measured.once * 1.6 + 1800, `it is slow: ${note}`);   // what is nearly done may be finished first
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
      ok(stopped < 12000, `outdated work goes on: ${note}`);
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
    prepare(index) {
      const { saved: start, before } = tests[index].options;
      localStorage.clear();
      sessionStorage.clear();
      if (typeof start === 'string') localStorage.setItem(STORAGE_KEY, start);
      else if (start || !before) localStorage.setItem(STORAGE_KEY, JSON.stringify({ showStart: false, ...start }));
      return 'true';
    },    list: () => JSON.stringify(tests.map((t, index) => ({ index, name: t.name, steps: t.steps.length }))),
    async run() {
      const results = [];
      const attempt = async (name, fn) => {
        try { const note = await fn(); results.push(typeof note === 'string' ? { name, note } : { name }); } catch (err) { results.push({ name, error: (err && err.message) || String(err) }); }
      };
      if (document.readyState !== 'complete') await new Promise((resolve) => window.addEventListener('load', resolve, { once: true }));
      try { await current.steps[step](attempt); } catch (err) { results.push({ name: `step ${step + 1}`, error: (err && err.message) || String(err) }); }
      await attempt('no errors in the page', () => equal(broken, [], 'the list of errors'));
      await attempt('no network requests', () =>
        equal(performance.getEntriesByType('resource').map((e) => e.name).filter((n) => !/^(?:blob|data):/.test(n)), [], 'the list of requests'));
      // The page saves its draft as it closes, which can be after the next test has started.
      if (step === current.steps.length - 1) Storage.prototype.setItem = () => {};
      return JSON.stringify(results);
    }
  };
})();
