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

Write a diagram as text and see it drawn as you type. MermaiDaC is one HTML file of about 6 MB with Mermaid 13, all its plugins and two icon libraries already inside, so it works offline and needs no installation, account or server. You can keep it on a USB stick, email it or put it on an intranet page.

## Get started

To try it without downloading anything, [open the editor online](https://konstantinos-mavridis.github.io/MermaiDaC/). To keep your own copy:

1. Download `MermaiDaC.html` from the [latest release](https://github.com/Konstantinos-Mavridis/MermaiDaC/releases/latest).
2. Open it in your browser.
3. Choose how to start: from a template or pattern, from a file of your own, from a blank diagram, or with the example.

You need a current desktop browser. Each release is tested in Microsoft Edge, and its work without a connection in Firefox as well.

In Edge and Chrome, **Save** writes straight back to the file you opened. Other browsers download a copy instead. Nothing is overwritten without a question: see [Saving](#saving).

## Features

**Write**

- Live preview, syntax highlighting, and errors that take you to the exact text they are about
- A list of problems under the text: errors, lines that go missing, broken rules and possible typos, with the first to fix at the top. After an error, the editor leaves that line out and reads the rest as well. What only follows from another problem stands under it, but only when it really goes away with it. As long as there is an error, the list says what wasn't checked. <kbd>F8</kbd> goes from one to the next.
- Click a shape, a link or a row in the diagram to select the text that declares it. The other way round, the shape at the cursor glows on the canvas.
- Keep typing while a large diagram is drawn: that happens in the background, and the preview catches up with your last edit first. Large ELK layouts take half as long as with Mermaid alone.
- Find your way in large diagrams: an outline lists everything in the diagram, with a search, and points out elements that aren't linked or go round in a cycle. Focus fades all but what leads to an element and what it leads to, going by the arrows. The arrow keys go from shape to shape.
- Edit on the canvas: double-click a shape or a link to change its label, rename an element everywhere it's mentioned, connect it to a new or existing element, or delete it with its links. Each edit is a change to the text that one undo takes back, and it's only made if nothing else in the diagram would change.
- Edit the diagrams of a [Markdown file](#markdown-files) in their place: go from one to the next, and Save changes only the diagram
- Paste a fenced `mermaid` block from Markdown and only the diagram goes in. If there are several, you choose one.
- A warning when Mermaid leaves a line out of the drawing without saying so, as it does with “direction LR” in a label, and a repair that keeps the words, with a preview, for all the lines or the ones you tick
- A typo check for names: it points out when `WrokerA` may have been meant as `WorkerA`, which Mermaid would draw as a separate node. In a diagram with more than 1,000 names, the first 1,000 are compared before the drawing appears and the rest just after, a few at a time; the status bar shows how far it has got. It never changes your text, and you can turn it off.
- Rules for an architecture, as a [first version for flowcharts](#rules): it names the way around when a link goes past the gateway
- A review of an architecture, also a [first version for flowcharts](#review): circular dependencies, shared stores, chatty calls, signs of a distributed monolith and single points, each with what it rests on, when it is fine, the patterns that change it, and changes to your own diagram that you see before you apply them
- The architecture [in numbers](#in-numbers): fan-in and fan-out, the longest chain of calls, the largest blast radius, lines across boundaries and more, with the parts behind each number, and without a score
- [Queues in figures](#queues-in-figures): what piles up while nothing is processed, how long it takes to catch up, and the capacity that a goal needs
- [Questions about a queue](#questions-about-a-queue) whose answers change the design, such as what happens when a message comes twice, with what each answer brings and costs
- [Rulesets](#rulesets): the standards of a company in one YAML file, checked in every flowchart while you edit, with approvals that have an owner and an end
- A [comparison with another version](#compare) of a flowchart, such as the approved one: what was added, removed or changed, which of its rules the change breaks, and how it would be without a new link. Both drawings can be shown side by side, also with the same failure in both, and all of it can be copied as a report.
- A [project](#project): the same component in all diagrams of a folder, what depends on it there, and what your change means for the other diagrams
- A [command line](#command-line) that checks the flowcharts of a whole project by the same rules, such as in a pull request, and fails only for what is new
- [Checkpoints](#checkpoints): keep a version under a name, such as the one that was approved, compare with it later, or open it again as a diagram of its own
- [Refactorings](#refactor) for an arrow: a message broker with an outbox, a circuit breaker, an anti-corruption layer or a cache, each with what changes and what is left to decide
- [What if this fails?](#what-if-this-fails) for a shape, an arrow or a whole region: what a failure can reach, what waits, and what goes on without it
- [What would break this?](#what-would-break-this) for a shape or a whole region: the smallest failures that affect it, one or several at once, and what keeps others from doing so
- [Decisions](#decisions): your ADRs at the shapes and arrows they are about, which of them need another look when the diagram changes, and what else that affects: requirements, other decisions and other diagrams
- [Weigh alternatives](#weigh-alternatives) for a decision that is still open: what is ruled out, what comes first and why, what would change it, and an ADR from it
- [Which type to choose](#which-type-to-choose): start with the question that the diagram has to answer, or describe a task, such as “who is responsible for which step”
- Every diagram type of Mermaid 13, listed by its name: what it is for, when to use it, how it is written, what to compare it with, and an example to start from. That makes 44 templates, with the ELK, Grid and Tidy tree layouts, the hand-drawn look, icons and formulas
- [147 patterns](#patterns) to compare, start from or insert into your diagram, with names, numbers and variants you can change
- [Five anti-patterns](#anti-patterns), with how to recognise each, when it is fine and the ways out, and a look for it in your own diagram
- One library for both, with a catalogue for each field, a pill for each family, a search over all of them and large previews
- A start screen to pick a template, open a file or start blank; it can be turned off
- A new diagram is empty. It shows an example in grey, which <kbd>Tab</kbd> or a button puts into your text; it goes away as soon as you type
- A searchable command palette

**Style**

- A light or dark mode, set with one button: the interface, the diagram theme and the canvas all follow it. So do the previews in the library, which otherwise keep a theme of their own that is easy to compare. The page opens in the mode of your last visit, and in light the first time.
- A standard or hand-drawn look, [six layout engines](#mermaid-13), and HTML labels when you want them
- 13 diagram themes, 8 light and 5 dark, with your choice remembered for each mode; and canvas grids

**Share**

- Export to SVG, or to PNG at 1× to 4× with a solid or transparent background
- **Diagram as text:** drawn in box-drawing characters or plain ASCII, for code comments, commit messages, terminals and chat. You see it before you copy or download it, with its width and what text can't show. A flowchart that gets too wide can run down instead, and your diagram stays as it is.

  ```
  ┌──────────┐                    ╭───────────╮      ╒════════╕
  │ Web shop ├─── places order ──►│ Order API ├┄┄┄┄┄►│ Orders │
  └──────────┘                    ╰───────────╯      ╘════════╛
  ```

- Copy the diagram as an image, as SVG or as Mermaid source
- If the source has an error, image exports ask before using the last version that worked
- If Mermaid leaves out a part of the source, every image export names it and asks first, and the text says so beside it

**Private by design**

- The editor makes no network requests of its own, and has no tracking. A policy in the page has the browser refuse whatever a diagram asks for from elsewhere.
- **Images from elsewhere** get a placeholder that says why, until you let them in from a place you name. Links stay links: they open only when you click them.
- **Offline check** (in the command palette and in About) lists what is included, the fonts your diagrams use, and what in the open diagram would need a connection
- Your draft and settings stay in your browser: in its local storage, with a second copy and the link to your file in its IndexedDB. The [decisions](#decisions) that you open and the [alternatives](#weigh-alternatives) that you weigh are kept there too, and so is what is known of an [interchange file](#interchange-files). Each is written whatever happens to the other, so a full local storage doesn't stop the second copy. After a reload, the newer copy counts. Each tab keeps a draft of its own, so several can be open: if a diagram was changed in two of them, the editor says so and keeps both versions until you choose. If the browser can't keep your draft, the editor says so until it can or until a copy is safe. A download that may have been blocked or cancelled doesn't count until you say it arrived, and no other document takes its place without asking you first.
- The online version is the same file, hosted on GitHub Pages: your diagrams are not uploaded, but GitHub can log visits, as any web host can

## Saving

| Command | What it does |
| --- | --- |
| **Save** | Writes to the file you opened, in Edge and Chrome. Other browsers download a copy |
| **Save** for the first time, and **Save as** | Makes a new file: you give the name and choose a folder, or download it |
| **Save a copy** | Makes a new file such as `orders-copy.mmd`. Yours stays as it is, even if it can’t be read |
| **Replace a file…** | Puts your diagram in the place of a file. You see what is in it before it goes, and if something changes it meanwhile, nothing is written and you are asked again |

A new file never replaces one that is there: if the name is taken, it gets a number. Browsers don’t open Desktop, Documents or Downloads as a whole for a page, so choose a folder in them. The editor doesn’t use the browser’s own save dialog, as that empties a file as soon as you pick it there.

**When something else has changed your file**

- Before each save, the editor reads the file. If it isn’t as it was, you see the changes and choose: save a copy, reload the file, or replace it. The file is read once more before that happens, and you are asked again if it has changed in the meantime.
- **Reload** keeps your text as another draft, and only goes ahead once the browser has stored it.
- A file that can’t be read, or that keeps changing, is not written to. The editor tries a few times by itself, and then asks you.

**When a save fails, or you go on with something else**

- A new file that can’t be written, for example because the disk is full, may stay there empty. The editor says which one, and offers another name or a download. It never deletes a file, as another program may have written to it by then.
- Each save is for the document it was asked for. If it fails once another one is open, its text is kept as another draft.
- After a restart, the editor remembers the file, and the browser may ask for permission first. If the link is lost, you choose the file again. If the file has changed since, you are asked before anything is written.

**One file in several tabs**

- Tabs that have the same file open take turns with it, and a tab says so when another one has saved something else.
- Edge and Chrome let only one page write to a file at a time, so a downloaded editor and the online one keep out of each other’s way too. If the file stays taken, nothing is written: you can review the changes, try again, or save a copy.
- Another program, or another browser, can’t be kept waiting.

<details>
<summary>In an older browser that lets two pages write at the same time</summary>

Two saves at the same moment could replace each other there. Tabs may still wait for each other, but a downloaded editor and the online one don’t know of each other.

- **Save** therefore suggests a copy, and you go on in that one. You can also choose to write to the file itself. Then the status bar says to keep it in one tab, and the editor looks at the file again after each save.
- Two pages could even make the same new file. So each new one gets a few letters and digits at the end of its name, such as `orders-copy-k7m2x9p4.mmd`, and counts as saved only once the editor has read it again and found your text.

</details>

## Markdown files

Open a Markdown file, and choose which of its `mermaid` blocks to work on. The top bar shows the file and the heading that the diagram is under. The button with the heading lists the others, and <kbd>Alt</kbd>+<kbd>Page Up</kbd> and <kbd>Alt</kbd>+<kbd>Page Down</kbd> go to the one before and the one after.

**Save** puts the diagram back in its block. Everything else in the file stays as it is, with its line ends and indentation, also what another program has changed there since you opened it. The editor asks first when:

- **The diagram itself was changed elsewhere.** It shows the difference, and you choose, as with any file.
- **It can't tell for certain which diagram is yours,** for example when two are the same and their headings were changed, or when yours had a name that is gone. It lists those that could be it, and you choose. If yours was deleted, nothing is written, and you can save a copy.

A diagram whose text is the only one of its kind is found wherever it was moved. Diagrams that are the same are told apart by the headings above them, and then by the words around them, never by their order alone. To leave no doubt, give the block a name, as in ```` ```mermaid {#billing} ````. From then on, only the block with that name is written without a question: one with the same text and another name counts as another diagram. GitHub treats it like any other `mermaid` block.

A line that begins with the characters that close the block, such as three backticks, would cut the diagram short, so it isn't written.

**Save as** makes the diagram a new file of its own, in a folder you choose, and leaves the Markdown file alone. That is also what happens from the start in a browser that can't write to files, such as Firefox, and with a file that isn't in UTF-8.

## Rules

A flowchart can say what has to hold in it. Rules are comments, so Mermaid and every other tool leave them alone:

```
flowchart LR
  %% rule: Client must go through Gateway because it checks who is asking
  %% rule: Web must not reach OrdersDB
  %% rule: a failure of Payments must not reach Client because orders go on without it
  %% rule: no cycles, ignoring dotted links
```

| Rule | What it asks |
| --- | --- |
| `A must go through B` | Whatever leaves A goes to B first |
| `A must go through B to C` | Only the ways from A to C have to |
| `A must not reach B` | No way leads from A to B, however long |
| `a failure of A must not reach B` | When A fails, B isn’t affected, as in [What if this fails?](#what-if-this-fails). If A is a group, all in it fails at once. |
| `a failure between A and B must not reach C` | The same, when all lines between A and B are cut |
| `no cycles` | Nothing leads back to itself through others |

- When a rule is broken, the warning names the shortest way that breaks it, with its lines. Those lines and links stand out until it is kept again.
- Links count in the direction of their arrows. Lines without an arrow lead nowhere. A link to a group leads to everything in it, and one from a group leads on from everything in it. The outline, focus and the [review](#review) treat groups the same way.
- One arrow both ways isn’t a cycle by itself, at a group either. With another way back, it is.
- A and B can be names, labels or groups. If a label has several lines, the first one is enough. Put a name in quotes when it has a word of the rule in it.
- A rule that can’t be checked is never said to be kept: the warning says why, and the status bar counts what is kept, broken and not checked.

The rules are about the diagram. Whether the system is built that way, they can’t tell.

## Review

**Review the architecture** (<kbd>Alt</kbd>+<kbd>V</kbd>) says what stands out in a flowchart. It looks only while its panel is open.

| Finding | Rests on |
| --- | --- |
| Circular dependency | The arrows lead back to where they start. Arrows labelled as replies aren’t followed, and a loop through a decision is one of a process. Where many share their elements, it lists the shortest ones and says how many more there are. |
| Shared store | Several elements lead to one [store](#what-is-a-queue-or-a-store). Those whose arrows say that they read aren’t counted, and neither are queues. |
| Distributed monolith | Three signs together, for at least three services: they call each other in a circle or one failure affects most of the others, they share a store, and nothing between them is asynchronous. A gateway isn’t counted as one, and parts of one program, going by the name of their group, aren’t either. |
| Chatty calls | Three or more solid arrows lead from one to the same other one, or the words on an arrow say “for each item”. One arrow can stand for many calls, so what isn’t drawn isn’t found. |
| Single point, under “Good to know” | Without it, several others can’t be reached from where the arrows begin. One that is drawn as a stack (`shape: procs`) runs as several copies, so it isn’t listed. |
| In the centre of the others, under “Good to know” | It is connected to at least five others, and to half of all. That is a question to you: a gateway and a service that does everything have the same shape. |

Each says whether it is a fact of the drawing, a reading of a shape or a question, what it can mean, when it is fine, and which patterns change it. All but the single point lead to their entry among the [anti-patterns](#anti-patterns).

**Try a change** draws what could be there instead, before anything happens to your text:

| Finding | Changes |
| --- | --- |
| Circular dependency | One call becomes an event, or a coordinator goes in front |
| Shared store | A store for each, or one owns it and the others ask |
| Single point | Say that it runs as several copies, or draw a second one beside it |

Each says what you gain and what it costs, and what it does to your [rules](#rules) and to the other findings. **Apply** writes it into the text, and one undo takes it back. Which one fits, the editor doesn’t say: a drawing can’t tell.

Or accept a finding with your reason, and it goes into the diagram as a comment, for everyone who opens it:

```
%% accepted: shared DB by Orders, Payments because one team owns both
```

When one more element uses that store, it is a new finding. A cycle that you accept doesn’t hide another one either, even when both share elements. What a diagram leaves out isn’t a finding: that something isn’t drawn doesn’t mean that it isn’t there.

### What is a queue or a store

A failure doesn’t go back through a queue, and a shared store isn’t a shared service. So the rules, the review, the numbers, the failures, the refactorings, the decisions, the project and the [command line](#command-line) all go by one reading of each element. **Show what counts as a queue or a store**, in the review, lists them with what the reading rests on. The first of these that says something counts:

| It rests on | For example |
| --- | --- |
| Confirmed: a comment | `%% confirmed: Bus is a queue because it is our Kafka`. It can also be `a store` or `neither`. |
| Inferred: a comment from another file | `%% inferred: Cache is a store because the file says “redis:7”`. It stays a question until you [confirm it](#interchange-files). |
| Declared: its class or type, or a list in the [ruleset](#rulesets) | `Bus:::queue`, `Bus@{ type: broker }`, or `queue: [Bus]` under `kinds` |
| Shape | A cylinder is a store, and one that lies (`shape: h-cyl`) is a queue |
| Name | “Order queue”, “Message broker”, “Kafka” or “Orders DB”. Only the end of a name tells it, so a “Queue worker” is none. In a cylinder, any of these words for a queue is enough. |
| Arrows | “Bus”, “Broker”, “Topic” or “Stream”, with an arrow there that says “publishes”, “delivers”, “subscribes to” or the like |

**When it isn’t clear, the review asks you:** when two of the same weight disagree, such as a class and a type, when a cylinder is called “Bus” and an arrow publishes to it, or when there is only a hint. Your answer goes into the diagram as a comment, so that everyone who opens it, and the command line, goes by the same. Until then, a rule that one of the three answers would break, also “neither”, is “not certain”, and never kept.

## Interchange files

[Allograph](https://github.com/Konstantinos-Mavridis/allograph) opens what is already there, such as draw.io and Visio drawings, ArchiMate models and Docker Compose files. **Export > Interchange file** there gives you one `.allograph.json` file. Open it here, or drop it into the window, and it becomes a diagram of its own to go on with. Your file is only read.

A file rarely says everything. What isn’t certain is asked in the **Review**, next to the place in the original file:

| What the file leaves open | What you are asked |
| --- | --- |
| Compose only says that a service “depends on” a queue | Does it put messages in, or take them out? |
| An image such as `rabbitmq:4` or `postgres:17` | Is it a queue, a store, or neither? |
| A line without a direction | Which way does it lead? |
| A line that isn’t attached, or leads through a shape without a name | Are the two connected at all? |
| Several components with one name | Are they one component, or several? |

Your answer corrects the arrow or adds a comment, and one undo takes it back. Until then, a comment says what was only inferred:

```
%% inferred: Worker to Jobs because the file only says “depends on”
```

**No rule is kept by a guess.** Each rule is also judged as if that line weren’t there, or led another way. If one of these would break it, the rule isn’t certain, and it says why. This goes for rulesets, decisions and the [command line](#command-line) too. A broken rule stays broken, so such a comment is no way round one. You can write these comments yourself as well.

**Show what is known of** the file lists where each component is written, with all the groups around it, and what the diagram didn’t keep. If a component is drawn in another group than the file says, that is told first, as rules and failures go by the drawing.

**The file itself is kept apart from the diagram,** in this browser and byte for byte, so nothing in it gets lost, whatever you change in the diagram. A comment names it by the start of its SHA-256:

```
%% origin: compose.yml, 3f2a9c1b7d40e6aa
```

So it’s found again when you open the saved diagram later. You can save it from there as it was, or have it forgotten. If it isn’t in the browser, such as on another computer, the review says so: open the interchange file again, and your diagram stays as it is. The last 20 files are kept.

- Questions are only asked in flowcharts, which is what Allograph makes of everything that isn’t Mermaid already.
- It reads version 2 of the format, and says so when a file has another one.
- For something about a failure, up to 12 such lines are weighed. With more, the rule isn’t certain.

## In numbers

**Show it in numbers**, at the end of the review, counts twelve things in a flowchart. Open one to see what it is made of, with its lines, and what was counted:

| Number | What it takes for granted |
| --- | --- |
| Highest fan-in, highest fan-out | An arrow at a group counts for the group |
| Cycles | Each counts once for the elements it goes through, also those that the review doesn’t list |
| Single points, shared stores | The same as in the review |
| Longest chain of calls | Each solid arrow waits for an answer. Dotted ones, those at queues, and those that speak of events don’t. When calls lead back, there is no longest chain. |
| Largest blast radius | The same as in [What if this fails?](#what-if-this-fails), for one element at a time |
| Lines across boundaries | The groups are the boundaries |
| Protocols named, lines without words | Only what is written on the lines |
| Elements with a decision | A [decision](#decisions) is linked to the element or its group, and isn’t outdated |
| Calls with failure handling | A timeout, retry, circuit breaker, fallback or bulkhead is written on the arrow, or is a property of who calls, as in `Orders@{ timeout: 2 s }` |

- **“Not said” is no 0.** When a diagram names no protocol, it doesn’t mean that there is none.
- **There is no score,** and nothing is called good or bad. A gateway is meant to lead to many. What is too much, only your team can say.
- **From one version to the next:** the [comparison](#compare) shows the numbers that changed, before and now, and its report has all twelve.

## Queues in figures

A queue keeps messages while nobody processes them. How long does it take to catch up afterwards? **Work out how fast a queue catches up**, in the review or in the command palette, tells you. Type some figures and see at once what follows:

| You say | For example | What it means |
| --- | --- | --- |
| `incoming` | `200/s` | How fast messages come in, all the time |
| `capacity` | `500/s` | How fast they can be processed |
| `outage` | `10 min` | How long nothing is processed |
| `retention` | `7 days` | How long the queue keeps a message |
| `catch-up` | `5 min` | A goal: the time to catch up, once processing is back |
| `recovery` | `20 min` | A goal: the time until it is all over, from the start of the outage |

With these figures, 120,000 messages wait after the outage. They are worked off at 300 a second, so it takes 6 min 40 s to catch up. That is too long for the 5 minutes, which would need a capacity of 600 a second, or an outage of at most 7 min 30 s. After 16 min 40 s it is all over, in time for the other goal.

Trying figures changes nothing. **Write into the diagram** keeps them there as properties, and one undo takes them back:

```
Broker@{ shape: h-cyl, label: "Message broker", incoming: 200/s, outage: 10 min, catch-up: 5 min }
Payments@{ capacity: 500/s }
```

- **Who works:** the capacity stands at whoever processes the messages. When several do, each is worked out for itself. When they share the messages, write the capacity of all together at the queue.
- **Two goals, two beginnings:** `catch-up` counts from when processing is back, and `recovery` from the start of the outage. A recovery that is shorter than the outage can’t be met by any capacity, and it says so.
- **What isn’t said is no 0.** The list names what is missing, and never guesses what isn’t clear, such as a number without a unit or `5.000/s`.
- **As a rule:** a [ruleset](#rulesets) or an assumption of a [decision](#decisions) can ask for it, as in `every queue must catch up within 5 min after an outage of 10 min`. Then it is checked with every change, also on the [command line](#command-line).
- **From a failure:** when the messages of a queue pile up in [What if this fails?](#what-if-this-fails), it says how many, and leads here.

It takes for granted that messages keep coming in at the same speed, that each is as much work as the others, and that processing is back at full speed at once. So take the figures of a busy hour, and measure what can really be processed.

## Questions about a queue

A queue is quickly drawn, and leaves a lot open. **Answer questions about the queue**, in the review or in the command palette, asks what changes the design:

| Question | Property | Answers |
| --- | --- | --- |
| Must messages survive a restart? | `durable` | `yes`, `no` |
| What is worse: a message twice, or one that is lost? | `delivery` | `at least once`, `at most once` |
| Does the order of messages matter? | `order` | `none`, `by customer`, `all` |
| What happens to a message that fails again and again? | `on-failure` | `set aside`, `drop`, `wait` |
| How long may processing stand still? | `outage` and others | Your [figures](#queues-in-figures) |
| What does the caller need to hear: accepted, or done? | `caller-needs` | `accepted`, `completed` |

Each answer says what it brings and what it costs, and which patterns help. It goes into the diagram as a property of the queue, where everybody can read it, and one click takes it back:

```
Broker@{ shape: h-cyl, label: "Message broker", durable: yes, delivery: at least once, order: by customer }
```

- **What is still to do:** the editor compares your answers with the drawing. If a message can come twice, each consumer has to say how it notices that. If one is set aside, there has to be a queue for it, and somebody who looks. If the caller needs the result, something has to lead back.
- **Drawn for you:** an outbox, a record of the messages that were had, a dead letter queue or a way back can be added to the drawing. You see it first, with what it does and what is left to decide.
- **How answers go together:** some of them get in each other’s way, such as an order and messages that are set aside. The questions say so.
- **As rules:** **Copy rules that hold these answers** gives you a [ruleset](#rulesets) with them, ready to be saved as a file. From then on, a change that goes against an answer breaks a rule.

The questions only come when you ask for them, and an open one is no finding. Nothing is recommended: the texts are fixed, and the same answers always give the same.

## Rulesets

A ruleset has the architecture standards of a company, in a file of its own. Open it in the review or drop it on the window, and every flowchart is checked against it while you edit. The status bar has the short of it, and the review has each rule. It stays in this browser until you change or remove it, and it is never sent anywhere.

```yaml
architecture:
  name: Example standards
  version: 1

  kinds:
    external: [Customer, Partner]
    gateway: [API Gateway]
    region: [EU, US]

  rules:
    - id: ARCH-001
      description: External traffic must pass through the gateway
      check: every external must go through a gateway
      severity: error

    - id: ARCH-004
      description: Cross-region dependencies require explicit approval
      check: links between regions need approval
      severity: warning
```

A description alone can’t be checked, so each rule has a `check`:

| Check | What breaks it |
| --- | --- |
| `every external must go through a gateway` | An arrow that leaves one for anything else first. With `to every service`, only the ways there count. |
| `no external may reach a store` | Any way there, however long, with one case for each store |
| `no web may use a store directly` | An arrow between the two |
| `a failure of every external must not reach every customer` | Each way for a failure to get there. Also `a failure between … and … must not reach …`, as in a [rule](#rules). |
| `every store must have one user` | A second one that uses it. A relay that hands on to a queue isn’t counted. |
| `every consumer must declare idempotent` | One without it, as in `Payments@{ idempotent: true }` |
| `every service must declare tier = gold` | One with another value, or without one |
| `every substitute must declare capacity at least 500` | One that was said to [take over](#who-can-take-over) for another, without the number or with a lower one |
| `Orders must declare peak below 5000` | 5,000 or more, no number, or no value. Also `above`, `at least` and `at most`. |
| `every queue must catch up within 5 min` | One that takes longer by its [figures](#queues-in-figures), or doesn’t give them. Also `… after an outage of 10 min`. Without a time, the goal in the diagram counts. |
| `links between regions need approval` | Each line from one to another |
| `no cycles` | Each way back to the start, with one case for the elements it goes through |

**Kinds.** An element is of a kind when it has it as its class (`Partner:::external`, or `class EU region` for a group) or its type (`Partner@{ type: external }`), or when the ruleset lists its name. Stores and queues are also known [from the drawing](#what-is-a-queue-or-a-store), and with them the consumers and publishers. A word in a label, such as “Order service”, can add to what is looked at, but never says that something is allowed.

**Nothing to check isn’t a pass.** Each rule says what it looked at. One that found nothing of its kind says so, one that can’t be checked is never said to be kept, and elements of no known kind are listed.

**Approvals.** A diagram can’t change the rules, but a single case can be approved in it, with an owner, an end date and a reason. After that day it counts again:

```
%% approved: ARCH-004 for Orders, Payments by Ann until 2027-06-30 because the contract runs out then
```

It approves the case that it names, and no other. Name who it is about and what that leads to, or all elements of a cycle: a smaller cycle in it is another case, and so is one more that shares its elements. A rule is only “Approved” when every case is. With more cycles than can be looked at, it says “Not certain” instead.

An approval that isn’t complete approves nothing: without an owner, an end date or a reason, or with a day that isn’t in the calendar, such as 31 February. The case still counts, and the review says what is wrong and on which line.

The name is only what somebody wrote. The approval that counts is the review of that line, such as in a pull request.

The [comparison](#compare) says which rules a change breaks and which approvals are new, also in its report. Refactorings and other changes say it before you apply them. The file can also be JSON. All of this is about the diagram: that it keeps the rules doesn’t prove that the system does.

## Refactor

Pick an arrow of a flowchart and choose **Refactor…** (<kbd>Alt</kbd>+<kbd>T</kbd>), also with the cursor in its text:

| Refactoring | What it draws |
| --- | --- |
| Send it through a message broker | A broker in between. An outbox, a record of the messages that were had already, and a dead letter queue can be added. It says what is guaranteed then, and what isn’t. |
| Add a circuit breaker | The words on the arrow, as it is a part of the caller, and another answer while it is open |
| Put an anti-corruption layer in between | The layer, in the group of the side that it is on |
| Put a cache in front | A cache that the caller fills (cache-aside), or one that asks itself (read-through) |

You see the new drawing first, with what it does to your [rules](#rules) and to the [review](#review), what changes, and what you have to decide, such as how long messages are kept. These open decisions can go into the diagram as comments (`%% to decide: …`). One undo takes it all back.

Only what makes sense for the arrow is offered: a call to a database can’t go through a broker. It changes the drawing. The system is still yours to change.

## What if this fails?

Pick a shape or an arrow of a flowchart and choose **What if it fails?** (<kbd>Alt</kbd>+<kbd>W</kbd>), also with the cursor in its text. A group fails as a whole, such as a region. An arrow stands for a line that is cut or an answer that doesn’t come in time, and all arrows between two groups can be cut at once.

The canvas and a list show what that can reach, each with its reason and its lines:

| State | Who |
| --- | --- |
| Affected | Those that call it, directly or through others |
| Waiting | A queue whose messages pile up, and those that get no more messages or changes |
| Limited | Those that go on: with a fallback, a cache, a second one of the same kind, or old answers |
| Idle | What works, but isn’t reached any more |

- An arrow is read as a call, except at [queues and stores](#what-is-a-queue-or-a-store): a failure doesn’t go back through a queue. Arrows labelled as replies and lines without an arrow aren’t followed.
- A call that isn’t essential can be marked with your reason, and stops the failure from then on:

```
%% not essential: Notification for Orders because an order is valid without it
```

### Who can take over

A second one of the same kind can be told by its name, such as “Gateway 2” or “Region B”. That is a guess. So the list shows it as “May have another way” and asks you, and **no rule counts on it**. The same goes for a fallback that only its name tells. Your answer goes into the diagram:

```
%% substitute: US for EU because both take every customer
%% no substitute: US for EU because each has customers of its own
```

- **From then on it counts,** also when the two are called something else. It holds in the direction that you say, and only for those that have an arrow to both, as nobody else could change over.
- **What the drawing can tell** stands beside the question: whether both go down with something that they share, such as a database.
- **What it can’t tell** is said there as well: whether the other one does the same, how fresh its data is, whether it can carry both loads, and who changes over. A [ruleset](#rulesets) can ask for what matters to you, such as `every substitute must declare capacity at least 500`.

**Make it a rule** at the end of the list says whom this failure must never reach. The [rule](#rules) goes into the diagram as a comment. From then on it is checked with every change, also on the [command line](#command-line), and it can be an assumption of a [decision](#decisions). Who only waits for messages, or goes on with a fallback, isn’t affected, so that doesn’t break it. If it would only hold because of a name, the rule is “not certain”, and says what to write. To see what a rule rests on, look at the failure here.

To see what the same failure reaches in two versions of a diagram, [compare them](#the-same-failure-in-both-versions).

This isn’t a simulation. How likely a failure is, how long it takes, and what the code does about it, a drawing can’t tell.

## What would break this?

This is the question the other way round. Pick a shape or a group of a flowchart that has to go on, such as your payment service or a whole region, and choose **What breaks it?** (<kbd>Alt</kbd>+<kbd>B</kbd>). The editor looks for the smallest failures that affect it:

| Part of the list | What is in it |
| --- | --- |
| One failure is enough | Each part of which the failure alone does it. A group is listed when none of its parts does it alone, such as a region that holds both a service and its fallback. |
| Two at once, three at once | Parts that only do it together, such as both copies of a service. Each row says how it goes on when only one of them fails. |
| It would wait | What doesn’t break it, but leaves it without messages or changes |
| What this rests on | What keeps other failures away, and what would be enough if it weren’t so |

**What this rests on** takes back one thing after the other:

- **Said:** what a comment in the diagram says, such as `%% substitute: …` or `%% not essential: …`
- **Guess:** that one can take over for another, because the two are called the same. You can say there whether that is so.
- **Unclear:** whether something is a [queue or a store](#what-is-a-queue-or-a-store), when that isn’t clear

**What is tried** stands below the list: every other part and group alone, then two and three parts at once, where somebody goes on without one of them. Elsewhere, several do no more than each alone. In a very large diagram there can be too many, and then the list says what wasn’t tried. A line that is cut does no more than the failure of what is at its end, so lines have no rows.

An empty list is no proof. The drawing can’t tell whether one can carry the load of two, how old its data is, or what two have in common that nobody has drawn. The search reads the arrows as [What if this fails?](#what-if-this-fails) does, and each row leads there. **Copy as Markdown** gives you all of it as a report.

## Decisions

Architecture Decision Records (ADRs) say why something is built as it is. Open the folder with yours in **Decisions** (<kbd>Alt</kbd>+<kbd>A</kbd>), pick a shape, a group or an arrow, and link one to it. From then on it shows the status, the rationale, the alternatives, the consequences and the assumptions there. The link is a comment in the diagram, so it is still there when the shape is gone:

```
%% decision: ADR-014 for "Message broker"
%% decision: ADR-020 for Orders to Payments
%% decision: ADR-009
```

The last one is about the whole diagram.

**Which of them need another look.** An assumption can be checked when it is written like the check of a [ruleset](#rulesets), at the top of the ADR:

```yaml
---
status: accepted
assumes:
  - Order Service must go through "Message broker" to Payment Service
  - Payment Service must declare confirmation = asynchronous
  - Order Service must declare peak below 5000
revisit: Ordering requirements change
---
```

The values are properties in the diagram, such as `Payments@{ confirmation: asynchronous }`. While you edit, the panel and the status bar say how each decision stands:

| State | Why |
| --- | --- |
| Reconsider | An assumption doesn’t hold in the diagram, or the date in `revisit` has come |
| Outdated | It was superseded, deprecated or rejected, and the diagram still names it |
| Read again | What it is about is gone. In a comparison, also when that was changed and the assumptions are in words. |
| Not certain | A value isn’t given, the date in `revisit` isn’t in the calendar, or the ADR can’t be found or read |
| Holds | All of its assumptions can be checked, and hold |

- **Words can’t be judged.** An assumption such as “The team stays small” is shown to be read, and nothing is claimed about it. That a decision has to be reconsidered doesn’t say that it is wrong.
- **What a diagram doesn’t show** isn’t missing from the system. An assumption about it is “not shown here”.
- **The files stay as they are.** They are Markdown files such as `0014-use-a-broker.md`, as in [MADR](https://adr.github.io/madr/) or as Michael Nygard writes them, and also `Assumptions` and `Revisit when` as headings are understood. They are only read, up to three folders deep, and a copy stays in this browser until you choose **Forget**. After a restart, the browser may ask before the folder can be read again. Until then, the copy is used, and the panel says from when it is.

**What to look at again.** When a decision doesn’t hold any more, its row lists what hangs on it. For one that holds, **What hangs on it** shows the same:

| In the list | Where it is from |
| --- | --- |
| Requirements to confirm again | Tables with your requirements, as below. A rule of theirs that is broken now is named. |
| Other decisions about the same | Those in the folder that assume the same, or something about the same property or the same way. Those that don’t hold either come first. |
| Diagrams and what happens in them | The [project](#project), if it is open: where the same components are drawn, also in sequence diagrams, with the arrows and messages between them |
| What was considered then | The options in the ADR. One of them may fit better now. |

Requirements are read from Markdown tables, in the folder of the decisions or of the project. A table needs a column for the number, one for the requirement and one for the decisions. Others beside them don’t matter:

```markdown
| No. | Requirement | Rule | Decision |
| --- | --- | --- | --- |
| Q3 | The line can be down for 3 days without a loss | ORD-10 | ADR-6 |
```

An ADR can also name them at its top, as in `requirements: [Q3, Q4]`. **Copy this list** gives you all of it as Markdown, such as for the people who have to agree. That something is listed doesn’t say that it is wrong, and what the diagrams don’t show can be affected as well.

The [comparison](#compare) says which decisions a change is against, also when it takes the link out, and so does the preview of a refactoring.

**In a sequence diagram,** a decision is linked to a participant or a message in the same way, and its assumptions are checked against the messages. A sequence shows one scenario, so it can say less than a flowchart:

| In the sequence | What the assumption is then |
| --- | --- |
| A message goes straight to somebody it must not reach, or past the one it has to go through | It doesn’t hold |
| Only a way over several messages leads there | Not certain, as nobody can tell whether these messages belong together |
| All messages are as they should be | It holds here. In another scenario it can still be broken. |
| Somebody doesn’t take part, or it is about a failure or the figures of a queue | Not shown here |

The order of the messages counts, and dotted ones are answers. Participants can have properties as well, such as `participant P@{ type: queue, copies: 3 } as Message broker`.

## Weigh alternatives

For a decision that is still open, choose **Weigh alternatives** in the command palette or in **Decisions**. Up to six alternatives are rated by criteria, from low to high or with yes and no, each with your reason. A criterion is mandatory, with a limit, or has a weight from 1 to 5. While you edit, the dialog says:

- **What is out,** and which mandatory criterion rules it out
- **What comes first,** and on which criteria it is ahead of the next one, and behind
- **What would change it:** each single weight, each rating by one step, and each condition after which another one would be first
- **What is worth a second look,** such as two criteria that may speak of the same need, which then counts twice

There are no totals, as they would look more exact than ratings are.

**A rating can depend on something,** such as “There is a database already”. While that is open, you see what comes out in each case. Where the open diagram says something about it, that is shown beside it, but the answer stays yours.

The example compares three ways to run work in the background. Its ratings are a start and not a truth, so change them to what holds for you.

**Save as an ADR** makes a new file with the status `proposed` and the next number in your folder. It has the options, the reasons, the consequences, and the conditions that the result rests on as [assumptions](#decisions). No other file is changed. The table goes with it, so that it can be read anywhere and opened here again, also after it was changed by hand:

```markdown
| Criterion | Better | Importance | In-memory queue | Database-backed queue | Message broker |
| --- | --- | --- | --- | --- | --- |
| Restart durability | more | mandatory: high | low | high | high if 1, else low |
| Operational complexity | less | 3 | low | medium | high |
| No additional infrastructure | yes | 3 | yes | yes if 2, else no | no |

1. The broker is set up to be durable: **yes**
2. There is a database already: **open**
```

## Compare

**Compare with another version** (<kbd>Alt</kbd>+<kbd>G</kbd>) says what a change to a flowchart does. Choose the version before: the saved one, a [checkpoint](#checkpoints), or another file, such as the one that was approved. It is read once, and the comparison follows as you edit.

- **Rules of the version before.** They are checked in both versions, so a change can’t get around a rule by taking it out, rewriting it, or giving its names to other elements. For each one that is broken, taken out or changed, it says so, with the way that breaks it.
- **Decisions** that have to be reconsidered because of it, or read again.
- **[In numbers](#in-numbers):** which of the twelve changed, and by how much.
- **What stands out** in the [review](#review) now and didn’t before, and exceptions that were added, such as a call that is said not to be essential, or a substitute.
- **Added, removed and changed** elements, groups and links, such as a link that was turned around or an element that moved to another group. The order of the lines and the styles make no difference.
- **What counts as something else,** such as a queue that is none any more, with the reason: the rules and the review go by it.
- **Likely renamed.** An element with a new name but the same label, or the same links, is taken for the same one. That is only likely, so you can say that they are two.

- **What a failure reaches.** The elements whose failure affects others than before, such as a gateway that everything depends on now.
- **In the other diagrams** of a [project](#project), when its folder is open: what they still show as it was before, and who depends on something there now.

**Show both drawings** puts the version before beside this one, or above it when both are wide. What was removed is red in the one before, what was added stands out in this one, and what was changed is blue in both. The two move and zoom together. Mermaid lays out each version by itself, so they don’t show the same spot but the same elements: what is in the middle of one is in the middle of the other. Click a shape in either to choose it in both and open its row. You can go on editing: choose the layout with the text again, and this version follows.

Open a row to see its lines, and how they were before. **Try without it** leaves a new link out of the comparison, so that you see what holds then. Your text stays as it is until you choose **Take it out of the text**.

### The same failure in both versions

With both drawings shown, **What if this fails?** (<kbd>Alt</kbd>+<kbd>W</kbd>) has the failure happen in both. Pick the shape or the arrow in either drawing, or start from a row under **What a failure reaches**. You see how many are affected, waiting, limited or idle in each, and for each element how the failure reached it before and how it does now. **Copy as Markdown** gives that as a report.

- What is new and what was taken out is listed by itself. An element that is only in one version never counts as better or worse off.
- Fewer that are reached can also mean that something isn’t drawn. So the editor counts and names, and doesn’t say which version is better.
- This follows the arrows of two drawings, as [above](#what-if-this-fails). It doesn’t run either system.

### The report

**Copy as Markdown** gives the comparison as a report for a pull request or a review. It says at the top what couldn’t be checked, so that a report without a broken rule isn’t taken for more than it is.

## Checkpoints

**Checkpoints…** in the File menu (<kbd>Alt</kbd>+<kbd>K</kbd>) keeps the diagram as it is now under a name, with the time and a note if you like. This works with every type of diagram.

- **It stays as it is** while you go on. You can change its name and note, but not its text. It counts as kept once the editor has read it again.
- **Compare with it:** the latest ones of a flowchart are offered in the [comparison](#compare), and its report names the checkpoint.
- **Open as a new diagram** gives you a draft of its own. The diagram you have open is kept as another draft, and nothing you do changes the checkpoint.
- **Save as a file** makes a new file with exactly its text. The name of the file says what it is and from when, such as `orders-approved-by-the-board-2026-12-25.mmd`. Nothing about an approval is written into the file, as it would still be there after somebody has changed the text.

Checkpoints are only in the browser that you kept them in, and go when its data is cleared. The editor online and one that you have downloaded each have their own. They don’t prove that anything was approved either: for that, save them as files and keep these where changes are recorded, such as in Git.

## Project

One service is in many diagrams: a shape in the overview, a group in its own diagram, a participant in a sequence. Open the folder that has them in **Project** (<kbd>Alt</kbd>+<kbd>P</kbd>), and pick a shape. You see:

- **Where else it is drawn,** with the file and the line. A click opens that diagram.
- **What depends on it** in all of them together, directly and through others: `Customer`, through `Web shop` and `Checkout`. What depends on a part of it counts as well.
- **What it depends on,** and the [decisions](#decisions) and [rules](#rules) that other diagrams have about it
- **Where the diagrams don’t agree,** such as two values for one `timeout`

The project can have flowcharts and sequence, C4 and architecture diagrams, in `.mmd` files and in Markdown. Diagrams of other types are counted, and those that Mermaid can’t read are named.

**When you change a diagram,** the [comparison](#compare) says what that means for the others. It lists where something still has its old name, is still drawn or has another value, what now depends on what elsewhere, and which decisions and rules of other diagrams to read again. That they differ doesn’t say which one is right.

**What counts as one component.** The first line of a label is its name, and what comes below it is a description. Shapes with the same name are taken for one component. That is a reading, and the panel says so. To be certain, give a shape a name in the panel. It becomes a comment in the diagram:

```
%% component: payment-service for Pay
```

That name counts in place of what is written on the shape. So it links shapes that are called something else, and keeps apart those that are only called the same. Names that many things have, such as “Database”, aren’t linked without it.

- **An arrow is read as a call:** who calls depends on what is called. Who only gets messages goes on without them, so what depends on that one isn’t listed. This is about the drawings, and not about how the system is built.
- **The other files stay as they are.** They are only read, up to eight folders deep, and a copy stays in this browser until you choose **Close it**. After a restart, the browser may ask before the folder can be read again. Until then you see it as it was. Firefox hands over the files of a folder only once: open it again after they have changed.

## Command line

`mermaidac-check.mjs` checks the flowcharts of a whole project by the same code as the editor: the rules in each diagram and a [ruleset](#rulesets) for all of them. It is one file for Node.js 22.15 or newer, and connects to nothing.

The editor doesn’t need it, so it isn’t part of the releases. To use it, [build it from the source](#build-from-source), which puts it into `app\dist`, and keep it with your diagrams.

```
node mermaidac-check.mjs --ruleset architecture/rules.yml docs
```

It looks at `.mmd` and `.mermaid` files and at the `mermaid` blocks in Markdown, and names the file and the line of everything it finds.

| Option | What it does |
| --- | --- |
| `--ruleset rules.yml` | The rules for all flowcharts, in YAML or JSON |
| `--base ../before` | Another checkout of the same folder, as it was before. Only what is new since then makes the check fail |
| `--decisions docs/adr` | Architecture Decision Records, whose [assumptions](#decisions) are checked as well |
| `--requirements requirements.md` | The [requirements](#decisions) that the decisions were made for. A decision to reconsider then names those to confirm again. Without this, tables beside the decisions are read. |
| `--broken variants` | [Broken variants](#broken-variants), which have to break exactly the rules that they name |
| `--fail-on warning` | Warnings make it fail too. With `never`, nothing does |
| `--markdown report.md` | A report for a pull request: what is new, what was there before, and what was changed in each flowchart |
| `--json findings.json` | The same for other programs, with what counts as a queue or a store in each flowchart, and why |
| `--github` | In GitHub Actions: marks the lines in the pull request, and puts the report into the summary of the job |

**It ends with** 0 when nothing makes it fail, with 1 when something does, and with 2 when it couldn’t check, for example because the ruleset has a mistake or there is no diagram at all.

- **With a version before,** its rules hold as well. A pull request can’t get around a rule by taking it out or making it softer. A diagram is found again when its file or its heading has a new name.
- **What couldn’t be checked is always named,** such as a rule with a name that isn’t in the diagram, a rule that is only a description, a line that Mermaid leaves out, or a rule that hangs on something that nobody has said yet, such as [who can take over](#who-can-take-over). These are warnings, and `--fail-on warning` makes them count. A diagram that can’t be read is an error.
- **What is a queue or a store** it [reads as the editor does](#what-is-a-queue-or-a-store). With a ruleset, it tells you what isn’t clear. With a version before, it warns when somebody has said since then that a queue or a store is something else, as that can get around a rule.
- **Only flowcharts are checked,** and in sequence diagrams the [decisions](#decisions) that they name. Diagrams of other types are counted, so that you know about them.
- It is about the drawings. Whether the system is built that way, they can’t tell.

### Broken variants

A rule that never breaks may be well kept, or it may look at nothing. A broken variant shows that it works, and what it is for: it is your design with one mistake in it, and a comment that says which rules that breaks.

```
%% breaks: ORD-01, ORD-07 because the order service sends the event itself
```

Keep them in a folder of their own and name it with `--broken`. Each has to break exactly the rules it names. One that breaks nothing proves nothing, and one that breaks more has a consequence that nobody has written down, so both are errors. The comment only counts for what `--broken` names: a diagram can’t take itself out of a rule.

<details>
<summary><strong>In a pull request, with GitHub Actions</strong></summary>

Keep `mermaidac-check.mjs` in your repository, here in the folder `architecture`, and put this into `.github/workflows/architecture.yml`, with your own folders:

```yaml
name: Architecture
on: pull_request
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/checkout@v7
        with:
          ref: ${{ github.base_ref }}
          path: .before
      - uses: actions/setup-node@v7
        with:
          node-version: 26
      - name: Check the architecture
        run: node architecture/mermaidac-check.mjs --ruleset architecture/rules.yml --base .before --github docs
```

GitHub marks up to ten errors and ten warnings in the files; the summary has all of them.

</details>

<details>
<summary><strong>Anywhere else, with Docker</strong></summary>

The official image of Node.js is enough. The container needs no network, and only reads your files:

```
docker run --rm --network none -v "$PWD:/work:ro" -w /work node:26-alpine node architecture/mermaidac-check.mjs --ruleset architecture/rules.yml docs
```

</details>

## Which type to choose

In the **Templates** window, **By question** starts with what a diagram has to answer. There are 34 questions in six groups, and each is a case from practice, such as *Where can an order fail after it was paid?*, *How long until the town is warned?* or *Who has seen the wrong value?* Each case is drawn in three types that suit it, with the same people and the same words in all three.

| Group | For example |
|---|---|
| Something goes wrong | *Is anybody charged twice when an answer gets lost?* as a sequence, a flowchart and an entity-relationship diagram |
| How long it takes | *What is an application waiting for?* as a Gantt chart, a Kanban board and a swimlane diagram |
| How many, and how much | *Which programs go, and which stay?* as a pie chart, a treemap and a flowchart |
| Who may do what | *What can an app see of me?* as a sequence, a use case diagram and states |
| What belongs together | *What is promised about these data?* as a requirement diagram, a sequence and a flowchart |
| Two places at once | *What stands still when the line is cut?* as an architecture diagram, a Gantt chart and a sequence |

- Each view says how it answers the question, what it shows, what it leaves out and when to choose it. Some say honestly that they can’t answer it. A table compares them. The arrow keys go from one to the next.
- They are three views of one case, not one diagram converted: none can be turned into another without losing something. Nothing here converts your diagram.
- The cases and their figures are examples. They show what a type is good for, and aren’t advice on how to build such a system.
- **In your own words:** change any word, in any language, and all three follow. That stays in this window until you open one. A word is never shortened. If Mermaid has no room for it, as in a small area of a treemap, its field says so, and the text of the diagram has all of it. Numbers that a chart is drawn from, such as the length of a bar, you change in the text after opening it.
- **Open as a new diagram** keeps what you have open as another draft, without a question. **Go back to it** brings you to the same text, with the same part selected.

The page of each diagram type lists the questions that it is used for. You can also describe a task in the search, such as “where a transaction can fail” or “show how long tasks take”. When nothing has these words as you typed them, the editor looks for each word that says something, also in what the types and patterns are for, and shows what may fit. It works with English words.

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

Each pattern says when to use it, what you gain and what it costs. **Compare with** leads to the ones like it, also in other catalogues, and says what the difference is. Parameters, such as the names of the services or the flow of OAuth, change the preview as you type. Names stay as you type them, however long they are. That includes words with a meaning for Mermaid, such as “direction LR” or `<b>`: they are written so that Mermaid takes them for text. Before a diagram is opened or inserted, the editor makes sure that every name you typed is in it, and that Mermaid reads the same parts as with harmless words. Otherwise it doesn’t use it. When something can’t be used, such as a line without a colon or a number out of its range, the field says what and why. Two elements with the same name, such as a client and a service, are drawn as one, and the field says that as well. **New diagram** starts with it. **Insert into my diagram** adds it at the end of the text:

**Guarantees and assumptions.** The 30 patterns that pass messages or changes on, or that deal with failures, also say what they promise and what that takes for granted, as far as it applies: delivery semantics, persistence, ordering, duplicate handling, recovery and the effect for the business. A channel with acknowledgements, for example, delivers at least once, so a task that has to count once needs a check where its result is saved. The refactoring [Send it through a message broker](#refactor) says the same for the parts you choose. No product is named, as settings and limits change: check what holds in your system in the documentation of what you use. The texts were compared in December 2026 with RabbitMQ on [reliability](https://www.rabbitmq.com/docs/reliability) and [confirmations](https://www.rabbitmq.com/docs/confirms), AWS on the [transactional outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) and [queues](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html), the [design of Kafka](https://kafka.apache.org/41/design/design/) and the [Enterprise Integration Patterns](https://www.enterpriseintegrationpatterns.com/patterns/messaging/).

- Where your diagram has an element of the same name already, the pattern links to that one. New elements get names that are still free.
- Nothing that was there changes, and one undo takes the pattern back.
- The types have to match: a class diagram such as Observer goes into a class diagram, a flowchart into a flowchart.

### Anti-patterns

Five shapes to look out for are in the library as well, apart from the patterns: distributed monolith, shared database, chatty services, god service and cyclic dependencies. Each says how to recognise it, why it happens, what it costs and when it is fine, and has patterns as ways out. They can’t be inserted. **Look for it in my diagram** opens the [review](#review) at that finding instead.

## Keyboard shortcuts

On a Mac, use <kbd>Cmd</kbd> instead of <kbd>Ctrl</kbd>.

| Action | Shortcut |
| --- | --- |
| Command palette | <kbd>Ctrl</kbd>+<kbd>K</kbd> |
| New diagram | <kbd>Alt</kbd>+<kbd>N</kbd> |
| In a new diagram: use the example shown in grey | <kbd>Tab</kbd> |
| Open | <kbd>Ctrl</kbd>+<kbd>O</kbd> |
| Save, Save as | <kbd>Ctrl</kbd>+<kbd>S</kbd>, <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> |
| Checkpoints | <kbd>Alt</kbd>+<kbd>K</kbd> |
| Compare with another version | <kbd>Alt</kbd>+<kbd>G</kbd> |
| Refactor an arrow | <kbd>Alt</kbd>+<kbd>T</kbd> |
| What if this fails? | <kbd>Alt</kbd>+<kbd>W</kbd> |
| What would break this? | <kbd>Alt</kbd>+<kbd>B</kbd> |
| Decisions | <kbd>Alt</kbd>+<kbd>A</kbd> |
| Project: a component in all diagrams of a folder | <kbd>Alt</kbd>+<kbd>P</kbd> |
| In a Markdown file: the diagram before, the one after | <kbd>Alt</kbd>+<kbd>Page Up</kbd>, <kbd>Alt</kbd>+<kbd>Page Down</kbd> |
| Comment or uncomment lines | <kbd>Ctrl</kbd>+<kbd>/</kbd> |
| Move lines up or down | <kbd>Alt</kbd>+<kbd>↑</kbd>, <kbd>Alt</kbd>+<kbd>↓</kbd> |
| Split view, editor only, canvas only | <kbd>Alt</kbd>+<kbd>1</kbd>, <kbd>Alt</kbd>+<kbd>2</kbd>, <kbd>Alt</kbd>+<kbd>3</kbd> |
| Zoom to fit | <kbd>Alt</kbd>+<kbd>0</kbd> |
| Go to the shape at the cursor, and back to its text | <kbd>Alt</kbd>+<kbd>Enter</kbd>, <kbd>Enter</kbd> |
| On the canvas: go from shape to shape, through all of them, delete one | Arrow keys, <kbd>Page Up</kbd> and <kbd>Page Down</kbd>, <kbd>Delete</kbd> |
| Edit its label, rename it, go to its next use | <kbd>Alt</kbd>+<kbd>L</kbd>, <kbd>Alt</kbd>+<kbd>R</kbd>, <kbd>Alt</kbd>+<kbd>U</kbd> |
| Go to the next problem, or the previous one | <kbd>F8</kbd>, <kbd>Shift</kbd>+<kbd>F8</kbd> |
| Outline of the diagram, focus on an element | <kbd>Alt</kbd>+<kbd>O</kbd>, <kbd>Alt</kbd>+<kbd>I</kbd> |
| Connect it, delete it | <kbd>Alt</kbd>+<kbd>C</kbd>, <kbd>Alt</kbd>+<kbd>Delete</kbd> |

## Mermaid 13

MermaiDaC is built on Mermaid 13 with every first-party plugin, layout engine and diagram type, all inside the file, so nothing is fetched while you work.

| Feature | How to use it |
| --- | --- |
| All 35 diagram types | Including JSON and YAML, tree views, railroad grammars, event models, Wardley maps, Ishikawa, Cynefin, Venn and ZenUML |
| Layout engines | Layered (Mermaid's default), Compass, Swimlane, ELK, Grid and Tidy tree, in the diagram style menu at the top right of the preview, or `layout:` in a diagram's front matter |
| Hand-drawn look | **Sketch** in the style menu, or `look: handDrawn` |
| Maths | TeX between `$$` signs in a label, typeset by MathJax |
| Icons | Font Awesome 7 in labels (`fa:fa-car`, `far:fa-bell`, `fab:fa-github`), and Font Awesome or Material Design Icons in icon shapes and mindmaps (`A@{ icon: "mdi:database" }`, `::icon(mdi:fire)`) |
| HTML labels | Turn on **HTML labels** in the style menu to use lists, tables and other HTML in labels |
| Text output | **Export > Diagram as text…** |

**Coming from MermaiDaC 1.** Version 1 also offered Mermaid 12; version 2 drops it. Your draft and settings carry over: the Dagre layout becomes Layered, and the Neo look becomes Standard. Mermaid 13 draws most diagrams a little differently from Mermaid 12, but reads the same syntax. See Mermaid's [migration guide](https://github.com/mermaid-js/mermaid/blob/develop/v13/docs/MIGRATION.md) for the details.

## Build from source

You need Windows 10 or later, and an internet connection for the first build. In the project folder, run:

```powershell
.\app\build-MermaiDaC.bat
```

This creates `app\dist\MermaiDaC.html`, and the [command line](#command-line) as `app\dist\mermaidac-check.mjs`. The first build downloads Mermaid and the icon packs listed in `app/third-party/third-party.json`, and every build checks them against their SHA-256. The same sources always give the same file, byte for byte.

| Command | What it does |
| --- | --- |
| `app\build-MermaiDaC.bat` | Builds the editor and the command line |
| `app\build-MermaiDaC.bat C:\path\page.html` | Builds it to another file |
| `app\build-MermaiDaC.bat -FetchOnly` | Only downloads and checks Mermaid and the icon packs |
| `app\check-MermaiDaC.bat` | A quick offline check that the built page draws a diagram, one that needs ELK, the hand-drawn look, maths and icons, and points out a mistyped name (needs Microsoft Edge) |
| `app\check-offline.bat` | Opens the built page in Edge and Firefox with empty profiles, records every connection they try to make, and writes the evidence to `app\dist\MermaiDaC-offline-evidence.md` (needs both browsers) |
| `app\test-MermaiDaC.bat` | Runs all the regression tests on the built page, in a few minutes (needs Microsoft Edge) |
| `app\test-MermaiDaC.bat export` | Runs only the tests with a word in their name |
| `app\test-MermaiDaC.bat "Several tabs"` | Runs one of the suites in `app/tests/suites.json`, which have every test once together. Suites can run at the same time, as each has a browser of its own |
| `app\test-MermaiDaC.bat Themes: still` | Runs tests as for somebody whose system asks for no animations. With `firefox`, they run in Firefox |
| `node app/tests/check-cli.test.mjs` | Tests the built command line (needs Node.js, or the image `node:26-alpine`) |
| `app\same-page.bat tested.html` | Tells whether the built page is the same as a tested one, byte for byte, apart from the version |
| `MermaiDaC.bat` | Serves the project folder and opens the source version of the editor |

## Development

The editor is plain HTML, CSS and JavaScript, with no framework or package manager.

1. Run `app\build-MermaiDaC.bat -FetchOnly` once to download Mermaid and the icon packs.
2. Start `MermaiDaC.bat`. It opens `app/src/MermaiDaC.html` from a local server, which Mermaid's modules need.
3. Edit the files in `app/src/` and reload the page.

| Path | Contents |
| --- | --- |
| `app/src/` | The editor's page, styles, code and logo. The checks of an architecture are in `checks.js`, which the command line in `check-cli.mjs` uses as well |
| `app/tests/` | The regression tests |
| `app/third-party/` | The list of third-party files with their checksums, and licence notices |
| `app/patches/` | Our changes to the layout engine ELK, which make it faster with the same results; the build applies them |
| `app/dist/` | The built page (not in the repository) |
| `.github/workflows/` | The workflows that test each change, build a release and put it online |

**The regression tests** open the built page in Microsoft Edge, offline, and use it as a person would. They cover all 44 templates in light and dark mode, what the editor says about each diagram type, every pattern in every variant, by itself and inserted into a diagram, every question in every view, every theme, look and layout engine, every export, drafts, files and Markdown, recovery from errors, and edits that overtake a render. They also measure how long it takes from the last edit in a large diagram to its preview, and how long the page is held up meanwhile. GitHub runs them on every push to `main` and every pull request, with all suites at the same time, once more without animations, and in Firefox where they are made for it. A push to the branch `test` does the same for work that isn’t finished. A test belongs to a suite by the word before the colon in its name, and a new word has to be added to `app/tests/suites.json`. A new template needs a line in `app/tests/MermaiDaC.tests.js` and its description in `app/src/types.js`; the tests fail without them, and also when a new version of Mermaid brings a type that has none.

**Performance targets.** The tests measure the time from an edit to its finished preview, and fail when the median of five is above its target. The targets are for a laptop with an Intel Core i7-1065G7, and are scaled by how fast the computer is at that moment.

| Diagram | Target | Measured for this version |
| --- | --- | --- |
| 10 elements | 250 ms | 140 ms |
| 300 elements, 300 links | 400 ms | 165 ms |
| ELK, 40 elements, 80 links | 450 ms | 230 ms |
| ELK, 110 elements, 220 links | 1,400 ms | 1,000 ms |

`app\test-MermaiDaC.bat "Performance: targets"` shows them for your computer. Run it with nothing else running.

**To change the Mermaid version,** edit the package's address, SHA-256 and folder in `app/third-party/third-party.json`, and the path in `ENGINE_SRC` in `app/src/MermaiDaC.js`; icon packs are listed the same way, and in `ICON_PACKS`. The build stops if they don't match. Rename `mermaid-max-<version>-notices.txt` to the new version too, after checking that it still covers what Mermaid's own notices leave out. The build stops if a change in `app/patches/` doesn't fit the new version: then look at each one again, and compare drawings with and without it.

<details>
<summary><strong>Make a release</strong></summary>

1. Set `VERSION` in `app/src/MermaiDaC.js`, for example to `2.28.0`, then commit and push. If all tests have passed on the page before that, they needn't run here again: `app\same-page.bat` shows that only the version is different. GitHub runs them in any case.
2. Tag that commit and push the tag:

   ```powershell
   git tag v2.28.0
   git push origin v2.28.0
   ```

3. GitHub waits for the tests of that commit, builds the page, checks it, records that it needs no connection, and attaches the page to a draft release. Review the draft under **Releases**, then publish it.
4. Publishing also puts that page [online](https://konstantinos-mavridis.github.io/MermaiDaC/), unless it is a prerelease.

The workflow stops if the tag doesn't match `VERSION`, or if the page fails a check or a test.

</details>

## Licence

Copyright (C) 2026 Konstantinos Mavridis

MermaiDaC is free software under the [GNU Affero General Public License, version 3](LICENSE) only. You may use, share and change it. If you pass on a changed version, or let others use one over a network, you must offer them its source code under the same licence. It comes without any warranty.

**Your diagrams are yours.** The licence covers the editor, not what you make with it.

MermaiDaC includes [Mermaid](https://github.com/mermaid-js/mermaid) (MIT) with the libraries inside it, among them MathJax (Apache 2.0) and elkjs (passed on under the GPL 3.0), and the Font Awesome Free (CC BY 4.0) and Material Design (Apache 2.0) icons, each under its own licence. To read them all, click the logo in the editor and choose **Licences**. MermaiDaC is an independent project, not affiliated with the Mermaid project.
