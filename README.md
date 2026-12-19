<p align="center">
  <img src="app/src/MermaiDaC.svg" width="112" alt="">
</p>

<h1 align="center">MermaiDaC</h1>

<p align="center">
  <strong>Mermaid, diagrams as code.</strong><br>
  A complete <a href="https://mermaid.js.org/">Mermaid</a> editor in a single HTML file.
</p>

<p align="center">
  <a href="https://konstantinos-mavridis.github.io/MermaiDaC/"><strong>Try it online</strong></a> ·
  <a href="https://github.com/Konstantinos-Mavridis/MermaiDaC/releases/latest">Download</a> ·
  <a href="#features">Features</a> ·
  <a href="#keyboard-shortcuts">Shortcuts</a> ·
  <a href="#build-from-source">Build</a> ·
  <a href="#licence">Licence</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/images/editor-dark.png">
    <img src=".github/images/editor-light.png" alt="MermaiDaC with Mermaid source on the left and the flowchart it draws on the right" width="900">
  </picture>
</p>

Write a diagram as text and see it drawn as you type. MermaiDaC is one HTML file of about 5 MB with Mermaid 13, all its plugins and two icon libraries already inside, so it works offline and needs no installation, account or server. You can keep it on a USB stick, email it or put it on an intranet page.

## Get started

