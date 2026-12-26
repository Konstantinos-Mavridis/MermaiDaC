/* Copyright (C) 2026 Konstantinos Mavridis - SPDX-License-Identifier: AGPL-3.0-only

   What each type of diagram is for and how it is written. The gallery in MermaiDaC.js shows it beside the
   example with the same id in TEMPLATES there:

     id: {
       title     the name of the type
       tag       what tells it from others with the same title, or the type that a layout or look is for
       purpose   what it shows, in one sentence
       also      other words that people use for such a task, only for the search
       use       when it is the right one
       first     the first line, and what to know about it
       how       lines that can follow it, each with what it does
       note      what is good to know
       see       others to compare it with: [id, what is different there]
       beta      true when it is also written with -beta, as in older versions of Mermaid
     }

   `first` and the lines of `how`, one after the other, are a diagram that Mermaid reads without a warning. A
   test makes sure of that, and that no type of Mermaid is missing. */
const DiagramTypes = (() => {
  'use strict';

  const TYPES = {
    /* ---------- Flowcharts ---------- */
    flowchart: {
      title: 'Flowchart',
      purpose: 'Boxes and arrows, for anything with steps, decisions or connections.',
      also: 'process steps workflow algorithm decision approval branches path procedure instructions connections',
      use: ['A process, an algorithm or a decision with its branches', 'An overview of a system: its parts, and what calls what', 'Anything that has no type of its own'],
      first: ['flowchart LR', 'The first line. LR draws from left to right, TB from top to bottom. graph is an older word for it.'],
      how: [
        ['A[Cart] --> B[Pay]', 'Two boxes and an arrow. A and B are their names, and the brackets have the words to show.'],
        ['B --> C{Paid?}', 'A decision. (round), ([a pill]) and [(a database)] are other shapes.'],
        ['C -->|yes| D([Done])', 'Words on an arrow'],
        ['C -.->|no| B', 'A dotted arrow. ==> is a thick one.'],
        ['subgraph Shop\n  A\n  B\nend', 'A frame around some of them']
      ],
      note: 'With many boxes it gets hard to follow. Put them into groups, or draw one overview and a diagram for each part.',
      see: [['swimlane', 'shows who does each step'], ['sequence', 'shows the order in time, between a few participants'], ['state', 'shows what one thing can be, instead of what is done'], ['block', 'keeps every box where you put it']]
    },
    swimlane: {
      title: 'Swimlane diagram',
      purpose: 'A process in lanes, one for each team, role or system.',
      also: 'responsible responsibility team teams department handover process',
      use: ['A process that goes from one team to another', 'Who is responsible for which step', 'Where work waits because it is handed over'],
      first: ['swimlane LR', 'The first line. The steps go from left to right.'],
      how: [
        ['subgraph Customer\n  ask[Report a problem]\nend', 'A lane with a step in it'],
        ['subgraph Support\n  fix[Solve it]\nend', 'The next lane'],
        ['ask --> fix', 'An arrow, also from one lane to another']
      ],
      note: 'It is written like a flowchart. Each subgraph becomes a lane.',
      see: [['flowchart', 'the same without lanes'], ['sequence', 'shows the messages between those who take part'], ['kanban', 'shows how far each task is']]
    },
    // Flowcharts with another layout or look, or with more in their labels
    'icons-math': {
      title: 'Icons and formulas', tag: 'Flowchart',
      purpose: 'Icons and maths in the labels of a diagram.',
      use: ['To make things easier to recognise', 'Formulas in a process or a model', 'Logos of products and services'],
      first: ['flowchart LR', 'Any flowchart'],
      how: [
        ['A@{ icon: "fa:user", form: "circle", label: "Visitor" }', 'An icon as a shape. Font Awesome and Material Design Icons are included.'],
        ['B["fa:fa-store Shop"]', 'An icon in front of the words'],
        ['C["$$a^2 + b^2 = c^2$$"]', 'A formula in TeX, between two pairs of dollar signs'],
        ['A --> B --> C', 'They are connected as always']
      ],
      note: 'Both work here without a connection. Another tool may have to load them, or not know them.',
      see: [['flowchart', 'all about shapes and arrows'], ['architecture', 'has icons for services']]
    },
    'layout-elk': {
      title: 'ELK layout', tag: 'Flowchart',
      purpose: 'A flowchart that another layout engine places, the Eclipse Layout Kernel.',
      use: ['When lines cross in the standard layout, or something ends up in an odd place', 'Large flowcharts: try both, and keep the one that is easier to read'],
      first: ['---\nconfig:\n  layout: elk\n---\nflowchart TD', 'The layout goes above the first line, between two rows of dashes.'],
      how: [
        ['ui[Web] --> api[API]', 'The rest is a flowchart like any other'],
        ['api --> orders[Orders] & search[Search]', 'One arrow to each of two boxes']
      ],
      note: 'It isn’t always better, only different. State, class, ER, requirement, use case and agent flow diagrams can have it too. You can choose it for all diagrams in the diagram style menu as well. In the text, others who open the file have it too. The word flowchart-elk instead of flowchart does the same.',
      see: [['flowchart', 'with Mermaid’s own layout'], ['layout-grid', 'where you place the boxes yourself']]
    },
    'layout-grid': {
      title: 'Grid layout', tag: 'Flowchart',
      purpose: 'A flowchart where you choose the row and the column of each box.',
      use: ['When the place means something, such as a layer or a team', 'So that nothing moves when you add a box'],
      first: ['---\nconfig:\n  layout: grid\n---\nflowchart LR', 'The layout goes above the first line, between two rows of dashes.'],
      how: [
        ['web[Web]@{ row: 1, column: 1 }', 'A box in the first row and column'],
        ['api[API]@{ row: 1, column: 2 }', 'The one beside it'],
        ['db[(Data)]@{ row: 2, column: 2 }', 'And the one below that'],
        ['web --> api --> db', 'Arrows as always']
      ],
      note: 'You decide where the boxes are, also when that leaves gaps. The lines find their way around them.',
      see: [['block', 'a type of its own for rows and columns'], ['flowchart', 'places everything by itself'], ['layout-elk', 'for large flowcharts']]
    },
    'layout-tidy': {
      title: 'Tidy tree layout', tag: 'Flowchart',
      purpose: 'A flowchart as a tree, where all lines from a box leave at one point.',
      use: ['Who reports to whom', 'A product and its parts, or a goal and its tasks', 'Any flowchart where each box has only one above it'],
      first: ['---\nconfig:\n  layout: tidy-tree\n---\nflowchart TB', 'The layout goes above the first line, between two rows of dashes.'],
      how: [
        ['lead[Lead] --> dev[Development] & design[Design]', 'One box above two others'],
        ['dev --> web[Web] & apps[Apps]', 'And the next level']
      ],
      note: 'A mindmap is laid out this way by itself, so there it changes nothing.',
      see: [['mindmap', 'has branches to both sides'], ['flowchart', 'with Mermaid’s own layout'], ['tree', 'for files and folders']]
    },
    sketch: {
      title: 'Hand-drawn look', tag: 'Flowchart',
      purpose: 'A diagram that looks as if it was drawn by hand.',
      use: ['Ideas and drafts, to say that nothing is final', 'Slides and workshops'],
      first: ['---\nconfig:\n  look: handDrawn\n---\nflowchart LR', 'The look goes above the first line, between two rows of dashes.'],
      how: [
        ['idea([Idea]) --> test{Do users like it?}', 'The rest is a flowchart like any other'],
        ['test -->|yes| build[Build it]', 'Words on an arrow']
      ],
      note: 'State, class, ER, C4, block and kanban diagrams, mindmaps and some others can have this look too, but not every type. You can also turn it on for all of them in the diagram style menu.',
      see: [['flowchart', 'in the standard look'], ['mindmap', 'to collect the ideas first']]
    },

    /* ---------- Behaviour & interaction ---------- */
    sequence: {
      title: 'Sequence diagram',
      purpose: 'Who sends what to whom, in the order in which it happens.',
      also: 'request requests message messages call calls reply response communication interaction talk protocol login',
      use: ['A call through several services, such as a sign-in or a payment', 'A protocol with its replies', 'To find replies and errors that nobody has thought of'],
      first: ['sequenceDiagram', 'The first line. Time goes from top to bottom.'],
      how: [
        ['actor C as Customer', 'Somebody who takes part, drawn as a person'],
        ['participant S as Shop', 'The same, drawn as a box'],
        ['C->>S: Order', 'A message'],
        ['S-->>C: Confirmation', 'A reply, with a dotted line'],
        ['alt Sold out\n  S-->>C: Sorry\nelse In stock\n  S->>S: Pack it\nend', 'Either one or the other. loop, opt and par are written the same way.'],
        ['Note over C,S: Within a day', 'A note']
      ],
      note: 'With many participants it gets wide. Leave out those that only pass messages on.',
      see: [['zenuml', 'is written like a program'], ['flowchart', 'shows steps and decisions, without a time axis'], ['eventmodeling', 'shows screens, commands and events'], ['state', 'shows one participant from the inside']]
    },
    zenuml: {
      title: 'ZenUML sequence',
      purpose: 'A sequence of calls that is written like a program.',
      also: 'method calls code',
      use: ['Calls inside other calls', 'When you think of methods and return values rather than of arrows', 'To explain what a piece of code does'],
      first: ['zenuml', 'The first line'],
      how: [
        ['title Place an order', 'A title'],
        ['Client->Shop.order(cart) {\n  Stock.reserve(cart)\n  return number\n}', 'A call, with the calls inside it and what it returns'],
        ['if(paid) {\n  Mail.send(receipt)\n}', 'Only when something is so. while and try are written the same way.']
      ],
      note: 'The participants come from the calls, so you don’t have to list them first.',
      see: [['sequence', 'the same with arrows, notes and more kinds of blocks'], ['class', 'shows the classes behind the calls']]
    },
    state: {
      title: 'State diagram',
      purpose: 'The states that one thing can be in, and what takes it from one to the next.',
      also: 'status lifecycle phase transition',
      use: ['The life of an order, a ticket or a device', 'How a screen or a component behaves', 'To find states that nothing leads out of'],
      first: ['stateDiagram-v2', 'The first line'],
      how: [
        ['[*] --> Draft', 'Where it begins'],
        ['Draft --> Sent : submit', 'A change, and what causes it'],
        ['state Sent {\n  [*] --> Waiting\n  Waiting --> Read\n}', 'States inside a state'],
        ['Sent --> [*] : close', 'Where it ends'],
        ['note right of Draft : Nobody else sees it', 'A note']
      ],
      note: 'Draw one thing at a time. An order and its payment are two diagrams.',
      see: [['flowchart', 'shows what is done, instead of what something is'], ['sequence', 'shows several things that talk to each other'], ['class', 'shows what it consists of']]
    },
    journey: {
      title: 'User journey',
      purpose: 'The steps that a person goes through, and how good each of them feels.',
      also: 'customer experience satisfaction feeling',
      use: ['What it is like to use a product or a service', 'Where people get stuck or give up', 'As a start for a workshop'],
      first: ['journey', 'The first line'],
      how: [
        ['title Buying a ticket', 'A title'],
        ['section At the station', 'A part of the journey'],
        ['Find the machine: 2: Traveller', 'A step, its score from 1 to 5, and who takes part'],
        ['Pay by card: 5: Traveller, Bank', 'Several are separated by commas']
      ],
      note: 'The scores are only as good as what they rest on. Say where they come from.',
      see: [['usecase', 'shows what people can do, without an order'], ['timeline', 'shows what happened when'], ['flowchart', 'shows the ways through, with decisions']]
    },
    usecase: {
      title: 'Use case diagram',
      purpose: 'Who uses a system, and what they can do with it.',
      also: 'user users actor role goal feature features scope',
      use: ['What belongs to a system and what doesn’t, agreed with those who use it', 'Which roles there are, and what each of them does', 'As a list of contents for requirements'],
      first: ['usecase', 'The first line'],
      how: [
        ['actor Member("Member")', 'A person or another system'],
        ['systemBoundary shop["Shop"]\n  Order("Order")\n  Pay("Pay")\nend', 'The system, with what can be done in it'],
        ['Member --> Order', 'Who does what'],
        ['Order ..> : include Pay', 'Ordering always includes paying. extend is for what can be added.']
      ],
      note: 'It doesn’t show in which order things happen. Use a sequence or a flowchart for that.',
      see: [['journey', 'shows the steps of one person, in order'], ['requirement', 'says exactly what has to be fulfilled'], ['c4', 'shows the systems behind it']]
    },
    agentflow: {
      title: 'Agent flow',
      purpose: 'The steps of an AI agent: what goes in, which tools it calls and what it decides.',
      also: 'llm agent tools assistant',
      use: ['To design an agent, or to explain one', 'Which tools and documents it may use', 'Where it decides, and where a person should'],
      first: ['agentflow TB', 'The first line. TB draws from top to bottom.'],
      how: [
        ['flow agent["Support agent"]\n  ask["Question"]@{ shape: input }\n  find["Find an answer"]@{ shape: task }\n  docs["search_docs"]@{ shape: tool }\n  sure["Sure?"]@{ shape: decision }\n  ask --> find --> docs --> sure\nend', 'An agent with its steps. The shape says what each one is: also action and refdoc.']
      ],
      note: 'It shows what the agent is meant to do. A model can still decide otherwise.',
      see: [['flowchart', 'for processes without an agent'], ['sequence', 'shows the calls in their order'], ['swimlane', 'shows what people and systems do']]
    },

    /* ---------- Structure & data ---------- */
    class: {
      title: 'Class diagram',
      purpose: 'Classes with their fields and methods, and how they depend on each other.',
      also: 'classes objects domain model inheritance design code',
      use: ['The design of a module, before or after it is written', 'The terms of a subject and how they belong together', 'Interfaces, and what implements them'],
      first: ['classDiagram', 'The first line'],
      how: [
        ['class Order {\n  +String number\n  +total() Money\n}', 'A class with a field and a method. + is public, - is private.'],
        ['Order "1" *-- "1..*" Line', 'A whole and its parts, with how many there are'],
        ['Payment <|-- CardPayment', 'Inheritance. The arrow points at the general one.'],
        ['Order ..> Payment : uses', 'One depends on the other'],
        ['<<interface>> Payment', 'What kind of class it is']
      ],
      note: 'Show what matters for the question at hand. All fields of all classes are easier to read in the code.',
      see: [['er', 'shows tables and keys instead of classes'], ['c4', 'shows systems and services instead of code'], ['state', 'shows how one of them changes']]
    },
    er: {
      title: 'Entity-relationship diagram',
      purpose: 'What data is about, such as customers and orders, and how it belongs together.',
      also: 'database tables data model relationships entity foreign key schema',
      use: ['The design of a database', 'What a system has to know, agreed with others', 'To find missing keys and relations that aren’t clear'],
      first: ['erDiagram', 'The first line'],
      how: [
        ['CUSTOMER ||--o{ ORDER : places', 'A customer has any number of orders, and an order has one customer'],
        ['ORDER ||--|{ LINE : contains', 'An order has at least one line'],
        ['CUSTOMER {\n  uuid id PK\n  string email UK\n}', 'Columns with their types. PK is the key, FK the key of another one, and UK is unique.']
      ],
      note: 'The ends say how many: || is exactly one, o| none or one, |{ one or more and o{ any number.',
      see: [['class', 'shows methods as well'], ['json', 'shows one document with its values'], ['c4', 'shows which systems have the data']]
    },
    requirement: {
      title: 'Requirement diagram',
      purpose: 'Requirements, what fulfils them and how that is checked.',
      also: 'trace traceability test verify compliance specification',
      use: ['When you have to show that nothing was forgotten', 'How requirements follow from each other', 'Where safety or the law asks for evidence'],
      first: ['requirementDiagram', 'The first line'],
      how: [
        ['requirement signIn {\n  id: R1\n  text: "Users sign in with two factors."\n  risk: high\n  verifymethod: test\n}', 'A requirement, with its risk and how it is checked'],
        ['element identity {\n  type: service\n}', 'Something that was built, or a document'],
        ['identity - satisfies -> signIn', 'What fulfils it. verifies, derives, refines, contains, copies and traces are the others.']
      ],
      note: 'It shows what somebody has claimed. Whether a requirement is met, the test says and not the drawing.',
      see: [['usecase', 'shows what people want to do, in less detail'], ['class', 'shows how it is built']]
    },
    c4: {
      title: 'C4 diagram',
      purpose: 'A software system at one level of detail, from what surrounds it down to its parts.',
      also: 'architecture context container component software landscape',
      use: ['To show a system to somebody who doesn’t know it', 'What is inside a system and what isn’t', 'Several diagrams of one system that fit together'],
      first: ['C4Context', 'The first line says the level: C4Context, C4Container, C4Component, C4Dynamic or C4Deployment.'],
      how: [
        ['Person(customer, "Customer")', 'A person'],
        ['System(shop, "Shop", "Sells tickets")', 'A system, and what it does'],
        ['System_Ext(bank, "Bank")', 'One that belongs to somebody else'],
        ['Rel(customer, shop, "Uses", "HTTPS")', 'Who uses what, and how'],
        ['Rel(shop, bank, "Takes payments with")', 'Another one']
      ],
      note: 'Stay at one level in each diagram. A container is something that runs, such as an app or a database, and not only a Docker container.',
      see: [['c4-beta', 'the same model in a new notation'], ['architecture', 'shows where services run, with icons'], ['flowchart', 'has no rules, so everything is possible']]
    },
    'c4-beta': {
      title: 'C4 diagram', tag: 'Beta',
      purpose: 'The C4 model in a new and shorter notation, with parts inside each other.',
      use: ['To try the new notation out', 'Systems with many parts, where the brackets show what belongs where'],
      first: ['c4-beta container', 'The first line, with the level: context, container, component, dynamic or deployment.'],
      how: [
        ['person customer "Customer"', 'A person: the name to use in the text, and the words to show'],
        ['softwareSystem shop "Shop" {\n  container web "Web shop" "Sells tickets" "React"\n}', 'A system with a part in it: its words, what it does and what it is made with'],
        ['customer --> web : "Buys a ticket"', 'Who uses what']
      ],
      note: 'Mermaid 13 draws it, but doesn’t describe it in its documentation yet. It can still change, and other tools may not know it. For a document that has to last, use the other C4 notation.',
      see: [['c4', 'the notation that is documented'], ['architecture', 'shows where services run, with icons']]
    },
    architecture: {
      title: 'Architecture diagram', beta: true,
      purpose: 'Services in the cloud or in a network, in groups and with icons.',
      also: 'cloud deployment infrastructure servers network hosting',
      use: ['Where services run, and what connects them', 'Cloud accounts, networks and deployments', 'An overview for those who operate it'],
      first: ['architecture', 'The first line'],
      how: [
        ['group cloud(cloud)[Cloud]', 'A frame: its name, an icon and the words to show'],
        ['service web(internet)[Web]', 'A service, written the same way'],
        ['service api(server)[API] in cloud', 'One that is in a group'],
        ['web:R --> L:api', 'From the right side of one to the left side of the other']
      ],
      note: 'The sides, L, R, T and B, also decide where a service is placed. cloud, database, disk, internet and server are built in, and other icons are written as in mdi:home.',
      see: [['c4', 'shows what the parts do, instead of where they run'], ['block', 'has rows and columns, without icons'], ['flowchart', 'places everything by itself']]
    },
    block: {
      title: 'Block diagram', beta: true,
      purpose: 'Blocks that stay where you put them, in rows and columns.',
      also: 'layout hardware layers fixed',
      use: ['The layers of a system', 'When a flowchart moves things to where you don’t want them', 'Devices, boards and other things with a fixed layout'],
      first: ['block', 'The first line'],
      how: [
        ['columns 3', 'How many there are in a row'],
        ['a["Web"] b["API"] c[("Data")]', 'Three blocks, from left to right'],
        ['d["Platform"]:3', 'One that is three columns wide'],
        ['a --> b', 'An arrow between two of them']
      ],
      note: 'You do the layout yourself. space leaves a place empty.',
      see: [['flowchart', 'does the layout for you'], ['architecture', 'has icons, and groups for networks'], ['packet', 'shows fields by their bits']]
    },
    packet: {
      title: 'Packet diagram', beta: true,
      purpose: 'The fields of a network packet or a file header, bit by bit.',
      also: 'bits bytes header binary protocol fields',
      use: ['Protocols and binary formats', 'Registers and flags', 'To see whether a bit was forgotten'],
      first: ['packet', 'The first line'],
      how: [
        ['title UDP header', 'A title'],
        ['0-15: "Source port"', 'A field with its first and its last bit'],
        ['16-31: "Destination port"', 'The next one. No bit may be left out.'],
        ['+16: "Length"', 'Or only how many bits it has']
      ],
      note: 'There are 32 bits in a row, as in most standards for the internet.',
      see: [['block', 'for things that have no bits'], ['json', 'shows data that is text']]
    },
    json: {
      title: 'JSON document',
      purpose: 'A JSON document as boxes inside each other.',
      also: 'data payload object',
      use: ['What a request or a response looks like', 'A configuration that others have to understand', 'To see what is inside what'],
      first: ['json', 'The first line. After it comes the document.'],
      how: [['{ "order": 1042, "items": [ { "sku": "A1", "qty": 2 } ] }', 'Any JSON. Objects and lists become boxes.']],
      note: 'It shows one example with its values, and not which fields may be left out.',
      see: [['yaml', 'the same for YAML'], ['class', 'shows the types behind it'], ['er', 'shows how records belong together'], ['tree', 'shows names without values']]
    },
    yaml: {
      title: 'YAML document',
      purpose: 'A YAML document as boxes inside each other.',
      also: 'configuration settings',
      use: ['Configurations, such as for Kubernetes or a pipeline', 'To explain a file to somebody who doesn’t write YAML', 'To see where an indentation is wrong'],
      first: ['yaml', 'The first line. After it comes the document.'],
      how: [['service: orders\nports: [8080, 9090]', 'Any YAML. Lists and what is indented become boxes.']],
      note: 'Take passwords and keys out before you show a real file.',
      see: [['json', 'the same for JSON'], ['tree', 'shows names without values']]
    },

    /* ---------- Hierarchies ---------- */
    mindmap: {
      title: 'Mindmap',
      purpose: 'A topic with its branches, to collect ideas and put them in order.',
      also: 'brainstorm ideas notes topics',
      use: ['Notes, and ideas from a meeting', 'What a subject or a document consists of', 'An overview before the details'],
      first: ['mindmap', 'The first line'],
      how: [
        ['  root((Trip))', 'The topic, in a circle'],
        ['    Travel\n      Train\n      Hotel', 'Its branches. What is further to the right belongs to the line above it.'],
        ['    [Costs]', 'Brackets make a box, as in a flowchart']
      ],
      note: 'There is no order and there are no arrows. When these matter, take a flowchart.',
      see: [['tree', 'is stricter, such as for files'], ['layout-tidy', 'the same idea as a flowchart, from the top down'], ['treemap', 'shows how large the parts are'], ['ishikawa', 'collects the causes of a problem']]
    },
    tree: {
      title: 'Tree view', beta: true,
      purpose: 'Folders and files, or anything else where one is inside the other.',
      also: 'folder folders directory directories file files structure hierarchy',
      use: ['The files of a project, in its README', 'Menus and the pages of a site', 'Lists where things contain other things'],
      first: ['treeView', 'The first line'],
      how: [
        ['project/\n    src/\n        main.ts\n    README.md', 'What is further to the right is inside the line above it. A slash at the end makes it a folder.']
      ],
      note: 'Show the folders that matter. A complete list is quickly out of date.',
      see: [['mindmap', 'for ideas, with branches to both sides'], ['json', 'shows values as well'], ['treemap', 'shows how large each one is']]
    },
    treemap: {
      title: 'Treemap', beta: true,
      purpose: 'The parts of a whole as areas: the larger the number, the larger the box.',
      also: 'size proportion share budget space hierarchy',
      use: ['What a budget or a disk is used for', 'Many parts in groups, where a pie would be too full', 'To see what takes up the most'],
      first: ['treemap', 'The first line'],
      how: [
        ['"Home"\n  "Rent": 900\n  "Power": 120', 'A group with its parts and their numbers'],
        ['"Food"\n  "Shopping": 400', 'Another group']
      ],
      note: 'It shows what is large and what is small. Areas that are nearly the same are hard to tell apart.',
      see: [['pie', 'for a few parts, without groups'], ['sankey', 'shows where the amounts go'], ['xychart', 'compares numbers exactly']]
    },

    /* ---------- Time & change ---------- */
    gantt: {
      title: 'Gantt chart',
      purpose: 'Tasks on a calendar: when each begins, how long it takes and what it waits for.',
      also: 'schedule project plan deadline duration dates tasks milestones',
      use: ['Plans with dates', 'What else is late when one task takes longer', 'Milestones for those who only want the main dates'],
      first: ['gantt', 'The first line'],
      how: [
        ['title Launch', 'A title'],
        ['dateFormat YYYY-MM-DD', 'How you write dates'],
        ['section Build', 'A group of tasks'],
        ['Design :done, d1, 2027-01-04, 5d', 'A task: how far it is, its name in the text, when it begins and how long it takes'],
        ['Code :c1, after d1, 10d', 'One that waits for another'],
        ['Release :milestone, after c1, 0d', 'A milestone']
      ],
      note: 'excludes weekends leaves these days out. The plan moves with its dependencies, but nobody updates it for you.',
      see: [['timeline', 'without lengths and dependencies'], ['kanban', 'shows how far each task is, without dates'], ['flowchart', 'shows only what depends on what']]
    },
    timeline: {
      title: 'Timeline',
      purpose: 'What happened when, or what comes next, in broad strokes.',
      also: 'history events years roadmap chronology',
      use: ['The history of a product or a company', 'The phases of a plan', 'For readers who don’t need every task'],
      first: ['timeline', 'The first line'],
      how: [
        ['title Our history', 'A title'],
        ['section The first years', 'A period'],
        ['2020 : Founded : First customer', 'A point in time, and what happened'],
        ['2021 : Second office', 'The next one']
      ],
      note: 'All points are equally far apart, whether there is a day or a year between them.',
      see: [['gantt', 'shows how long things take'], ['journey', 'shows how each step feels'], ['gitgraph', 'shows the history of code']]
    },
    kanban: {
      title: 'Kanban board',
      purpose: 'Tasks in columns, by how far they are.',
      also: 'board progress backlog sprint',
      use: ['Where a project or a sprint stands', 'A board in a README or a report', 'To explain the steps that every task goes through'],
      first: ['kanban', 'The first line'],
      how: [
        ['todo[To do]\n  t1[Write the text]', 'A column with a task in it'],
        ['done[Done]\n  t2[Choose a name]@{ assigned: Ann, priority: High }', 'A task can say who does it, how urgent it is, and its ticket']
      ],
      note: 'It is a picture of one moment. It doesn’t follow your real board by itself.',
      see: [['gantt', 'shows dates and dependencies'], ['swimlane', 'shows the process and who does what']]
    },
    gitgraph: {
      title: 'Git graph',
      purpose: 'The commits, branches and merges of a repository.',
      also: 'branches history merge release repository',
      use: ['How a team works with branches', 'Releases, hotfixes and cherry-picks', 'To teach Git'],
      first: ['gitGraph', 'The first line. It begins on the branch main.'],
      how: [
        ['commit id: "first"', 'A commit'],
        ['branch feature\ncommit', 'A new branch, and a commit on it'],
        ['checkout main', 'Back to the other branch'],
        ['merge feature tag: "v1.0"', 'The branch goes in, and gets a tag']
      ],
      note: 'It is an example that you write yourself. It isn’t read from your repository.',
      see: [['timeline', 'shows releases without branches'], ['flowchart', 'shows the rules, such as when to merge']]
    },
    eventmodeling: {
      title: 'Event model',
      purpose: 'What people see, what they ask for and what is recorded, one step after the other.',
      also: 'events commands views',
      use: ['To design a system by its events', 'To agree on how it works with people who don’t program', 'Systems with event sourcing or CQRS'],
      first: ['eventmodeling', 'The first line'],
      how: [
        ['tf 01 ui Cart', 'A step: its number, its kind and its name. ui is a screen.'],
        ['tf 02 cmd AddItem', 'A command: what is asked for'],
        ['tf 03 evt ItemAdded', 'An event: what has happened, so its name is in the past'],
        ['tf 04 rmo CartItems', 'A read model: what can be shown from it']
      ],
      note: 'Each kind has a lane of its own: screens at the top, then commands and read models, and events at the bottom.',
      see: [['sequence', 'shows which services call each other'], ['swimlane', 'shows a process by who does it'], ['state', 'shows what one thing can be']]
    },

    /* ---------- Charts ---------- */
    pie: {
      title: 'Pie chart',
      purpose: 'The parts of a whole, as slices.',
      also: 'share shares percentage proportion total',
      use: ['A few shares of one total', 'When it matters that something is about a half or a quarter', 'Reports for everybody'],
      first: ['pie showData', 'The first line. With showData, the numbers are shown as well.'],
      how: [
        ['title Questions this month', 'A title'],
        ['"Billing" : 42', 'A slice with its number. Mermaid works out the percentage.'],
        ['"Delivery" : 28', 'Another one']
      ],
      note: 'Slices of nearly the same size are hard to compare. Bars are better for that.',
      see: [['xychart', 'compares numbers with bars'], ['treemap', 'for many parts, also in groups'], ['sankey', 'shows where each part goes']]
    },
    xychart: {
      title: 'XY chart', beta: true,
      purpose: 'Numbers as bars or lines, on two axes.',
      also: 'numbers trend bars growth sales measure months',
      use: ['How a number changes over time', 'To compare a few things', 'A small chart in a document'],
      first: ['xychart', 'The first line'],
      how: [
        ['title "Tickets sold"', 'A title'],
        ['x-axis [Q1, Q2, Q3, Q4]', 'What is along the bottom'],
        ['y-axis "Thousands" 0 --> 100', 'What is up the side, and from where to where'],
        ['bar [30, 55, 60, 80]', 'Bars, one for each place along the bottom'],
        ['line [25, 50, 65, 85]', 'A line in the same chart']
      ],
      note: 'Begin the axis at 0 for bars. Else small differences look large.',
      see: [['pie', 'shows shares of a total'], ['radar', 'compares many qualities at once'], ['quadrant', 'places things by two qualities']]
    },
    quadrant: {
      title: 'Quadrant chart',
      purpose: 'Things in four fields, placed by two qualities.',
      also: 'priority priorities effort value risk position',
      use: ['What to do first, by value and effort', 'Risks, by how likely and how bad they are', 'Products or suppliers next to each other'],
      first: ['quadrantChart', 'The first line'],
      how: [
        ['x-axis Little effort --> Much effort', 'What it means to be further to the right'],
        ['y-axis Little value --> Much value', 'What it means to be further up'],
        ['quadrant-2 Do it now', 'The name of a field: 1 is at the top right, 2 at the top left, 3 below it and 4 at the bottom right'],
        ['New search: [0.3, 0.8]', 'A thing: how far to the right and how far up, from 0 to 1']
      ],
      note: 'The places look more exact than they mostly are. Say how you arrived at them.',
      see: [['wardley', 'shows what depends on what as well'], ['cynefin', 'sorts problems instead of rating them'], ['xychart', 'for numbers that were measured']]
    },
    sankey: {
      title: 'Sankey diagram', beta: true,
      purpose: 'Where amounts come from and where they go, as bands.',
      also: 'amount amounts money energy budget losses distribution',
      use: ['Money, energy or material that is divided', 'How visitors move through a site', 'What is lost on the way'],
      first: ['sankey', 'The first line'],
      how: [
        ['Salary,Budget,3000', 'From, to and how much'],
        ['Budget,Rent,1200', 'What came in goes on from there'],
        ['Budget,Savings,1800', 'And the rest']
      ],
      note: 'Check the sums yourself: what goes into a point doesn’t have to be what comes out. A name with a comma goes in quotes.',
      see: [['treemap', 'shows how large the parts are, without the way there'], ['pie', 'shows one division only'], ['flowchart', 'shows connections without amounts']]
    },
    radar: {
      title: 'Radar chart', beta: true,
      purpose: 'Several qualities at once, as a shape around a centre.',
      also: 'compare skills ratings profile strengths',
      use: ['The skills of a person or a team', 'Two or three products next to each other', 'To see strengths and gaps'],
      first: ['radar', 'The first line'],
      how: [
        ['axis speed["Speed"], price["Price"], ease["Ease of use"]', 'The qualities. There should be at least three.'],
        ['curve a["Product A"]{4, 2, 5}', 'A shape, with a number for each axis in the same order'],
        ['curve b["Product B"]{3, 4, 3}', 'Another one to compare it with'],
        ['max 5', 'Where the scale ends']
      ],
      note: 'The area depends on the order of the axes. Compare the corners, not the size of the shape.',
      see: [['xychart', 'compares numbers more exactly'], ['quadrant', 'for only two qualities']]
    },
    venn: {
      title: 'Venn diagram', beta: true,
      purpose: 'What groups have in common, as circles that overlap.',
      also: 'overlap common sets intersection',
      use: ['Which customers, skills or features are in both', 'To explain “and”, “or” and “not”', 'Two or three groups'],
      first: ['venn', 'The first line'],
      how: [
        ['set A["Email"]:20', 'A group, with the words to show and its size'],
        ['set B["Chat"]:12', 'Another one'],
        ['union A,B["Both"]:4', 'What is in both of them']
      ],
      note: 'With more than three groups it is hard to read. A table is better then.',
      see: [['treemap', 'for parts that don’t overlap'], ['pie', 'shows shares of a total']]
    },

    /* ---------- Strategy & specialist ---------- */
    wardley: {
      title: 'Wardley map', beta: true,
      purpose: 'What a need rests on, by how visible and how mature each part is.',
      also: 'strategy value chain build evolution',
      use: ['What to build, what to buy and what to leave to others', 'To see which parts are becoming ordinary', 'To talk about strategy with a picture'],
      first: ['wardley', 'The first line'],
      how: [
        ['title Tea shop', 'A title'],
        ['anchor Guest [0.95, 0.60]', 'Who has the need. The numbers are how visible and how mature it is, from 0 to 1.'],
        ['component Tea [0.70, 0.80]', 'A part'],
        ['component Kettle [0.40, 0.35]', 'One that the guest sees less of'],
        ['Guest -> Tea', 'What needs what'],
        ['Tea -> Kettle', 'And what that rests on'],
        ['evolve Kettle 0.60', 'Where it is going']
      ],
      note: 'The first number is the height and the second the way to the right, so it is the other way round than in a quadrant chart.',
      see: [['quadrant', 'without the connections'], ['cynefin', 'is about how to go about a problem'], ['c4', 'shows how a system is built']]
    },
    cynefin: {
      title: 'Cynefin framework',
      purpose: 'Problems, sorted by how clear it is what causes what.',
      also: 'complexity complex chaos decision',
      use: ['To decide how to go about a problem', 'After an incident, or in a retrospective', 'To explain why not everything can be planned'],
      first: ['cynefin', 'The first line'],
      how: [
        ['complex\n  "Users stay away"', 'A domain with a problem: here you try things out'],
        ['clear\n  "Reset a password"', 'Another one: here you do what is known to work. complicated, chaotic and confusion are the others.'],
        ['complex --> clear : "a test has shown why"', 'How a problem moves from one to the other']
      ],
      note: 'Where something belongs is a matter of opinion. The talk about it is often worth more than the picture.',
      see: [['quadrant', 'places things by two qualities'], ['wardley', 'is about parts and how mature they are'], ['ishikawa', 'looks for the causes of one problem']]
    },
    ishikawa: {
      title: 'Ishikawa diagram', beta: true,
      purpose: 'The possible causes of one problem, along the bones of a fish.',
      also: 'cause causes root reason problem fishbone',
      use: ['To look for causes with a team', 'After an incident', 'So that no area is forgotten'],
      first: ['ishikawa', 'The first line'],
      how: [
        ['  Late deliveries', 'The problem comes first. It is the head of the fish.'],
        ['  People\n    No training', 'An area, and a possible cause in it'],
        ['  Process\n    Nobody checks', 'Another one']
      ],
      note: 'It collects what could be a cause. What it was, you still have to find out. It is also called a fishbone diagram.',
      see: [['mindmap', 'collects ideas of any kind'], ['cynefin', 'says how to go about a problem'], ['flowchart', 'shows what led to what']]
    },
    railroad: {
      title: 'Railroad diagram', tag: 'EBNF', beta: true,
      purpose: 'A grammar as tracks: every way through them is something that is allowed.',
      also: 'grammar syntax language parser',
      use: ['The syntax of a language, a format or a command', 'For readers who don’t know the notation of grammars', 'To find mistakes in a grammar'],
      first: ['railroad-ebnf', 'The first line, for a grammar in EBNF'],
      how: [
        ['title "Number"', 'A title'],
        ['number = [ sign ] digit+ ;', 'A rule. What is in square brackets can be left out. + is once or more, and * any number of times.'],
        ['sign = "+" | "-" ;', 'What is written as it is goes in quotes. | is a choice.'],
        ['digit = "0" | "1" ;', 'Every rule ends with a semicolon']
      ],
      note: 'A ? behind something also means that it can be left out. But with two of them in one rule, Mermaid takes all between them for a remark, so brackets are safer.',
      see: [['railroad-abnf', 'for the notation of internet standards'], ['railroad-peg', 'for the notation of parsers'], ['railroad-functions', 'for tracks that a program writes']]
    },
    'railroad-abnf': {
      title: 'Railroad diagram', tag: 'ABNF', beta: true,
      purpose: 'A grammar as tracks, from the notation that internet standards use.',
      use: ['Rules from an RFC, such as for HTTP, addresses or dates', 'When your grammar is in ABNF already'],
      first: ['railroad-abnf', 'The first line, for a grammar in ABNF (RFC 5234)'],
      how: [
        ['title "Email address"', 'A title'],
        ['address = local "@" domain ;', 'A rule, made of two others and an @'],
        ['local = 1*( ALPHA / DIGIT / "." ) ;', '1* is once or more, 2*4 two to four times, and / is a choice'],
        ['domain = 1*( ALPHA / "." ) ;', 'ALPHA is any letter, and DIGIT any digit']
      ],
      note: 'Other than in an RFC, every rule needs a semicolon at its end.',
      see: [['railroad', 'for EBNF, which more people know'], ['railroad-peg', 'for the notation of parsers'], ['packet', 'for formats that are binary']]
    },
    'railroad-peg': {
      title: 'Railroad diagram', tag: 'PEG', beta: true,
      purpose: 'A grammar as tracks, from the notation that many parsers use.',
      use: ['To document a parser that you have written', 'When your grammar is a PEG already'],
      first: ['railroad-peg', 'The first line, for a parsing expression grammar'],
      how: [
        ['title "Sum"', 'A title'],
        ['Sum <- Number ( "+" Number )* ;', 'A rule'],
        ['Number <- "0" / "1" / "2" ;', 'A choice. The first one that fits is taken, so the order counts.']
      ],
      note: 'The tracks don’t show that the order counts. Ranges such as [0-9] aren’t read: write the choices out.',
      see: [['railroad', 'for EBNF, where the order doesn’t count'], ['railroad-abnf', 'for the notation of internet standards'], ['railroad-functions', 'for tracks that a program writes']]
    },
    'railroad-functions': {
      title: 'Railroad diagram', tag: 'Functions', beta: true,
      purpose: 'Railroad tracks written as functions, piece by piece.',
      use: ['When a program writes the diagram', 'When you want to say exactly how the tracks go'],
      first: ['railroad', 'The first line, without the name of a notation'],
      how: [
        ['title "Number"', 'A title'],
        ['number = sequence(\n  optional(terminal("-")),\n  oneOrMore(nonterminal("digit"))\n) ;', 'One after the other: a minus that can be left out, then digits'],
        ['digit = choice(terminal("0"), terminal("1")) ;', 'terminal is what is written as it is, and nonterminal another rule']
      ],
      note: 'It is longer than a grammar, but easy to produce. zeroOrMore is there as well.',
      see: [['railroad', 'shorter, when you write it by hand'], ['railroad-abnf', 'for the notation of internet standards'], ['railroad-peg', 'for the notation of parsers']]
    }
  };

  // The word that a diagram of this type begins with.
  const keywordOf = ({ first: [text] }) => text.split('\n').pop().split(' ')[0];
  // `first` and `how` as one text.
  const sampleOf = ({ first: [text], how }) => [text, ...how.map(([code]) => code)].join('\n');

  return { TYPES, keywordOf, sampleOf };
})();