To try it without downloading anything, [open the editor online](https://konstantinos-mavridis.github.io/MermaiDaC/). To keep your own copy:

1. Download `MermaiDaC.html` from the [latest release](https://github.com/Konstantinos-Mavridis/MermaiDaC/releases/latest).
2. Open it in your browser.
3. Choose how to start: from a template or pattern, from a file of your own, from a blank diagram, or with the example.

You need a current desktop browser. Each release is tested in Microsoft Edge. In Edge and Chrome, **Save** writes straight back to the file you opened; browsers that don't support this download a copy instead. The editor remembers the file after a restart: the browser may ask for permission first, and if the link is lost, the editor says so and asks where to save.

## Features

**Write**

- Live preview, syntax highlighting, and errors that take you to the exact text they are about
- Click a shape, a link or a row in the diagram to select the text that declares it. The other way round, the shape at the cursor glows on the canvas.
- Keep typing while a large diagram is drawn: that happens in the background, and a drawing that is outdated and has long to go is stopped
- Find your way in large diagrams: an outline lists everything in the diagram, with a search, and points out elements that aren't linked or go round in a cycle. Focus fades all but what leads to an element and what it leads to. The arrow keys go from shape to shape.
- Edit on the canvas: double-click a shape or a link to change its label, rename an element everywhere it's mentioned, connect it to a new or existing element, or delete it with its links. Each edit is a change to the text that one undo takes back, and it's only made if nothing else in the diagram would change.
- Paste a fenced `mermaid` block from Markdown and only the diagram goes in. If a paste or a Markdown file has several, you choose one.
- A typo check for names: it points out when `WrokerA` may have been meant as `WorkerA`, which Mermaid would draw as a separate node. It never changes your text, and you can turn it off.
- 40 templates: at least one for every Mermaid 13 diagram type, and examples of the ELK, Grid and Tidy tree layouts and the hand-drawn look
- [147 patterns](#patterns) to compare, start from or insert into your diagram, with names, numbers and variants you can change
- One library for both, with a catalogue for each field, a pill for each family, a search over all of them and large previews
- A start screen to pick a template, open a file or start blank; it can be turned off
- A searchable command palette

**Style**

- A light or dark mode, set with one button: the interface, the diagram theme and the canvas all follow it. So do the previews in the library, which otherwise keep a theme of their own that is easy to compare.
- A standard or hand-drawn look, [six layout engines](#mermaid-13), and HTML labels when you want them
- 13 diagram themes, 8 light and 5 dark, with your choice remembered for each mode; and canvas grids

**Share**

- Export to SVG, or to PNG at 1× to 4× with a solid or transparent background
- Copy or download the diagram as text, in Unicode box-drawing characters or plain ASCII, for code comments, terminals and chat
- Copy the diagram as an image, as SVG or as Mermaid source
- If the source has an error, image exports ask before using the last version that worked

**Private by design**

- The editor makes no network requests of its own, and has no tracking
- Your draft and settings stay in your browser's local storage, and the link to your file in its IndexedDB. If the browser can't keep your draft, the editor says so until it can or until a copy is safe. A download that may have been blocked or cancelled doesn't count until you say it arrived, and no other document takes its place without asking you first.
- The online version is the same file, hosted on GitHub Pages: your diagrams are not uploaded, but GitHub can log visits, as any web host can

## Patterns

The patterns are in catalogues, each with its own scope, from a whole company down to classes. The same idea often has a name in more than one of them, such as Adapter for a class, Channel Adapter for an application and Anticorruption Layer for a model. Each is described where it belongs.

| Catalogue | What it is about | Patterns |
| --- | --- | --- |
| Enterprise views | A whole company | Capability map, application landscape, C4 views |
| Architecture styles | The shape of a system | Layered, hexagonal, clean, modular monolith, microkernel, pipeline; service-oriented (ESB), microservices, event-driven, serverless |
| Domain-Driven Design (Evans) | Models and their limits | 10 strategic, such as bounded context, context map and anticorruption layer; 7 tactical, such as aggregate, value object and domain event |
| Microservices (Richardson, Nygard) | Services of one system | 15 for access, data, reliability and operation, such as API gateway, saga, CQRS, outbox, circuit breaker and strangler fig |
| Enterprise Integration Patterns (Hohpe, Woolf) | Messages between systems | 52 for channels, messages, routing, transformation, endpoints and operations |
| Enterprise application patterns (Fowler) | Layers of one application | 17, such as service layer, domain model, data mapper, unit of work and data transfer object |
| Design Patterns (the “Gang of Four”) | Classes and objects | All 23: creational, structural and behavioural |
| Cloud availability | Sites and regions | Multi-region, active-active, disaster recovery |
| Data architecture | Data for analysis | Data lakehouse, change data capture, ETL and ELT, stream processing |
| Security | Who may do what | Zero trust, OAuth 2.0, identity federation |

Each pattern says when to use it, what you gain and what it costs. **Compare with** leads to the ones like it, also in other catalogues, and says what the difference is. Parameters, such as the names of the services or the flow of OAuth, change the preview as you type. **New diagram** starts with it. **Insert into my diagram** adds it at the end of the text:

- Where your diagram has an element of the same name already, the pattern links to that one. New elements get names that are still free.
- Nothing that was there changes, and one undo takes the pattern back.
- The types have to match: a class diagram such as Observer goes into a class diagram, a flowchart into a flowchart.

## Keyboard shortcuts

On a Mac, use <kbd>Cmd</kbd> instead of <kbd>Ctrl</kbd>.

| Action | Shortcut |
| --- | --- |
| Command palette | <kbd>Ctrl</kbd>+<kbd>K</kbd> |
| New diagram | <kbd>Alt</kbd>+<kbd>N</kbd> |
| Open | <kbd>Ctrl</kbd>+<kbd>O</kbd> |
| Save, Save as | <kbd>Ctrl</kbd>+<kbd>S</kbd>, <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> |
| Comment or uncomment lines | <kbd>Ctrl</kbd>+<kbd>/</kbd> |
| Move lines up or down | <kbd>Alt</kbd>+<kbd>↑</kbd>, <kbd>Alt</kbd>+<kbd>↓</kbd> |
| Split view, editor only, canvas only | <kbd>Alt</kbd>+<kbd>1</kbd>, <kbd>Alt</kbd>+<kbd>2</kbd>, <kbd>Alt</kbd>+<kbd>3</kbd> |
| Zoom to fit | <kbd>Alt</kbd>+<kbd>0</kbd> |
| Go to the shape at the cursor, and back to its text | <kbd>Alt</kbd>+<kbd>Enter</kbd>, <kbd>Enter</kbd> |
| On the canvas: go from shape to shape, through all of them, delete one | Arrow keys, <kbd>Page Up</kbd> and <kbd>Page Down</kbd>, <kbd>Delete</kbd> |
| Edit its label, rename it, go to its next use | <kbd>Alt</kbd>+<kbd>L</kbd>, <kbd>Alt</kbd>+<kbd>R</kbd>, <kbd>Alt</kbd>+<kbd>U</kbd> |
| Outline of the diagram, focus on an element | <kbd>Alt</kbd>+<kbd>O</kbd>, <kbd>Alt</kbd>+<kbd>I</kbd> |
| Connect it, delete it | <kbd>Alt</kbd>+<kbd>C</kbd>, <kbd>Alt</kbd>+<kbd>Delete</kbd> |

## Mermaid 13

MermaiDaC is built on Mermaid 13 with every first-party plugin, layout engine and diagram type, all inside the file, so nothing is fetched while you work.

| Feature | How to use it |
| --- | --- |
| All 34 diagram types | Including JSON and YAML, tree views, railroad grammars, event models, Wardley maps, Ishikawa, Cynefin, Venn and ZenUML |
| Layout engines | Layered (Mermaid's default), Compass, Swimlane, ELK, Grid and Tidy tree, in the diagram style menu at the top right of the preview, or `layout:` in a diagram's front matter |
| Hand-drawn look | **Sketch** in the style menu, or `look: handDrawn` |
| Maths | TeX between `$$` signs in a label, typeset by MathJax |
| Icons | Font Awesome 7 in labels (`fa:fa-car`, `far:fa-bell`, `fab:fa-github`), and Font Awesome or Material Design Icons in icon shapes and mindmaps (`A@{ icon: "mdi:database" }`, `::icon(mdi:fire)`) |
| HTML labels | Turn on **HTML labels** in the style menu to use lists, tables and other HTML in labels |
| Text output | **Export > Copy as text** or **Download text** |

**Coming from MermaiDaC 1.** Version 1 also offered Mermaid 12; version 2 drops it. Your draft and settings carry over: the Dagre layout becomes Layered, and the Neo look becomes Standard. Mermaid 13 draws most diagrams a little differently from Mermaid 12, but reads the same syntax. See Mermaid's [migration guide](https://github.com/mermaid-js/mermaid/blob/develop/v13/docs/MIGRATION.md) for the details.
## Build from source

You need Windows 10 or later, and an internet connection for the first build. In the project folder, run:

```powershell
.\app\build-MermaiDaC.bat
```

This creates `app\dist\MermaiDaC.html`. The first build downloads Mermaid and the icon packs listed in `app/third-party/third-party.json`, and every build checks them against their SHA-256. The same sources always give the same file, byte for byte.

| Command | What it does |
| --- | --- |
| `app\build-MermaiDaC.bat` | Builds the editor |
| `app\build-MermaiDaC.bat C:\path\page.html` | Builds it to another file |
| `app\build-MermaiDaC.bat -FetchOnly` | Only downloads and checks Mermaid and the icon packs |
| `app\check-MermaiDaC.bat` | A quick offline check that the built page draws a diagram, one that needs ELK, the hand-drawn look, maths and icons, and points out a mistyped name (needs Microsoft Edge) |
| `app\test-MermaiDaC.bat` | Runs all the regression tests on the built page, in a few minutes (needs Microsoft Edge) |
| `app\test-MermaiDaC.bat export` | Runs only the tests with a word in their name |
| `MermaiDaC.bat` | Serves the project folder and opens the source version of the editor |

## Development

The editor is plain HTML, CSS and JavaScript, with no framework or package manager.

1. Run `app\build-MermaiDaC.bat -FetchOnly` once to download Mermaid and the icon packs.
2. Start `MermaiDaC.bat`. It opens `app/src/MermaiDaC.html` from a local server, which Mermaid's modules need.
3. Edit the files in `app/src/` and reload the page.

| Path | Contents |
| --- | --- |
| `app/src/` | The editor's page, styles, code and logo |
| `app/tests/` | The regression tests |
| `app/third-party/` | The list of third-party files with their checksums, and licence notices |
| `app/dist/` | The built page (not in the repository) |
| `.github/workflows/` | The workflows that test each change, build a release and put it online |

**The regression tests** open the built page in Microsoft Edge, offline, and use it as a person would. They cover all 40 templates in light and dark mode, every pattern in every variant, by itself and inserted into a diagram, every theme, look and layout engine, every export, drafts, files and Markdown, recovery from errors, and edits that overtake a render. They also measure how long it takes from the last edit in a large diagram to its preview, and how long the page is held up meanwhile. GitHub runs them on every push to `main` and every pull request. A new template needs a line in `app/tests/MermaiDaC.tests.js`; the tests fail without it.

**To change the Mermaid version,** edit the package's address, SHA-256 and folder in `app/third-party/third-party.json`, and the path in `ENGINE_SRC` in `app/src/MermaiDaC.js`; icon packs are listed the same way, and in `ICON_PACKS`. The build stops if they don't match. Rename `mermaid-max-<version>-notices.txt` to the new version too, after checking that it still covers what Mermaid's own notices leave out.

<details>
<summary><strong>Make a release</strong></summary>

1. Set `VERSION` in `app/src/MermaiDaC.js`, for example to `2.4.0`, then commit and push.
2. Tag that commit and push the tag:

   ```powershell
   git tag v2.4.0
   git push origin v2.4.0
   ```

3. GitHub builds the page, tests it and attaches it to a draft release. Review the draft under **Releases**, then publish it.
4. Publishing also puts that page [online](https://konstantinos-mavridis.github.io/MermaiDaC/), unless it is a prerelease.

The workflow stops if the tag doesn't match `VERSION`, or if the page fails a check or a test.

</details>

## Licence

Copyright (C) 2026 Konstantinos Mavridis

MermaiDaC is free software under the [GNU Affero General Public License, version 3](LICENSE) only. You may use, share and change it. If you pass on a changed version, or let others use one over a network, you must offer them its source code under the same licence. It comes without any warranty.

**Your diagrams are yours.** The licence covers the editor, not what you make with it.

MermaiDaC includes [Mermaid](https://github.com/mermaid-js/mermaid) (MIT) with the libraries inside it, among them MathJax (Apache 2.0) and elkjs (passed on under the GPL 3.0), and the Font Awesome Free (CC BY 4.0) and Material Design (Apache 2.0) icons, each under its own licence. To read them all, click the logo in the editor and choose **Licences**. MermaiDaC is an independent project, not affiliated with the Mermaid project.
