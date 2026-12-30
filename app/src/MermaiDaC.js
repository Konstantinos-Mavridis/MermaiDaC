/*! MermaiDaC - Copyright (C) 2026 Konstantinos Mavridis - SPDX-License-Identifier: AGPL-3.0-only */
(() => {
  'use strict';

  const VERSION = '2.28.0';   // a release's tag must match it: v2.28.0

  // The checks need no page, and are in a file of their own: checks.js.
  const { aboutComponent, aboutRoutes, aboutSubstitute, ACCEPTED_AS, affectedBy, allIn, ANSWERS, askedIn, blocksIn, breaksOf, calledSo, change, changesOf, checkRules, checkRuleset, cyclesOf,
    DAY, DECIDED, DECISION_STATES, DECISIONS, decisionsIn, describeError, differencesOf, DIRECTION_WORDS, drawnBy,
    drawnVersion, ELSEWHERE, FINDINGS, findSwallowed, given, guessedLines, inProject, inWords, IS_DIRECTION, isAside, isFixedName, isGeneral, isIn, isLinked, isoDay, isOneSlip,
    isoToday, isQueue, isStore, KIND_WORDS, labelIn, leaving, leftOutOf, lineKinds, lineOf, linesOf, linkPairs, linkWords, lostWords, markWords,
    measuresOf, mermaidBlocks, missedWords, namesIn, notChecked, numberOut, openCases, ORIGINS, POINTERS, projectOf, queuesIn, rateOut, reachOf, readBreaks, readCheck, readConfirmed, readDecision, readInferred, readingOf, readingsIn, readMarks, readNames,
    readRequirements, readRuleset, reportOf, reviewOf, routesFrom, rulesFor, SEVERAL, slowWords, standardsIn, standsFor, syntaxNodes, TABLE_HEAD,
    textsIn, textsOf, timeOut, titleOf, twinsOf, unitsIn, unlikeIn, versionOf, versionWithout, wayOfEdge, wayWith, whereIs, wordOf, wordsOf, workOut } = ArchitectureChecks;

  /* ============================================================
     HELPERS
     ============================================================ */
  const $ = (id) => document.getElementById(id);
  const isMac = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const icon = (name, cls = '') => `<svg class="ic ${cls}"><use href="#i-${name}"/></svg>`;
  const baseName = (name) => name.replace(/\.[^./\\]+$/, '') || 'diagram';

  function debounce(fn, ms) {
    let t = 0;
    const wrapped = (...args) => { clearTimeout(t); t = setTimeout(() => { t = 0; fn(...args); }, ms); };
    wrapped.flush = (...args) => { clearTimeout(t); t = 0; fn(...args); };
    wrapped.isDue = () => t !== 0;
    return wrapped;
  }

  // "Mod+Shift+S" -> "Ctrl+Shift+S" (Windows/Linux) or "⌘⇧S" (macOS)
  function fmtKeys(keys) {
    if (keys.length === 1) return keys;
    const names = { Mod: isMac ? '⌘' : 'Ctrl', Alt: isMac ? '⌥' : 'Alt', Shift: isMac ? '⇧' : 'Shift', Up: '↑', Down: '↓' };
    return keys.split('+').map((k) => names[k] || k).join(isMac ? '' : '+');
  }

  /* ============================================================
     CONTENT: TEMPLATES & OPTIONS
     ============================================================ */
  const DEFAULT_DOC = `flowchart TB
    %% Edit me — the preview updates as you type
    Client([Web / Mobile Client]) -->|HTTPS / TLS 1.3| Edge[Edge API Gateway]
    Edge --> Auth{JWT & Rate Limiter}
    Auth -->|Authorized| Core[Core Orchestrator]
    Auth -.->|401 / 429| Reject([Blocked Response])

    subgraph Services [Distributed Runtime]
        Core --> WorkerA[Stream Processor]
        Core --> WorkerB[Graph Renderer]
        WorkerA --> Queue[(Event Bus)]
    end

    WorkerB --> Cache[(Redis Cache)]
    Queue --> Store[(Postgres Primary)]`;

  // What a new diagram could begin with. It is only suggested, see `isSuggested`.
  const NEW_EXAMPLE = `flowchart TD
    A([Start]) --> B[Process step]
    B --> C{Decision}
    C -->|Yes| D([Done])
    C -->|No| B`;

  const TEMPLATES = [
    {
      id: 'flowchart', tag: 'Flowchart', title: 'Distributed API Gateway',
      desc: 'Request lifecycle with edge auth, core workers, event bus, and cache.',
      code: `flowchart TB
    Client([Web / Mobile Client]) -->|HTTPS / TLS 1.3| Edge[Edge API Gateway]
    Edge --> Auth{JWT & Rate Limiter}
    Auth -->|Authorized| Core[Core Orchestrator]
    Auth -.->|401 / 429| Reject([Blocked Response])

    subgraph Services [Distributed Runtime]
        Core --> WorkerA[Stream Processor]
        Core --> WorkerB[Graph Renderer]
        WorkerA --> Queue[(Event Bus)]
    end

    WorkerB --> Cache[(Redis Cache)]
    Queue --> Store[(Postgres Primary)]`
    },
    {
      id: 'sequence', tag: 'Sequence', title: 'OAuth 2.1 + PKCE Handshake',
      desc: 'Client authentication flow with token exchange and refresh rotation.',
      code: `sequenceDiagram
    autonumber
    actor User
    participant App as SPA Client
    participant Auth as Auth Server
    participant API as Resource API

    User->>App: Click Sign In
    App->>App: Generate code_verifier & challenge
    App->>Auth: GET /authorize (code_challenge)
    Auth-->>User: Prompt Login & Consent
    User->>Auth: Authenticate + Approve
    Auth-->>App: Redirect with authorization_code
    App->>Auth: POST /token (code + code_verifier)
    Auth-->>App: access_token + refresh_token
    App->>API: GET /v1/profile (Bearer JWT)
    API-->>App: 200 OK { user }`
    },
    {
      id: 'er', tag: 'ER', title: 'Multi-Tenant SaaS Schema',
      desc: 'Organizations, projects, memberships, diagrams, and version snapshots.',
      code: `erDiagram
    ORGANIZATION ||--o{ MEMBER : employs
    ORGANIZATION ||--o{ PROJECT : owns
    USER ||--o{ MEMBER : belongs_to
    PROJECT ||--o{ DIAGRAM : contains
    DIAGRAM ||--o{ VERSION : snapshots

    ORGANIZATION {
        uuid id PK
        string slug UK
        string plan
        timestamp created_at
    }
    USER {
        uuid id PK
        string email UK
        string full_name
    }
    PROJECT {
        uuid id PK
        uuid org_id FK
        string name
    }
    DIAGRAM {
        uuid id PK
        uuid project_id FK
        string title
        text source_mmd
    }`
    },
    {
      id: 'class', tag: 'Class', title: 'Event-Driven Domain Model',
      desc: 'Abstract entities, aggregates, command handlers, and domain events.',
      code: `classDiagram
    class AggregateRoot {
        <<abstract>>
        +UUID id
        -List~DomainEvent~ events
        +pullEvents() DomainEvent[]
        #record(DomainEvent event)
    }
    class DiagramDocument {
        +String fileName
        +String source
        +Boolean isDirty
        +updateSource(String text)
        +markSaved()
    }
    class RenderPipeline {
        +String theme
        +String look
        +String layout
        +render(String mmd) Promise~SVG~
    }
    class DomainEvent {
        <<interface>>
        +Date occurredAt
        +String type
    }

    AggregateRoot <|-- DiagramDocument
    DiagramDocument o-- DomainEvent
    RenderPipeline ..> DiagramDocument : renders`
    },
    {
      id: 'state', tag: 'State', title: 'Order Fulfillment Lifecycle',
      desc: 'Finite state machine with nested processing and failure recovery.',
      code: `stateDiagram-v2
    [*] --> Draft
    Draft --> PendingPayment : Checkout
    PendingPayment --> Paid : PaymentConfirmed
    PendingPayment --> Cancelled : Timeout

    state Fulfillment {
        [*] --> Picking
        Picking --> Packed : ItemsVerified
        Packed --> Dispatched : CarrierPickup
    }

    Paid --> Fulfillment : StartFulfillment
    Fulfillment --> Delivered : SignatureCaptured
    Delivered --> [*]
    Cancelled --> [*]`
    },
    {
      id: 'architecture', tag: 'Architecture', title: 'Cloud Edge Topology',
      desc: 'Built-in vector icons with groups, services, and storage.',
      code: `architecture-beta
    group edge(cloud)[Edge Network]
    group vpc(server)[Private VPC]

    service user(internet)[Clients]
    service cdn(cloud)[CDN & WAF] in edge
    service api(server)[API Cluster] in vpc
    service db(database)[Primary DB] in vpc
    service blob(disk)[Object Storage] in vpc

    user:R --> L:cdn
    cdn:R --> L:api
    api:B --> T:db
    api:R --> L:blob`
    },
    {
      id: 'kanban', tag: 'Kanban', title: 'Sprint Delivery Board',
      desc: 'Track backlog, active engineering work, review, and shipped tasks.',
      code: `kanban
    Backlog
        b1[Keyboard shortcut cheatsheet]
        b2[Multi-tab workspace state]
    In Progress
        p1[Pan & zoom viewport]
        p2[High-DPI PNG export pipeline]
    Review
        r1[Command palette fuzzy search]
    Done
        d1[Local offline Mermaid bundle]
        d2[File System Access API save/open]`
    },
    {
      id: 'mindmap', tag: 'Mindmap', title: 'System Design Pillars',
      desc: 'Hierarchical map covering reliability, performance, and security.',
      code: `mindmap
    root((System Architecture))
        Reliability
            Circuit Breakers
            Multi-AZ Failover
            Idempotent Retries
        Performance
            Edge Caching
            Read Replicas
            Connection Pooling
        Observability
            Distributed Tracing
            Structured Logs
            SLO Alerting
        Security
            Zero Trust mTLS
            Short-lived JWTs`
    },
    {
      id: 'gantt', tag: 'Gantt', title: 'Product Launch Roadmap',
      desc: 'Phased engineering, QA hardening, and rollout timeline.',
      code: `gantt
    title Q4 Release Schedule
    dateFormat  YYYY-MM-DD
    section Core Platform
        Schema Migration       :done,    des1, 2026-10-01, 7d
        API Gateway v2         :active,  des2, 2026-10-06, 10d
        Streaming Engine       :         des3, after des2, 8d
    section Polish & Launch
        Security Audit         :crit,    sec1, after des2, 6d
        Beta Rollout           :         rel1, after des3, 5d
        General Availability   :milestone, m1, after rel1, 0d`
    },
    {
      id: 'gitgraph', tag: 'Git graph', title: 'Release Branching Flow',
      desc: 'Feature branches, release candidate cut, hotfix, and main tags.',
      code: `gitGraph
    commit id: "init"
    branch develop
    checkout develop
    commit id: "core-engine"
    branch feat/canvas-hud
    checkout feat/canvas-hud
    commit id: "pan-zoom"
    commit id: "png-export"
    checkout develop
    merge feat/canvas-hud
    checkout main
    merge develop tag: "v2.0.0"
    branch hotfix/safari-svg
    commit id: "fix-foreignobj"
    checkout main
    merge hotfix/safari-svg tag: "v2.0.1"`
    },
    {
      id: 'xychart', tag: 'XY chart', title: 'Throughput vs Latency',
      desc: 'Combined bar and line chart comparing weekly request metrics.',
      code: `xychart-beta
    title "API Throughput & P95 Latency"
    x-axis [Mon, Tue, Wed, Thu, Fri, Sat, Sun]
    y-axis "Requests (k)" 0 --> 120
    bar [48, 62, 75, 91, 108, 64, 58]
    line [34, 38, 42, 46, 52, 31, 29]`
    },
    {
      id: 'quadrant', tag: 'Quadrant', title: 'Feature Impact Matrix',
      desc: 'Evaluate features across effort versus user value.',
      code: `quadrantChart
    title Feature Prioritization Matrix
    x-axis Low Effort --> High Effort
    y-axis Low Impact --> High Impact
    quadrant-1 Strategic Bets
    quadrant-2 Quick Wins
    quadrant-3 Low Priority
    quadrant-4 Time Sinks
    Command Palette: [0.28, 0.86]
    Pan & Zoom: [0.34, 0.92]
    PNG 3x Export: [0.42, 0.78]
    ELK Layout Switch: [0.18, 0.74]
    Real-time Collab: [0.85, 0.82]
    Custom Themes: [0.68, 0.55]`
    },
    {
      id: 'icons-math', tag: 'Flowchart', title: 'Icons & Formulas',
      desc: 'Font Awesome and Material icons with TeX maths, all drawn offline.',
      code: `flowchart LR
    Visitor@{ icon: "fa:user", form: "circle", label: "Visitor" } --> Shop["fa:fa-store Shop"]
    Shop --> Pricing@{ icon: "mdi:calculator", form: "rounded", label: "Pricing" }
    Pricing --> Formula["$$p = c \\cdot (1 + m)$$"]
    Formula --> Cart["fa:fa-cart-shopping Checkout"]`
    },
    {
      id: 'json', tag: 'JSON', title: 'API Response',
      desc: 'A JSON document drawn as nested boxes.',
      code: `json
{
  "order": 1042,
  "status": "shipped",
  "customer": { "name": "Ada Lovelace", "tier": "gold" },
  "items": [
    { "sku": "MD-01", "qty": 2 },
    { "sku": "MD-07", "qty": 1 }
  ]
}`
    },
    {
      id: 'tree', tag: 'Tree view', title: 'Project Layout',
      desc: 'A folder tree, as it would appear in a README.',
      code: `treeView-beta
    mermaidac/
        app/
            src/
                MermaiDaC.html
                MermaiDaC.css
                MermaiDaC.js
            build-MermaiDaC.bat
        MermaiDaC.bat
        README.md`
    },
    {
      id: 'railroad', tag: 'Railroad', title: 'Grammar Rules',
      desc: 'EBNF rules drawn as railroad tracks.',
      code: `railroad-ebnf
title "Signed number"
number = [ sign ] digit+ [ "." digit+ ] ;
sign = "+" | "-" ;
digit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" ;`
    },
    {
      id: 'railroad-abnf', tag: 'Railroad', title: 'Date and Time',
      desc: 'How internet standards write a date, from a grammar in ABNF.',
      code: `railroad-abnf
title "Date and time in internet standards"
date-time = date "T" time ;
date = 4DIGIT "-" 2DIGIT "-" 2DIGIT ;
time = 2DIGIT ":" 2DIGIT ":" 2DIGIT [ fraction ] offset ;
fraction = "." 1*DIGIT ;
offset = "Z" / ( ( "+" / "-" ) 2DIGIT ":" 2DIGIT ) ;`
    },
    {
      id: 'railroad-peg', tag: 'Railroad', title: 'Arithmetic',
      desc: 'Sums and products with brackets, as a parser reads them.',
      code: `railroad-peg
title "Arithmetic"
Sum <- Product ( ( "+" / "-" ) Product )* ;
Product <- Value ( ( "*" / "/" ) Value )* ;
Value <- Number / ( "(" Sum ")" ) ;`
    },
    {
      id: 'railroad-functions', tag: 'Railroad', title: 'Git Command',
      desc: 'A command with its options, put together from functions.',
      code: `railroad
title "Git command"
command = sequence(
  terminal("git"),
  nonterminal("action"),
  zeroOrMore(nonterminal("option"))
) ;
action = choice(terminal("add"), terminal("commit"), terminal("push")) ;
option = choice(terminal("--dry-run"), terminal("--verbose")) ;`
    },
    {
      id: 'ishikawa', tag: 'Ishikawa', title: 'Root-Cause Fishbone',
      desc: 'Possible causes of a problem, grouped along the bones.',
      code: `ishikawa-beta
  Slow page loads
  Network
    No CDN for images
    Large API payloads
  Code
    Render-blocking scripts
    N+1 queries
  Infrastructure
    Undersized database
    Cold starts`
    },
    {
      id: 'pie', tag: 'Pie', title: 'Support Ticket Sources',
      desc: 'Shares of a whole, with the raw values in the legend.',
      code: `pie showData
  title Where support tickets come from
  "Login problems" : 42
  "Billing" : 27
  "Bugs" : 18
  "Feature requests" : 9
  "Other" : 4`
    },
    {
      id: 'journey', tag: 'User journey', title: 'Buying a Train Ticket',
      desc: 'Steps, satisfaction scores and the people involved.',
      code: `journey
  title Buying a train ticket online
  section Find a train
    Search route: 4: Traveller
    Pick a seat: 2: Traveller
  section Pay
    Enter card: 2: Traveller
    3-D Secure: 1: Traveller, Bank
  section Travel
    Show QR code: 4: Traveller, Conductor`
    },
    {
      id: 'timeline', tag: 'Timeline', title: 'From Idea to Scale',
      desc: 'Periods and events, grouped into phases.',
      code: `timeline TD
  title From idea to scale
  section Discovery
    Jan : Interviews
    Feb : Prototype
  section Build
    Mar : MVP
    Apr : Private beta
  section Grow
    May : Public launch
    Jun : First 1,000 customers`
    },
    {
      id: 'sankey', tag: 'Sankey', title: 'Household Budget',
      desc: 'Money flowing from income to spending and savings.',
      code: `sankey

Salary,Housing,1400
Salary,Living costs,900
Salary,Savings,500
Side project,Savings,300
Living costs,Groceries,550
Living costs,Transport,200
Living costs,Leisure,150
Savings,Pension,350
Savings,Emergency fund,450`
    },
    {
      id: 'requirement', tag: 'Requirement', title: 'Sign-in Requirements',
      desc: 'Requirements, the elements that meet them, and how they relate.',
      code: `requirementDiagram
  requirement sso {
    id: "REQ-1"
    text: "Users sign in with SSO."
    risk: high
    verifymethod: test
  }
  functionalRequirement mfa {
    id: "REQ-1.1"
    text: "SSO enforces MFA."
    risk: medium
    verifymethod: demonstration
  }
  performanceRequirement fast {
    id: "REQ-2"
    text: "Sign-in completes in under 2 s."
    risk: low
    verifymethod: analysis
  }
  element idp {
    type: "service"
    docref: "docs/auth/idp.md"
  }
  element e2e {
    type: "test suite"
  }
  sso - contains -> mfa
  idp - satisfies -> sso
  e2e - verifies -> sso
  e2e - verifies -> fast
  fast - traces -> sso`
    },
    {
      id: 'c4', tag: 'C4', title: 'Internet Banking Containers',
      desc: 'A C4 container view: people, systems and what they run on.',
      code: `C4Container
  title Internet banking: containers
  Person(customer, "Customer")
  System_Boundary(ib, "Internet Banking") {
    Container(spa, "Single-page app", "TypeScript, React", "The banking UI")
    Container(api, "API", "Kotlin, Spring", "Banking functionality over JSON")
    ContainerDb(db, "Database", "PostgreSQL", "Users, sessions, audit")
  }
  System_Ext(core, "Core banking")
  Rel(customer, spa, "Uses", "HTTPS")
  Rel(spa, api, "Calls", "JSON/HTTPS")
  Rel(api, db, "Reads and writes", "SQL")
  Rel(api, core, "Uses", "JSON/HTTPS")
  UpdateLayoutConfig($c4ShapeInRow="2", $c4BoundaryInRow="1")`
    },
    {
      id: 'c4-beta', tag: 'C4', title: 'Ticket Shop Containers',
      desc: 'A container view in the new notation, with its parts in brackets.',
      code: `c4-beta container
  title "Ticket shop: containers"
  person customer "Customer"
  softwareSystem shop "Ticket shop" {
    container web "Web shop" "Shows and sells tickets" "React"
    container api "API" "Orders and payments" "Kotlin"
    container db "Database" "Customers and orders" "PostgreSQL"
  }
  softwareSystem bank "Payment provider" "Takes payments"
  customer --> web : "Buys a ticket"
  web --> api : "Calls"
  api --> db : "Reads and writes"
  api --> bank : "Takes payments with"`
    },
    {
      id: 'block', tag: 'Block', title: 'Layered Architecture',
      desc: 'Blocks placed in columns you choose, one colour per layer.',
      code: `block
  columns 3
  ui1["Web"] ui2["iOS"] ui3["Android"]
  gw["API gateway"]:3
  s1["Accounts"] s2["Orders"] s3["Search"]
  dbs[("Data platform")]:3
  classDef ui fill:#edf2fd,stroke:#2f5bd3
  classDef svc fill:#e9f6f5,stroke:#0e8a8a
  classDef data fill:#fdf0f4,stroke:#d6336c
  class ui1,ui2,ui3 ui
  class s1,s2,s3 svc
  class dbs data`
    },
    {
      id: 'packet', tag: 'Packet', title: 'TCP Header',
      desc: 'Fields of a network packet, bit by bit.',
      code: `packet
  title TCP header
  +16: "Source port"
  +16: "Destination port"
  +32: "Sequence number"
  +32: "Acknowledgment number"
  +4: "Data offset"
  +6: "Reserved"
  +6: "Flags"
  +16: "Window"
  +16: "Checksum"
  +16: "Urgent pointer"`
    },
    {
      id: 'radar', tag: 'Radar', title: 'Team Skills',
      desc: 'Two profiles compared on five axes.',
      code: `radar
  title Team skills
  axis d["Design"], c["Code"], t["Testing"], o["Ops"], w["Writing"]
  curve alice["Alice"]{4, 3, 5, 2, 3}
  curve bob["Bob"]{2, 5, 3, 4, 4}
  max 5
  min 0`
    },
    {
      id: 'treemap', tag: 'Treemap', title: 'Annual Budget',
      desc: 'Nested areas sized by value.',
      code: `treemap
  "Engineering"
    "Salaries": 700
    "Cloud": 120
    "Tools": 40
  "Marketing"
    "Ads": 200
    "Events": 60
  "Operations"
    "Office": 90
    "Legal": 30`
    },
    {
      id: 'venn', tag: 'Venn', title: 'Support Channels',
      desc: 'Three sized sets and the overlaps between them.',
      code: `venn
  title Survey: which channels do customers use?
  set E["Email"]:60
  set C["Chat"]:45
  set P["Phone"]:30
  union E,C["Email + chat"]:20
  union C,P["Chat + phone"]:10
  union E,P["Email + phone"]:8
  union E,C,P["All three"]:4`
    },
    {
      id: 'wardley', tag: 'Wardley map', title: 'Tea Shop Value Chain',
      desc: 'Components placed by visibility and evolution.',
      code: `wardley
title Tea shop value chain
anchor Business [0.95, 0.63]
anchor Public [0.95, 0.78]
component Cup of tea [0.79, 0.61]
component Cup [0.73, 0.78]
component Tea [0.63, 0.81]
component Hot water [0.52, 0.80]
component Kettle [0.43, 0.35]
component Power [0.10, 0.70]
Business -> Cup of tea
Public -> Cup of tea
Cup of tea -> Cup
Cup of tea -> Tea
Cup of tea -> Hot water
Hot water -> Kettle
Kettle -> Power
evolve Kettle 0.62
note "Standard power lets kettles evolve" [0.30, 0.49]`
    },
    {
      id: 'cynefin', tag: 'Cynefin', title: 'Incident Response',
      desc: 'Work sorted into the five Cynefin domains.',
      code: `cynefin
  title Incident response
  complex
    "Investigate novel failure"
    "Chaos experiment"
  complicated
    "Analyse performance data"
  clear
    "Restart service"
    "Apply known fix"
  chaotic
    "Page on-call now"
  confusion
    "Unknown alert"
  chaotic --> complex : "stabilised"
  complex --> complicated : "pattern found"
  complicated --> clear : "runbook written"`
    },
    {
      id: 'usecase', tag: 'Use case', title: 'Online Shop',
      desc: 'Actors and use cases, with include and extend.',
      code: `usecase
  direction LR
  actor Member("Member")
  actor Guest("Guest")
  Member --|> Guest
  systemBoundary shop["Online shop"]
    Browse("Browse catalogue")
    Checkout("Check out")
    Pay("Pay")
    Coupon("Apply coupon")
  end
  Guest --> Browse
  Member --> Checkout
  Checkout ..> : include Pay
  Coupon ..> : extend Checkout`
    },
    {
      id: 'swimlane', tag: 'Swimlane', title: 'Support Process',
      desc: 'A process across three teams, one lane each.',
      code: `swimlane LR
  subgraph Customer
    request[Report problem]
    receive([Problem solved])
  end
  subgraph Support
    triage{Known issue?}
    answer[Send answer]
  end
  subgraph Engineering
    investigate[Investigate]
    fix[Ship fix]
  end
  request --> triage
  triage -->|yes| answer
  triage -->|no| investigate
  investigate --> fix --> answer
  answer --> receive`
    },
    {
      id: 'eventmodeling', tag: 'Event model', title: 'Shopping Cart Events',
      desc: 'Screens, commands, events and read models over time.',
      code: `eventmodeling
tf 01 ui Cart
tf 02 cmd AddItem
tf 03 evt ItemAdded
tf 04 rmo CartItems
tf 05 ui Cart
tf 06 cmd Checkout
tf 07 evt CheckedOut`
    },
    {
      id: 'agentflow', tag: 'Agent flow', title: 'Code Review Agent',
      desc: 'An AI agent’s steps, tools and decisions.',
      code: `agentflow TB
  flow reviewer["Review agent"]
    diff["Fetch diff"]@{ shape: input }
    analyse["Analyse change"]@{ shape: task }
    lint["run_linter"]@{ shape: tool }
    ok["Clean?"]@{ shape: decision }
    post["Post review"]@{ shape: action }
    guide["Style guide"]@{ shape: refdoc }
    diff --> analyse --> lint --> ok
    ok -- yes --> post
    ok -- no --x analyse
    analyse -.- guide
  end`
    },
    {
      id: 'zenuml', tag: 'ZenUML', title: 'Place an Order',
      desc: 'A sequence written like code: calls nest inside calls.',
      code: `zenuml
  title Place an order
  Client->OrderService.place(order) {
    Stock.reserve(items)
    if(paid) {
      Mail.send(receipt)
    }
    return confirmation
  }`
    },
    {
      id: 'yaml', tag: 'YAML', title: 'Service Config',
      desc: 'A YAML document drawn as nested boxes.',
      code: `yaml
service: orders
replicas: 3
image: registry.example.com/orders:2.4
env:
  - name: DB_HOST
    value: postgres
  - name: LOG_LEVEL
    value: info
ports: [8080, 9090]`
    },
    {
      id: 'layout-elk', tag: 'ELK layout', title: 'Services, Laid Out by ELK',
      desc: 'The same flowchart syntax, placed by the Eclipse Layout Kernel.',
      code: `---
config:
  layout: elk
---
flowchart TD
  ui[Web UI] --> api[API]
  api --> auth[Auth] & orders[Orders] & search[Search]
  auth --> users[(Users DB)]
  orders --> odb[(Orders DB)]
  orders --> queue[[Event queue]]
  queue --> search
  search --> index[(Search index)]`
    },
    {
      id: 'layout-grid', tag: 'Grid layout', title: 'Services on a Grid',
      desc: 'Each node in the row and column you choose.',
      code: `---
config:
  layout: grid
---
flowchart LR
  web[Web app]@{ row: 1, column: 1 }
  mobile[Mobile app]@{ row: 2, column: 1 }
  orders[Orders]@{ row: 1, column: 2 }
  billing[Billing]@{ row: 2, column: 2 }
  odb[(Orders DB)]@{ row: 1, column: 3 }
  bdb[(Billing DB)]@{ row: 2, column: 3 }
  web --> orders --> odb
  mobile --> billing --> bdb
  orders --> billing`
    },
    {
      id: 'layout-tidy', tag: 'Tidy tree', title: 'Who Is in the Product Team',
      desc: 'A team and its parts, as in an organisation chart.',
      code: `---
config:
  layout: tidy-tree
---
flowchart TB
  lead[Product lead] --> dev[Development] & design[Design] & ops[Operations]
  dev --> web[Web] & apps[Apps] & api[Services]
  design --> research[Research]
  ops --> support[Support] & hosting[Hosting]`
    },
    {
      id: 'sketch', tag: 'Sketch look', title: 'Idea to Build, Hand-Drawn',
      desc: 'Any flowchart in the hand-drawn look.',
      code: `---
config:
  look: handDrawn
---
flowchart LR
  idea([Idea]) --> sketch[Sketch it] --> test{Users like it?}
  test -->|yes| build[Build it]
  test -->|no| sketch`
    }
  ];
  // The gallery shows the templates in these families, in this order. A template that no
  // family lists still appears, under "More". What their types are for is in types.js.
  const TEMPLATE_GROUPS = [
    { label: 'Flowcharts', ids: ['flowchart', 'swimlane', 'layout-elk', 'layout-grid', 'layout-tidy', 'sketch', 'icons-math'] },
    { label: 'Behaviour & interaction', ids: ['sequence', 'zenuml', 'state', 'journey', 'usecase', 'agentflow'] },
    { label: 'Structure & data', ids: ['class', 'er', 'requirement', 'c4', 'c4-beta', 'architecture', 'block', 'packet', 'json', 'yaml'] },
    { label: 'Hierarchies', ids: ['mindmap', 'tree', 'treemap'] },
    { label: 'Time & change', ids: ['gantt', 'timeline', 'kanban', 'gitgraph', 'eventmodeling'] },
    { label: 'Charts', ids: ['pie', 'xychart', 'quadrant', 'sankey', 'radar', 'venn'] },
    { label: 'Strategy & specialist', ids: ['wardley', 'cynefin', 'ishikawa', 'railroad', 'railroad-abnf', 'railroad-peg', 'railroad-functions'] }
  ];
  const GROUPED_TEMPLATES = (() => {
    const byId = new Map(TEMPLATES.map((t) => [t.id, t]));
    const groups = TEMPLATE_GROUPS.map((g) => ({ label: g.label, templates: g.ids.map((id) => byId.get(id)).filter(Boolean) }));
    const listed = new Set(TEMPLATE_GROUPS.flatMap((g) => g.ids));
    const rest = TEMPLATES.filter((t) => !listed.has(t.id));
    if (rest.length) groups.push({ label: 'More', templates: rest });
    return groups;
  })();

  // The light/dark button decides which of these the picker offers: `dark` marks the dark ones.
  const THEMES = [
    { id: 'default', label: 'Default' },
    { id: 'dark', label: 'Dark', dark: true },
    // Mermaid 13's `default` and `dark` are new designs; the earlier ones keep these names.
    { id: 'classic', label: 'Classic' },
    { id: 'classic-dark', label: 'Classic Dark', dark: true },
    { id: 'neo', label: 'Neo' },
    { id: 'neo-dark', label: 'Neo Dark', dark: true },
    { id: 'redux', label: 'Redux' },
    { id: 'redux-dark', label: 'Redux Dark', dark: true },
    { id: 'redux-color', label: 'Redux Color' },
    { id: 'redux-dark-color', label: 'Redux Dark Color', dark: true },
    { id: 'forest', label: 'Forest' },
    { id: 'neutral', label: 'Neutral' },
    { id: 'base', label: 'Base' }
  ];
  const THEME_BY_ID = new Map(THEMES.map((t) => [t.id, t]));
  // The same design in the other mode. Version 2.0 saved one diagram theme; its pair, if it has
  // one, becomes the choice for the other mode.
  const THEME_PAIRS = {
    'default': 'dark', 'dark': 'default',
    'classic': 'classic-dark', 'classic-dark': 'classic',
    'neo': 'neo-dark', 'neo-dark': 'neo',
    'redux': 'redux-dark', 'redux-dark': 'redux',
    'redux-color': 'redux-dark-color', 'redux-dark-color': 'redux-color'
  };
  // Mermaid 13 draws one standard look; its hand-drawn plugin adds the sketched one.
  const LOOKS = [
    { value: 'classic', label: 'Standard' },
    { value: 'handDrawn', label: 'Sketch', tip: 'Hand-drawn outlines' }
  ];
  // Layered is Mermaid 13's own default, so it is never sent: each diagram keeps its usual
  // layout (a mindmap is drawn as a tree, for one). The others come with the plugins.
  const DEFAULT_LAYOUT = 'layered';
  const LAYOUT_ENGINES = [
    { value: 'layered', label: 'Layered', tip: 'Mermaid’s default' },
    { value: 'compass', label: 'Compass', tip: 'Places nodes by the sides their edges leave from' },
    { value: 'swimlane', label: 'Swimlane', tip: 'Draws flowchart subgraphs as lanes' },
    { value: 'elk', label: 'ELK', tip: 'The Eclipse Layout Kernel' },
    { value: 'grid', label: 'Grid', tip: 'Rows and columns you choose with @{ row, column }' },
    { value: 'tidy-tree', label: 'Tidy tree', tip: 'Trees, such as who reports to whom' }
  ];
  // The engine: Mermaid 13 with all its first-party plugins and layouts (@mermaid-js/mermaid-max).
  // build-MermaiDaC.bat downloads it to app/third-party/ (pinned in third-party.json there) and
  // embeds its modules; unbuilt, MermaiDaC.bat serves them from this path.
  const ENGINE_SRC = '../third-party/mermaid-max/13.0.0/dist/mermaid-max.esm.min.mjs';
  // Icon packs for Mermaid's icons plugin, under the names diagrams use for them
  // Labels take Font Awesome (fa:fa-car, fab:fa-github); icon shapes and mindmaps take any pack
  // (A@{ icon: "mdi:home" }). Each pack loads the first time a diagram needs it.
  const ICON_PACKS = [
    { src: '../third-party/iconify/fa7-solid-1.2.5.json', names: ['fa', 'fas', 'fa7-solid'] },
    { src: '../third-party/iconify/fa7-regular-1.2.3.json', names: ['far', 'fa7-regular'] },
    { src: '../third-party/iconify/fa7-brands-1.2.4.json', names: ['fab', 'fa7-brands'] },
    { src: '../third-party/iconify/mdi-1.2.3.json', names: ['mdi'] }
  ];
  const CHARSETS = [
    { value: 'unicode', label: 'Box drawing', tip: 'Lines as ─ │ ┌ ►, wherever Unicode shows' },
    { value: 'ascii', label: 'ASCII', tip: 'Lines as - | + >, where only plain characters are safe' }
  ];
  const TEXT_FLOWS = [
    { value: 'across', label: 'Across', tip: 'From left to right' },
    { value: 'down', label: 'Down', tip: 'From top to bottom' }
  ];

  const GRIDS = [
    { value: 'dots', label: 'Dots' },
    { value: 'grid', label: 'Lines' },
    { value: 'solid', label: 'None' }
  ];
  const LAYOUTS = [
    { value: 'split', label: 'Split view', icon: 'split', keys: 'Alt+1' },
    { value: 'code', label: 'Editor only', icon: 'code', keys: 'Alt+2' },
    { value: 'preview', label: 'Canvas only', icon: 'image', keys: 'Alt+3' }
  ];
  const DIAGRAM_LABELS = {
    'flowchart': 'Flowchart', 'flowchart-v2': 'Flowchart', 'flowchart-elk': 'Flowchart', 'graph': 'Flowchart',
    'sequence': 'Sequence', 'class': 'Class', 'classDiagram': 'Class', 'state': 'State', 'stateDiagram': 'State',
    'er': 'ER', 'gantt': 'Gantt', 'pie': 'Pie', 'mindmap': 'Mindmap', 'gitGraph': 'Git graph',
    'journey': 'User journey', 'quadrantChart': 'Quadrant', 'requirement': 'Requirement', 'c4': 'C4',
    'timeline': 'Timeline', 'sankey': 'Sankey', 'xychart': 'XY chart', 'block': 'Block', 'packet': 'Packet',
    'kanban': 'Kanban', 'architecture': 'Architecture', 'radar': 'Radar', 'treemap': 'Treemap', 'venn': 'Venn',
    'swimlane': 'Swimlane', 'ishikawa': 'Ishikawa', 'usecase': 'Use case', 'info': 'Info',
    'c4beta': 'C4', 'agentflow': 'Agent flow', 'eventmodeling': 'Event model', 'treeView': 'Tree view',
    'railroad': 'Railroad', 'railroadEbnf': 'Railroad', 'railroadAbnf': 'Railroad', 'railroadPeg': 'Railroad',
    'wardley': 'Wardley map', 'cynefin': 'Cynefin', 'json': 'JSON', 'yaml': 'YAML', 'zenuml': 'ZenUML'
  };
  const diagramLabel = (type) => DIAGRAM_LABELS[type]
    || String(type || 'Diagram').replace(/[-_]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^\w/, (c) => c.toUpperCase());

  /* ============================================================
     STATE & PERSISTENCE
     ============================================================ */
  // The key keeps the app's first name, Mermaid Studio, so drafts and settings saved under it still load.
  const STORAGE_KEY = 'mermaid_studio_state_v2';
  const MODE_KEY = 'mermaid_studio_mode';
  const SPLASH_LIMIT = 15000;
  const DEFAULT_SPLIT = 42;
  const state = {
    fileName: 'diagram.mmd',
    fileHandle: null,
    fileId: '',                 // where the link to that file is kept for the next visit
    fromFile: false,            // the document is a file on disk, whether or not it can be written to
    block: null,                // which diagram of that file it is, when the file is Markdown: see `spotOf`
    recovered: false,           // the link is from an earlier visit and hasn't been used since
    linkLost: '',               // why the file can't be saved to: 'unavailable', 'denied' or 'missing'
    savedText: DEFAULT_DOC,     // what the file on disk (or the pristine template) contains
    savedToDisk: false,
    isUnwritten: false,         // a new diagram that the user hasn't written anything of their own in
    replacedElsewhere: '',      // the file has something else since: from another 'tab', or from 'disk' when that is all we know
    savedUnsure: '',            // the name of the download, if `savedText` was only downloaded and nobody has seen it yet
    copiedText: null,           // what is known to be in a copy: written to a file, or downloaded and seen by the user
    downloadedText: null,       // what was last handed to the browser to download, which may not have arrived
    downloadedName: '',
    uiTheme: document.documentElement.getAttribute('data-ui-theme') === 'light' ? 'light' : 'dark',
    // The diagram theme chosen for each mode, and the one in use: themes[uiTheme].
    themes: { light: 'redux-color', dark: 'redux-dark-color' },
    theme: '',   // see below
    look: 'classic',
    engine: DEFAULT_LAYOUT,
    htmlLabels: false,
    nameCheck: true,     // point out names that look like a typo of another
    ignoredNames: [],    // pairs of names the user says are right, for this document
    charset: 'unicode',
    grid: 'dots',
    layout: 'split',
    split: DEFAULT_SPLIT,
    fontSize: 13.5,
    wrap: false,
    pngScale: 2,
    exportBg: 'solid',
    outline: false,      // the list of what is in the diagram is open
    showStart: true,     // the start screen opens with the editor
    returning: false     // there was a draft saved in this browser
  };
  state.theme = state.themes[state.uiTheme];

  const appEl = $('app');
  const code = $('code');
  const oneOf = (list, value, fallback) => (list.some((o) => o.value === value) ? value : fallback);

  /* ---------- Where drafts are kept ---------- */
  // In two places, each written whatever happens to the other: the local storage, and the database of
  // this editor (IndexedDB). After a reload, the browser may hand out an outdated local storage (seen in
  // Edge 160, when a worker had been running), so the number of a draft decides which one is newer.
  //
  // The editor can be open in several tabs. So each page writes drafts under an id that only it has, and
  // never over those of another. A draft says which version of which drafts it began from (`from`):
  // that version is then superseded, and goes. Whatever nobody went on from is kept, and offered.
  //   { id, at, from: [{ id, at }, ...], root, text }    `at` is its number: the time, but always rising
  //   `root` is the same for all drafts of one diagram, wherever it was changed.
  // A page that changes nothing writes no draft, when it is closed either. Its settings go on their own.
  const DRAFT_WAIT = 1000;   // milliseconds for the database, after which the editor starts with what it has
  const DOCUMENT_KEYS = ['code', 'lastSavedContent', 'fileName', 'fileId', 'fromFile', 'block', 'savedToDisk', 'savedUnsure', 'unsureDownload', 'ignoredNames'];
  const ABOUT_KEYS = ['id', 'from', 'root', 'savedAt', 'settingsAt', 'over', 'opened'];
  const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

  let isLoaded = false;   // nothing is saved before, or an outdated text could be taken for a change
  let isLooking = false;  // the database hasn't answered yet
  let savedAt = 0;        // the number of the last draft
  let me = { id: newId(), from: [], root: newId() };   // the draft that this page writes
  let loaded = null;      // the one it shows until something is changed
  let loadedDoc = '';
  let hasOwn = false;     // this page has written one
  let others = [];        // the drafts that are not open here, the latest one last
  let openIds = new Set();   // the drafts that are open in other tabs

  const parseDraft = (text) => { try { const s = JSON.parse(text); return s && typeof s === 'object' ? s : null; } catch (_) { return null; } };
  const isSameText = (a, b) => !!a && !!b && a.code === b.code && a.fileName === b.fileName;
  // What a draft is called: a diagram in a Markdown file goes by its heading there.
  const labelOf = (s) => (s.block ? `“${s.block.heading || `Diagram ${s.block.at + 1}`}” in “${s.block.file}”` : `“${s.fileName}”`);

  // What a draft in the local storage is. Versions before 2.5 had a single one, called "last" here, as in
  // their database. One written without knowing the database (`over`), or without any number (2.3 and
  // earlier), may have something that the database hasn't: it counts as a draft of its own. One without a
  // number gets one when the editor starts with it (`now`), and counts as older than any other after that.
  function localDraft(text, now = 0) {
    const s = parseDraft(text);
    if (!s || typeof s.code !== 'string') return null;
    const isNumbered = Number.isFinite(s.savedAt);
    const id = typeof s.id === 'string' ? s.id : !isNumbered ? 'unnumbered' : Number.isFinite(s.over) ? 'over' : 'last';
    const from = Array.isArray(s.from) ? s.from : Number.isFinite(s.over) ? [{ id: 'last', at: s.over }] : [];
    const at = isNumbered ? s.savedAt : now;
    const root = s.root || id;
    return { id, at, from, root, text: isNumbered ? text : JSON.stringify({ ...s, id, from, root, savedAt: at }) };
  }
  // The one written last is under STORAGE_KEY, whoever wrote it. One that had to make room there before
  // it was certain to be in the database is under its id.
  const asideKey = (id) => `${STORAGE_KEY}:${id}`;
  function localDrafts(now) {
    const keys = Object.keys(localStorage).filter((key) => key === STORAGE_KEY || key.startsWith(STORAGE_KEY + ':'));
    return keys.map((key) => localDraft(localStorage.getItem(key), now)).filter(Boolean);
  }

  // The database stays open: opening it for each draft would leave a moment in which only the local
  // storage has it, and a page that is closed just then would lose it.
  let draftDb = null;
  const openDraftDb = () => new Promise((resolve, reject) => {
    if (draftDb) { resolve(draftDb); return; }
    const request = indexedDB.open('mermaidac-draft', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('draft');
    request.onsuccess = () => {
      draftDb = request.result;
      draftDb.onclose = () => { draftDb = null; };
      draftDb.onversionchange = () => { draftDb.close(); draftDb = null; };
      resolve(draftDb);
    };
    request.onerror = () => reject(request.error);
  });
  // Begins `work(store)` at once when the database is open. Resolves when all of it is done.
  function inDatabase(mode, work) {
    const run = async (db) => new Promise((resolve, reject) => {
      const transaction = db.transaction('draft', mode);
      const result = work(transaction.objectStore('draft'), transaction);
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
    return (draftDb ? run(draftDb) : openDraftDb().then(run)).catch((err) => {
      if (err && err.name === 'InvalidStateError') draftDb = null;   // the browser has closed it
      throw err;
    });
  }
  // Versions before 2.5 had the draft under "last", and a list of those put aside.
  const draftKey = (id) => (id === 'last' ? id : 'd:' + id);
  async function readDrafts() {
    const all = await inDatabase('readonly', (store) => {
      const found = { drafts: [], settings: null };
      store.openCursor().onsuccess = ({ target: { result: cursor } }) => {
        if (!cursor) return;
        const { key, value } = cursor;
        if (key === 'settings') found.settings = value;
        else if (key === 'aside') found.drafts.push(...value.map((a) => ({ id: 'aside:' + a.at, at: a.at, text: a.text })));
        else if (value && typeof value.text === 'string') found.drafts.push({ ...value, id: value.id || String(key) });
        cursor.continue();
      };
      return found;
    });
    all.drafts = all.drafts.map((d) => ({ ...d, from: d.from || [], root: d.root || d.id }));
    return all;
  }
  // Takes drafts out of both places: each up to the version that is meant, so a later one stays.
  async function removeDrafts(list) {
    if (!list.length) return;
    const isMeant = (id, at) => list.some((one) => one.id === id && at <= one.at);
    await inDatabase('readwrite', (store, transaction) => {
      for (const { id } of list) {
        if (id.startsWith('aside:')) continue;
        const get = store.get(draftKey(id));
        get.onsuccess = () => { if (get.result && isMeant(id, get.result.at)) store.delete(draftKey(id)); };
      }
      if (!list.some(({ id }) => id.startsWith('aside:'))) return;
      const aside = store.get('aside');
      aside.onsuccess = () => {
        const left = (aside.result || []).filter((a) => !isMeant('aside:' + a.at, a.at));
        try { if (left.length) store.put(left, 'aside'); else store.delete('aside'); } catch (_) { transaction.abort(); }
      };
    });
    try {
      for (const { id } of list) {
        const one = localDraft(localStorage.getItem(asideKey(id)));
        if (one && isMeant(one.id, one.at)) localStorage.removeItem(asideKey(id));
      }
    } catch (_) { /* blocked: there is nothing */ }
  }

  // One of each draft, the latest version.
  function latestOf(list) {
    const byId = new Map();
    for (const one of list) if (!byId.has(one.id) || byId.get(one.id).at < one.at) byId.set(one.id, one);
    return [...byId.values()].sort((a, b) => a.at - b.at);
  }
  const isBegunFrom = (later, one) => later.id !== one.id && later.from.some((f) => f.id === one.id && one.at <= f.at);
  const notSuperseded = (list) => list.filter((one) => !list.some((later) => isBegunFrom(later, one)));
  const isBlank = (one) => { const s = parseDraft(one.text); return !s || typeof s.code !== 'string' || !s.code.trim(); };

  // Which draft to open: after a reload the one that this tab had, or else the latest.
  function pickDraft(list) {
    const had = history.state && history.state.draft;
    return list.find((one) => one.id === had) || list[list.length - 1] || null;
  }
  function noteDraft(id) { try { history.replaceState({ ...history.state, draft: id }, ''); } catch (_) { /* then a reload opens the latest */ } }

  // The settings that were changed last, whichever draft they came with.
  const settingsOf = (s) => Object.fromEntries(Object.entries(s).filter(([key]) => !DOCUMENT_KEYS.includes(key) && !ABOUT_KEYS.includes(key)));
  const settingsTime = (s) => (Number.isFinite(s.settingsAt) ? s.settingsAt : Number.isFinite(s.savedAt) ? s.savedAt : 0);
  let settingsAt = 0;
  let savedSettings = '';
  function latestSettings(s, more) {
    let best = s;
    for (const other of more) if (other && settingsTime(other) > settingsTime(best)) best = other;
    settingsAt = settingsTime(best);
    return best === s ? s : { ...s, ...settingsOf(best) };
  }

  // Shows a draft. From here on, this page writes one of its own, which begins from this one.
  function begin(one, s) {
    loaded = one;
    hasOwn = false;
    const same = others.filter((other) => one && isSameText(parseDraft(other.text), s));
    me = {
      id: newId(),
      from: one ? latestOf([...one.from, ...same, one]).map(({ id, at }) => ({ id, at })).slice(-30) : [],
      root: one ? one.root : newId()
    };
    if (one) { savedAt = Math.max(savedAt, one.at); noteDraft(one.id); }
    loadedDoc = docNow();
    holdOpen();
  }

  let knownInDatabase = new Map();   // id -> number, as of the last look
  async function recoverDraft() {
    let mine = [];
    let settings = [];
    try {
      mine = localDrafts(Date.now());
      settings = [parseDraft(localStorage.getItem(STORAGE_KEY))];
    } catch (_) { local = 'unavailable'; }   // blocked, but the database may have something
    const reading = readDrafts().catch(() => null);
    const slow = {};
    const found = await Promise.race([reading, new Promise((resolve) => setTimeout(resolve, DRAFT_WAIT, slow))]);
    isLooking = found === slow;
    if (found && found !== slow) settings.push(found.settings, ...found.drafts.map((d) => parseDraft(d.text)));
    const all = notSuperseded(latestOf([...mine, ...(found && found !== slow ? found.drafts : [])])).filter((one) => !isBlank(one));
    const one = pickDraft(all);
    const s = latestSettings(one ? parseDraft(one.text) : settings[0] || {}, settings);
    loadState(one || settings.some(Boolean) ? s : null);
    others = all.filter((other) => other !== one);
    begin(one, s);
    savedSettings = settingsNow();
    database = found === slow ? null : !!found;
    if (found && found !== slow) settleFound(found);
    if (isLooking) reading.then(finishRecovery);
  }

  // The database has answered at last. A draft that nobody has touched gives way to the latest one;
  // otherwise both are there.
  function finishRecovery(found) {
    isLooking = false;
    database = !!found;
    if (found) {
      let mine = [];
      try { mine = localDrafts(); } catch (_) { /* blocked */ }
      const all = notSuperseded(latestOf([...mine, ...found.drafts])).filter((one) => one.id !== me.id && !isBlank(one));
      const one = pickDraft(all);
      const isShown = !!one && !!loaded && ((loaded.id === one.id && one.at <= loaded.at) || isSameText(parseDraft(one.text), draftNow()));
      if (!isTouched() && one && !isShown) {
        others = all.filter((other) => other !== one);
        const s = latestSettings(parseDraft(one.text), [draftNow(), found.settings, ...found.drafts.map((d) => parseDraft(d.text))]);
        adoptDraft(one, s);
        toast('Your latest draft is back', 'info');
      }
      settleFound(found);
    }
    saveState();
    showAside();
  }

  // Looks again at what there is: when another tab has changed this diagram, when the user comes back to
  // this one, or when the database couldn't be read before.
  async function lookAgain() {
    if (!isLoaded || isLooking) return;
    const found = await readDrafts().catch(() => null);
    if (!found || isLooking) return;
    database = true;
    settleFound(found);
    await seeOpenIds();
    saveState();
    showAside();
  }
  function settleFound(found) {
    isRead = true;
    knownInDatabase = new Map(latestOf(found.drafts).map((one) => [one.id, one.at]));
    let mine = [];
    try { mine = localDrafts(); } catch (_) { /* blocked */ }
    const own = hasOwn ? [{ id: me.id, at: savedAt, from: me.from, root: me.root, text: '' }] : [];
    const all = latestOf([...mine, ...found.drafts].filter((one) => one.id !== me.id));
    const left = notSuperseded([...all, ...own]);
    const now = draftNow();
    others = left.filter((one) => one.id !== me.id && !isBlank(one) && !isSameText(parseDraft(one.text), now) && !(loaded && !hasOwn && one.id === loaded.id && one.at <= loaded.at));
    // What is certain to be in the database needs no copy in the local storage.
    try {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(STORAGE_KEY + ':')) continue;
        const one = localDraft(localStorage.getItem(key));
        if (!one || knownInDatabase.get(one.id) >= one.at) localStorage.removeItem(key);
      }
    } catch (_) { /* blocked */ }
    // What only the local storage has, such as a draft set aside while the database was full, goes there too.
    const missing = mine.filter((one) => one.at > 0 && one.id !== me.id && !(knownInDatabase.get(one.id) >= one.at) && others.some((other) => other.id === one.id));
    if (missing.length) bringOver(missing).catch(() => {});
    // What others in the database have begun from is no longer needed there.
    const inDb = latestOf(found.drafts);
    const gone = inDb.filter((one) => one.id !== me.id && (isBlank(one) || inDb.some((later) => isBegunFrom(later, one))));
    clearAway(gone).catch(() => {});
  }
  async function bringOver(list) {
    await inDatabase('readwrite', (store, transaction) => {
      for (const { id, at, from, root, text } of list) {
        const get = store.get(draftKey(id));   // its own page may have written a later one since
        get.onsuccess = () => {
          if (get.result && get.result.at >= at) return;
          try { store.put({ id, at, from, root, text }, draftKey(id)); } catch (_) { transaction.abort(); }
        };
      }
    });
    hasSetAside = false;
    for (const { id, at } of list) {
      knownInDatabase.set(id, Math.max(at, knownInDatabase.get(id) || 0));
      try { const one = localDraft(localStorage.getItem(asideKey(id))); if (one && one.at <= at) localStorage.removeItem(asideKey(id)); } catch (_) { /* blocked */ }
    }
  }
  // Takes out what is superseded. Not what another tab has open: it may be all that is left of it, when
  // the one that began from it is discarded.
  async function clearAway(list) {
    if (!list.length) return;
    await seeOpenIds();
    await removeDrafts(list.filter((one) => !openIds.has(one.id)));
  }
  let isRead = false;   // the database could be read

  // Replaces what is open by another draft, as when the editor starts with it.
  function adoptDraft(one, s) {
    linkFile(null);
    state.copiedText = state.downloadedText = null;
    state.savedUnsure = '';
    state.ignoredNames = [];
    state.fileName = 'diagram.mmd';
    loadState(s);
    begin(one, s);
    leaveDocument();
    showSettings();
    recoverLink();
    describeDraft();
    renderDiagram();
  }

  /* ---------- The same editor in other tabs ---------- */
  // Each tab holds a lock for what it has open, which the browser ends with the tab.
  const pageMark = 'mermaidac-page:' + newId();   // tells the locks of this page from those of others
  const hold = (name, held) => { try { navigator.locks.request(name, { mode: 'shared' }, () => held).catch(() => {}); } catch (_) { /* not for this page */ } };
  let letGo = null;
  function holdOpen() {
    if (!navigator.locks) return;
    if (letGo) letGo(); else hold(pageMark, new Promise(() => {}));
    const held = new Promise((resolve) => { letGo = resolve; });
    for (const id of [me.id, ...(loaded ? [loaded.id] : [])]) hold('mermaidac:' + id, held);
  }
  async function seeOpenIds() {
    try {
      const { held } = await navigator.locks.query();
      const mine = held.filter((lock) => lock.name === pageMark).map((lock) => lock.clientId);
      openIds = new Set(held.filter((lock) => lock.name.startsWith('mermaidac:') && !mine.includes(lock.clientId)).map((lock) => lock.name.slice('mermaidac:'.length)));
      for (const lock of held) if (lock.name.startsWith('mermaidac-page:') && !mine.includes(lock.clientId)) lookWhenClosed(lock.name);
      // The locks of a tab that is closing go one by one: a draft can still have one when its page has none.
      const pages = new Set(held.filter((lock) => lock.name.startsWith('mermaidac-page:')).map((lock) => lock.clientId));
      if (held.some((lock) => lock.name.startsWith('mermaidac:') && !pages.has(lock.clientId))) setTimeout(lookSoon, 1000);
    } catch (_) { openIds = new Set(); }
  }
  // A tab that is closing may still hold its locks when this one looks, and then its draft would be
  // offered only the next time this tab is looked at. Each tab holds the lock of its page until it is
  // closed, and never asks for it again, so waiting for it holds up no draft.
  const awaitedPages = new Set();
  function lookWhenClosed(page) {
    if (awaitedPages.has(page)) return;
    awaitedPages.add(page);
    navigator.locks.request(page, { mode: 'exclusive' }, () => lookSoon()).catch(() => {});
  }
  // Tells the others what was saved. They only look when it is about the diagram they have open.
  let channel = null;
  try {
    channel = new BroadcastChannel('mermaidac-draft');
    channel.onmessage = ({ data }) => {
      if (data && data.saved) { fileSavedElsewhere(data.saved); return; }
      if (data && (data.claims || data.writes || data.wrote)) { hearOfWrite(data); return; }
      if (data && data.root === me.root && data.id !== me.id) lookSoon();
    };
  } catch (_) { /* then it is noticed when the user comes back to the tab */ }
  const lookSoon = debounce(lookAgain, 300);
  const tellOthers = () => { if (channel) channel.postMessage({ id: me.id, root: me.root }); };

  // What keeps anything else from writing to a file at the same time: only that the browser itself lets one of
  // them write. That holds for every page in it. An older browser doesn't have it.
  // Locks are something else: with them, the tabs of this page wait for each other. Another copy of the editor,
  // such as a downloaded one beside the one online, has locks of its own and knows nothing of these. So they put
  // saves in order, and protect nothing. A browser can refuse them, as it does when the page may not store
  // anything. Then tabs ask each other, which can come too late.
  let hasLocks = null;   // null until it is known
  let writesAlone = typeof FileSystemWritableFileStream === 'function' && 'mode' in FileSystemWritableFileStream.prototype;
  function setLocks(isThere) { if (hasLocks !== isThere) { hasLocks = isThere; updateDocMeta(); } }
  if (navigator.locks) Promise.resolve().then(() => navigator.locks.request('mermaidac-file:', { mode: 'shared' }, () => {})).then(() => setLocks(true), () => setLocks(false));
  else hasLocks = false;

  // Asking: a tab says which file it wants to write to, and waits a moment for others that want the same: the
  // first of them by id goes on. It also says when it begins to write and when it has ended. That counts for
  // more than an answer: a tab out of sight can take seconds to give one. A tab that says nothing for long
  // while it writes has probably been closed.
  const ASK_WAIT = 250;
  const BUSY_WAIT = 2000;   // how long to try again before the user is asked
  const claims = new Map();   // this tab's, by the name of the file: { id, isWriting, isRefused }
  const writers = new Map();   // other tabs that write, by the name of the file: { id, at }
  const isWrittenTo = (key) => writers.has(key) && Date.now() - writers.get(key).at < TURN_WAIT;
  function hearOfWrite({ claims: wanted, writes, wrote, id }) {
    if (writes) writers.set(writes, { id, at: Date.now() });
    if (wrote && writers.has(wrote) && writers.get(wrote).id === id) writers.delete(wrote);
    const mine = wanted && claims.get(wanted);
    if (!mine) return;
    if (mine.isWriting) channel.postMessage({ writes: wanted, id: mine.id });
    else if (mine.id < id) channel.postMessage({ claims: wanted, id: mine.id });
    else mine.isRefused = true;
  }
  const endClaim = (key) => {
    const { id, isWriting } = claims.get(key);
    claims.delete(key);
    if (isWriting) channel.postMessage({ wrote: key, id });
  };
  window.addEventListener('pagehide', () => { for (const [key, { id, isWriting }] of claims) if (isWriting) channel.postMessage({ wrote: key, id }); });
  async function askOthers(key, work) {
    if (!channel) return work();
    const claim = { id: newId(), isWriting: false, isRefused: false };
    claims.set(key, claim);
    try {
      for (const end = Date.now() + BUSY_WAIT; ;) {
        claim.isRefused = false;
        channel.postMessage({ claims: key, id: claim.id });
        await new Promise((resolve) => setTimeout(resolve, ASK_WAIT));
        if (!claim.isRefused && !isWrittenTo(key)) break;
        if (Date.now() >= end) throw new DOMException('Another tab is writing to this file', 'NoModificationAllowedError');
      }
      claim.isWriting = true;
      channel.postMessage({ writes: key, id: claim.id });
      return await work();
    } finally { endClaim(key); }
  }

  // What is open now becomes a draft of its own, and the page goes on with a new one. Only once one of
  // the two storages has it: else nothing changes. Resolves to 'kept' or 'failed', or
  // to 'late' when another document was opened meanwhile.
  // A draft that was shown as it is, such as one recovered after a restart, is kept as a copy with a number
  // of its own: this page goes on from the shown one, and clears it away once it has a draft of its own. No
  // draft begins from the copy, so nothing clears it away until the user opens or discards it.
  const keptHere = new Map();   // the drafts this page has kept so, by id
  // Puts a draft in both storages, and tells whether one of them has it. A database that doesn't answer is
  // not waited for long, nor at all when the local storage took it.
  async function isStored(one, goal) {
    const isLocal = setAside(one);
    const isInDatabase = writeDatabase(goal, one);
    return isLocal || !!(await Promise.race([isInDatabase, new Promise((resolve) => setTimeout(resolve, SWITCH_WAIT, false))]));
  }
  async function keepAsAnother() {
    saveStateSoon.flush();
    const isOwn = isTouched();
    const shown = isOwn ? null : loaded;
    if (!isOwn && !shown) return 'kept';
    let mine;
    if (isOwn) mine = ownDraft();
    else {
      const id = newId();
      const { from: _from, over: _over, ...rest } = parseDraft(shown.text) || {};
      mine = { id, at: shown.at, from: [], root: shown.root, text: JSON.stringify({ ...rest, id, from: [], root: shown.root, savedAt: shown.at }) };
    }
    // The same text, kept by this page before, as when Reload is asked for again: that one is written again,
    // in case it is gone, and not a second one. `others` doesn't tell, as it is without what is shown now.
    const text = parseDraft(mine.text);
    const before = [...keptHere.values()].find((one) => isSameText(parseDraft(one.text), text));
    if (before) {
      const isThere = await isStored(before, `copy:${before.id}`) || knownInDatabase.get(before.id) >= before.at;
      stored.local = stored.database = '';
      if (!isThere) return 'failed';
      others = latestOf([...others.filter((one) => one.id !== before.id), before]);
      return 'kept';
    }
    const doc = docTurn;
    const isSafe = await isStored(mine, isOwn ? wanted() : `copy:${mine.id}`);
    if (doc !== docTurn) return 'late';   // this page's draft is that of another document by now
    if (!isSafe) return 'failed';
    others = latestOf([...others, mine]);
    keptHere.set(mine.id, mine);
    if (!isOwn) { stored.local = stored.database = ''; return 'kept'; }   // the shown one goes as it would
    me = { id: newId(), from: [], root: me.root };
    hasOwn = false;
    numbered = '';
    stored.local = stored.database = '';
    holdOpen();
    return 'kept';
  }

  // Opens the other draft. This one stays where it is: every page has its own, so nothing has to move.
  const SWITCH_WAIT = 5000;
  let isSwitching = false;
  let comeBack = null;   // where the user was in the diagram that another one was opened beside: its text and the place
  const offered = () => [...others].sort((a, b) => (a.root === me.root) - (b.root === me.root) || a.at - b.at).filter((one) => one.root === me.root || !openIds.has(one.id));
  async function openAside() {
    const other = offered().pop();
    if (!other || isSwitching) return;
    isSwitching = true;
    const turn = linkTurn;
    const end = Date.now() + SWITCH_WAIT;
    try {
      // What is open has to be safe, as it is at that moment. Mostly it is, and this takes no time at all.
      for (;;) {
        saveStateSoon.flush();
        if (!isTouched() || isKept() || setAside(ownDraft())) break;
        if (Date.now() > end) { toast('The other draft can’t be opened now. Both are still kept.', 'error'); return; }
        await Promise.race([lastSave, new Promise((resolve) => setTimeout(resolve, DRAFT_WAIT))]);
        if (!isKept()) await new Promise((resolve) => setTimeout(resolve, 200));
        // Another document, or a question about this one: then it is no longer this draft that should go.
        if (turn !== linkTurn || modals.length) return;
      }
      const mine = isTouched() ? ownDraft() : loaded;
      const s = { ...draftNow(), ...Object.fromEntries(DOCUMENT_KEYS.map((key) => [key, parseDraft(other.text)[key]])) };
      others = others.filter((one) => one !== other);
      keptHere.delete(other.id);
      if (mine && isBlank(mine)) removeDrafts([mine]).catch(() => {});
      else if (mine && mine.id !== other.id && !isBegunFrom(other, mine)) others = latestOf([...others, mine]);
      adoptDraft(other, s);
      hasOwn = true;   // it counts as the latest from now on
      noteDraft(me.id);
      saveState();
      const back = comeBack && comeBack.code === code.value ? comeBack : null;
      if (back) {
        comeBack = null;
        code.setSelectionRange(back.start, back.end, back.way);
        Object.assign(edScroll, { scrollTop: back.top, scrollLeft: back.left });
        code.focus({ preventScroll: true });
      }
      showAside();
    } finally { isSwitching = false; }
  }
  async function discardAside() {
    const other = offered().pop();
    if (!other || isSwitching) return;
    isSwitching = true;
    try {
      if (!(await confirmDialog({ title: 'Discard the other draft?', body: `The draft of ${labelOf(parseDraft(other.text))} that was put aside will be gone. The one that is open stays as it is.`, ok: 'Discard it' }))) return;
      await seeOpenIds();
      await removeDrafts([other, ...other.from.filter((one) => !openIds.has(one.id))]);   // or an earlier version would be back
      // The local storage may still have it as the one written last.
      try {
        const last = localDraft(localStorage.getItem(STORAGE_KEY));
        if (last && last.id === other.id) { localStorage.removeItem(STORAGE_KEY); stored.local = ''; }
      } catch (_) { /* blocked */ }
      others = others.filter((one) => one !== other);
      keptHere.delete(other.id);
      saveState();
      showAside();
    } catch (_) { toast('The other draft can’t be discarded now', 'error'); } finally { isSwitching = false; }
  }
  function showAside() {
    const list = offered();
    const other = !isLooking && list[list.length - 1];
    $('aside-notice').hidden = !other;
    if (!other) return;
    const theirs = parseDraft(other.text);
    const lines = theirs.code.split('\n').length;
    const when = new Date(other.at).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    const more = list.length > 1 ? ` There ${list.length === 2 ? 'is 1 more' : `are ${list.length - 1} more`}.` : '';
    const isSameDiagram = other.root === me.root;
    // Nothing was changed here, and the other one went on from what is shown.
    const isNewer = isSameDiagram && !isTouched() && !!loaded && (other.id === loaded.id || isBegunFrom(other, loaded));
    $('aside-title').textContent = isNewer ? 'This diagram was changed in another tab' : isSameDiagram ? 'This diagram was also changed elsewhere' : 'There is another draft';
    $('aside-notice-text').textContent = `${labelOf(theirs)}, ${lines} line${lines === 1 ? '' : 's'}, from ${when}. `
      + (isNewer ? 'Here you see it as it was before.' : isSameDiagram ? 'Both versions are kept until you discard one.' : 'Both drafts are kept until you discard one.') + more;
    $('aside-discard').hidden = isNewer;
    // The one that this was opened beside, on purpose: it is no surprise, and there is a way back.
    const isBack = !!comeBack && comeBack.code === theirs.code;
    if (isBack) {
      $('aside-title').textContent = `${labelOf(theirs)} is kept`;
      $('aside-notice-text').textContent = `It is as you left it, with ${lines} line${lines === 1 ? '' : 's'}.${more}`;
    }
    $('aside-open').textContent = isBack ? 'Go back to it' : 'Open it';
  }
  $('aside-open').addEventListener('click', (e) => { if (e.detail < 2) openAside(); });   // a double click is one
  $('aside-discard').addEventListener('click', discardAside);

  function loadState(s) {
    isLoaded = true;
    if (!s) { code.value = DEFAULT_DOC; return; }
    state.returning = typeof s.code === 'string';
    code.value = typeof s.code === 'string' ? s.code : DEFAULT_DOC;
    state.savedText = typeof s.lastSavedContent === 'string' ? s.lastSavedContent : code.value;
    if (typeof s.fileName === 'string' && s.fileName.trim()) state.fileName = s.fileName;
    if (typeof s.fileId === 'string') state.fileId = s.fileId;
    state.fromFile = s.fromFile === true;
    const { block } = s;
    state.block = null;
    if (block && typeof block.file === 'string' && Array.isArray(block.marks) && block.marks.every((mark) => typeof mark === 'string') && block.marks[block.at] !== undefined) {
      const { paths, nears, ids } = block;
      const isWhole = [paths, nears, ids].every((list) => Array.isArray(list) && list.length === block.marks.length && list.every((one) => typeof one === 'string'));
      state.block = { at: block.at, heading: String(block.heading || ''), under: Number(block.under), marks: block.marks, ...(isWhole ? { paths, nears, ids } : {}) };
      state.fileName = block.file;
      state.fileId = typeof block.fileId === 'string' ? block.fileId : '';
      state.fromFile = block.isLinked === true;
    }
    state.savedToDisk = s.savedToDisk === true;
    state.isUnwritten = beganEmpty() && (!code.value || code.value === NEW_EXAMPLE);
    // Whether it arrived is as open after a restart as before, whatever the text is at the moment.
    // Version 2.3 and earlier took every download for a saved file.
    if (typeof s.savedUnsure === 'string') state.savedUnsure = s.savedUnsure;
    else if (state.savedToDisk && !state.fromFile && !state.fileId) state.savedUnsure = state.fileName;
    if (typeof s.unsureDownload === 'string' && s.unsureDownload) { state.downloadedText = code.value; state.downloadedName = s.unsureDownload; }
    if (s.uiTheme === 'light' || s.uiTheme === 'dark') state.uiTheme = s.uiTheme;
    const fits = (id, mode) => THEME_BY_ID.has(id) && !!THEME_BY_ID.get(id).dark === (mode === 'dark');
    if (s.mermaidThemes && typeof s.mermaidThemes === 'object') {
      for (const mode of ['light', 'dark']) if (fits(s.mermaidThemes[mode], mode)) state.themes[mode] = s.mermaidThemes[mode];
    } else if (THEME_BY_ID.has(s.mermaidTheme)) {
      // Saved by version 2.0 or earlier: one theme, for whichever mode it suits, and its pair.
      const mode = THEME_BY_ID.get(s.mermaidTheme).dark ? 'dark' : 'light';
      state.themes[mode] = s.mermaidTheme;
      const pair = THEME_PAIRS[s.mermaidTheme];
      if (pair) state.themes[mode === 'dark' ? 'light' : 'dark'] = pair;
    }
    state.theme = state.themes[state.uiTheme];
    state.look = oneOf(LOOKS, s.look, state.look);
    // Version 1 kept a layout for each Mermaid version; take the one that was in use.
    const layout = s.mermaidVersion === '13' ? s.layoutEngineV13 : s.layoutEngine;
    state.engine = oneOf(LAYOUT_ENGINES, layout === 'dagre' ? DEFAULT_LAYOUT : layout, state.engine);
    if (typeof s.htmlLabels === 'boolean') state.htmlLabels = s.htmlLabels;
    if (typeof s.nameCheck === 'boolean') state.nameCheck = s.nameCheck;
    if (Array.isArray(s.ignoredNames)) state.ignoredNames = s.ignoredNames.filter((k) => typeof k === 'string');
    state.charset = oneOf(CHARSETS, s.textCharset, state.charset);
    state.grid = oneOf(GRIDS, s.pattern, state.grid);
    state.layout = oneOf(LAYOUTS, s.layoutMode, state.layout);
    if (Number.isFinite(s.splitPercent)) state.split = clamp(s.splitPercent, 15, 85);
    if (Number.isFinite(s.fontSize)) state.fontSize = clamp(s.fontSize, 10, 24);
    if (typeof s.wordWrap === 'boolean') state.wrap = s.wordWrap;
    if ([1, 2, 3, 4].includes(s.pngScale)) state.pngScale = s.pngScale;
    if (s.exportBg === 'solid' || s.exportBg === 'transparent') state.exportBg = s.exportBg;
    if (typeof s.showStart === 'boolean') state.showStart = s.showStart;
    state.outline = s.outline === true;
  }

  // Where the draft stands: 'pending' (about to be saved), 'saved', 'single' (saved, but only one of the two
  // places took it), 'failed' (no room for it anywhere), 'unavailable' (this browser gives the page no
  // storage), or 'looking' (for the other copy of it).
  let draft = 'pending';
  let local = 'saved';      // how it went with the local storage: 'saved', 'failed' or 'unavailable'
  let database = null;      // and with the database: true, false, or null when it hasn't answered in time
  const draftFailing = () => draft === 'failed' || draft === 'unavailable';

  const draftNow = () => ({
    code: code.value,
    lastSavedContent: state.savedText,
    // Versions before 2.9 don't know of diagrams in a Markdown file, and would write one over the whole
    // file. They find it here as a diagram without a file.
    fileName: ownName(),
    fileId: state.block ? '' : state.fileId,
    fromFile: state.fromFile && !state.block,
    block: state.block && { ...state.block, file: state.fileName, fileId: state.fileId, isLinked: state.fromFile },
    savedToDisk: state.savedToDisk,
    savedUnsure: state.savedUnsure,
    unsureDownload: unsureName(),
    ignoredNames: state.ignoredNames,
    settingsAt,
    uiTheme: state.uiTheme,
    mermaidTheme: state.theme,
    mermaidThemes: state.themes,
    look: state.look,
    layoutEngine: state.engine,
    htmlLabels: state.htmlLabels,
    nameCheck: state.nameCheck,
    textCharset: state.charset,
    pattern: state.grid,
    layoutMode: state.layoutWas || state.layout,
    splitPercent: state.split,
    fontSize: state.fontSize,
    wordWrap: state.wrap,
    pngScale: state.pngScale,
    exportBg: state.exportBg,
    outline: state.outline,
    showStart: state.showStart
  });
  const docNow = () => { const s = draftNow(); return JSON.stringify(DOCUMENT_KEYS.map((key) => s[key])); };
  const settingsNow = () => JSON.stringify(settingsOf(draftNow()));
  const isTouched = () => hasOwn || docNow() !== loadedDoc;

  // What should be in both places now, as a key: this page's own draft, or as long as nothing was changed,
  // the one it shows. '' when there is nothing to keep.
  const wanted = () => (isTouched() ? `own:${me.id}:${docNow()}:${settingsNow()}` : loaded ? `as it was:${loaded.id}@${loaded.at}` : '');
  const stored = { local: '', database: '' };   // what is there
  let numbered = '';
  // This page's own draft as it is now. Only a change gives it a new number.
  function ownDraft() {
    const goal = `own:${me.id}:${docNow()}:${settingsNow()}`;
    if (goal !== numbered) {
      numbered = goal;
      savedAt = Math.max(Date.now(), savedAt + 1);
      if (!hasOwn) { hasOwn = true; noteDraft(me.id); showAside(); }
    }
    const { id, from, root } = me;
    return { id, at: savedAt, from, root, text: JSON.stringify({ id, from, root, savedAt, ...draftNow() }) };
  }
  // Whether the draft as it is now is certain to be in the database.
  const isKept = () => stored.database === wanted() && (!sending || sending.goal !== stored.database);

  // Keeps a draft in the local storage under its own name. False when there is no room.
  let hasSetAside = false;
  function setAside(one) {
    try { localStorage.setItem(asideKey(one.id), one.text); hasSetAside = true; return true; } catch (_) { return false; }
  }
  // The place in the local storage is for whichever tab wrote last. What another one has there is set aside
  // first, unless the database has it, or this draft began from it.
  function writeLocal(one) {
    const last = localDraft(localStorage.getItem(STORAGE_KEY));
    if (last && last.id !== one.id) {
      const isNeeded = !isBegunFrom(one, last) && !(knownInDatabase.get(last.id) >= last.at) && !isSameText(parseDraft(last.text), parseDraft(one.text));
      // An unchanged draft doesn't take the place of a later one.
      if (one === loaded && last.at > one.at) return;
      if (isNeeded) { localStorage.setItem(asideKey(last.id), last.text); hasSetAside = true; }
    } else if (last && (last.at > one.at || (last.at === one.at && last.text === one.text))) return;
    localStorage.setItem(STORAGE_KEY, one.text);
  }
  let sending = null;   // the last one on its way to the database: { goal, done }
  function writeDatabase(goal, one) {
    if (sending && sending.goal === goal) return sending.done;
    const { id, at, from, root, text } = one;
    stored.database = goal;
    const done = inDatabase('readwrite', (store, transaction) => {
      store.put(id === 'last' ? { at, text } : { id, at, from, root, text }, draftKey(id));
      if (transaction.commit) transaction.commit();   // it must not wait for this page, which may be closing
    }).then(() => true, () => { if (stored.database === goal) stored.database = ''; return false; }).then((isThere) => {
      if (sending && sending.done === done) sending = null;
      database = isThere;
      if (isThere && id === me.id) { knownInDatabase.set(id, at); afterSaving(); }
      return isThere;
    });
    sending = { goal, done };
    return done;
  }
  // Once a draft of this page is in the database, what it began from is no longer needed.
  let cleanedFor = '';
  function afterSaving() {
    tellOthers();
    if (!isRead || hasSetAside) lookSoon();   // the database works again
    if (cleanedFor === me.id) return;
    cleanedFor = me.id;
    clearAway(me.from).catch(() => { cleanedFor = ''; });
  }

  function saveSettings() {
    settingsAt = Math.max(Date.now(), settingsAt + 1);
    savedSettings = settingsNow();
    const values = { ...settingsOf(draftNow()), settingsAt };
    try {
      // With whatever draft is there, by whichever tab: that stays as it is.
      const last = parseDraft(localStorage.getItem(STORAGE_KEY));
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...last, ...values }));
      local = 'saved';
    } catch (err) { local = storageIsFull(err) ? 'failed' : 'unavailable'; }
    return inDatabase('readwrite', (store, transaction) => { store.put(values, 'settings'); if (transaction.commit) transaction.commit(); }).then(() => true, () => false);
  }

  // Brings both places up to date, each whatever happens to the other, and does nothing when they are.
  // `lastSave` resolves when it is known how that went.
  let lastSave = Promise.resolve();
  function saveState() {
    if (!isLoaded) return;
    let work = null;
    if (settingsNow() !== savedSettings) {
      if (isTouched()) { settingsAt = Math.max(Date.now(), settingsAt + 1); savedSettings = settingsNow(); } else work = saveSettings();
    }
    const goal = wanted();
    if (goal && (stored.local !== goal || stored.database !== goal)) {
      const one = isTouched() ? ownDraft() : loaded;
      if (stored.local !== goal) {
        try { writeLocal(one); stored.local = goal; local = 'saved'; }
        catch (err) { local = storageIsFull(err) ? 'failed' : 'unavailable'; }
      }
      const isThere = one === loaded && knownInDatabase.get(one.id) >= one.at;
      if (isThere) stored.database = goal;
      // While the database hasn't been read, an unchanged draft may be older than what it has.
      else if (stored.database !== goal && !(one === loaded && !isRead)) work = writeDatabase(goal, one);
      else if (sending) work = sending.done;
    } else if (!goal) {
      // Nothing to save. This finds out whether the browser keeps anything at all.
      try { localStorage.setItem(STORAGE_KEY + '_test', ''); localStorage.removeItem(STORAGE_KEY + '_test'); local = 'saved'; }
      catch (err) { local = storageIsFull(err) ? 'failed' : 'unavailable'; }
    } else if (sending && sending.goal === goal) work = sending.done;

    const settle = () => {
      if (wanted() !== goal || saveStateSoon.isDue()) return;   // there is a later one
      draft = isLooking && !isTouched() ? 'looking'
        : local === 'saved' ? (database === false ? 'single' : 'saved') : database ? 'single' : local;
      showDraftState();
    };
    if (!work) { settle(); return; }
    // A failure stays on show until it is known that this one succeeds.
    if (local === 'saved' || !draftFailing()) draft = isLooking && !isTouched() ? 'looking' : 'pending';
    showDraftState();
    // The database has its time. What comes after that still counts.
    const slow = {};
    const done = work.then((isThere) => { database = isThere; return isThere; });
    lastSave = Promise.race([done, new Promise((resolve) => setTimeout(resolve, DRAFT_WAIT, slow))]).then((result) => {
      if (result === slow) { database = null; done.then(settle); }
      settle();
    });
  }

  // Full, as opposed to blocked. Some browsers block storage by allowing it no room at all.
  function storageIsFull(err) {
    if (!err || (err.name !== 'QuotaExceededError' && err.name !== 'NS_ERROR_DOM_QUOTA_REACHED')) return false;
    try { return localStorage.length > 0; } catch (_) { return false; }
  }

  const saveStateSoon = debounce(saveState, 250);
  function persist() {
    // A failure stays on show until a save succeeds.
    if (!draftFailing()) { draft = 'pending'; showDraftState(); }
    keepNow();
    saveStateSoon();
  }
  // What is written while the page closes doesn't always arrive: in Edge 160, about 2 of 100 times it is
  // missing in the database, and as often the local storage is outdated. So an edit doesn't wait for
  // `saveState`: the database gets it at once, or, while it is still busy with the one before, right after.
  let isBehind = false;
  function keepNow() {
    if (!isLoaded || !isTouched() || stored.database === wanted()) return;
    if (sending) {
      if (!isBehind) { isBehind = true; sending.done.then(() => { isBehind = false; keepNow(); }); }
      return;
    }
    writeDatabase(wanted(), ownDraft());
  }
  // As the page closes or goes out of sight, only what isn't saved yet is written.
  window.addEventListener('pagehide', () => saveStateSoon.flush());
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveStateSoon.flush(); else lookSoon(); });
  // There may be room again after a visit to another tab or to the browser's settings.
  window.addEventListener('focus', () => { if (draftFailing() || draft === 'single') saveStateSoon.flush(); lookSoon(); });
  window.addEventListener('beforeunload', (e) => {
    const isInDatabase = isKept();   // what is only written now can't be waited for
    saveStateSoon.flush();
    if (local !== 'saved' && !isInDatabase && (isDirty() || isDownloadUnsure() || state.replacedElsewhere) && !isSafeElsewhere() && code.value.trim()) { e.preventDefault(); e.returnValue = ''; }
  });

  // A diagram begun with New, and not in a file since.
  const beganEmpty = () => !state.savedText && !state.savedToDisk && !state.fromFile && !state.block;
  // The example of a new diagram, as it is given, is nobody's work, no more than a template is.
  const isDirty = () => code.value !== state.savedText && !(beganEmpty() && code.value === NEW_EXAMPLE);
  // The browser doesn't tell a page whether a download was blocked, cancelled or finished.
  // So there can be doubt about the last download, and about the one that the document was saved with.
  function unsureName() {
    if (code.value === state.copiedText) return '';
    if (code.value === state.downloadedText) return state.downloadedName;
    return code.value === state.savedText ? state.savedUnsure : '';
  }
  const isDownloadUnsure = () => !!unsureName();
  // The text in the editor is certainly in a file or a copy as well.
  const isSafeElsewhere = () => code.value === state.copiedText || (state.savedToDisk && !state.replacedElsewhere && !isDirty() && !isDownloadUnsure());

  const DRAFT_STATES = {
    pending: { label: 'Saving draft…', tip: 'Your work is kept in this browser automatically' },
    saved: { label: 'Draft saved locally', tip: 'Your work is kept in this browser automatically' },
    single: { label: 'Draft saved, one copy only', tip: 'Usually the browser keeps two. One of its storages is full or not available, so keep important work in a file as well.' },
    looking: { label: 'Looking for your latest draft…', tip: 'The browser is slow to answer. You can write already: nothing will be lost.' },
    failed: {
      label: 'Draft could not be saved',
      tip: 'This browser’s storage has no room for your draft',
      title: 'Draft could not be saved',
      text: 'This browser’s storage has no room for it. Save a copy, or your latest changes will be lost when you close or reload this page.'
    },
    unavailable: {
      label: 'Local storage unavailable — Save a copy',
      tip: 'This browser isn’t letting MermaiDaC keep your draft',
      title: 'Local storage unavailable',
      text: 'This browser isn’t letting MermaiDaC keep your draft. Save a copy, or your work will be lost when you close or reload this page.'
    }
  };

  function showDraftState() {
    const s = DRAFT_STATES[draft];
    $('start-warn').hidden = !draftFailing();
    $('start-warn').lastElementChild.textContent = draft === 'failed'
      ? 'This browser’s storage is full, so your draft can’t be saved in it.'
      : 'Local storage is unavailable, so your draft can’t be kept in this browser.';
    const el = $('st-save');
    el.className = 'st-save ' + draft;
    el.dataset.tip = s.tip;
    el.lastElementChild.textContent = s.label;
    const notice = $('draft-notice');
    const show = draftFailing() && !isSafeElsewhere();
    const unsure = isDownloadUnsure();
    const title = unsure ? 'Check your download' : s.title;
    const text = unsure
      ? `Is “${unsureName()}” in your downloads? The browser doesn’t say whether a download was blocked or cancelled, and this draft is not saved anywhere else.`
      : s.text;
    // Written only when it changes, so that screen readers announce it once.
    if (show && (notice.hidden || $('draft-notice-title').textContent !== title || $('draft-notice-text').textContent !== text)) {
      $('draft-notice-title').textContent = title;
      $('draft-notice-text').textContent = text;
      $('draft-copy').textContent = unsure ? 'Download again' : 'Save a copy';
      $('draft-got').hidden = !unsure;
      $('draft-retry').hidden = unsure;
    }
    notice.hidden = !show;
  }

  /* ============================================================
     TOASTS
     ============================================================ */
  const toastsEl = $('toasts');

  function dismissToast(el) {
    if (el.classList.contains('out')) return;
    el.classList.add('out');
    setTimeout(() => el.remove(), 200);
  }

  function toast(message, type = 'success') {
    for (const t of [...toastsEl.children]) if (t.dataset.msg === message) t.remove();
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.dataset.msg = message;
    el.innerHTML = icon(type === 'error' ? 'alert' : type === 'info' ? 'info' : 'check') + '<span></span>';
    el.lastChild.textContent = message;
    toastsEl.appendChild(el);
    while (toastsEl.children.length > 3) toastsEl.firstChild.remove();
    setTimeout(() => dismissToast(el), type === 'error' ? 5200 : 2600);
    el.addEventListener('click', () => dismissToast(el));
  }

  /* ============================================================
     TOOLTIPS  (data-tip="Label" data-keys="Mod+S")
     ============================================================ */
  const tipEl = $('tooltip');
  let tipTimer = 0;
  let tipTarget = null;
  let tipHiddenAt = 0;

  function showTip(target) {
    if (!target.isConnected || target.getAttribute('aria-expanded') === 'true') return;
    tipEl.textContent = target.dataset.tip;
    if (target.dataset.keys) {
      const k = document.createElement('kbd');
      k.textContent = fmtKeys(target.dataset.keys);
      tipEl.appendChild(k);
    }
    const r = target.getBoundingClientRect();
    const t = tipEl.getBoundingClientRect();
    let top = r.bottom + 8;
    if (top + t.height > window.innerHeight - 6) top = r.top - t.height - 8;
    const left = clamp(r.left + r.width / 2 - t.width / 2, 6, window.innerWidth - t.width - 6);
    tipEl.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    tipEl.classList.add('show');
  }

  function hideTip() {
    clearTimeout(tipTimer);
    if (tipEl.classList.contains('show')) tipHiddenAt = performance.now();
    tipEl.classList.remove('show');
    tipTarget = null;
  }

  function queueTip(target, delay) {
    hideTip();
    tipTarget = target;
    tipTimer = setTimeout(() => showTip(target), delay);
  }

  document.addEventListener('pointerover', (e) => {
    const t = e.target instanceof Element ? e.target.closest('[data-tip]') : null;
    if (t === tipTarget) return;
    if (!t || e.pointerType === 'touch') { hideTip(); return; }
    queueTip(t, performance.now() - tipHiddenAt < 400 ? 80 : 480);
  });
  document.addEventListener('focusin', (e) => {
    const t = e.target instanceof Element ? e.target.closest('[data-tip]') : null;
    if (t && t.matches(':focus-visible')) queueTip(t, 300);
  });
  document.addEventListener('focusout', hideTip);
  document.addEventListener('pointerdown', hideTip, true);
  document.addEventListener('keydown', hideTip, true);
  document.addEventListener('wheel', hideTip, { capture: true, passive: true });
  document.documentElement.addEventListener('mouseleave', hideTip);

  /* ============================================================
     POPOVERS
     ============================================================ */
  let pop = null; // { el, anchor }

  function placePopover(el, anchor, align) {
    const a = anchor.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = clamp(align === 'end' ? a.right - w : a.left, 8, Math.max(8, window.innerWidth - w - 8));
    let top = a.bottom + 6;
    if (top + h > window.innerHeight - 8 && a.top - h - 6 >= 8) top = a.top - h - 6;
    el.style.left = Math.round(left) + 'px';
    el.style.top = Math.round(top) + 'px';
  }

  function closePopover(restoreFocus = false) {
    if (!pop) return;
    const { el, anchor } = pop;
    pop = null;
    el.hidden = true;
    anchor.setAttribute('aria-expanded', 'false');
    if (restoreFocus) anchor.focus({ preventScroll: true });
  }

  function openPopover(el, anchor, opts = {}) {
    closePopover();
    hideTip();
    if (opts.beforeOpen) opts.beforeOpen();
    el.hidden = false;
    anchor.setAttribute('aria-expanded', 'true');
    pop = { el, anchor };
    placePopover(el, anchor, opts.align);
    el.focus({ preventScroll: true });
  }

  function bindPopover(anchor, el, opts) {
    anchor.addEventListener('click', () => {
      if (pop && pop.el === el) closePopover();
      else openPopover(el, anchor, opts);
    });
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
      const items = [...el.querySelectorAll('button:not(:disabled)')];
      if (!items.length) return;
      e.preventDefault();
      const i = items.indexOf(document.activeElement);
      let n = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : items.length - 1;
      if (i === -1 && e.key === 'ArrowUp') n = items.length - 1;
      items[(n + items.length) % items.length].focus();
    });
    el.addEventListener('focusout', (e) => {
      if (pop && pop.el === el && e.relatedTarget instanceof Node && !el.contains(e.relatedTarget) && !anchor.contains(e.relatedTarget)) {
        closePopover();
      }
    });
  }

  document.addEventListener('pointerdown', (e) => {
    if (pop && !pop.el.contains(e.target) && !pop.anchor.contains(e.target)) closePopover();
  }, true);
  window.addEventListener('resize', () => closePopover());

  /* ============================================================
     MODALS
     ============================================================ */
  const modals = []; // stack of { el, prev, dismiss }

  function openModal(el, focusEl, dismiss) {
    closePopover();
    hideTip();
    const top = modals[modals.length - 1];
    if (top) top.el.inert = true;
    appEl.inert = true;
    modals.push({ el, prev: document.activeElement, dismiss });
    el.hidden = false;
    (focusEl || el).focus({ preventScroll: true });
  }

  function closeModal(el) {
    const i = modals.findIndex((m) => m.el === el);
    if (i === -1) return;
    const [m] = modals.splice(i, 1);
    el.hidden = true;
    el.inert = false;
    const top = modals[modals.length - 1];
    if (top) top.el.inert = false;
    else appEl.inert = false;
    const prev = m.prev instanceof HTMLElement && m.prev.isConnected && m.prev !== document.body && !m.prev.closest('[hidden]') ? m.prev : code;
    prev.focus({ preventScroll: true });
  }

  const isModalOpen = (el) => modals.some((m) => m.el === el);

  for (const el of document.querySelectorAll('.modal')) {
    el.addEventListener('pointerdown', (e) => {
      if (e.target !== el) return;
      const m = modals.find((x) => x.el === el);
      if (m && m.dismiss) m.dismiss();
    });
  }

  const confirmEl = $('modal-confirm');
  // With `alt`, a third answer, which resolves to 'alt'. `isSafe` is for a question whose OK loses nothing.
  function confirmDialog({ title, body, ok = 'Discard', alt = '', isSafe = false }) {
    return new Promise((resolve) => {
      const okBtn = $('confirm-ok');
      const cancelBtn = $('confirm-cancel');
      const altBtn = $('confirm-alt');
      $('confirm-title').textContent = title;
      $('confirm-body').textContent = body;
      okBtn.textContent = ok;
      okBtn.className = `btn ${isSafe ? 'btn-primary' : 'btn-danger'}`;
      altBtn.textContent = alt;
      altBtn.hidden = !alt;
      const done = (value) => {
        okBtn.onclick = cancelBtn.onclick = altBtn.onclick = null;
        closeModal(confirmEl);
        resolve(value);
      };
      okBtn.onclick = () => done(true);
      cancelBtn.onclick = () => done(false);
      altBtn.onclick = () => done('alt');
      openModal(confirmEl, isSafe ? okBtn : cancelBtn, () => done(false));
    });
  }

  // Resolves true when it is safe to replace the editor content: without a question only when a copy
  // is known to be in a file. The draft in this browser doesn't count, as it is replaced too.
  async function confirmDiscard(action) {
    await seeOpenIds();   // for `loadDocument`
    if (!code.value.trim()) return true;
    if (isDownloadUnsure()) {
      const isThere = await confirmDialog({
        title: `Is “${unsureName()}” in your downloads?`,
        body: `The browser doesn’t say whether a download was blocked or cancelled. ${action} will replace this diagram, and this may be the only copy.`,
        ok: 'It’s there, go on'
      });
      if (isThere) confirmDownload();
      return isThere;
    }
    const isReplaced = state.replacedElsewhere && !isDirty() && !isSafeElsewhere();   // the file had this text, until another tab saved
    const isGone = (state.linkLost === 'missing' && !isSafeElsewhere()) || isReplaced;
    if (!isDirty() && !isGone) return true;
    return confirmDialog({
      title: isGone ? 'Discard this diagram?' : 'Discard unsaved changes?',
      body: isGone
        ? `${isReplaced ? (state.replacedElsewhere === 'tab' ? `Another tab has saved something else to “${state.fileName}”` : `Something else has changed “${state.fileName}”`) : `The file of “${state.fileName}” is no longer where it was`}. ${action} will replace this diagram, and this may be the only copy.`
        : `${docLabel()} has edits that are not saved to a file. ${action} will replace them.`,
      ok: isGone ? 'Discard it' : 'Discard changes'
    });
  }

  /* ============================================================
     SEGMENTED CONTROLS
     ============================================================ */
  const segs = [];

  function fillSeg(el, options) {
    el.innerHTML = options.map((o) =>
      `<button type="button" role="radio" data-value="${esc(String(o.value))}"`
      + (o.icon ? ` aria-label="${esc(o.label)}" data-tip="${esc(o.label)}"` : o.tip ? ` data-tip="${esc(o.tip)}"` : '')
      + (o.keys ? ` data-keys="${o.keys}"` : '')
      + `>${o.icon ? icon(o.icon) : esc(o.label)}</button>`
    ).join('');
    el.dataset.opts = options.map((o) => o.value).join('|');
  }

  // `options` may be a function, for a control whose choices can change.
  function buildSeg(el, options, get, set) {
    const list = typeof options === 'function' ? options : () => options;
    fillSeg(el, list());
    el.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-value]');
      if (!btn) return;
      const opt = list().find((o) => String(o.value) === btn.dataset.value);
      if (opt && opt.value !== get()) set(opt.value);
    });
    segs.push({ el, get, list });
  }

  function syncSegs() {
    for (const { el, get, list } of segs) {
      const options = list();
      if (el.dataset.opts !== options.map((o) => o.value).join('|')) fillSeg(el, options);
      const v = String(get());
      for (const b of el.children) b.setAttribute('aria-checked', String(b.dataset.value === v));
    }
  }

  /* ============================================================
     CODE EDITOR — highlighted mirror under a transparent textarea
     ============================================================ */
  const editorEl = $('editor');
  const edScroll = $('ed-scroll');
  const edLines = $('ed-lines');
  const TAB = 4;
  const INDENT = ' '.repeat(TAB);

  const KEYWORDS = new Set((
    'subgraph end direction participant actor loop alt else opt par and critical option break rect note '
    + 'activate deactivate autonumber title section class classDef style linkStyle click state namespace '
    + 'dateFormat axisFormat tickInterval excludes includes todayMarker weekday commit branch checkout switch '
    + 'merge cherry-pick group service junction x-axis y-axis bar line quadrant-1 quadrant-2 quadrant-3 '
    + 'quadrant-4 accTitle accDescr root showData box create destroy link links properties details columns '
    + 'block space interpolate'
  ).split(' '));
  const INLINE_KEYWORDS = {
    participant: new Set(['as']), actor: new Set(['as']), state: new Set(['as']),
    note: new Set(['left', 'right', 'of', 'over']),
    service: new Set(['in']), group: new Set(['in']), junction: new Set(['in']),
    commit: new Set(['id', 'tag', 'type']), merge: new Set(['id', 'tag', 'type']), branch: new Set(['order']),
    click: new Set(['href', 'call', 'callback']),
    direction: new Set(['TB', 'TD', 'BT', 'LR', 'RL'])
  };
  const DIRECTIONS = new Set(['TB', 'TD', 'BT', 'LR', 'RL']);

  const RE_STR = /"(?:[^"\\]|\\.)*"?/y;
  const RE_ER = /[|}][|o](?:--|\.\.)[|o][|{]/y;
  const RE_ARROW = /(?:<\||(?<!\w)[xo*<](?=--|==|-\.))?(?:-\.+->?|-{2,}|={2,}|~{3,}|(?<![\w.])\.\.(?![\w.]))(?:\|>|>>|[>)]|[xo*](?!\w))?|-?->>|->|-x(?!\w)|-\)/y;
  const RE_NUM = /\d+(?:\.\d+)?[A-Za-z%]*/y;
  const RE_WORD = /[A-Za-z_]\w*/y;
  const RE_WORD_FIRST = /[A-Za-z_]\w*(?:-(?!-)\w+)*/y;
  const RE_OPEN = /[[({]+/y;
  const RE_CLOSE = /[\])}]+/y;

  const tk = (cls, text) => `<span class="tk-${cls}">${esc(text)}</span>`;

  // kind: 0 = body line, 1 = YAML front matter, 2 = diagram declaration line
  function highlight(text, kind) {
    if (!text) return '';
    if (kind === 1) {
      if (/^\s*---\s*$/.test(text)) return tk('meta', text);
      const m = /^(\s*(?:-\s+)?)([\w.-]+)(\s*:)(.*)$/.exec(text);
      return m ? esc(m[1]) + tk('meta', m[2]) + tk('punc', m[3]) + (m[4] ? tk('str', m[4]) : '') : esc(text);
    }
    const head = text.trimStart();
    if (head.startsWith('%%{')) return tk('meta', text);
    if (head.startsWith('%%')) return tk('comment', text);

    let out = '';
    let plain = '';
    let i = 0;
    let depth = 0;        // bracket nesting: label text inside brackets stays plain
    let first = true;     // no token seen yet on this line
    let lineKw = '';
    const n = text.length;
    const flush = () => { if (plain) { out += esc(plain); plain = ''; } };
    const take = (re) => { re.lastIndex = i; const m = re.exec(text); return m && m[0] ? m[0] : null; };
    const emit = (cls, t) => { flush(); out += tk(cls, t); i += t.length; first = false; };

    while (i < n) {
      const ch = text[i];
      if (ch === ' ' || ch === '\t') { plain += ch; i++; continue; }
      let t;
      if (ch === '"') { emit('str', take(RE_STR)); continue; }
      if (depth === 0 && (ch === '|' || ch === '}') && (t = take(RE_ER))) { emit('arrow', t); continue; }
      if (ch === '[' || ch === '(' || ch === '{') { t = take(RE_OPEN); depth += t.length; emit('punc', t); continue; }
      if (ch === ']' || ch === ')' || ch === '}') { t = take(RE_CLOSE); depth = Math.max(0, depth - t.length); emit('punc', t); continue; }
      if (depth > 0) { plain += ch; i++; continue; }
      if ((t = take(RE_ER)) || (t = take(RE_ARROW))) {
        emit('arrow', t);
        if (text[i] === '|') {
          const j = text.indexOf('|', i + 1);
          if (j !== -1) emit('label', text.slice(i, j + 1));
        }
        continue;
      }
      if (ch >= '0' && ch <= '9' && !/\w/.test(text[i - 1] || '')) { emit('num', take(RE_NUM)); continue; }
      if (/[A-Za-z_]/.test(ch)) {
        t = take(first ? RE_WORD_FIRST : RE_WORD);
        let cls = null;
        if (first) {
          lineKw = t.toLowerCase();
          if (kind === 2) cls = 'type';
          else if (KEYWORDS.has(t) || KEYWORDS.has(lineKw)) cls = 'kw';
        } else if (kind === 2 ? DIRECTIONS.has(t) : (INLINE_KEYWORDS[lineKw] && INLINE_KEYWORDS[lineKw].has(t))) {
          cls = 'kw';
        }
        if (cls) emit(cls, t);
        else { plain += t; i += t.length; first = false; }
        continue;
      }
      plain += ch; i++; first = false;
    }
    flush();
    return out;
  }

  const hlCache = new Map();
  function lineHtml(sig) {
    let html = hlCache.get(sig);
    if (html === undefined) {
      if (hlCache.size > 4000) hlCache.clear();
      html = highlight(sig.slice(1), sig.charCodeAt(0) - 48);
      hlCache.set(sig, html);
    }
    return html;
  }

  function makeRow(sig) {
    const row = document.createElement('div');
    row.className = 'ed-line';
    row.innerHTML = '<span class="ed-num"></span><span class="ed-text"></span>';
    row.lastChild.innerHTML = lineHtml(sig);
    return row;
  }

  let edSigs = [];
  let edActiveRow = null;
  let edErrorRow = null;
  let errorLine = null; // 1-based line of the current syntax error, if known
  let errorRange = null; // and the span of text it is about: { start, end }

  // Re-render only the rows that changed since the last call.
  function renderEditor() {
    const lines = code.value.split('\n');
    const kinds = lineKinds(lines);
    const next = lines.map((ln, i) => kinds[i] + ln);
    const prev = edSigs;
    const max = Math.min(prev.length, next.length);
    let a = 0;
    while (a < max && prev[a] === next[a]) a++;
    let pe = prev.length;
    let ne = next.length;
    while (pe > a && ne > a && prev[pe - 1] === next[ne - 1]) { pe--; ne--; }

    const rows = edLines.children;
    const common = Math.min(pe, ne) - a;
    for (let i = 0; i < common; i++) rows[a + i].lastChild.innerHTML = lineHtml(next[a + i]);
    if (ne - a > common) {
      const frag = document.createDocumentFragment();
      for (let i = a + common; i < ne; i++) frag.appendChild(makeRow(next[i]));
      edLines.insertBefore(frag, rows[a + common] || null);
    } else {
      for (let i = pe - 1; i >= a + common; i--) rows[i].remove();
    }
    edSigs = next;

    editorEl.style.setProperty('--digits', String(Math.max(2, String(next.length).length)));
    $('st-lines').textContent = `${next.length} ${next.length === 1 ? 'line' : 'lines'}`;
    $('st-chars').textContent = `${code.value.length.toLocaleString()} chars`;
    showSuggestion();
    markErrorRow();
    updateCursor();
  }

  // A new diagram is empty. The example is shown in grey beside the text and is never in it, so that nothing
  // can save, export or draw it, until the user takes it. Once they have written something of their own, it
  // stays away, also when all of that is deleted: Tab is for indenting then.
  const isSuggested = () => state.isUnwritten && beganEmpty() && !code.value;
  const SHORT_HINT = code.placeholder;
  $('ghost-code').textContent = NEW_EXAMPLE;
  function showSuggestion() {
    const isOn = isSuggested();
    $('ed-ghost').hidden = $('empty-example').hidden = !isOn;
    code.placeholder = isOn ? '' : SHORT_HINT;
    if (isOn) code.setAttribute('aria-describedby', 'ghost-hint'); else code.removeAttribute('aria-describedby');
  }
  function useExample() {
    if (!isSuggested()) return;
    if (state.layout === 'preview') setLayout('split');   // the text can't be edited while it is out of sight
    edit(0, 0, NEW_EXAMPLE);
  }
  for (const id of ['ghost-use', 'empty-example']) $(id).addEventListener('click', useExample);

  function markErrorRow() {
    const row = errorLine ? edLines.children[errorLine - 1] || null : null;
    if (row === edErrorRow) return;
    if (edErrorRow) edErrorRow.classList.remove('is-error');
    if (row) row.classList.add('is-error');
    edErrorRow = row;
  }

  function updateCursor() {
    const v = code.value;
    const s = code.selectionStart;
    const e = code.selectionEnd;
    const pos = code.selectionDirection === 'backward' ? s : e;
    let line = 0;
    let lineStart = 0;
    for (let i = v.indexOf('\n'); i !== -1 && i < pos; i = v.indexOf('\n', i + 1)) { line++; lineStart = i + 1; }
    $('st-cursor').textContent = `Ln ${line + 1}, Col ${pos - lineStart + 1}` + (s !== e ? `  (${e - s} selected)` : '');

    const row = document.activeElement === code && s === e ? edLines.children[line] || null : null;
    if (row !== edActiveRow) {
      if (edActiveRow) edActiveRow.classList.remove('is-active');
      if (row) row.classList.add('is-active');
      edActiveRow = row;
    }
    if (linked && (linked.start !== s || linked.end !== e)) unlinkRows();
    if (document.activeElement === code) followCursor();
  }

  function applyTypography() {
    editorEl.style.setProperty('--ed-fs', state.fontSize + 'px');
    editorEl.style.setProperty('--ed-lh', Math.round(state.fontSize * 1.62) + 'px');
    editorEl.classList.toggle('is-wrap', state.wrap);
    code.wrap = state.wrap ? 'soft' : 'off';
  }

  function lineRange(lineNumber) {
    const v = code.value;
    let start = 0;
    for (let n = 1; n < lineNumber; n++) {
      const nl = v.indexOf('\n', start);
      if (nl === -1) break;
      start = nl + 1;
    }
    let end = v.indexOf('\n', start);
    if (end === -1) end = v.length;
    return [start, end];
  }

  function jumpToLine(lineNumber) {
    const n = clamp(lineNumber, 1, edSigs.length);
    const [start, end] = lineRange(n);
    code.focus({ preventScroll: true });
    code.setSelectionRange(start, end);
    const row = edLines.children[n - 1];
    if (row) row.scrollIntoView({ block: 'center' });
    edScroll.scrollLeft = 0;
  }

  // Apply an edit through the browser's editing pipeline so native undo/redo keeps working.
  function edit(start, end, text, selStart, selEnd) {
    code.focus({ preventScroll: true });
    if (start !== end || text !== '') {
      code.setSelectionRange(start, end);
      let ok = false;
      try {
        ok = text === '' ? document.execCommand('delete') : document.execCommand('insertText', false, text);
      } catch (_) { ok = false; }
      if (!ok) {
        code.setRangeText(text, start, end, 'end');
        code.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
    if (selStart != null) code.setSelectionRange(selStart, selEnd == null ? selStart : selEnd);
  }

  // Bounds of the full lines touched by the selection (a selection ending at column 0 excludes that line).
  function blockBounds(v, s, e) {
    if (e > s && v[e - 1] === '\n') e--;
    const ls = v.lastIndexOf('\n', s - 1) + 1;
    let le = v.indexOf('\n', e);
    if (le === -1) le = v.length;
    return [ls, le];
  }

  const editorActions = {
    toggleComment() {
      const v = code.value, s = code.selectionStart, e = code.selectionEnd;
      const [ls, le] = blockBounds(v, s, e);
      const block = v.slice(ls, le);
      const lines = block.split('\n');
      const filled = lines.filter((l) => l.trim());
      if (!filled.length) return;
      const allCommented = filled.every((l) => /^\s*%%(?!\{)/.test(l));
      const updated = lines.map((l) => {
        if (!l.trim()) return l;
        return allCommented ? l.replace(/^(\s*)%%\s?/, '$1') : l.replace(/^(\s*)/, '$1%% ');
      }).join('\n');
      const delta = updated.length - block.length;
      if (s === e) edit(ls, le, updated, clamp(s + delta, ls, ls + updated.length));
      else edit(ls, le, updated, ls, ls + updated.length);
    },
    moveLines(dir) {
      const v = code.value, s = code.selectionStart, e = code.selectionEnd;
      const [ls, le] = blockBounds(v, s, e);
      const block = v.slice(ls, le);
      if (dir < 0) {
        if (ls === 0) return;
        const ps = v.lastIndexOf('\n', ls - 2) + 1;
        const above = v.slice(ps, ls - 1);
        edit(ps, le, block + '\n' + above, s - above.length - 1, e - above.length - 1);
      } else {
        if (le === v.length) return;
        let ne = v.indexOf('\n', le + 1);
        if (ne === -1) ne = v.length;
        const below = v.slice(le + 1, ne);
        edit(ls, ne, below + '\n' + block, s + below.length + 1, e + below.length + 1);
      }
    },
    duplicateLines(dir) {
      const v = code.value, s = code.selectionStart, e = code.selectionEnd;
      const [ls, le] = blockBounds(v, s, e);
      const block = v.slice(ls, le);
      const shift = dir > 0 ? block.length + 1 : 0;
      edit(le, le, '\n' + block, s + shift, e + shift);
    }
  };

  const PAIRS = { '[': ']', '(': ')', '{': '}', '"': '"' };
  const CLOSERS = new Set([']', ')', '}', '"']);
  const BLOCK_OPENERS = /^(?:subgraph|loop|alt|opt|par|critical|break|rect|box|section)\b/;

  code.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    const v = code.value;
    const s = code.selectionStart;
    const en = code.selectionEnd;
    const mod = isMac ? e.metaKey : e.ctrlKey;

    if (e.key === 'Tab' && !mod && !e.altKey) {
      e.preventDefault();
      if (!e.shiftKey && isSuggested()) { useExample(); return; }
      if (!e.shiftKey && !v.slice(s, en).includes('\n')) {
        const col = s - (v.lastIndexOf('\n', s - 1) + 1);
        const count = TAB - (col % TAB);
        edit(s, en, ' '.repeat(count), s + count);
        return;
      }
      const [ls, le] = blockBounds(v, s, en);
      const block = v.slice(ls, le);
      let dFirst = 0;
      let dTotal = 0;
      const out = block.split('\n').map((ln, idx) => {
        if (e.shiftKey) {
          const m = /^(?: {1,4}|\t)/.exec(ln);
          const cut = m ? m[0].length : 0;
          if (idx === 0) dFirst = -Math.min(cut, s - ls);
          dTotal -= cut;
          return ln.slice(cut);
        }
        if (!ln.trim()) return ln;
        if (idx === 0) dFirst = TAB;
        dTotal += TAB;
        return INDENT + ln;
      }).join('\n');
      if (out !== block) edit(ls, le, out, Math.max(ls, s + dFirst), Math.max(ls, en + dTotal));
      return;
    }

    if (e.key === 'Enter' && !mod && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      const ls = v.lastIndexOf('\n', s - 1) + 1;
      const before = v.slice(ls, s);
      const indent = /^[ \t]*/.exec(before)[0];
      const trimmed = before.trim();
      if (trimmed.endsWith('{') && v[en] === '}') {
        edit(s, en, '\n' + indent + INDENT + '\n' + indent, s + 1 + indent.length + TAB);
        return;
      }
      const deeper = trimmed.endsWith('{') || BLOCK_OPENERS.test(trimmed) ? INDENT : '';
      edit(s, en, '\n' + indent + deeper, s + 1 + indent.length + deeper.length);
      return;
    }

    if (mod && !e.altKey && (e.key === '/' || e.code === 'Slash')) {
      e.preventDefault();
      editorActions.toggleComment();
      return;
    }

    if (e.altKey && !mod && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const dir = e.key === 'ArrowUp' ? -1 : 1;
      if (e.shiftKey) editorActions.duplicateLines(dir);
      else editorActions.moveLines(dir);
      return;
    }

    if (mod || e.altKey) return;

    // Type over a closing character that is already there.
    if (s === en && CLOSERS.has(e.key) && v[s] === e.key) {
      e.preventDefault();
      code.setSelectionRange(s + 1, s + 1);
      return;
    }

    if (PAIRS[e.key]) {
      const close = PAIRS[e.key];
      if (s !== en) {
        e.preventDefault();
        edit(s, en, e.key + v.slice(s, en) + close, s + 1, en + 1);
        return;
      }
      const next = v[s] || '';
      const prev = v[s - 1] || '';
      const roomAfter = !next || /[\s\])}>|,;:]/.test(next);
      const quoteOk = e.key !== '"' || !/[\w"]/.test(prev);
      if (roomAfter && quoteOk) {
        e.preventDefault();
        edit(s, s, e.key + close, s + 1);
      }
      return;
    }

    if (e.key === 'Backspace' && s === en && s > 0 && PAIRS[v[s - 1]] && PAIRS[v[s - 1]] === v[s]) {
      e.preventDefault();
      edit(s - 1, s + 1, '', s - 1);
    }
  });

  // Click a line number to select that line.
  edLines.addEventListener('mousedown', (e) => {
    const num = e.target instanceof Element ? e.target.closest('.ed-num') : null;
    if (!num) return;
    e.preventDefault();
    const index = Array.prototype.indexOf.call(edLines.children, num.parentNode);
    const [start, end] = lineRange(index + 1);
    code.focus({ preventScroll: true });
    code.setSelectionRange(start, Math.min(code.value.length, end + 1));
  });

  document.addEventListener('selectionchange', () => { if (document.activeElement === code) updateCursor(); });
  // Not every browser reports caret moves inside a textarea through selectionchange.
  for (const type of ['focus', 'blur', 'keyup', 'pointerup']) code.addEventListener(type, updateCursor);

  /* ============================================================
     MERMAID RENDER PIPELINE
     ============================================================ */
  // The engine's API object, once startMermaid() has loaded it.
  let mermaid = null;
  let hasMermaid = false;
  const CANCELLED = Symbol('cancelled');
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const canvasEl = $('canvas');
  const viewportEl = $('viewport');
  const stageEl = $('stage');
  const outEl = $('output');
  const canvasesEl = $('canvases');       // both canvases: this one, and the version before
  const beforeEl = $('before');
  const beforeView = $('before-view');
  const beforeStage = $('before-stage');
  const beforeOut = $('before-out');
  const liveEl = $('live');
  const problemEl = $('problem');
  const staleEl = $('stale');
  const emptyMsg = $('canvas-empty');
  const errorMsg = $('canvas-error');
  const typeChip = $('type-chip');

  // Every mermaid call goes through one queue so configuration and render stay paired.
  let queue = Promise.resolve();
  function enqueue(job) {
    const p = queue.then(job);
    queue = p.catch(() => {});
    return p;
  }
  given.prepare = (text) => enqueue(() => mermaid.prepare(text));   // for the checks

  // Mermaid can't be interrupted, and from parsing to drawing it never pauses, so edits wait until
  // it is done. Waiting for a message of our own lets them in first. Unlike a timer, it isn't slowed
  // down in a background tab.
  const letEditsIn = () => new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { port1.close(); resolve(); };
    port2.postMessage(null);
  });

  let configKey = '';
  // The settings chosen in the editor; a diagram's own front matter still overrides them.
  // Callers pass `overrides` for one-off renders (text output, swatches, the PNG fallback).
  const chosenConfig = () => ({ theme: state.theme, look: state.look, layout: state.engine, htmlLabels: state.htmlLabels });
  function fullConfig(overrides) {
    const cfg = Object.assign({
      startOnLoad: false,
      securityLevel: 'strict',
      fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif'
    }, chosenConfig(), overrides);
    // Only what differs from Mermaid's own defaults is sent.
    if (cfg.layout === DEFAULT_LAYOUT) delete cfg.layout;
    if (cfg.look === 'classic') delete cfg.look;
    return cfg;
  }
  function applyConfig(overrides) {
    const cfg = fullConfig(overrides);
    const key = JSON.stringify(cfg);
    if (key === configKey) return;
    configKey = key;
    mermaid.initialize(cfg);
  }

  function cleanupRenderNodes(id) {
    for (const prefix of ['d', 'i']) {
      const node = document.getElementById(prefix + id);
      if (node && node.parentNode === document.body) node.remove();
    }
  }

  // A theme set in the diagram's own front matter or init directive wins over the picker.
  function sourceTheme(src) {
    const head = src.slice(0, 4000);
    let m = null;
    const fm = /^[ \t]*---[ \t]*\n([\s\S]*?)\n[ \t]*---[ \t]*(?:\n|$)/.exec(head);
    if (fm) m = /^\s*theme\s*:\s*['"]?([\w-]+)/m.exec(fm[1]);
    if (!m) {
      const dir = /%%\{\s*init\s*:[\s\S]*?\}%%/.exec(head);
      if (dir) m = /['"]?theme['"]?\s*:\s*['"]([\w-]+)['"]/.exec(dir[0]);
    }
    return m && THEME_BY_ID.has(m[1]) ? m[1] : null;
  }
  const effectiveTheme = () => sourceTheme(code.value) || state.theme;
  // The canvas is light or dark with the diagram: with the interface, unless the diagram's
  // source sets a theme of its own.
  const effectiveBackdrop = () => (THEME_BY_ID.get(effectiveTheme()).dark ? 'dark' : 'light');
  function applyCanvasLook() {
    canvasEl.dataset.backdrop = effectiveBackdrop();
    canvasEl.dataset.grid = beforeEl.dataset.grid = state.grid;
    if (compared) beforeEl.dataset.backdrop = THEME_BY_ID.get(sourceTheme(compared.text) || state.theme).dark ? 'dark' : 'light';
  }

  /* ---------- Images from elsewhere ---------- */
  // Of all that a page can load, Mermaid 13 only lets images into a drawing that aren't inside it: those of
  // image shapes, and in HTML labels. The policy at the top of the page has the browser refuse them, also
  // while Mermaid measures a label. Here each one gets a placeholder that says why, so that nobody takes a
  // gap for a mistake. Links load nothing until someone clicks them, and stay as they are.
  const { allowed: allowedPlaces, blocked } = window.mermaidacOutside;
  let outside = [];              // the images from elsewhere in the diagram on the canvas: { address, place, isHeld }
  const keptOut = new Set();     // places the user doesn't want to be asked about again

  // Where an address leads: "https://example.com", "file:" for this computer, or '' when it is all inside.
  function placeOf(address) {
    if (/^\s*(?:data:|blob:|#|$)/i.test(address)) return '';
    try {
      const url = new URL(address, location.href);
      return url.protocol === 'file:' ? 'file:' : /^https?:$/.test(url.protocol) ? url.origin : url.protocol;
    } catch (_) { return 'an address that can’t be read'; }
  }
  const placeName = (place) => (place === 'file:' ? 'a file on this computer' : place.replace(/^https?:\/\//, ''));
  const isAllowed = (place) => allowedPlaces.includes(place);

  // Takes the images from elsewhere out of a drawing, and tells which there are.
  function holdBack(svg) {
    if (!/<(?:image|img)\b/i.test(svg)) return { svg, images: [] };
    const inert = document.createElement('template');   // loads nothing
    inert.innerHTML = svg;
    const images = holdBackIn(inert.content);
    return { svg: images.length ? inert.innerHTML : svg, images };
  }
  function holdBackIn(root) {
    const images = [];
    for (const el of root.querySelectorAll('image, img')) {
      const address = el.getAttribute('href') || el.getAttribute('xlink:href') || el.getAttribute('src') || '';
      const place = placeOf(address);
      if (!place) continue;
      const isHeld = !isAllowed(place);
      images.push({ address, place, isHeld });
      if (isHeld) el.replaceWith(placeholder(el, `Not loaded: ${address}. MermaiDaC doesn’t connect to anything by itself.`, placeName(place)));
    }
    return images;
  }

  // Looks the same on the canvas and in exports, so it has its colours with it. They suit light and dark.
  function placeholder(el, why, name) {
    const isShape = el.namespaceURI === SVG_NS;
    const part = (tag, attrs, parent) => {
      const made = document.createElementNS(SVG_NS, tag);
      for (const [key, value] of Object.entries(attrs)) made.setAttribute(key, value);
      if (parent) parent.append(made);
      return made;
    };
    const size = (key, otherwise) => { const n = parseFloat(el.getAttribute(key)); return n > 0 ? n : otherwise; };
    const w = size('width', isShape ? 60 : 24), h = size('height', isShape ? 60 : 24);
    const x = isShape ? parseFloat(el.getAttribute('x')) || 0 : 0, y = isShape ? parseFloat(el.getAttribute('y')) || 0 : 0;
    const held = isShape ? part('g', {}) : part('svg', { width: w, height: h, viewBox: `0 0 ${w} ${h}`, style: 'display:inline-block;vertical-align:middle' });
    for (const [key, value] of Object.entries({ class: 'held-image', role: 'img', 'aria-label': why, 'data-why': why })) held.setAttribute(key, value);
    part('rect', { x: x + .75, y: y + .75, width: Math.max(1, w - 1.5), height: Math.max(1, h - 1.5), rx: 4, style: 'fill:#8a94a3;fill-opacity:.14;stroke:#8a94a3;stroke-width:1.5;stroke-dasharray:4 3' }, held);
    // A picture, crossed out, with the place under it when there is room.
    const hasRoom = w >= name.length * 5.4 + 10 && h >= 46;
    const s = Math.min(w, hasRoom ? h - 18 : h, 48) * .62 / 24;
    const at = `translate(${x + w / 2 - 12 * s} ${y + (hasRoom ? h - 14 : h) / 2 - 12 * s}) scale(${s})`;
    part('path', { d: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 17l5-5 4 4 3-3 6 5M2 22 22 2', transform: at, style: 'fill:none;stroke:#8a94a3;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round' }, held);
    if (hasRoom) part('text', { x: x + w / 2, y: y + h - 8, style: 'fill:#8a94a3;stroke:none;font:10px system-ui,sans-serif;text-anchor:middle' }, held).textContent = name;
    return held;
  }

  const heldPlaces = () => [...new Set(outside.filter((one) => one.isHeld).map((one) => one.place))];
  const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
  function showOutside(images) {
    outside = images;
    // An image that is let in can still fail to arrive.
    for (const el of images.length ? outEl.querySelectorAll('image, img') : []) {
      const address = el.getAttribute('href') || el.getAttribute('src') || '';
      const place = placeOf(address);
      if (place) el.addEventListener('error', () => el.replaceWith(placeholder(el, `Could not be loaded: ${address}`, placeName(place))), { once: true });
    }
    const held = images.filter((one) => one.isHeld && !keptOut.has(one.place));
    $('outside-notice').hidden = !held.length;
    if (!held.length) return;
    const places = [...new Set(held.map((one) => one.place))];
    const isLocal = places.every((place) => place === 'file:');
    const title = `${count(held.length, 'image')} not loaded.`;
    const from = places.slice(0, 3).map(placeName).join(', ') + (places.length > 3 ? ` and ${places.length - 3} more` : '');
    const text = isLocal
      ? `${held.length === 1 ? 'It is' : 'They are'} outside the diagram, in a file of ${held.length === 1 ? 'its' : 'their'} own, and MermaiDaC opens nothing by itself.`
      : `${held.length === 1 ? 'It' : 'They'} would come from ${from}, and MermaiDaC doesn’t connect to anything by itself.`;
    if ($('outside-title').textContent !== title) $('outside-title').textContent = title;
    if ($('outside-text').textContent !== text) $('outside-text').textContent = text;
    const line = lineOfAddress(held[0].address);
    $('outside-line').hidden = !line;
    $('outside-line').textContent = `Line ${line}`;
  }
  const lineOfAddress = (address) => { const at = code.value.indexOf(address); return at === -1 ? 0 : code.value.slice(0, at).split('\n').length; };

  $('outside-line').addEventListener('click', () => {
    const one = outside.find((image) => image.isHeld && !keptOut.has(image.place) && lineOfAddress(image.address));
    if (!one) return;
    if (state.layout === 'preview') setLayout('split');
    jumpToLine(lineOfAddress(one.address));
    const at = code.value.indexOf(one.address);
    code.setSelectionRange(at, at + one.address.length);
  });
  $('outside-keep').addEventListener('click', () => {
    for (const place of heldPlaces()) keptOut.add(place);
    showOutside(outside);
    code.focus({ preventScroll: true });
  });
  $('outside-load').addEventListener('click', async () => {
    const places = heldPlaces();
    const hosts = places.filter((place) => place !== 'file:').map(placeName);
    if (!(await confirmDialog({
      title: hosts.length ? `Connect to ${hosts.length === 1 ? hosts[0] : `${hosts.length} places`}?` : 'Load images from this computer?',
      body: hosts.length
        ? `The browser will load the images from ${hosts.join(', ')}, which can then see your internet address and which images you ask for. This holds for this tab until you close it. The page reloads, and your draft stays.`
        : 'The browser will load the image files that the diagram names. This holds for this tab until you close it. The page reloads, and your draft stays.',
      ok: hosts.length ? 'Connect and load' : 'Load them'
    }))) return;
    reloadWith([...new Set([...allowedPlaces, ...places])]);
  });

  // What the browser lets in is settled as the page opens, so a change takes a reload.
  async function reloadWith(places) {
    saveStateSoon.flush();
    await lastSave;
    if (isTouched() && local !== 'saved' && !isKept()) { toast('The page has to reload for that, and your draft isn’t saved yet', 'error'); return; }
    history.replaceState({ ...history.state, allowed: places, isReloading: true }, '');
    location.reload();
  }

  const diagram = { w: 0, h: 0 };   // natural size of the rendered SVG
  let hasDiagram = false;           // a valid render of the current document is on screen
  let shown = null;                 // the source and settings of the diagram on the canvas, and how Mermaid read it
  let failed = null;                // the source and settings that last failed to render
  let renderSeq = 0;
  let renderTimer = 0;
  let busyTimer = 0;
  let lastRenderMs = 0;

  const renderInput = () => ({ src: code.value, config: chosenConfig() });
  const isCurrentInput = (input) => !!input && input.src === code.value && JSON.stringify(input.config) === JSON.stringify(chosenConfig());

  function setLive(mode, text) {
    liveEl.dataset.state = mode;
    liveEl.disabled = mode !== 'error';   // only actionable when it can jump to the error
    $('live-text').textContent = text;
  }

  function setBusy(on) {
    clearTimeout(busyTimer);
    if (on) busyTimer = setTimeout(() => canvasEl.classList.add('is-busy'), 220);
    else canvasEl.classList.remove('is-busy');
  }

  function showEmpty() {
    outEl.innerHTML = '';
    showNameCheck(null);
    showRules(null);
    showOutside([]);
    shown = null;
    hasDiagram = false;
    diagram.w = diagram.h = 0;
    errorLine = relistErrors = null;
    markErrorRow();
    setBusy(false);
    canvasEl.classList.remove('is-stale');
    emptyMsg.hidden = false;
    errorMsg.hidden = true;
    staleEl.hidden = true;
    hideProblems();
    typeChip.textContent = 'Empty';
    setLive('idle', 'Waiting for input');
    showRuleset();
    showDecisions();
    fillReview();
    fillCompare();
    fillFailure();
    fillDecisions();
    fillProject();
    $('st-dims').textContent = '';
    $('st-time').textContent = '';
    updateExportMeta();
  }

  // Gives a drawing its natural size, and tells it.
  function sizeDrawing(svg) {
    const vb = svg.viewBox && svg.viewBox.baseVal;
    let w = vb && vb.width > 0 ? vb.width : 0;
    let h = vb && vb.height > 0 ? vb.height : 0;
    if (!w || !h) {
      const box = svg.getBBox();
      w = box.width || 600;
      h = box.height || 400;
    }
    w = Math.ceil(w);
    h = Math.ceil(h);
    svg.style.maxWidth = 'none';
    svg.style.width = w + 'px';
    svg.style.height = h + 'px';
    return { w, h };
  }

  function showDiagram(result, elapsed, lookalikes) {
    const { svg: markup, images } = holdBack(result.svg);
    outEl.innerHTML = markup;
    if (typeof result.bindFunctions === 'function') result.bindFunctions(outEl);   // adds the HTML labels
    showOutside([...images.filter((one) => one.isHeld), ...holdBackIn(outEl)]);
    const { w, h } = Object.assign(diagram, sizeDrawing(outEl.querySelector('svg')));
    hasDiagram = true;
    errorLine = relistErrors = null;
    markErrorRow();

    canvasEl.classList.remove('is-stale');
    emptyMsg.hidden = true;
    errorMsg.hidden = true;
    staleEl.hidden = true;
    typeChip.textContent = diagramLabel(result.diagramType);
    showWarnings(result.warnings, lookalikes);
    $('st-dims').textContent = `${w} × ${h} px`;
    $('st-time').textContent = `Rendered in ${Math.max(1, Math.round(elapsed))} ms`;
    updateExportMeta();
    if (view.auto) fitView({ animate: false });
    else applyView();
    followCursor(true);
    if (picked) pick(diagramLinks() && links.places.has(picked) ? picked : '');
    if (pickNext) {
      const id = pickNext === true ? shapeAtCursor() : pickNext;
      pickNext = false;
      if (id && diagramLinks() && links.places.has(id)) {
        showSource(id, false);
        if (document.activeElement === viewportEl) announce(id);
      }
    }
    if (focus) applyFocus();
    if (state.outline) fillOutline();
    showRuleset();
    showDecisions();
    fillReview();
    fillCompare();
    fillFailure();
    fillDecisions();
    fillProject();
  }

  /* ---------- The list of problems ---------- */
  // All that is wrong or doubtful in the text, in the order to look at it: first what keeps the diagram from
  // being drawn, and under each item what only follows from it. Every item has its place in the text as it was
  // read (`problemList.src`), so that it is found again after an edit, until the next drawing renews the list.
  //   { kind, line, start, end, says, why, under, stops }
  // `kind` is 'error', 'missing', 'rule', 'name', or 'mermaid' for a warning of Mermaid's own. `stops` are the
  // places of one that has several. `part` tells what wasn't looked at: a text with an error never counts as checked.
  const MAX_LISTED = 50;      // of each kind; the others are counted
  let problemList = { src: '', items: [], part: null, missing: [], without: [] };
  let problemMarkup = '';
  let problemRows = [];       // the rows of the editor that are marked
  let problemStops = [];      // where F8 and the line button lead: { line, start, end, at }
  let atStop = -1;            // the one that was gone to last

  const withCode = (words) => esc(words).replace(/`([^`]+)`/g, '<code>$1</code>');
  // The line that an error is in, with the place marked.
  function lineWithMark(src, { start, end }) {
    const [from, to] = lineBounds(src, start);
    const stop = clamp(end, start, to);
    const [before, after] = [src.slice(from, start).trimStart(), src.slice(stop, to).trimEnd()];
    return `${esc(before.length > 40 ? '…' + before.slice(-38) : before)}<mark>${esc(src.slice(start, stop).slice(0, 80))}</mark>${esc(after.length > 40 ? after.slice(0, 38) + '…' : after)}`;
  }
  const listedItems = () => problemList.items.flatMap((one) => [one, ...(one.under || [])]);

  function showProblems({ src, title, items, part = null, missing = [], without = [], isError = false }) {
    const all = items.flatMap((one) => [one, ...(one.under || [])]);
    const row = (one) => {
      const at = all.indexOf(one);
      const code = one.kind === 'error' && one.line ? `<code class="pb-code">${lineWithMark(src, one)}</code>` : '';
      return `<button class="pb-row" type="button" data-at="${at}"${one.line ? '' : ' aria-disabled="true"'}><span class="pb-where">${one.line ? `Line ${one.line}` : ''}</span><span class="pb-text"><span class="pb-says">${withCode(one.says)}</span>${code}${one.why ? `<span class="pb-why">${withCode(one.why)}</span>` : ''}</span></button>`
        + (one.kind === 'missing' && one.line ? `<button class="problem-line pb-do" type="button" data-repair="${one.start}" aria-label="Repair line ${one.line}…">Repair…</button>` : '');
    };
    const markup = items.map((one) => `<li data-kind="${one.kind}">${row(one)}${(one.under || []).length ? `<span class="pb-under">${one.line ? `Only because of line ${one.line}:` : 'Only because of that:'}</span><ul>${one.under.map((u) => `<li data-kind="${u.kind}">${row(u)}</li>`).join('')}</ul>` : ''}</li>`).join('');
    problemList = { src, items, part, missing, without };
    problemEl.classList.toggle('is-warn', !isError);
    problemEl.dataset.part = part ? part.state : '';
    // Only touch what changes: the title is read out, and the list may have the focus.
    if ($('problem-title').textContent !== title) $('problem-title').textContent = title;
    const body = $('problem-body');
    if (markup !== problemMarkup) {
      const had = body.contains(document.activeElement) ? [...body.querySelectorAll('.pb-row')].indexOf(document.activeElement.closest('li').querySelector('.pb-row')) : -1;
      body.innerHTML = problemMarkup = markup;
      const rows = body.querySelectorAll('.pb-row');
      rows.forEach((one, i) => { one.tabIndex = i ? -1 : 0; });
      if (had !== -1 && rows.length) focusProblem(Math.min(had, rows.length - 1));
    }
    const says = part ? partSays(part) : '';
    if ($('problem-rest').textContent !== says) $('problem-rest').textContent = says;
    $('problem-rest').hidden = !says;
    $('problem-part').hidden = !part;
    $('problem-part').textContent = part ? { checking: 'Reading on…', partly: 'Partly checked' }[part.state] || 'Rest not checked' : '';
    $('problem-ignore').hidden = !all.some((one) => one.kind === 'name');
    $('problem-fix').hidden = !missing.length;
    const seen = new Set();
    problemStops = all.flatMap((one, at) => (one.stops || (one.line ? [one] : [])).map(({ line, start, end }) => ({ line, start, end, at })))
      .filter(({ start }) => !seen.has(start) && seen.add(start));
    atStop = -1;
    showNextStop();
    markProblemRows(all, isError);
    problemEl.hidden = !items.length;
    if (part && part.state === 'checking') return;   // it is read out once it is complete
    const first = all[0];
    const told = first ? `${title}. ${part ? `${$('problem-part').textContent}. ` : ''}${isError && first.line ? `Line ${first.line}: ` : ''}${first.says}` : '';
    if ($('problem-says').textContent !== told) $('problem-says').textContent = told;
  }
  const hideProblems = () => showProblems({ src: code.value, title: '', items: [] });

  // The numbers of all lines in the list stand out, and move with their lines while the text is edited.
  function markProblemRows(all, isError) {
    for (const row of problemRows) row.classList.remove('has-error', 'has-doubt');
    problemRows = [];
    for (const { kind, line } of all) {
      const row = line && ['error', 'missing', 'name'].includes(kind) && edLines.children[line - 1];
      if (!row) continue;
      row.classList.add(isError && kind === 'error' ? 'has-error' : 'has-doubt');
      problemRows.push(row);
    }
  }

  function showNextStop() {
    const button = $('problem-line');
    button.hidden = !problemStops.length;
    if (problemStops.length) button.textContent = `Line ${problemStops[(atStop + 1) % problemStops.length].line}`;
  }
  // Goes to a place in the list: it is selected in the text, wherever that has moved to since it was read.
  function goToStop(at) {
    const stop = problemStops[at];
    const map = mapperFrom(problemList.src), place = map && map(stop);
    if (!place) { toast('This place has changed since it was read, and is being read again', 'info'); return; }
    atStop = at;
    showNextStop();
    const rows = [...$('problem-body').querySelectorAll('.pb-row')];
    rows.forEach((row, i) => { row.setAttribute('aria-current', String(i === stop.at)); row.tabIndex = i === stop.at ? 0 : -1; });
    if (rows[stop.at]) rows[stop.at].scrollIntoView({ block: 'nearest' });
    if (state.layout === 'preview') setLayout('split');
    jumpToLine(lineOf(code.value, place.start));
    code.setSelectionRange(place.start, place.end);
  }
  function stepProblem(by) {
    const n = problemEl.hidden ? 0 : problemStops.length;
    if (!n) { toast('No problem is listed', 'info'); return; }
    goToStop(by > 0 ? (atStop + 1) % n : atStop < 0 ? n - 1 : (atStop - 1 + n) % n);
  }
  function focusProblem(i) {
    const rows = [...$('problem-body').querySelectorAll('.pb-row')];
    if (!rows.length) return;
    const row = rows[clamp(i, 0, rows.length - 1)];
    for (const one of rows) one.tabIndex = one === row ? 0 : -1;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'nearest' });
  }
  function openProblems() {
    if (problemEl.hidden) { toast('No problem is listed', 'info'); return; }
    if (state.layout === 'preview') setLayout('split');
    focusProblem(Math.max(0, [...$('problem-body').querySelectorAll('.pb-row')].findIndex((row) => row.tabIndex === 0)));
  }
  $('problem-body').addEventListener('click', (e) => {
    const repair = e.target.closest('[data-repair]'), row = e.target.closest('.pb-row');
    if (repair) { offerRepair(Number(repair.dataset.repair)); return; }
    const at = row ? problemStops.findIndex((stop) => stop.at === Number(row.dataset.at)) : -1;
    if (at !== -1) goToStop(at);
  });
  $('problem-body').addEventListener('keydown', (e) => {
    const rows = [...e.currentTarget.querySelectorAll('.pb-row')];
    const at = rows.indexOf(e.target.closest('li') && e.target.closest('li').querySelector('.pb-row'));
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[e.key];
    if (to === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    focusProblem(to);
  });

  // As text, for a colleague or a report.
  function problemsAsText() {
    const line = (one) => `${one.kind === 'error' && one.line ? `Line ${one.line}: ` : ''}${one.says}${one.why ? ` ${one.why}` : ''}`;
    return [$('problem-title').textContent, ...problemList.items.flatMap((one) => [`- ${line(one)}`, ...(one.under || []).map((u) => `  - Only because of that: ${line(u)}`)]), ...(problemList.part ? [partSays(problemList.part)] : [])].join('\n');
  }

  // Mermaid renders anyway when it ignores or replaces part of a diagram, and says so in
  // `warnings`. They are listed as well, in amber, so a dropped setting isn't silent.
  // Mermaid 13.0.0 repeats ICON_NOT_RENDERED under its old code, as a note for developers.
  const DUPLICATE_WARNINGS = new Set(['ICON_UNAVAILABLE']);
  let warned = [];        // Mermaid's warnings about the diagram on the canvas: { message, range }
  let pairs = [];         // look-alike names in it, without those the user ignores
  let swallowed = [];     // lines that Mermaid has dropped without a word
  const pairKey = (p) => [p.suspect.name, p.other.name].sort().join('\n');
  const listOf = (kind, all, more) => (all.length > MAX_LISTED ? [...all.slice(0, MAX_LISTED), { kind, says: more(all.length - MAX_LISTED) }] : all);
  const missingItems = (lines) => listOf('missing', lines.map((s) => ({
    kind: 'missing', line: s.line, start: s.start, end: s.end, under: s.under,
    says: `Line ${s.line} is missing from the diagram: Mermaid takes “${s.words}” in it for a setting, and drops the rest. Write it in another way, such as “${IN_WORDS[s.words.slice(-2)]}”.`
  })), (n) => `${n} more lines are missing for the same reason`);
  const nameItems = (all) => listOf('name', all.map((p) => ({
    kind: 'name', line: p.suspect.line, start: p.suspect.start, end: p.suspect.end,
    says: `“${p.suspect.name}” (line ${p.suspect.line}) looks like “${p.other.name}” (line ${p.other.line}), but they are separate ${p.noun}. Is one a typo?`
  })), (n) => `${n} more names look alike`);
  const isWatched = (p) => !state.ignoredNames.includes(pairKey(p));
  const many = (n, one) => n && `${n} ${one}${n === 1 ? '' : 's'}`;

  function showWarnings(warnings, lookalikes) {
    const { src, rules } = shown;
    warned = [...new Map((warnings || [])
      .filter((w) => !(w && DUPLICATE_WARNINGS.has(w.code)))
      .map((w) => [String((w && w.message) || w), (w && w.range) || null])).entries()].map(([message, range]) => ({ message, range }));
    // Null when the names weren't compared: what was said about those still there stands.
    pairs = (lookalikes || pairs.filter((p) => [p.suspect, p.other].every((n) => src.includes(n.name)))).filter(isWatched);
    swallowed = shown.swallowed;
    const broken = rules.filter((r) => r.state === 'broken'), unread = rules.filter((r) => r.state === 'unread');
    const count = warned.length + swallowed.length + broken.length + unread.length + pairs.length;
    showRules(rules);
    if (!count) {
      hideProblems();
      setLive('ok', 'Live');
      return;
    }
    const ruleItems = (some, more) => listOf('rule', some.map((r) => {
      const stops = r.state === 'broken' ? linksOf([r]) : [r];
      return { kind: 'rule', line: (stops[0] || r).line, start: (stops[0] || r).start, end: (stops[0] || r).end, stops, says: aboutRule(r) };
    }), (n) => `${n} more rules are ${more}`);
    showProblems({
      src, missing: swallowed,
      title: [
        warned.length && `Mermaid: ${many(warned.length, 'warning')}`, many(swallowed.length, 'missing line'), many(broken.length, 'broken rule'),
        unread.length && `${many(unread.length, 'rule')} not checked`, many(pairs.length, 'possible typo')
      ].filter(Boolean).join(' · '),
      items: [
        ...listOf('mermaid', warned.map(({ message, range }) => ({ kind: 'mermaid', says: message, ...(range && range.start < src.length ? { line: lineOf(src, range.start), start: range.start, end: range.end } : {}) })), (n) => `${n} more warnings`),
        ...missingItems(swallowed), ...ruleItems(broken, 'broken'), ...ruleItems(unread, 'not checked'), ...nameItems(pairs)
      ]
    });
    setLive('ok', `Live · ${count} warning${count === 1 ? '' : 's'}`);
  }

  function ignorePairs() {
    const ignored = pairs.slice(0, MAX_LISTED).map(pairKey);
    state.ignoredNames = [...new Set([...state.ignoredNames, ...ignored])];
    persist();
    if (relistErrors) relistErrors(); else showWarnings(warned, pairs);
    toast('These names won’t be pointed out again in this diagram', 'info');
  }

  /* ---------- Lines that go missing ---------- */
  // Mermaid 13.0.0 takes a whole line for a setting when it has "direction LR" anywhere in it, even in
  // a label or in a comment at its end, and says nothing (mermaid-js/mermaid#9460). It reports such a
  // line as a Direction, so this finds nothing any more once Mermaid reads it right.
  const IN_WORDS = { LR: 'left to right', RL: 'right to left', TB: 'top to bottom', TD: 'top to bottom', BT: 'bottom to top' };

  // The lines with these words, from the text alone. When one that goes missing opens something, such as a
  // subgraph, Mermaid reports an error, but further down, and gives nothing to look for the line in.
  function linesTakenForSettings(src, type) {
    if (![...FLOWS, 'classDiagram', 'stateDiagram', 'er'].includes(type)) return [];
    const found = [];
    let at = 0;
    for (const [i, l] of src.split('\n').entries()) {
      if (DIRECTION_WORDS.test(l) && !IS_DIRECTION.test(l) && !/^\s*%%/.test(l) && (FLOWS.includes(type) || !/direction\s+TD/.test(l))) {
        const start = at + l.length - l.trimStart().length, text = l.trim();
        found.push({ line: i + 1, start, end: start + text.length, text, words: DIRECTION_WORDS.exec(l)[0].replace(/\s+/g, ' ') });
      }
      at += l.length + 1;
    }
    return found;
  }
  // Such a line as it was meant, in as many characters, so that everything after it keeps its place. This is
  // only to find out what follows from it, and is never offered.
  const asMeant = (text, lines) => lines.reduce((now, { start, end }) => {
    const part = now.slice(start, end), remark = part.indexOf('%%', 1);
    const [own, rest] = remark > 0 ? [part.slice(0, remark), part.slice(remark)] : [part, ''];
    return now.slice(0, start) + own.replace(/(direction)(\s+)(?=LR|RL|TB|TD|BT)/g, (_, word, gap) => word + '_'.repeat(gap.length)) + ' '.repeat(rest.length) + now.slice(end);
  }, text);

  /* ---------- Reading on after an error ---------- */
  // Mermaid gives nothing of a text with an error but the errors it found, and in some types only the first.
  // So the lines with errors are left out of a copy, which is read again. They are blanked, and all else keeps
  // its place. That tells two things: what is wrong in the rest, and whether one error only follows from
  // another, as it then goes away with it. Nothing else counts as a sign for that. Each try is a short piece of
  // work, and an edit ends it. When it takes too long, or the rest still can't be read, it says so.
  const READ_ON_AFTER = 200;   // milliseconds, for a pause in typing
  const READ_ON_FOR = 1200;    // milliseconds for all tries
  const MOST_BREAKS = 12;      // errors that are tried one by one
  const TOO_LONG = Symbol('too long');
  const blankOut = (text, [from, to]) => text.slice(0, from) + text.slice(from, to).replace(/[^\n]/g, ' ') + text.slice(to);
  const errorKey = (e) => `${e.code} ${e.start}`;
  const linesSaid = (lines) => linesOf(lines.map((line) => ({ line })));

  // Every error that Mermaid found, by its place: { code, says, line, start, end, on }. `on` is where something
  // that isn't closed was found to run on to. Without a place, `line` is null.
  function errorsIn(err, src) {
    const found = (err && Array.isArray(err.diagnostics) ? err.diagnostics : [])
      .filter((d) => d && d.severity !== 'warning' && d.range && d.range.start >= 0 && d.range.start <= src.length)
      .map((d) => ({ code: String(d.code || ''), says: String(d.message), line: lineOf(src, d.range.start), start: d.range.start, end: d.range.start + (src.slice(d.range.start, d.range.end).trimEnd().length || Math.min(1, src.length - d.range.start)), on: ((d.related || []).find((r) => r && r.range) || { range: {} }).range.start }));
    if (found.length) return found.sort((a, b) => a.start - b.start);
    const { line, range, detail } = describeError(err, src);
    if (!line) return [{ code: '', says: detail, line: null }];
    const start = range ? range.start : src.split('\n').slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
    return [{ code: '', says: detail, line, start, end: range ? range.end : lineBounds(src, start)[1] }];
  }

  // Resolves to { tops, others, missing, pairs, without, part }: the errors with what follows from each, those that
  // weren't tried, the lines that go missing and the names that look alike in the rest, and what was left out for that.
  async function readOn(src, first, type, isWanted) {
    const until = performance.now() + READ_ON_FOR;
    const read = async (text) => {
      await letEditsIn();
      if (performance.now() > until) throw TOO_LONG;
      return enqueue(async () => {
        if (!isWanted()) throw CANCELLED;
        applyConfig();
        try { return { parsed: (await mermaid.prepare(text)).parse, errors: [] }; }
        catch (err) { return { parsed: null, errors: errorsIn(err, text) }; }
      });
    };
    const has = (errors, e) => errors.some((x) => errorKey(x) === errorKey(e));
    const headEnd = (() => { const lines = src.split('\n'); return lines.slice(0, lineKinds(lines).indexOf(2) + 1).reduce((n, l) => n + l.length + 1, 0); })();
    const later = new Map();    // errors that only show without some lines: which
    const spans = [];           // what is left out
    const outLines = () => [...new Set(spans.flatMap(([from, to]) => { const a = lineOf(src, from); return Array.from({ length: lineOf(src, to) - a + 1 }, (_, i) => a + i); }))].sort((a, b) => a - b);
    const itemOf = (e) => ({ kind: 'error', line: e.line, start: e.start, end: e.end, says: e.says, ...(later.has(errorKey(e)) ? { why: `This only shows without ${later.get(errorKey(e))}, so it may be gone once that is right.` } : {}) });
    const tops = [];
    let text = src, errors = first, parsed = null, causes = [], isLong = false;

    // What is left out for an error: its line, or something that isn't closed with all that it holds.
    const spanOf = (e) => {
      const [from, to] = lineBounds(src, e.start);
      if (e.code !== 'UNCLOSED_BODY' || !(e.on > to)) return [from, to];
      return [from, e.on >= src.trimEnd().length ? src.length : lineBounds(src, e.on)[0] - 1];
    };
    const spanBefore = (at) => {
      for (let to = at - 1; to > headEnd;) {
        const [from, end] = lineBounds(src, to);
        if (from < headEnd) return null;
        const line = text.slice(from, end).trim();
        if (line && !line.startsWith('%%')) return [from, end];
        to = from - 1;
      }
      return null;
    };
    const without = async (...some) => {
      let now = some.reduce(blankOut, text);
      let all = await read(now);
      const out = [...some];
      // An "end" or a "}" is left over when what it closes is left out: it belongs to that, and is no mistake.
      for (let n = 0; n < 4; n++) {
        const over = all.errors.find((x) => x.line && !has(errors, x) && /^(?:end|\})$/.test(src.slice(x.start, x.end).trim()));
        if (!over) break;
        out.push(lineBounds(src, over.start));
        now = blankOut(now, out[out.length - 1]);
        all = await read(now);
      }
      return { text: now, spans: out, parsed: all.parsed, errors: all.errors, fresh: all.errors.filter((x) => !has(errors, x)) };
    };

    try {
      // Lines that are taken for a setting, though they open something: read as they were meant, what follows
      // from them is gone.
      const dropped = linesTakenForSettings(src, type);
      if (dropped.length) {
        const all = await read(asMeant(src, dropped));
        for (const e of errors.filter((x) => x.line && !has(all.errors, x))) {
          for (const line of dropped.filter((l) => l.start < e.start).reverse().slice(0, 4)) {
            if (has((await read(asMeant(src, [line]))).errors, e)) continue;
            const cause = causes.find((c) => c.start === line.start) || causes[causes.push({ ...line, under: [] }) - 1];
            cause.under.push(itemOf(e));
            break;
          }
        }
        if (causes.length) {
          text = asMeant(src, causes);
          ({ parsed, errors } = await read(text));
          for (const e of errors) if (!has(first, e)) later.set(errorKey(e), `the mistake in ${linesSaid(causes.map((c) => c.line))}`);
        }
      }
      while (errors.length && errors[0].line && tops.length < MOST_BREAKS) {
        const e = errors[0], own = spanOf(e);
        if (own[0] < headEnd) break;   // without its first line, nothing says what the diagram is
        const isGone = (tried) => !!tried && !has(tried.errors, e);
        const tried = await without(own);
        let best = isGone(tried) ? tried : null, isBefore = false;
        // An unfinished line is only noticed on the next one. Then that one is all right without it.
        if (!best || best.fresh.length) {
          const before = spanBefore(own[0]);
          const other = before && await without(before);
          if (isGone(other) && !other.fresh.length) { best = other; isBefore = true; }
          else if (!best && before) { const both = await without(before, own); if (isGone(both)) best = both; }
        }
        if (!best) break;
        const under = errors.filter((x) => x !== e && !has(best.errors, x)).map(itemOf);
        if (isBefore) {
          const [from, to] = best.spans[0], line = lineOf(src, from), start = from + indentAt(src, from).length;
          tops.push({ kind: 'error', isCause: true, line, start, end: start + src.slice(start, to).trimEnd().length, says: `This line seems unfinished: Mermaid reads on in line ${e.line}, which is all right without it.`, under: [itemOf(e), ...under] });
        } else tops.push({ ...itemOf(e), under });
        spans.push(...best.spans);
        for (const x of best.fresh) later.set(errorKey(x), linesSaid(outLines()));
        ({ text, parsed, errors } = best);
      }
      // Too many to try one by one: without all of them, the rest can still be read.
      if (tops.length === MOST_BREAKS && errors.length && errors.every((e) => e.line && spanOf(e)[0] >= headEnd)) {
        const rest = await without(...errors.map(spanOf));
        if (rest.parsed) { spans.push(...rest.spans); ({ text, parsed } = rest); }
      }
    } catch (err) {
      if (err !== TOO_LONG) throw err;
      isLong = true;
      parsed = null;
    }
    const others = errors.filter((e) => !tops.some((one) => one.start === e.start) && !causes.some((c) => c.under.some((u) => u.start === e.start))).map(itemOf);
    let alike = [], isCompared = false;
    let missing = causes;
    if (parsed) {
      missing = [...causes, ...await findSwallowed(text, parsed)].sort((a, b) => a.start - b.start);
      if (state.nameCheck && NAMED_NODES[type]) {
        const check = new NameCheck(text, type, parsed.symbols || []).step(Infinity, AT_ONCE);
        if (check.isDone) { alike = check.result(); isCompared = true; }
      }
    }
    if (!isWanted()) throw CANCELLED;
    const left = others.find((one) => one.line);
    return {
      tops, others, missing, pairs: alike, without: spans,
      part: parsed ? { state: 'partly', out: outLines(), meant: causes.map((c) => c.line), hasLines: [...FLOWS, 'classDiagram', 'stateDiagram', 'er'].includes(type), hasNames: isCompared }
        : { state: 'stopped', from: left ? left.line : null, isLong }
    };
  }
  function partSays({ state: how, out = [], meant = [], from = null, isLong, hasLines, hasNames }) {
    if (how === 'checking') return 'Looking at the rest of the text…';
    if (how === 'none') return 'Nothing else in the text was checked.';
    if (how === 'stopped') return `${from ? `From line ${from} on, the text wasn’t checked for anything else` : 'The rest of the text wasn’t checked for anything else'}${isLong ? ', as that would take too long' : ''}.`;
    const so = [out.length && `without ${out.length > 6 ? `${out.length} lines` : linesSaid(out)}`, meant.length && `as if ${linesSaid(meant)} ${meant.length === 1 ? 'was' : 'were'} read as meant`].filter(Boolean).join(' and ');
    const looked = [hasLines && 'lines that go missing', hasNames && 'names that look alike'].filter(Boolean).join(' and ');
    return `The rest was read ${so}${looked ? `, and checked for ${looked}` : ''}. Everything else is checked once the diagram can be drawn.`;
  }

  // The list for a text with an error. It shows at once what Mermaid said, and is completed after a pause in typing.
  let relistErrors = null;   // lists them again, with the names that are ignored by now left out
  function showErrors(src, info, { tops, others = [], missing = [], pairs: alike = [], without = [], part }) {
    relistErrors = () => showErrors(src, info, { tops, others, missing, pairs: alike, without, part });
    pairs = alike.filter(isWatched);
    const causes = missingItems(missing.filter((m) => m.under)).map((one) => ({ ...one, says: one.says.replace('is missing from the diagram', 'isn’t read as it is meant') }));
    const broken = [...tops, ...others];
    const items = [
      ...[...listOf('error', broken, (n) => `${n} more errors`), ...causes].sort((a, b) => (a.line ? a.start : Infinity) - (b.line ? b.start : Infinity)),
      ...missingItems(missing.filter((m) => !m.under)), ...nameItems(pairs)
    ];
    const errors = broken.filter((one) => !one.isCause).length + [...tops, ...causes].reduce((n, one) => n + (one.under || []).length, 0);
    const title = errors === 1 && !missing.length && !pairs.length ? info.title : [many(errors, 'error'), many(missing.length, 'missing line'), many(pairs.length, 'possible typo')].filter(Boolean).join(' · ');
    showProblems({ src, title, items, part, missing, without, isError: true });
    // The place to begin with is the one that everything points to.
    const lead = items[0];
    errorLine = lead.line || info.line;
    errorRange = lead.line ? { start: lead.start, end: lead.end } : info.range;
    markErrorRow();
    setLive('error', errorLine ? `Error on line ${errorLine}` : 'Error');
    if (!staleEl.hidden) $('stale-text').textContent = info.title + (errorLine ? ` on line ${errorLine}` : '') + ' — showing the last valid render';
    const btn = $('canvas-error-btn');
    btn.hidden = !errorLine;
    btn.textContent = `Go to line ${errorLine}`;
    if (errorLine && info.line) $('canvas-error-text').textContent = lead.kind === 'missing' ? `Line ${errorLine} isn’t read as it is meant, and because of that, something further down can’t be read. Fix it to see the preview.`
      : `There is a syntax error on line ${errorLine}${errors > 1 ? ` (and ${errors - 1} more)` : ''}. Fix it to see the preview.`;
  }
  async function readOnAfter(src, info, errors) {
    const seq = renderSeq;
    const isWanted = () => seq === renderSeq && code.value === src;
    await sleep(READ_ON_AFTER);
    if (!isWanted()) return;
    let found = { tops: errors.map((e) => ({ ...e, kind: 'error' })), part: { state: 'none' } };
    try { found = await readOn(src, errors, mermaid.detectType(src), isWanted); } catch (err) { if (err === CANCELLED) return; }
    if (isWanted()) showErrors(src, info, found);
  }

  /* ---------- Repairing them ---------- */
  // "#32;" is Mermaid's code for a space. Between "direction" and its two letters, it shows the same words,
  // and Mermaid no longer reads them as a setting. "%%" after a statement is no comment for Mermaid, so
  // such a "comment" goes on a line of its own, where it is one. Whether that holds for a line is tried out on a copy
  // before it is offered: then the line has to be drawn, nothing else may change, and the words have to be
  // there as they were.
  const repairModal = $('modal-repair');
  let dropRepair = null;   // closes the preview of a repair, for an edit
  const repairable = () => (errorLine ? (problemList.src === code.value ? problemList.missing : []) : isCurrentInput(shown) ? shown.swallowed || [] : []);
  // The text without the lines that can't be read yet, for trying a repair in the rest of it. All keeps its place.
  const readable = (src) => (errorLine && problemList.src === src ? problemList.without.reduce(blankOut, src) : src);
  // The shapes of one drawing that another doesn't have.
  function shapesLost(had, has) {
    const key = (s) => [plainId(s.id), s.text, s.look].join('\n');
    const left = new Map();
    for (const s of has) left.set(key(s), (left.get(key(s)) || 0) + 1);
    return had.filter((s) => { const n = left.get(key(s)) || 0; left.set(key(s), n - 1); return n < 1; });
  }
  const shapesDrawn = (svg) => { const inert = document.createElement('template'); inert.innerHTML = svg; return drawnShapes(inert.content); };
  function repairEdits(src, lines) {
    const edits = [];
    for (const { start, end } of lines) {
      const part = src.slice(start, end);
      const remark = /\s*%%/.exec(part);
      if (remark && remark.index > 0 && DIRECTION_WORDS.test(part.slice(remark.index))) {
        const [lineStart] = lineBounds(src, start);
        edits.push({ start: start + remark.index, end: start + remark.index + remark[0].length - 2, text: '\n' + indentAt(src, lineStart), visible: false });
        continue;
      }
      for (const found of part.matchAll(/(direction)(\s+)(LR|RL|TB|TD|BT)/g)) {
        const at = start + found.index + found[1].length;
        edits.push({ start: at, end: at + found[2].length, text: '#32;', visible: !part.slice(0, found.index).includes('%%') });
      }
    }
    return edits.sort((a, b) => a.start - b.start).filter((e, i, all) => !i || e.start >= all[i - 1].end);
  }
  // Draws the repaired text on its own. Resolves to { text, edits, svg } when it is all right, or to a reason.
  // `left` are the lines that go missing and are left as they are, by choice.
  async function tryRepair(src, lines, left = []) {
    const edits = repairEdits(src, lines);
    if (!edits.length) return 'there is nothing in it to change';
    // A line that is left as it is may be what keeps the rest from being read. It counts as read here.
    const held = asMeant(readable(src), left.filter((l) => l.under));
    const text = withEdits(held, edits);
    let parsed;
    try { parsed = (await enqueue(() => { applyConfig(); return mermaid.prepare(text); })).parse; } catch (_) { return 'Mermaid can’t read the repaired text'; }
    const moved = (at) => at + edits.filter((e) => e.end <= at).reduce((sum, e) => sum + e.text.length - (e.end - e.start), 0);
    const stillLeft = left.map((l) => moved(l.start));
    if ((await findSwallowed(text, parsed)).some((l) => !stillLeft.includes(l.start))) return 'Mermaid would still leave out a line';
    const drawn = await tryDrawing(text);
    if (!drawn) return 'Mermaid can’t draw the repaired text';
    // So may a diagram in the diagram that has such a line: it shows all that is in it.
    const around = shown && shown.parsed ? syntaxNodes(shown.parsed.ast).filter((n) => n.type === 'Embed' && n.bodyRange && lines.some((l) => l.start >= n.bodyRange.start && l.end <= n.bodyRange.end)).map((n) => n.name) : [];
    const named = [...lines.map((l) => src.slice(l.start, l.end)), ...around];
    const isNamed = (shape) => { const name = plainId(shape.id).replace(/^\w+:/, ''); return named.some((line) => new RegExp(`(?<![\\p{L}\\p{N}_]-?)${name.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')}(?!-?[\\p{L}\\p{N}_])`, 'u').test(line)); };
    // The canvas has the last drawing without an error. With one, the rest is drawn as it was before the repair.
    const before = held === src ? null : await tryDrawing(held);
    const lost = !errorLine ? drawn.lost : before ? shapesLost(shapesDrawn(before.svg), shapesDrawn(drawn.svg)) : [];
    if (lost.some((shape) => !isNamed(shape))) return 'something else in the drawing would change';
    const root = new DOMParser().parseFromString(drawn.svg, 'image/svg+xml').documentElement;
    if (spacedText(root).includes('#32;')) return 'the code for the space would be shown';
    return repairedPartsMiss(text, parsed, edits, lines, root) || { text, edits, svg: drawn.svg };
  }

  // Each element on a repaired line, a shape or a link, has to be drawn, and the one with the words has to
  // show them: "direction" and its two letters. Mermaid marks what it draws with the element's id in the
  // source. Kinds of element that it doesn't mark, such as a diagram in the diagram, are looked for in the
  // whole drawing. Null when all is there, or else what is missing.
  function repairedPartsMiss(text, parsed, edits, lines, root) {
    const moved = (at) => at + edits.filter((e) => e.end <= at).reduce((sum, e) => sum + e.text.length - (e.end - e.start), 0);
    const spans = lines.map((l) => ({ line: l.line, start: lineBounds(text, moved(l.start))[0], end: lineBounds(text, moved(l.end))[1] }));
    const parts = drawnParts(root);
    const kinds = new Set([...parts.keys()].map((id) => id.split(':')[0]));
    const base = (piece) => piece.id.replace(/@\d+$/, '');
    const pieces = syntaxNodes(parsed.ast).filter((p) => kinds.has(p.id.split(':')[0]));
    for (const { line, start, end } of spans) {
      const missing = pieces.find((p) => p.range.start < end && p.range.end > start && !parts.has(base(p)));
      if (missing) return `${/^e:/.test(missing.id) ? 'a link' : 'an element'} on line ${line} wouldn’t be drawn`;
    }
    const wanted = new Map();   // where the words go: an element, or the whole drawing
    for (const e of edits.filter((one) => one.visible)) {
      const at = moved(e.start);
      const words = 'direction ' + text.slice(at + e.text.length, at + e.text.length + 2);
      const holder = pieces.filter((p) => p.range.start <= at && p.range.end >= at).sort((p, q) => (p.range.end - p.range.start) - (q.range.end - q.range.start))[0];
      const key = holder ? base(holder) : '';
      wanted.set(key, [...(wanted.get(key) || []), words]);
    }
    for (const [key, all] of wanted) {
      const drawnWords = key ? parts.get(key).map(spacedText).join(' ') : spacedText(root);
      for (const words of new Set(all)) {
        if (drawnWords.split(words).length - 1 < all.filter((w) => w === words).length) return 'the words wouldn’t be shown as they were';
      }
    }
    return null;
  }

  // What is drawn for each element of the source, by its id. A label can be drawn apart from its shape,
  // with the same data-id.
  function drawnParts(root) {
    const parts = new Map();
    const all = [...root.querySelectorAll('[data-ast], [data-id]')];
    const twins = new Map();
    for (const el of all) if (el.dataset.ast && el.dataset.id && !twins.has(el.dataset.id)) twins.set(el.dataset.id, el.dataset.ast);
    for (const el of all) {
      const id = el.dataset.ast || (el.parentElement && el.parentElement.closest('[data-ast]') ? '' : twins.get(el.dataset.id));
      if (id) parts.set(id, [...(parts.get(id) || []), el]);
    }
    return parts;
  }

  // The words of a drawing, with a space where a line ends: Mermaid draws each line of a wrapped label on
  // its own, without one.
  function spacedText(el) {
    let out = '';
    const walk = (node) => {
      if (node.nodeType === 3) { out += node.data; return; }
      if (node.nodeType !== 1) return;
      const name = node.localName;
      const isLine = ['text', 'br', 'p', 'div', 'li', 'tr', 'td', 'th'].includes(name) || (name === 'tspan' && ['x', 'y', 'dy'].some((a) => node.hasAttribute(a)));
      if (isLine) out += ' ';
      for (const child of node.childNodes) walk(child);
      if (isLine) out += ' ';
    };
    walk(el);
    return out.replace(/\s+/g, ' ').trim();
  }
  // Each line can be repaired or left as it is. Lines that can't be repaired on their own are listed for
  // the author to change, and the others repaired together only once that is drawn and checked as well.
  // With `only`, the line that starts there is chosen, and the others can be added.
  async function offerRepair(only = -1) {
    const lines = repairable();
    if (!lines.length || modals.length) return;
    const src = code.value;
    const button = $('problem-fix');
    const count = (n) => `${n} line${n === 1 ? '' : 's'}`;
    button.disabled = true;
    const but = (chosen) => lines.filter((one) => !chosen.includes(one));
    const wished = lines.some((l) => l.start === only) ? lines.filter((l) => l.start === only) : lines;
    let result = await tryRepair(src, wished, but(wished));
    const manual = new Map();   // line -> why it can't be repaired so
    if (typeof result === 'string' && lines.length > 1) {
      for (const one of lines) {
        const alone = await tryRepair(src, [one], but([one]));
        if (code.value !== src) break;
        if (typeof alone === 'string') manual.set(one, alone);
      }
      const rest = wished.filter((one) => !manual.has(one));
      result = rest.length && rest.length < wished.length ? await tryRepair(src, rest, but(rest)) : result;
    }
    button.disabled = false;
    if (code.value !== src) return;   // typed on meanwhile: the warning is about another text by now
    if (typeof result === 'string') { toast(`It can’t be repaired this way: ${result}. Write the words in another way, as the warning says.`, 'error'); return; }
    // Each line as it is, and as it will be: a comment that moves takes a line of its own.
    const okBtn = $('repair-ok');
    const preview = $('repair-preview');
    const isChoice = lines.length > 1;
    const rows = lines.map((l) => {
      const [from, to] = lineBounds(src, l.start);
      const own = repairEdits(src, [l]).map((e) => ({ ...e, start: e.start - from, end: e.end - from }));
      const after = withEdits(src.slice(from, to), own).split('\n').map((part) => part.trim());
      const row = document.createElement('div');
      const changes = [Object.assign(document.createElement('span'), { className: 'del', textContent: `− ${l.text}` }),
        ...after.flatMap((part) => [document.createElement('br'), Object.assign(document.createElement('span'), { className: 'add', textContent: `+ ${part}` })])];
      let box = null;
      if (manual.has(l)) {
        row.append(Object.assign(document.createElement('b'), { textContent: `Line ${l.line}` }),
          Object.assign(document.createElement('p'), { className: 'manual', textContent: `Left as it is: ${manual.get(l)}. Change it by hand, as the warning says.` }),
          Object.assign(document.createElement('span'), { textContent: l.text }));
      } else if (isChoice) {
        box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: wished.includes(l) });
        const label = document.createElement('label');
        label.append(box, `Line ${l.line}`);
        row.append(label, ...changes);
      } else row.append(Object.assign(document.createElement('b'), { textContent: `Line ${l.line}` }), ...changes);
      return { line: l, row, box };
    });
    $('repair-lines').replaceChildren(...rows.map((r) => r.row));
    const out = errorLine ? problemList.part.out || [] : [];
    $('repair-body').textContent = `Between “direction” and its two letters, the space becomes #32;, Mermaid’s code for a space. The diagram shows the same words, and Mermaid no longer takes them for a setting. One undo takes it back.${out.length ? ` The drawing here is without ${out.length > 6 ? `${out.length} lines` : linesSaid(out)}, which can’t be read yet and ${out.length === 1 ? 'stays' : 'stay'} in your text as ${out.length === 1 ? 'it is' : 'they are'}.` : ''}`;
    const picked = () => rows.filter((r) => r.box ? r.box.checked : !manual.has(r.line)).map((r) => r.line);
    const show = () => {
      const n = picked().length;
      $('repair-title').textContent = n ? `Repair ${count(n)}?` : 'Repair nothing?';
      for (const r of rows) r.row.classList.toggle('is-off', !!r.box && !r.box.checked);
    };
    show();
    showPreview(preview, result.svg);
    // A change of mind is repaired and checked again: until then, nothing can be repaired.
    let checking = 0;
    const recheck = async () => {
      const turn = ++checking;
      const chosen = picked();
      show();
      okBtn.disabled = true;
      result = null;
      if (!chosen.length) { preview.replaceChildren(Object.assign(document.createElement('p'), { textContent: 'Nothing is chosen.' })); return; }
      preview.replaceChildren(Object.assign(document.createElement('p'), { textContent: 'Checking…' }));
      const next = await tryRepair(src, chosen, but(chosen));
      if (turn !== checking || repairModal.hidden) return;
      if (typeof next === 'string') { preview.replaceChildren(Object.assign(document.createElement('p'), { textContent: `These can’t be repaired together: ${next}.` })); return; }
      result = next;
      showPreview(preview, result.svg);
      okBtn.disabled = false;
    };
    for (const r of rows) if (r.box) r.box.addEventListener('change', recheck);
    let closeRepair;
    const ok = await new Promise((resolve) => {
      closeRepair = (value) => { okBtn.onclick = $('repair-cancel').onclick = dropRepair = null; checking++; closeModal(repairModal); resolve(value); };
      // The preview is of the text as it was, so an edit ends it, whatever is chosen.
      dropRepair = () => { closeRepair(false); toast('The text has changed meanwhile, so nothing was repaired', 'info'); };
      okBtn.disabled = false;
      okBtn.onclick = () => { if (result) closeRepair(true); };
      $('repair-cancel').onclick = () => closeRepair(false);
      openModal(repairModal, okBtn, () => closeRepair(false));
    });
    if (!ok || !result || code.value !== src) return;
    applyEdits(src, result.edits, { start: result.edits[0].start, end: result.edits[0].start });
    toast(`Repaired ${count(picked().length)}`);
  }
  $('problem-fix').addEventListener('click', () => offerRepair());

  /* ---------- Look-alike names ---------- */
  // These diagrams make a node of any name they haven't met, so a typo quietly adds one. Others
  // report an unknown name as an error. Each entry: the kinds of name to compare, and what to call them.
  const NAMED_NODES = {
    'flowchart-v2': [['node', 'subgraph'], 'nodes'],
    swimlane: [['node', 'subgraph'], 'nodes'],
    agentflow: [['node', 'subgraph'], 'nodes'],
    block: [['block'], 'blocks'],
    stateDiagram: [['state'], 'states'],
    classDiagram: [['class'], 'classes'],
    er: [['entity'], 'entities'],
    sequence: [['participant'], 'participants'],
    zenuml: [['participant'], 'participants'],
    usecase: [['actor', 'usecase'], 'elements'],
    journey: [['actor'], 'actors'],
    sankey: [['node'], 'nodes']
  };
  const AT_ONCE = 1000;   // names that are compared before the drawing is shown; the others follow, in batches

  // Names are compared word by word, so WrokerA is like WorkerA, but WorkerB and Worker2 are not.
  const nameWords = (name) => (name.match(/\p{Lu}+(?!\p{Ll})|\p{Lu}?\p{Ll}+|\p{N}+|[^\p{Lu}\p{Ll}\p{N}]+/gu) || []).map((w) => w.toLowerCase());
  // The same letters and digits, whatever the case and separators: worker_a and WorkerA.
  const foldName = (name) => name.toLowerCase().replace(/[\s_.-]+/g, (gap, at, all) => (/\d/.test(all[at - 1] || '') && /\d/.test(all[at + gap.length] || '') ? '_' : ''));

  // A name that was given a label, a body or a declaration is there on purpose.
  function isDeclared(src, start, end, type) {
    if (/^(?:@\{|[[({>]|\s+\{|\s+as\s)/.test(src.slice(end, end + 40))) return true;
    const before = src.slice(src.lastIndexOf('\n', start - 1) + 1, start);
    return type !== 'flowchart-v2' && type !== 'swimlane' && /\b(?:class|state|participant|actor)\s+$/.test(before);
  }

  // Compares every name with those before it, a few at a time, so that it can stop for an edit and say how
  // far it is. Two names are compared where they agree once folded, or in all words but one. `symbols` are
  // the names Mermaid found in `src`, and where.
  class NameCheck {
    constructor(src, type, symbols) {
      this.src = src;
      this.next = 0;
      this.found = new Map();
      this.folded = new Map();
      this.butOneWord = new Map();   // names that agree in every word except the one left out
      const known = NAMED_NODES[type];
      const names = new Map();
      if (known) {
        const [kinds, noun] = known;
        this.noun = noun;
        for (const { name, kind, range } of symbols) {
          if (!kinds.includes(kind) || !name || !range) continue;
          let n = names.get(name);
          if (!n) names.set(name, n = { name, start: range.start, end: range.end, uses: 0, declared: false });
          n.uses++;
          n.declared = n.declared || kind === 'subgraph' || isDeclared(src, range.start, range.end, type);
        }
      }
      this.names = [...names.values()];
    }
    get total() { return this.names.length; }
    get isDone() { return this.next >= this.names.length; }
    // Goes on for about `ms` milliseconds, or until `upTo` names are done.
    step(ms = Infinity, upTo = Infinity) {
      const end = performance.now() + ms;
      while (this.next < Math.min(upTo, this.names.length)) {
        this.add(this.names[this.next++]);
        if (performance.now() > end) break;   // one name can take long, when thousands are like it
      }
      return this;
    }
    add(n) {
      const join = (groups, key, item, alike) => {
        const group = groups.get(key);
        if (!group) { groups.set(key, [item]); return; }
        for (const earlier of group) if (alike(earlier, item)) this.pair(earlier.n, n);
        group.push(item);
      };
      const fold = foldName(n.name);
      if (fold.length >= 4) join(this.folded, fold, { n }, () => true);
      const words = nameWords(n.name);
      words.forEach((word, i) => {
        if (word.length >= 4 && /\p{L}/u.test(word)) join(this.butOneWord, words.map((w, k) => (k === i ? '\n' : w)).join('\t'), { n, word }, (x, y) => isOneSlip(x.word, y.word));
      });
    }
    // The doubtful one is the one never declared, or used less, or that comes later.
    pair(a, b) {
      if (a.declared && b.declared) return;
      const doubt = (a.declared - b.declared) || (a.uses - b.uses) || (b.start - a.start);
      const [suspect, other] = doubt < 0 ? [a, b] : [b, a];
      const pair = { suspect, other, noun: this.noun };
      this.found.set(pairKey(pair), pair);
    }
    result() {
      for (const p of this.found.values()) for (const n of [p.suspect, p.other]) n.line = n.line || lineOf(this.src, n.start);
      return [...this.found.values()].sort((p, q) => p.suspect.start - q.suspect.start);
    }
  }
  const findLookalikes = (src, type, symbols) => new NameCheck(src, type, symbols).step().result();

  // Says how many names were compared, when there are more than can be done at once.
  function showNameCheck(check) {
    const el = $('st-names');
    el.hidden = !check || check.total <= AT_ONCE;
    if (el.hidden) return;
    const all = check.total.toLocaleString('en');
    el.textContent = check.isDone ? `Typo check: all ${all} names` : `Checking names: ${check.next.toLocaleString('en')} of ${all}`;
    el.dataset.tip = check.isDone ? 'Every name was compared with all the others' : 'The names are compared a few at a time, after the drawing. A possible typo is pointed out once all are done.';
  }
  // The names that were left for after the drawing. An edit stops this, and the next drawing starts anew.
  // The status bar says that all were compared only together with what was found.
  async function finishNameCheck(check, isWanted) {
    while (!check.isDone) {
      await letEditsIn();
      if (!isWanted() || !shown) return;
      check.step(6);
      if (!check.isDone) showNameCheck(check);
    }
    showWarnings(warned, check.result());
    showNameCheck(check);
  }

  /* ---------- Rules for an architecture ---------- */
  // How they are read and checked is in checks.js.

  // The links that break rules, each once, though it may break several.
  const linksOf = (rules) => [...new Map(rules.flatMap((r) => r.routes.flatMap((route) => route.links)).map((l) => [l.id, l])).values()];
  function aboutRule(rule) {
    if (rule.state === 'unread') return `The rule on line ${rule.line}, “${rule.said}”, isn’t checked: ${rule.why.replace(/\?$/, '')}${rule.why.endsWith('?') ? '?' : '.'}`;
    return `The rule on line ${rule.line}, “${rule.said}”, is broken: ${aboutRoutes(rule)}`;
  }

  // The rows and the links that break a rule stand out, and the status bar says what was checked. A line
  // that is missing from the diagram could break a rule, so none is said to be kept then.
  let ruleRows = [], ruleGlows = [];
  const RULE_GLOW = 'drop-shadow(0 0 2px var(--warn)) drop-shadow(0 0 5px var(--warn))';
  function showRules(rules) {
    for (const row of ruleRows) row.classList.remove('breaks-rule');
    for (const g of ruleGlows) g.cancel();
    ruleRows = ruleGlows = [];
    const el = $('st-rules');
    el.hidden = !rules || !rules.length;
    if (el.hidden) return;
    const links = linksOf(rules);
    const range = shown.src === code.value;
    ruleRows = range ? [...new Set(links.map((l) => edLines.children[l.line - 1]))].filter(Boolean) : [];
    for (const row of ruleRows) row.classList.add('breaks-rule');
    ruleGlows = links.slice(0, 100).flatMap((l) => drawnAs(l.id)).map((shape) => shape.animate({ filter: [RULE_GLOW, RULE_GLOW] }, { duration: 0, fill: 'both' }));
    const of = (state) => rules.filter((r) => r.state === state).length;
    const isPartial = !!(shown.swallowed.length || shown.leftOut.length);
    const all = `${rules.length} rule${rules.length === 1 ? '' : 's'}`;
    const parts = [of('broken') && `${of('broken')} broken`, of('unread') && `${of('unread')} not checked`, of('idle') && `${of('idle')} with nothing to check`].filter(Boolean);
    el.textContent = isPartial && !of('broken') ? `${all}: not certain` : parts.length ? `${all}: ${parts.join(', ')}` : `${all} kept`;
    el.classList.toggle('is-broken', !!(isPartial || of('broken') || of('unread')));
    const SAYS = { kept: 'kept', idle: 'nothing leads where it is about', broken: 'broken', unread: 'not checked' };
    el.dataset.tip = [isPartial ? 'A line is missing from the diagram, so this can’t be sure:' : 'In the diagram as it is written:',
      ...rules.slice(0, 8).map((r) => `Line ${r.line}: ${isPartial && r.state !== 'broken' && r.state !== 'unread' ? 'not certain' : SAYS[r.state]}`), ...(rules.length > 8 ? [`and ${rules.length - 8} more`] : [])].join('\n');
  }

  function showRenderError(err, src) {
    const info = describeError(err, src);
    showRules(null);
    showNameCheck(null);
    emptyMsg.hidden = true;
    $('st-time').textContent = '';
    if (hasDiagram) {
      // Keep the last good render visible so the canvas doesn't flash while typing.
      canvasEl.classList.add('is-stale');
      errorMsg.hidden = true;
      staleEl.hidden = false;
      $('stale-text').textContent = info.title + ' — showing the last valid render';
    } else {
      outEl.innerHTML = '';
      shown = null;
      diagram.w = diagram.h = 0;
      canvasEl.classList.remove('is-stale');
      staleEl.hidden = true;
      errorMsg.hidden = false;
      $('canvas-error-title').textContent = info.title;
      $('canvas-error-text').textContent = info.summary;
      $('st-dims').textContent = '';
      updateExportMeta();
    }
    // JSON and YAML have no lines that could be left out, and without a type or a place, nothing can be told.
    const errors = errorsIn(err, src);
    let type = '';
    try { type = mermaid.detectType(src); } catch (_) { /* it isn't known */ }
    const canReadOn = !!type && !['json', 'yaml'].includes(type) && !!errors[0].line && info.title === 'Syntax error';
    showErrors(src, info, { tops: errors.map((e) => ({ ...e, kind: 'error' })), part: { state: canReadOn ? 'checking' : 'none' } });
    if (canReadOn) readOnAfter(src, info, errors);
    try { typeChip.textContent = diagramLabel(mermaid.detectType(src)); } catch (_) { typeChip.textContent = 'Unknown'; }
    showRuleset();
    showDecisions();
    fillReview();
    fillCompare();
    fillFailure();
    fillDecisions();
    fillProject();
  }

  async function renderDiagram() {
    clearTimeout(renderTimer);
    const seq = ++renderSeq;
    const input = renderInput();
    const { src } = input;
    stopDrawing();
    applyCanvasLook();
    if (!hasMermaid) return;
    if (!src.trim()) { showEmpty(); return; }

    setLive('busy', 'Rendering…');
    setBusy(true);
    const id = 'ms-' + seq;
    let result = null;
    let failure = null;
    let lookalikes = [];
    let parsed = null;
    let elapsed = 0;
    const timed = async (work) => {
      const t0 = performance.now();
      try { return await work(); } finally { elapsed += performance.now() - t0; }
    };
    const isWanted = () => seq === renderSeq && isCurrentInput(input);
    let isDrawnElsewhere = false;
    // Up to AT_ONCE names are compared before the drawing is shown, the others after it.
    let nameCheck = null;
    const compareNames = (type) => {
      nameCheck = new NameCheck(src, type, parsed.symbols || []);
      return nameCheck.step(Infinity, AT_ONCE).isDone ? nameCheck.result() : null;
    };
    try {
      if (isForDrawer(src, input.config)) {
        result = await drawInDrawer(id, src, fullConfig(input.config));
        // Putting a large drawing on the page takes a while as well: not for one that is outdated.
        await letEditsIn();
        if (!isWanted()) throw CANCELLED;
        if (result) {
          ({ parsed, ms: elapsed } = result);
          isDrawnElsewhere = true;
          if (state.nameCheck) lookalikes = compareNames(result.diagramType);
        }
      }
      result = result || await enqueue(async () => {
        if (!isWanted()) throw CANCELLED;
        applyConfig(input.config);
        // Drawing, which takes longest, reuses what this parses and loads.
        parsed = (await timed(() => mermaid.prepare(src))).parse;
        await letEditsIn();
        if (!isWanted()) throw CANCELLED;
        const drawn = await timed(() => mermaid.render(id, src));
        if (state.nameCheck) {
          await letEditsIn();
          lookalikes = isWanted() ? compareNames(drawn.diagramType) : null;
        }
        return drawn;
      });
    } catch (err) {
      failure = err;
    }
    cleanupRenderNodes(id);
    if (seq !== renderSeq) return;
    if (failure === CANCELLED) { scheduleRender(); return; }   // for the edit that overtook this render
    setBusy(false);
    if (!isDrawnElsewhere) lastRenderMs = elapsed;
    failed = failure ? input : null;
    if (failure) { showRenderError(failure, src); return; }
    const swallowedNow = await findSwallowed(src, parsed);
    if (seq !== renderSeq) return;
    shown = { ...input, parsed, type: result.diagramType, swallowed: swallowedNow, leftOut: leftOutOf(result.warnings), rules: checkRules(src, parsed, result.diagramType) };
    showDiagram(result, elapsed, lookalikes);
    showNameCheck(state.nameCheck ? nameCheck : null);
    if (state.nameCheck && nameCheck && !nameCheck.isDone) finishNameCheck(nameCheck, () => seq === renderSeq && isCurrentInput(input));
  }

  // On the page, the wait grows with how long the diagram takes, so that slow ones don't follow each
  // other. In a worker they hold up nothing, so it is only for a pause in typing. But when an edit comes
  // while a drawing is still going on, that pause wasn't the last one. Then it pays to wait for longer
  // than such a pause, as a drawing that isn't begun in vain leaves a worker free for the one that
  // counts. Not if that would take longer than the drawing itself.
  let pause = 0;        // what to wait for, until a drawing is done in time
  let lastEdit = 0;
  function scheduleRender() {
    clearTimeout(renderTimer);
    const now = performance.now();
    if (drawing) {
      const needed = (now - lastEdit) * 1.3;
      pause = needed <= lastDrawerMs ? needed : 0;
    }
    lastEdit = now;
    const wait = isForDrawer(code.value, chosenConfig()) ? Math.max(pause, clamp(lastDrawerMs * 0.2, 120, 400)) : clamp(lastRenderMs * 0.6, 120, 500);
    renderTimer = setTimeout(renderDiagram, wait);
  }

  /* ============================================================
     DRAWING IN A WORKER — so that it can be stopped
     ============================================================ */
  // On the page, a drawing that has begun holds up everything else until it is done, which can take
  // seconds. A worker draws beside the page, and can be ended at any time. It gives the same drawing,
  // character for character. Small diagrams are drawn faster than it is worth the trip.
  const DRAWER_FROM = 2000;   // characters, or any with ELK
  const DRAWERS = 2;          // workers at most: one for the drawing that counts, one for the outdated one
  const LONG = 1000;          // milliseconds from which a drawing is long enough for a second worker
  const GRACE = [1500, 4000];   // milliseconds that an outdated drawing may go on, at least and at most
  const PATIENCE = 200;       // milliseconds to see whether another drawing follows in a worker
  const FIRST_TIME = 1.6;     // how many times as long the first drawing in a worker takes
  const SECOND_FOR = 60000;   // milliseconds that the second worker is kept after it was needed
  const IDLE = 800;           // milliseconds without a drawing before the second worker practises
  const PRACTICE = 'ms-warm'; // the id of a drawing that only prepares a worker
  let engineSources = null;   // address: text, of Mermaid's modules in a built page, until they are linked
  let secondTimer = 0;
  let practiceTimer = 0;
  let practice = {};          // the settings to practise with: those of the last drawing
  let lastDrawerMs = 0;       // what the last drawing in a worker took, or would have if not its first
  let lastLength = 1;         // the length of its text
  let drawerSetup = null;     // what a worker needs to start
  let drawers = [];           // the workers: { worker, ready, isReady, hasDrawn, isClosed, busy: { id, job, since, over, finish } }
  let drawing = null;         // the drawing that is waited for: { over, resolve, reject }
  let drawerFails = typeof Worker !== 'function';

  // This runs in the worker, from its text: nothing of the page is there.
  function drawerMain(unpack) {
    // elkjs would take a place without a document for a worker of its own, and take over the messages.
    self.document = {};
    const copies = {};
    self.moduleAt = (address) => copies[address] || address;
    const asked = new Map();
    const iconsOf = (src) => new Promise((resolve) => { asked.set(src, resolve); self.postMessage({ icons: src }); })
      .then(async ({ packed, url }) => (packed ? JSON.parse(await unpack(packed)) : (await fetch(url)).json()));
    let api = null;
    const start = async ({ entry, recipe, packs }) => {
      for (const [address, pieces] of recipe) {
        const parts = pieces.map((p) => (typeof p === 'string' ? copies[p] : p));
        copies[address] = URL.createObjectURL(new Blob(parts, { type: 'text/javascript' }));
      }
      api = (await import(self.moduleAt(entry))).default;
      api.registerIconPacks(packs.flatMap(({ src, names }) => {
        let icons = null;
        const loader = () => (icons = icons || iconsOf(src));
        return names.map((name) => ({ name, loader }));
      }));
      self.postMessage({ ready: true });
    };
    self.addEventListener('message', async ({ data }) => {
      if (data.setup) { start(data.setup).catch((e) => self.postMessage({ broken: String(e) })); return; }
      if (data.icons) { asked.get(data.icons)(data); return; }
      const { id, src, config } = data;
      try {
        const t0 = performance.now();
        api.initialize(config);
        const { ast, symbols, model } = (await api.prepare(src)).parse;
        const { svg, diagramType, warnings, bindFunctions } = await api.render(id, src);
        // What has to be measured or brought to life on a page can't be done here.
        if (bindFunctions || svg.includes('<foreignObject')) throw new Error('This needs a page');
        self.postMessage({
          id, svg, diagramType, ms: performance.now() - t0,
          warnings: (warnings || []).map((w) => ({ code: w && w.code, message: String((w && w.message) || w), range: (w && w.range) || null })),
          parsed: { ast, symbols, model: { edges: model && model.edges, subgraphs: model && model.subgraphs, shapes: model && model.vertices && typeof model.vertices.values === 'function' ? [...model.vertices.values()].map((v) => [v.id, v.type, v.classes]) : [] } }
        });
      } catch (_) { self.postMessage({ id }); }   // the page tries, and says what is wrong
    });
  }

  // A worker has no import map, and on a page opened from disk it can only load modules it has made
  // itself. So each module is cut where it names another that it needs at once, for a worker to put in
  // the address of its own copy. For those it loads later, it asks `moduleAt`. Gives the modules in an
  // order in which each comes after the ones it needs: [address, pieces], a piece being a Blob or an address.
  async function cutModules() {
    const sources = engineSources;
    const recipe = [];
    const done = new Set();
    const open = new Set();
    let since = performance.now();
    const add = async (address) => {
      if (done.has(address)) return;
      if (open.has(address)) throw new Error('Modules that load each other can’t be linked');
      open.add(address);
      const source = sources.get(address);
      const pieces = [];
      let at = 0;
      const piece = (end) => pieces.push(new Blob([source.slice(at, end).replace(/\bimport\s*\(\s*("[^"]+\.mjs"|\w+\("[^"]+\.mjs"\))\s*\)/g, 'import(self.moduleAt($1))')]));
      for (const m of source.matchAll(/(\bfrom\s*"|\bimport\s*")([^"]+)(?=")/g)) {
        if (!sources.has(m[2])) continue;
        await add(m[2]);
        piece(m.index + m[1].length);
        pieces.push(m[2]);
        at = m.index + m[0].length;
      }
      piece(source.length);
      recipe.push([address, pieces]);
      done.add(address);
      if (performance.now() - since > 8) { await letEditsIn(); since = performance.now(); }   // not to hold up typing
    };
    for (const address of sources.keys()) await add(address);
    engineSources = null;
    const block = $('mermaid-modules');
    return { entry: block.dataset.base + block.dataset.entry, recipe };
  }

  function makeDrawer() {
    const own = { worker: null, ready: null, isReady: false, hasDrawn: false, isClosed: false, busy: null };
    drawers.push(own);
    own.ready = (async () => {
      await staying;
      drawerSetup = drawerSetup || (engineSources ? cutModules() : Promise.resolve({ entry: new URL(ENGINE_SRC, location.href).href, recipe: [] }));
      const setup = { ...await drawerSetup, packs: ICON_PACKS };
      if (own.isClosed) return new Promise(() => {});   // nobody waits for it any more
      const url = URL.createObjectURL(new Blob([`(${drawerMain})(${unpackBase64});`], { type: 'text/javascript' }));
      const worker = own.worker = new Worker(url);
      await new Promise((resolve, reject) => {
        worker.onmessage = ({ data }) => {
          if (data.ready) resolve();
          else if (data.broken) reject(new Error(data.broken));
          else if (data.icons) {
            const block = document.querySelector(`script[data-icons="${data.icons}"]`);
            worker.postMessage({ icons: data.icons, packed: block && block.textContent, url: new URL(data.icons, location.href).href });
          } else if (own.busy && data.id === own.busy.id) {
            if (data.svg && data.id !== PRACTICE) {
              lastDrawerMs = own.hasDrawn ? data.ms : data.ms / FIRST_TIME;
              lastLength = own.busy.length;
              own.hasDrawn = true;
            }
            finishDrawing(own, data.svg ? data : null);
            if (lastDrawerMs > LONG) prepareSecond();
          }
        };
        worker.onerror = (e) => {
          e.preventDefault();
          reject(new Error(e.message));
          closeDrawer(own, true);
        };
        worker.postMessage({ setup });
      });
      URL.revokeObjectURL(url);
      own.isReady = true;
    })();
    own.ready.catch(() => { drawerFails = true; closeDrawer(own, true); });
    return own;
  }

  function giveTo(own, id, src, config, job) {
    let finish;
    const over = new Promise((done) => { finish = done; });
    own.busy = { id, job, length: src.length, since: performance.now(), over, finish };
    own.worker.postMessage({ id, src, config });
    return own.busy;
  }
  function finishDrawing(own, result) {
    const { job, finish } = own.busy;
    own.busy = null;
    finish();
    if (!drawing || drawing !== job) return;
    pause = 0;
    drawing.resolve(result);
  }

  // Ends a worker, also in the middle of a drawing. When it ends because it is broken, the page takes over.
  function closeDrawer(own, isBroken) {
    own.isClosed = true;
    if (own.worker) own.worker.terminate();
    drawers = drawers.filter((d) => d !== own);
    if (!own.busy) return;
    if (isBroken) finishDrawing(own, null);
    else { own.busy.finish(); own.busy = null; }
  }

  // Resolves to the drawing, or to null when the page has to do it. Rejects when it is stopped.
  function drawInDrawer(id, src, config) {
    stopDrawing();
    return new Promise((resolve, reject) => {
      let finish;
      const job = drawing = {
        over: new Promise((done) => { finish = done; }),
        resolve: (value) => { if (drawing === job) drawing = null; finish(); resolve(value); },
        reject: (e) => { finish(); reject(e); }
      };
      const send = async () => {
        while (drawing === job) {
          // One that has drawn before is the fastest. Without a free one, the first to be done is next:
          // what they are at is outdated, so that is not for long.
          const free = drawers.filter((d) => !d.busy).sort((a, b) => b.hasDrawn - a.hasDrawn || b.isReady - a.isReady)[0]
            || (drawers.length < DRAWERS ? makeDrawer() : null);
          if (!free) { await Promise.race(drawers.map((d) => d.busy.over)); continue; }
          // A new one is slow at first. It can be faster to wait for one that has drawn before.
          const extra = free.hasDrawn ? 0 : lastDrawerMs * (FIRST_TIME - 1) * (free.hasPractised ? 0.6 : 1);
          const soon = drawers.find((d) => d.busy && d.hasDrawn && timeLeft(d) > 0 && timeLeft(d) < extra);
          if (soon) { await Promise.race([soon.busy.over, new Promise((resolve) => setTimeout(resolve, timeLeft(soon) + 50))]); continue; }
          await free.ready;
          if (drawing !== job || free.isClosed || free.busy) continue;
          practice = usesElk(src, config) ? { ...config, layout: 'elk' } : config;
          giveTo(free, id, src, config, job);
          return;
        }
      };
      send().catch(() => job.resolve(null));
    });
  }

  // How long a drawing will still take, going by the last one: twice the text takes about four times as
  // long. 0 when it should have been done by now.
  function timeLeft({ hasDrawn, busy }) {
    const expected = lastDrawerMs * (busy.length / lastLength) ** 2 * (hasDrawn ? 1 : FIRST_TIME);
    return Math.max(0, expected - (performance.now() - busy.since));
  }

  // Gives up the drawing that nobody waits for any more. The next one doesn't wait for it, as it has
  // a worker of its own. With little left to do, it may finish, since a worker that has drawn before is
  // worth keeping: a new one takes most of a second to start, and is slow at first. Otherwise, when it
  // takes longer than it should, and when nothing else is drawn in a worker, it is ended.
  function stopDrawing() {
    if (!drawing) return;
    const stopped = drawing;
    drawing = null;
    const own = drawers.find((d) => d.busy && d.busy.job === stopped);
    if (own) {
      const { busy } = own;
      const end = () => { if (own.busy === busy) closeDrawer(own); };
      const grace = clamp(lastDrawerMs * 2, ...GRACE);
      if (timeLeft(own) > grace) end();
      else {
        setTimeout(end, grace);
        setTimeout(() => { if (!drawing) end(); }, PATIENCE);
      }
    }
    stopped.reject(CANCELLED);
  }

  // While drawings take long, a second worker is kept, for the next one to begin before the last one
  // is over. It practises on a small layout, for the browser to compile what matters, but only while
  // nothing else is drawn: that would take longer.
  function prepareSecond() {
    clearTimeout(secondTimer);
    secondTimer = setTimeout(() => { for (const own of drawers.filter((d) => !d.busy).slice(1)) closeDrawer(own); }, SECOND_FOR);
    if (drawerFails) return;
    const own = drawers.length < DRAWERS ? makeDrawer() : drawers.find((d) => !d.hasDrawn && !d.hasPractised);
    if (!own) return;
    const text = 'flowchart LR\n' + Array.from({ length: 60 }, (_, i) => `  n${i} --> n${(i * 7 + 1) % 60} & n${(i * 7 + 14) % 60}`).join('\n');
    clearTimeout(practiceTimer);
    practiceTimer = setTimeout(() => own.ready.then(() => {
      if (drawers.some((d) => d.busy) || drawing || own.isClosed || own.hasDrawn) return;   // after the next drawing, then
      own.hasPractised = true;
      giveTo(own, PRACTICE, text, practice);
    }, () => {}), IDLE);
  }

  // While a worker runs, a page that is reloaded often gets an outdated copy of the local storage: see
  // "A second copy of the draft". So the workers end before the page does; `pagehide` is too late for
  // that. When the page stays after all, because the user wants it to, there are new ones a moment later.
  let staying = Promise.resolve();
  window.addEventListener('beforeunload', () => {
    staying = new Promise((resolve) => setTimeout(resolve, 2000));
    stopDrawing();
    for (const own of drawers) closeDrawer(own);
  });

  const usesElk = (src, config) => config.layout === 'elk' || /\belk\b/.test(src);
  function isForDrawer(src, config) {
    if (drawerFails || !hasMermaid) return false;
    if (config.htmlLabels) return false;   // only a page can measure HTML
    if (src.length < DRAWER_FROM && !usesElk(src, config)) return false;
    try { return !['json', 'yaml'].includes(mermaid.detectType(src)); } catch (_) { return false; }   // these fold, on the page
  }

  /* ============================================================
     MERMAID ENGINE — started once, offline
     ============================================================ */
  // In a page made by build-MermaiDaC.bat, the engine and the icon packs are inert script
  // blocks: gzipped, in Base64.
  async function unpackBase64(packed) {
    const bytes = Uint8Array.from(atob(packed.trim()), (c) => c.charCodeAt(0));
    const unzipped = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(unzipped).text();
  }
  const unpackText = (block) => unpackBase64(block.textContent);

  // Mermaid is a set of ES modules that load each other, the lazy ones on first use. In a built
  // page they are one block: a line of [path, length] pairs, then their texts. The build gave
  // each module an address under data-base; every one gets a copy in memory, and an import map
  // points the addresses at the copies, so nothing is ever fetched. Unbuilt, MermaiDaC.bat
  // serves the modules from app/third-party.
  async function startEngine() {
    const block = $('mermaid-modules');
    let entry = new URL(ENGINE_SRC, location.href).href;
    if (block) {
      const text = await unpackText(block);
      const lineEnd = text.indexOf('\n');
      const imports = {};
      engineSources = new Map();
      let at = lineEnd + 1;
      for (const [path, length] of JSON.parse(text.slice(0, lineEnd))) {
        const source = text.slice(at, at + length);
        imports[block.dataset.base + path] = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
        engineSources.set(block.dataset.base + path, source);
        at += length;
      }
      if (at !== text.length) throw new Error('the engine inside this page is damaged');
      const map = document.createElement('script');
      map.type = 'importmap';
      map.textContent = JSON.stringify({ imports });
      document.head.appendChild(map);
      entry = block.dataset.base + block.dataset.entry;
      showLoaded(.93);   // once for both steps: nothing is painted between them
    }
    const api = (await import(entry)).default;
    showLoaded(.96);
    if (!api || typeof api.render !== 'function') throw new Error('the engine did not start');
    api.registerIconPacks(ICON_PACKS.flatMap((pack) => {
      let icons = null;
      const loader = () => (icons = icons || loadIconPack(pack));
      return pack.names.map((name) => ({ name, loader }));
    }));
    return api;
  }

  async function loadIconPack(pack) {
    const block = document.querySelector(`script[data-icons="${pack.src}"]`);
    if (block) return JSON.parse(await unpackText(block));
    const response = await fetch(pack.src);
    if (!response.ok) throw new Error(`Could not load ${pack.src}`);
    return response.json();
  }

  function showEngineMissing(err) {
    outEl.innerHTML = '';
    shown = null;
    hasDiagram = false;
    diagram.w = diagram.h = 0;
    errorLine = relistErrors = null;
    markErrorRow();
    setBusy(false);
    canvasEl.classList.remove('is-stale');
    emptyMsg.hidden = true;
    staleEl.hidden = true;
    hideProblems();
    errorMsg.hidden = false;
    $('canvas-error-btn').hidden = true;
    $('canvas-error-title').textContent = 'Mermaid could not be loaded';
    const reason = (err && err.message) || err;
    $('canvas-error-text').textContent = $('mermaid-modules')
      ? `The copy inside this page could not be started: ${reason}`
      : `Run app/build-MermaiDaC.bat to download it, then open this page through MermaiDaC.bat. (${reason})`;
    typeChip.textContent = 'Offline';
    setLive('error', 'Engine missing');
    $('st-engine').textContent = '';
    $('st-dims').textContent = '';
    $('st-time').textContent = '';
    updateExportMeta();
  }

  // The exact version is only exposed through the built-in "info" diagram.
  function readEngineVersion() {
    $('st-engine').textContent = 'Mermaid';
    enqueue(async () => {
      const id = 'ms-info';
      applyConfig();
      try {
        const { svg } = await mermaid.render(id, 'info');
        const m = /v?(\d+\.\d+\.\d+[\w.-]*)/.exec(svg.replace(/<style[\s\S]*?<\/style>/g, ''));
        if (m) $('st-engine').textContent = 'Mermaid ' + m[1];
      } finally {
        cleanupRenderNodes(id);
      }
    }).catch(() => {});
  }

  function startMermaid() {
    setLive('busy', 'Loading Mermaid…');
    enqueue(async () => {
      mermaid = await startEngine();
      hasMermaid = true;
      configKey = '';
    }).then(() => {
      // The first drawing is waited for, but a large one not for long: its place says that it is being drawn.
      Promise.race([renderDiagram(), new Promise((resolve) => setTimeout(resolve, 1500))]).then(() => { showLoaded(1); endSplash(); }, endSplash);
      readEngineVersion();
      setTimeout(loadProject, 300);   // its diagrams are read by Mermaid as well, after this one
      setTimeout(sampleSwatches, 1500);
    }, (err) => {
      mermaid = null;
      hasMermaid = false;
      showEngineMissing(err);
      endSplash();
    });
  }
  // Fills the bar of the loading screen up to there. The page itself fills it to .7 as it comes in; the shares after
  // that follow the time that each step took in Edge and Firefox.
  const showLoaded = (share) => { if (window.mermaidacLoaded) window.mermaidacLoaded(share); };
  // Takes the loading screen away. It lets every click through while it fades.
  function endSplash() {
    const splash = $('splash');
    if (!splash || splash.classList.contains('is-over')) return;
    splash.classList.add('is-over');
    if (reducedMotion.matches) splash.remove(); else setTimeout(() => splash.remove(), 250);
  }
  // Goes to the first error, and selects exactly the text it is about when Mermaid said which.
  function showError() { if (errorLine && problemStops.length) goToStop(0); }
  $('problem-line').addEventListener('click', () => stepProblem(1));
  $('problem-ignore').addEventListener('click', ignorePairs);
  $('canvas-error-btn').addEventListener('click', showError);
  staleEl.addEventListener('click', showError);
  liveEl.addEventListener('click', () => { if (liveEl.dataset.state === 'error') showError(); });
  $('problem-copy').addEventListener('click', () => copyText(problemsAsText(), problemEl.classList.contains('is-warn') ? 'Warnings copied' : 'Errors copied'));

  function onInput() {
    if (code.value && code.value !== NEW_EXAMPLE) state.isUnwritten = false;
    if (dropRepair) dropRepair();
    renderEditor();
    updateDocMeta();
    persist();
    scheduleRender();
  }
  code.addEventListener('input', onInput);

  /* ============================================================
     CANVAS VIEW — pan, zoom, fit
     ============================================================ */
  const ZOOM_MIN = 0.1;
  const ZOOM_MAX = 8;
  const zoomLabel = $('zoom-label');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  // auto: the view follows the diagram (re-fits on edits and resizes) until the user moves it.
  const view = { x: 0, y: 0, z: 1, auto: true, cap: 1 };
  let viewAnim = 0;

  // Moves a drawing on its canvas, and the pattern behind it. That isn't done with variables: everything in the
  // drawing would inherit them, so that the browser looks at all of its styles again with each step.
  function moveStage(canvas, stage, { x, y, z }) {
    stage.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) scale(${z})`;
    let gs = 22 * z;
    while (gs < 14) gs *= 2;
    while (gs > 44) gs /= 2;
    const px = (n) => n.toFixed(2) + 'px';
    canvas.style.backgroundSize = `${px(gs)} ${px(gs)}`;
    canvas.style.backgroundPosition = `${px(((x % gs) + gs) % gs)} ${px(((y % gs) + gs) % gs)}`;
  }
  // The version before follows, unless its place was chosen as well (`isGiven`).
  function applyView(isGiven = false) {
    if (hasBeside()) placeBeside(isGiven);   // first, as it asks for sizes, which takes longer once something was moved
    moveStage(canvasEl, stageEl, view);
    zoomLabel.textContent = Math.round(view.z * 100) + '%';
    placeTools();
  }

  // `was` is the place in the version before that goes into the middle of its canvas. Without it, that one follows.
  function setView(x, y, z, animate, was = null) {
    cancelAnimationFrame(viewAnim);
    const isGiven = !!was && hasBeside();
    if (!animate || reducedMotion.matches) {
      view.x = x; view.y = y; view.z = z;
      if (isGiven) before.at = was;
      applyView(isGiven);
      return;
    }
    const from = { x: view.x, y: view.y, z: view.z, was: isGiven && before.at };
    const t0 = performance.now();
    const step = (now) => {
      const p = clamp((now - t0) / 220, 0, 1);
      const k = 1 - Math.pow(1 - p, 3);
      view.x = from.x + (x - from.x) * k;
      view.y = from.y + (y - from.y) * k;
      view.z = from.z * Math.pow(z / from.z, k);
      if (isGiven && before) before.at = from.was.map((v, i) => v + (was[i] - v) * k);
      applyView(isGiven);
      if (p < 1) viewAnim = requestAnimationFrame(step);
    };
    viewAnim = requestAnimationFrame(step);
  }

  function fitView({ animate = true, cap } = {}) {
    if (cap != null) view.cap = cap;
    view.auto = true;
    const vw = viewportEl.clientWidth;
    const vh = viewportEl.clientHeight;
    if (!vw || !vh || !diagram.w || !diagram.h) return;
    const isBoth = hasBeside();
    const z = clamp(Math.min(zoomToFit(vw, vh, diagram, isBoth), isBoth ? zoomToFit(beforeView.clientWidth, beforeView.clientHeight, before, true) : Infinity, view.cap), ZOOM_MIN, ZOOM_MAX);
    setView((vw - diagram.w * z) / 2, (vh - diagram.h * z) / 2, z, animate, isBoth ? middleOfAll() : null);
  }
  // The zoom at which a drawing fits. With two of them, there is a line of words at the top of each.
  function zoomToFit(vw, vh, { w, h }, isBoth) {
    const margin = Math.min(40, vw * 0.08, vh * 0.08);
    return Math.min((vw - margin * 2) / w, (vh - (isBoth ? Math.max(margin, Math.min(46, vh * 0.16)) : margin) * 2) / h);
  }
  const middleOfAll = () => [before.w / 2, before.h / 2];

  // Zoom while keeping the viewport point (cx, cy) fixed.
  function zoomTo(z, cx, cy, animate) {
    z = clamp(z, ZOOM_MIN, ZOOM_MAX);
    const k = z / view.z;
    view.auto = false;
    setView(cx - (cx - view.x) * k, cy - (cy - view.y) * k, z, animate);
  }
  const zoomBy = (factor) => zoomTo(view.z * factor, viewportEl.clientWidth / 2, viewportEl.clientHeight / 2, true);
  function zoomActual() {
    view.auto = false;
    setView((viewportEl.clientWidth - diagram.w) / 2, (viewportEl.clientHeight - diagram.h) / 2, 1, true, hasBeside() ? middleOfAll() : null);
  }
  function panBy(dx, dy) {
    view.auto = false;
    setView(view.x + dx, view.y + dy, view.z, false);
  }

  // Lets a canvas be moved with the mouse, by touch and with the wheel. `where` tells where its drawing is, `place`
  // moves it, and `zoom` zooms by a factor around a point of the canvas. What isn't a drag is a `click`.
  function letMove(el, { where, place, zoom, click }) {
    const pointers = new Map();
    let drag = null;   // single-pointer pan
    let pinch = null;  // two-pointer zoom

    const pinchState = () => {
      const [a, b] = [...pointers.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    };
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      zoom(Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
      if (e.button === 1) e.preventDefault();
      cancelAnimationFrame(viewAnim);
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) {
        drag = { px: e.clientX, py: e.clientY, x: where().x, y: where().y, moved: false };
      } else if (pointers.size === 2) {
        drag = null;
        pinch = pinchState();
      }
    });
    el.addEventListener('pointermove', (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pinch && pointers.size === 2) {
        const next = pinchState();
        const r = el.getBoundingClientRect();
        const { x, y } = where();
        place(x + next.mx - pinch.mx, y + next.my - pinch.my);
        zoom(next.d / pinch.d, next.mx - r.left, next.my - r.top);
        pinch = next;
      } else if (drag) {
        const dx = e.clientX - drag.px;
        const dy = e.clientY - drag.py;
        if (!drag.moved && Math.hypot(dx, dy) < 3) return;
        drag.moved = true;
        el.classList.add('panning');
        place(drag.x + dx, drag.y + dy);
      }
    });
    const endPointer = (e) => {
      if (!pointers.delete(e.pointerId)) return;
      pinch = null;
      if (pointers.size === 1) {
        const [p] = [...pointers.values()];
        drag = { px: p.x, py: p.y, x: where().x, y: where().y, moved: true };
      } else {
        drag = null;
        el.classList.remove('panning');
      }
    };
    el.addEventListener('pointerup', (e) => {
      const isClick = drag && !drag.moved && pointers.size === 1 && e.button === 0;
      endPointer(e);
      if (isClick) click(e);
    });
    el.addEventListener('pointercancel', endPointer);
  }

  letMove(viewportEl, {
    where: () => view,
    place(x, y) { view.auto = false; view.x = x; view.y = y; applyView(); },
    zoom: (by, x, y) => zoomTo(view.z * by, x, y, false),
    click(e) {
      const id = shapeNear(e.clientX, e.clientY);
      showSource(id, e.pointerType !== 'touch');   // on a touch screen, focus would bring up the keyboard
      if (id && !beforeEl.hidden) openRowOf(id);
    }
  });
  viewportEl.addEventListener('dblclick', (e) => {
    const id = shapeNear(e.clientX, e.clientY);
    if (id) editShape('', id);
    else fitView({ cap: 4 });
  });

  function moveByKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = e.shiftKey ? 240 : 60;
    switch (e.key) {
      case '+': case '=': zoomBy(1.25); break;
      case '-': case '_': zoomBy(0.8); break;
      case '0': case 'f': case 'F': fitView({ cap: 4 }); break;
      case '1': zoomActual(); break;
      case 'ArrowLeft': panBy(step, 0); break;
      case 'ArrowRight': panBy(-step, 0); break;
      case 'ArrowUp': panBy(0, step); break;
      case 'ArrowDown': panBy(0, -step); break;
      default: return;
    }
    e.preventDefault();
  }
  viewportEl.addEventListener('keydown', moveByKey);

  $('zoom-in').addEventListener('click', () => zoomBy(1.25));
  $('zoom-out').addEventListener('click', () => zoomBy(0.8));
  $('zoom-fit').addEventListener('click', () => fitView({ cap: 4 }));
  zoomLabel.addEventListener('click', zoomActual);

  new ResizeObserver(() => { if (view.auto) fitView({ animate: false }); else if (hasBeside()) applyView(); }).observe(viewportEl);

  /* ---------- The version before, beside this one ---------- */
  // Both drawings have one zoom, and show the same place. Mermaid lays out each of them for itself, so an element
  // can be elsewhere in the other one. A place is found there by the elements that are in both: the nearer one is,
  // the more it counts. At an element, that is where this element is in the other drawing.
  let before = null;    // the one that is drawn: { of, w, h, twins, at }, with `at` as the place in the middle of its canvas
  let stood = null;     // the middles of both canvases, and the zoom, as they were last: { now, was, z }
  let bothAt = null;    // the middles of the elements in both drawings: [{ now, was }]. They are measured once needed
  const hasBeside = () => !beforeEl.hidden && !!before;
  const middleOf = (el, { x, y, z }) => [(el.clientWidth / 2 - x) / z, (el.clientHeight / 2 - y) / z];
  const placeOfBefore = () => ({ x: beforeView.clientWidth / 2 - before.at[0] * view.z, y: beforeView.clientHeight / 2 - before.at[1] * view.z, z: view.z });

  // For finding shapes in a drawing: a function that gives the area of some of them, by their ids, as [left, top,
  // right, bottom] in the units of the drawing. Null when none of them can be seen.
  function areasIn(root, { w }) {
    const svg = root.querySelector('svg'), all = svg && svg.getBoundingClientRect();
    if (!all || !all.width) return () => null;
    const by = w / all.width;
    const shapes = new Map();
    for (const el of root.querySelectorAll('[data-ast]')) { const id = el.dataset.ast; if (shapes.has(id)) shapes.get(id).push(el); else shapes.set(id, [el]); }
    return (ids) => {
      const rects = ids.flatMap((id) => shapes.get(id) || []).map((el) => el.getBoundingClientRect()).filter((r) => r.width || r.height);
      return !rects.length ? null : [
        (Math.min(...rects.map((r) => r.left)) - all.left) * by, (Math.min(...rects.map((r) => r.top)) - all.top) * by,
        (Math.max(...rects.map((r) => r.right)) - all.left) * by, (Math.max(...rects.map((r) => r.bottom)) - all.top) * by
      ];
    };
  }
  const middleIn = (area) => [(area[0] + area[2]) / 2, (area[1] + area[3]) / 2];
  function measureBoth() {
    if (!shown || !compared || !isFlowchart(shown.type)) return [];
    const [now, was] = [areasIn(outEl, diagram), areasIn(beforeOut, before)];
    const found = [];
    for (const [a, b] of alike().nowOf) {
      if (!a.startsWith('n:')) continue;
      const [from, to] = [was([a]), now([b])];
      if (from && to) found.push({ was: middleIn(from), now: middleIn(to) });
    }
    return found;
  }

  // The place in one of the drawings that is at `at` in the other one. `to` is 'now' or 'was'.
  function placeIn(to, at) {
    const from = to === 'now' ? 'was' : 'now';
    bothAt = bothAt || measureBoth();
    let sum = 0, x = 0, y = 0;
    for (const p of bothAt) {
      const weight = 1 / ((p[from][0] - at[0]) ** 2 + (p[from][1] - at[1]) ** 2 + 100) ** 2;
      sum += weight;
      x += weight * (p[to][0] - p[from][0]);
      y += weight * (p[to][1] - p[from][1]);
    }
    if (sum) return [at[0] + x / sum, at[1] + y / sum];
    const by = to === 'now' ? .5 : -.5;
    return [at[0] + (diagram.w - before.w) * by, at[1] + (diagram.h - before.h) * by];
  }
  // Where the one goes once the other has moved to `at`. When they weren't at the same place, as after fitting both,
  // the difference goes away while they move, so that nothing jumps.
  function follow(to, at, z) {
    const from = to === 'now' ? 'was' : 'now';
    const moved = Math.hypot(at[0] - stood[from][0], at[1] - stood[from][1]) * z + Math.abs(Math.log(z / stood.z)) * 300;
    if (!moved) return stood[to];
    const [had, has] = [placeIn(to, stood[from]), placeIn(to, at)];
    return [0, 1].map((i) => has[i] + (stood[to][i] - had[i]) * Math.exp(-moved / 300));
  }
  function placeBeside(isGiven) {
    if (!viewportEl.clientWidth) return;
    const now = middleOf(viewportEl, view);
    if (!isGiven) before.at = stood ? follow('was', now, view.z) : placeIn('was', now);
    moveStage(beforeEl, beforeStage, placeOfBefore());
    stood = { now, was: before.at, z: view.z };
  }
  // The version before was moved, and this one follows.
  function leadBefore(at, z) {
    cancelAnimationFrame(viewAnim);
    const now = stood ? follow('now', at, z) : placeIn('now', at);
    before.at = at;
    Object.assign(view, { x: viewportEl.clientWidth / 2 - now[0] * z, y: viewportEl.clientHeight / 2 - now[1] * z, z, auto: false });
    applyView(true);
  }
  // Shows shapes of both drawings, by their ids, each in the middle of its canvas. Where there are none, it follows.
  function showBoth(now, was) {
    const canvases = [[viewportEl, areasIn(outEl, diagram)(now), middleOf(viewportEl, view)], [beforeView, areasIn(beforeOut, before)(was), before.at]].filter(([, area]) => area);
    const isSeen = ([el, area, at]) => [el.clientWidth, el.clientHeight].every((size, i) => area[i] >= at[i] - size / 2 / view.z && area[i + 2] <= at[i] + size / 2 / view.z);
    if (canvases.every(isSeen)) return;
    const z = clamp(Math.min(view.z, ...canvases.map(([el, area]) => Math.min((el.clientWidth - 80) / (area[2] - area[0]), (el.clientHeight - 110) / (area[3] - area[1])))), ZOOM_MIN, ZOOM_MAX);
    const own = (el) => { const found = canvases.find(([one]) => one === el); return found && middleIn(found[1]); };
    const [a, b] = [own(viewportEl), own(beforeView)];
    const at = a || placeIn('now', b);
    view.auto = false;
    setView(viewportEl.clientWidth / 2 - at[0] * z, viewportEl.clientHeight / 2 - at[1] * z, z, true, b || placeIn('was', a));
  }

  letMove(beforeView, {
    where: () => (before ? placeOfBefore() : view),
    place(x, y) { if (before) leadBefore(middleOf(beforeView, { x, y, z: view.z }), view.z); },
    zoom(by, x, y) {
      if (!before) return;
      const z = clamp(view.z * by, ZOOM_MIN, ZOOM_MAX), less = 1 / view.z - 1 / z;
      leadBefore([before.at[0] + (x - beforeView.clientWidth / 2) * less, before.at[1] + (y - beforeView.clientHeight / 2) * less], z);
    },
    click: (e) => { if (before) pickBefore(shapeBefore(e.clientX, e.clientY)); }
  });
  beforeView.addEventListener('dblclick', (e) => { if (before && !shapeBefore(e.clientX, e.clientY)) fitView({ cap: 4 }); });
  beforeView.addEventListener('keydown', moveByKey);

  /* ============================================================
     DIAGRAM AND SOURCE — from a shape to its text, and back
     ============================================================ */
  // Mermaid marks a shape with the id of its piece of the source (data-ast), and parsed.ast says
  // where that piece is. n:A@2 is a later mention of n:A, which is drawn once.
  let links = null;    // for the diagram on the canvas; made when first needed
  let linked = null;   // the selection a click on a shape made, and the rows marked with it
  let glowing = '';    // the shape that stands out
  // Animations that hold still: nothing in the drawing changes, so no export shows them. With a style
  // sheet that names the shape, some versions of Edge left the last shape glowing as well.
  let glows = [];
  const GLOW = 'drop-shadow(0 0 2px var(--accent)) drop-shadow(0 0 5px var(--accent))';

  function diagramLinks() {
    if (!shown || !shown.parsed) return null;
    if (links && links.shown === shown) return links;
    const places = new Map();   // the id of a shape: where the source mentions it
    const twins = new Map();    // some parts, such as a link's label, only share the data-id of their shape
    for (const el of outEl.querySelectorAll('[data-ast]')) {
      places.set(el.dataset.ast, []);
      if (el.dataset.id && !twins.has(el.dataset.id)) twins.set(el.dataset.id, el.dataset.ast);
    }
    const { ast, symbols = [] } = shown.parsed;
    for (const node of syntaxNodes(ast)) {
      // In JSON and YAML, key:a is the whole entry of the value a.
      const owner = [node.id, node.id.replace(/@\d+$/, ''), node.id.replace(/^key:/, '')].find((id) => places.has(id));
      if (!owner) continue;
      const declares = !!(node.keyRange || node.label || node.shape || node.description || node.alias || node.title || node.bodyRange || node.blockRange);
      places.get(owner).push({ start: node.range.start, end: node.range.end, declares, node });
    }
    for (const [id, found] of places) {
      if (!found.length) {   // ZenUML's participants are only among the symbols
        const name = id.slice(id.indexOf(':') + 1);
        for (const s of symbols) if (s.name === name && s.range) found.push({ start: s.range.start, end: s.range.end, declares: false });
      }
      found.sort((a, b) => a.start - b.start);
    }
    return (links = { shown, places, twins });
  }

  // Where a piece of the drawn source is now, when the text has been edited since. Null if it is gone.
  const sourceMapper = () => mapperFrom(shown.src);
  function mapperFrom(was) {
    const now = code.value;
    if (was === now) return (range) => range;
    const most = Math.min(was.length, now.length);
    let same = 0;
    while (same < most && was[same] === now[same]) same++;
    let tail = 0;
    while (tail < most - same && was[was.length - 1 - tail] === now[now.length - 1 - tail]) tail++;
    const changeEnd = was.length - tail;
    const by = now.length - was.length;
    return ({ start, end }) => {
      if (end <= same) return { start, end };
      if (start >= changeEnd) return { start: start + by, end: end + by };
      return start <= same && end >= changeEnd && end + by > start ? { start, end: end + by } : null;
    };
  }

  // The mention that says most about a shape: where it gets its label or body, or else the longest.
  function declarationOf(id) {
    const found = (diagramLinks() && links.places.get(id)) || [];
    return found.find((p) => p.declares) || found.reduce((best, p) => (best && best.end - best.start >= p.end - p.start ? best : p), null);
  }

  // The topmost shape at a point. Some texts, such as those of packet fields, lie over their shape
  // without belonging to it: then what is beneath counts.
  function shapeAt(x, y) {
    for (const top of document.elementsFromPoint(x, y)) {
      if (!outEl.contains(top)) continue;
      for (let el = top; el && el !== outEl; el = el.parentElement) {
        const id = el.dataset.ast || links.twins.get(el.dataset.id);
        if (id && links.places.get(id).length) return id;
      }
    }
    return '';
  }

  // The link whose line is closest to a point, and how far it is, up to 4 pixels. The browser finds nothing
  // at a point on a line thinner than a pixel, such as those of a C4 diagram that is zoomed out.
  function lineNear(x, y) {
    const best = { id: '', away: 4.5 };
    for (const el of outEl.querySelectorAll('[data-ast]')) {
      const id = el.dataset.ast;
      if (!isLink(id) || !links.places.get(id).length) continue;
      for (const line of el.getPointAtLength ? [el] : el.querySelectorAll('path, line, polyline')) {
        const box = line.getBoundingClientRect();
        if (x < box.left - 4 || x > box.right + 4 || y < box.top - 4 || y > box.bottom + 4) continue;
        const style = getComputedStyle(line);
        const toScreen = line.getScreenCTM();
        const zoom = Math.hypot(toScreen.a, toScreen.b);
        // From 3 pixels on, a line is found by asking what is around the point.
        if (style.stroke === 'none' || parseFloat(style.strokeWidth) * zoom >= 3) continue;
        const length = line.getTotalLength();
        // Pieces of the line, by their middle: no point of a piece is further from it than half its length.
        const pieces = [[length / 2, length / 2]];
        while (pieces.length) {
          const [middle, half] = pieces.pop();
          const p = line.getPointAtLength(middle).matrixTransform(toScreen);
          const away = Math.hypot(p.x - x, p.y - y);
          if (away < best.away) Object.assign(best, { id, away });
          if (half * zoom > .5 && away - half * zoom < best.away) pieces.push([middle - half / 2, half / 2], [middle + half / 2, half / 2]);
        }
      }
    }
    return best;
  }

  // Links are thin, so one close to the pointer counts, on empty canvas or in the group it belongs to.
  const isLink = (id) => /^\w+:.+>/.test(id);   // such as e:A>B
  function shapeNear(x, y) {
    if (!diagramLinks()) return '';
    const hit = shapeAt(x, y);
    if (isLink(hit)) return hit;
    const around = hit && declarationOf(hit);
    const counts = (near) => {
      if (!near || near === hit || (hit && !isLink(near))) return false;
      if (!hit) return true;
      const p = declarationOf(near);
      return p.start >= around.start && p.end <= around.end && p.end - p.start < around.end - around.start;
    };
    const line = lineNear(x, y);
    if (line.away < 1.5 && counts(line.id)) return line.id;
    for (const [dx, dy] of [[0, -4], [4, 0], [0, 4], [-4, 0], [3, -3], [3, 3], [-3, 3], [-3, -3]]) {
      const near = shapeAt(x + dx, y + dy);
      if (counts(near)) return near;
    }
    return counts(line.id) ? line.id : hit;
  }

  const drawnAs = (id) => [...outEl.querySelectorAll(`[data-ast="${CSS.escape(id)}"]`)];
  function setGlow(id, redrawn) {
    if (id === glowing && !redrawn) return;
    glowing = id;
    for (const g of glows) g.cancel();
    markOutline();
    glows = id ? drawnAs(id).map((el) => el.animate({ filter: [GLOW, GLOW] }, { duration: 0, fill: 'both' })) : [];
  }

  function unlinkRows() {
    if (!linked) return;
    for (const row of linked.rows) row.classList.remove('is-linked');
    linked = null;
    pick('');
  }

  // Selects the text that declares a shape. A group can run on for pages: its first line is
  // selected, and all its lines are marked.
  function showSource(id, focus) {
    unlinkRows();
    const declaration = id && declarationOf(id);
    const range = declaration && sourceMapper()(declaration);
    if (!range) { setGlow(''); return; }
    const text = code.value.slice(range.start, range.end);
    const start = range.start;
    const end = start + text.split('\n', 1)[0].trimEnd().length;
    const line = code.value.slice(0, start).split('\n').length;
    const rows = [...edLines.children].slice(line - 1, line - 1 + text.trimEnd().split('\n').length);
    for (const row of rows) row.classList.add('is-linked');
    if (focus) code.focus({ preventScroll: true });
    code.setSelectionRange(start, end);
    linked = { start, end, rows };
    setGlow(id);
    pick(id);
    updateCursor();
    revealLinked();
  }

  // Scrolls the editor only as far as it has to.
  function revealLinked() {
    if (!linked || !linked.rows.length || state.layout === 'preview') return;
    const row = linked.rows[0];
    const col = linked.start - (code.value.lastIndexOf('\n', linked.start - 1) + 1);
    const rect = () => textRect(row.lastChild, col, col + linked.end - linked.start);
    const box = edScroll.getBoundingClientRect();
    let at = rect();
    if (at.top < box.top + 8 || at.bottom > box.bottom - 8) { row.scrollIntoView({ block: 'center' }); at = rect(); }
    const left = row.firstChild.getBoundingClientRect().right + 12;
    const right = box.right - 24;
    if (at.left < left) edScroll.scrollLeft += at.left - left;
    else if (at.right > right) edScroll.scrollLeft += Math.min(at.right - right, at.left - left);
  }

  function textRect(el, from, to) {
    const range = document.createRange();
    range.selectNodeContents(el);
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let at = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const next = at + node.data.length;
      if (from >= at && from < next) range.setStart(node, from - at);
      if (to > at && to <= next) range.setEnd(node, to - at);
      at = next;
    }
    return range.getBoundingClientRect();
  }

  // The shape that the selection, or the text around the cursor, belongs to: the innermost one.
  function shapeAtCursor() {
    if (!diagramLinks()) return '';
    const { selectionStart: s, selectionEnd: e } = code;
    const toNow = sourceMapper();
    let best = '';
    let size = Infinity;
    for (const [id, found] of links.places) {
      for (const place of found) {
        const now = toNow(place);
        if (!now || now.start > s || now.end < e) continue;
        const length = now.end - now.start;
        if (length < size || (length === size && id === glowing)) { best = id; size = length; }
      }
    }
    return best;
  }
  // Away from the editor, the shape that was chosen last stays. So does one that was clicked, until
  // the cursor moves: its text can begin with that of a smaller shape.
  function followCursor(redrawn) {
    const stays = linked || (document.activeElement !== code && !glowing);
    setGlow(stays ? glowing : shapeAtCursor(), redrawn);
  }

  // Goes to the shape at the cursor, and brings it into view when the canvas is zoomed in. From there,
  // the arrow keys lead on to others, and Enter back to the text.
  function showInDiagram() {
    if (state.layout === 'code') setLayout('split');
    const id = shapeAtCursor();
    if (!id) { setGlow(''); toast('The text at the cursor has no shape of its own', 'info'); return; }
    unlinkRows();
    linked = { start: code.selectionStart, end: code.selectionEnd, rows: [] };   // the cursor stays where it is
    setGlow(id);
    pick(id);
    if (!view.auto) showArea(drawnAs(id), false);   // or else all of the diagram is in view
    viewportEl.focus({ preventScroll: true });
    announce(id);
  }

  /* ============================================================
     EDITING ON THE CANVAS — the source stays the only original
     ============================================================ */
  // Each action is a small change to the text, which undo takes back. It is tried on a copy first:
  // only when Mermaid then reads the same elements and links does it reach the editor.
  const toolsEl = $('shape-tools');
  const formEl = $('shape-form');
  const fieldEl = $('shape-field');
  let picked = '';      // the clicked shape, which the tools are for
  let editing = null;   // { id, mode: 'name', 'label' or 'connect', was } while its field is open
  let pickNext = false; // the shape to pick in the next drawing; true for the one at the cursor

  // The names Mermaid found for a shape: every mention of it, in styles and notes as well.
  function usesOf(id) {
    const found = (diagramLinks() && links.places.get(id)) || [];
    const name = id.slice(id.indexOf(':') + 1);
    const { symbols = [] } = shown.parsed;
    const own = symbols.find((s) => s.range && s.name && !isFixedName(s) && (s.name === name || name.endsWith('/' + s.name))
      && found.some((p) => s.range.start >= p.start && s.range.end <= p.end));
    if (!own) return [];
    const seen = new Set();
    return symbols.filter((s) => s.name === own.name && s.range && !seen.has(s.range.start) && seen.add(s.range.start))
      .map((s) => {
        // The range of a quoted name has the quotes in it.
        const at = shown.src.slice(s.range.start, s.range.end).indexOf(s.name);
        return at === -1 ? null : { name: s.name, start: s.range.start + at, end: s.range.start + at + s.name.length };
      })
      .filter(Boolean).sort((a, b) => a.start - b.start);
  }

  // Where a label goes when there is none yet. The first way that Mermaid reads as meant is used.
  function labelSpots(node, type) {
    const after = node.nameRange && node.nameRange.end;
    if (FLOWS.includes(type)) {
      if (node.type === 'Node') return [[after, (t) => `[${t}]`], [after, (t) => `["${t}"]`]];
      if (node.type === 'Edge' && node.linkRange) {
        const at = node.linkRange.start + shown.src.slice(node.linkRange.start, node.linkRange.end).trimEnd().length;
        return [[at, (t) => `|${t}|`], [at, (t) => `|"${t}"|`]];
      }
    }
    if (node.type === 'Participant') return [[after, (t) => ` as ${t}`]];
    if (node.type === 'Class') return [[after, (t) => `["${t}"]`]];
    if ((type === 'stateDiagram' && node.type === 'Transition') || (type === 'classDiagram' && node.type === 'Relation')) return [[node.range.end, (t) => ` : ${t}`]];
    return [];
  }

  // What can be done with a shape: { uses, label: { node, at }, spots, canConnect, canDelete, isGroup }.
  function abilities(id) {
    const uses = usesOf(id);
    const found = ((diagramLinks() && links.places.get(id)) || []).filter((p) => p.node);
    const declaration = declarationOf(id);
    const ordered = [declaration, ...found].filter((p) => p && p.node);
    const { type } = shown;
    const box = isContainer(id);
    const isGroup = box && FLOWS.includes(type) && found.some((p) => p.node.type === 'Subgraph');
    const more = {
      isGroup,
      canConnect: !isLink(id) && !!connectWays(type) && (type === 'mindmap' || (uses.length > 0 && (!box || isGroup || (type === 'stateDiagram' && box)))),
      canDelete: DELETABLE.includes(type) && (isLink(id) ? found.length > 0 : uses.length > 0 && (!box || isGroup))
    };
    for (const p of ordered) {
      const at = labelIn(p.node, shown.src);
      // A label that is the name itself is renamed.
      if (at && !uses.some((u) => at.start >= u.start && at.end <= u.end)) return { uses, label: { node: p.node, at }, spots: [], ...more };
    }
    for (const p of ordered) {
      const spots = labelSpots(p.node, shown.type);
      if (spots.length) return { uses, label: { node: p.node, at: null }, spots, ...more };
    }
    return { uses, label: null, spots: [], ...more };
  }

  // What a diagram is made of, apart from its words: its pieces in order, and which of them, and of
  // the names, are the same one.
  function skeleton({ ast, symbols = [] }) {
    const numbered = () => { const ids = new Map(); return (id) => ids.get(id) ?? (ids.set(id, ids.size), ids.size - 1); };
    const number = numbered();
    const nameNumber = numbered();
    const nodes = syntaxNodes(ast);
    const known = new Set(nodes.map((n) => n.id));
    const owner = (id) => { const base = id.replace(/@\d+$/, ''); return known.has(base) ? base : id; };
    nodes.sort((a, b) => a.range.start - b.range.start || b.range.end - a.range.end || (a.type < b.type ? -1 : a.type > b.type ? 1 : 0));
    const names = symbols.filter((s) => s.range).sort((a, b) => a.range.start - b.range.start || (a.kind < b.kind ? -1 : 1));
    return JSON.stringify([nodes.map((n) => n.type + number(owner(n.id))), names.map((s) => s.kind + nameNumber(s.name))]);
  }

  function withEdits(src, edits) {
    let out = '';
    let at = 0;
    for (const e of edits) { out += src.slice(at, e.start) + e.text; at = e.end; }
    return out + src.slice(at);
  }

  // Resolves to the first of several ways to write a change that Mermaid reads as meant, or to null.
  // `isMeant` gets the new parse and the new text.
  async function firstThatWorks(ways, isMeant) {
    const before = skeleton(shown.parsed);
    for (const edits of ways) {
      const text = withEdits(shown.src, edits);
      try {
        const { parse } = await enqueue(() => { applyConfig(); return mermaid.prepare(text); });
        if (skeleton(parse) === before && isMeant(parse, text)) return edits;
      } catch (_) { /* Mermaid can't read it written this way */ }
    }
    return null;
  }

  async function renameWays(id, name) {
    const uses = usesOf(id);
    const { symbols = [] } = shown.parsed;
    if (symbols.some((s) => s.name === name)) return { error: `“${name}” is already used in this diagram` };
    const edits = await firstThatWorks([uses.map((u) => ({ start: u.start, end: u.end, text: name }))],
      (parse) => (parse.symbols || []).filter((s) => s.name === name).length >= uses.length && !(parse.symbols || []).some((s) => s.name === uses[0].name));
    return edits ? { edits } : { error: `“${name}” can’t be used as a name here` };
  }

  async function labelWays(id, text) {
    const { label, spots } = abilities(id);
    const safe = text.replace(/"/g, '#quot;');
    const { node, at } = label;
    const ways = at
      ? (shown.src[at.start - 1] === '"' && shown.src[at.end] === '"' ? [safe] : [text, `"${safe}"`]).map((t) => [{ start: at.start, end: at.end, text: t }])
      : spots.flatMap(([spot, write]) => [...new Set([text, safe])].map((t) => [{ start: spot, end: spot, text: write(t) }]));
    const edits = await firstThatWorks(ways, (parse, now) => syntaxNodes(parse.ast).some((n) => {
      if (n.type !== node.type || n.range.start !== node.range.start) return false;
      const there = labelIn(n, now);
      return !!there && [text, safe].includes(now.slice(there.start, there.end));
    }));
    return edits ? { edits } : { error: 'This text can’t be written here' };
  }

  /* ---------- Adding and deleting ---------- */
  const FLOWS = ['flowchart-v2', 'swimlane', 'agentflow'];
  // Pieces of the syntax tree that hold statements of their own.
  const CONTAINERS = new Set(['Document', 'Subgraph', 'Flow', 'Composite', 'Namespace', 'Box', 'Fragment', 'Section', 'Boundary']);
  const DELETABLE = [...FLOWS, 'sequence', 'classDiagram', 'stateDiagram', 'er', 'c4', 'architecture', 'requirement', 'usecase'];
  const isContainer = (id) => ((links.places.get(id) || []).some((p) => p.node && (CONTAINERS.has(p.node.type) || p.node.type === 'Group')));

  // The statements of a diagram in order, each with the container it is in.
  function statementsOf(ast) {
    const found = [];
    const seen = new Set();
    const visit = (value, parent) => {
      if (!value || typeof value !== 'object' || seen.has(value)) return;
      seen.add(value);
      const isPiece = typeof value.id === 'string' && value.range;
      if (isPiece && !CONTAINERS.has(value.type) && value !== ast) { found.push({ node: value, parent, start: value.range.start, end: value.range.end }); return; }
      for (const v of Object.values(value)) visit(v, isPiece ? value : parent);
    };
    visit(ast, ast);
    return found.sort((a, b) => a.start - b.start);
  }

  // What a drawing shows: each shape's text and classes, wherever it is placed.
  function drawnShapes(root) {
    const shapes = new Map();
    const twins = new Map();
    const parts = [...root.querySelectorAll('[data-ast], [data-id]')];
    for (const el of parts) if (el.dataset.ast && el.dataset.id && !twins.has(el.dataset.id)) twins.set(el.dataset.id, el.dataset.ast);
    for (const el of parts) {
      const id = el.dataset.ast || (el.parentElement && el.parentElement.closest('[data-ast]') ? '' : twins.get(el.dataset.id));
      if (!id) continue;
      const shape = shapes.get(id) || { id, text: '', look: '' };
      // The numbers of messages follow their order.
      const numbers = [...el.querySelectorAll('[class*="equenceNumber"], [class*="equence-number"]')].map((n) => n.textContent).join('');
      const words = el.textContent;
      shape.text += (numbers && words.endsWith(numbers) ? words.slice(0, -numbers.length) : words.startsWith(numbers) ? words.slice(numbers.length) : words).replace(/\s+/g, '');
      if (el.dataset.ast) shape.look += ' ' + (el.getAttribute('class') || '').replace(/\d+/g, '');
      shapes.set(id, shape);
    }
    return [...shapes.values()];
  }
  // Second and later ones of a kind are numbered, so their ids can change.
  const plainId = (id) => id.replace(/#\d+$/, '').replace(/^(\w+):\d+$/, '$1');

  // Draws a text that isn't the one on the canvas, with the same settings.
  async function drawAside(id, text, isWanted) {
    while (isForDrawer(text, chosenConfig())) {
      // The preview goes first. When it overtakes this one, this one is drawn again after it.
      while (drawing) await drawing.over;
      try {
        const drawn = await drawInDrawer(id, text, fullConfig());
        if (drawn) return drawn;
        break;
      } catch (e) { if (e !== CANCELLED || !isWanted()) throw e; }
    }
    return enqueue(async () => {
      applyConfig();
      try { return await mermaid.render(id, text); } finally { cleanupRenderNodes(id); }
    });
  }

  // Draws a changed copy of the source, and tells which shapes went and which came. Null if it can't.
  async function tryDrawing(text) {
    const id = 'ms-try';
    const src = code.value;
    let svg;
    try { ({ svg } = await drawAside(id, text, () => code.value === src)); } catch (_) { return null; }
    const copy = document.createElement('template');
    copy.innerHTML = holdBack(svg).svg;
    const key = (s) => [plainId(s.id), s.text, s.look].join('\n');
    const left = new Map();
    for (const s of drawnShapes(copy.content)) left.set(key(s), [...(left.get(key(s)) || []), s]);
    const lost = drawnShapes(outEl).filter((s) => { const same = left.get(key(s)); return !(same && same.pop()); });
    return { lost, gained: [...left.values()].flat(), svg: copy.innerHTML };
  }

  const lineBounds = (src, at) => { const start = src.lastIndexOf('\n', at - 1) + 1; const end = src.indexOf('\n', at); return [start, end === -1 ? src.length : end]; };
  const indentAt = (src, at) => /^[ \t]*/.exec(src.slice(lineBounds(src, at)[0]))[0];

  // Takes out a statement: with its line when it has one to itself.
  function cut(src, start, end) {
    const [lineStart] = lineBounds(src, start);
    // The word before the name of an actor isn't reported as part of it.
    if (shown.type === 'usecase') start -= (/(?:actor|usecase)[ \t]+$/.exec(src.slice(lineStart, start)) || [''])[0].length;
    const [, lineEnd] = lineBounds(src, end);
    if (!src.slice(lineStart, start).trim() && /^[ \t]*;?[ \t]*$/.test(src.slice(end, lineEnd))) {
      return lineEnd < src.length ? { start: lineStart, end: lineEnd + 1, text: '' } : { start: Math.max(0, lineStart - 1), end: lineEnd, text: '' };
    }
    return { start, end: end + /^[ \t]*;?[ \t]*/.exec(src.slice(end))[0].length, text: '' };
  }

  // `linkStyle 2` counts links, so it has to follow when links come or go. `renumber` gives a link's
  // new number, or -1 when it is gone.
  function linkStyleEdits(statements, renumber) {
    const src = shown.src;
    const edits = [];
    for (const { node, start, end } of statements) {
      const m = node.type === 'LinkStyle' && /^(linkStyle\s+)(\d[\d,\s]*?)(?=\s+\D)/.exec(src.slice(start, end));
      if (!m) continue;
      const now = m[2].split(',').map((n) => renumber(Number(n))).filter((n) => n >= 0).join(',');
      if (!now) edits.push(cut(src, start, end));
      else if (now !== m[2]) edits.push({ start: start + m[1].length, end: start + m[1].length + m[2].length, text: now });
    }
    return edits;
  }
  const flowEdges = () => (FLOWS.includes(shown.type) && shown.parsed.model && shown.parsed.model.edges) || [];
  function stylesWithout(statements, goneLinks) {
    const numbers = new Map();
    flowEdges().forEach((e, i) => { if (!goneLinks.has(e.ast)) numbers.set(i, numbers.size); });
    return goneLinks.size ? linkStyleEdits(statements, (n) => numbers.get(n) ?? -1) : [];
  }
  function inOrder(edits, src) {
    const sorted = edits.map((e) => ({ ...e })).sort((a, b) => a.start - b.start);
    // Without a line end of its own, the last line takes the one before it, which can be gone already.
    const [prev, last] = sorted.slice(-2);
    if (last && !prev.text && !last.text && last.start === prev.end - 1 && last.end === src.length) {
      last.start = prev.end;
      prev.start = Math.max(0, prev.start - 1);
      const earlier = sorted[sorted.length - 3];
      if (earlier && earlier.end > prev.start) prev.start = earlier.end;
    }
    return sorted;
  }
  // The edits that take out some links of a flowchart, and leave the elements. Those in `turned` are written another
  // way: { from, to, link } by their ids. Null if there is no way to.
  function withoutLinks(goneLinks, turned = new Map()) {
    const { src, parsed } = shown;
    const statements = statementsOf(parsed.ast);
    const edits = statements.filter((s) => s.node.type === 'Chain' && syntaxNodes(s.node).some((n) => goneLinks.has(n.id) || turned.has(n.id))).map((s) => chainWithout(s, statements, new Set(), goneLinks, turned));
    const all = inOrder([...edits, ...stylesWithout(statements, goneLinks)], src);
    return all.every((e, i) => !i || e.start >= all[i - 1].end) ? all : null;
  }

  // A chain such as A --> B & C --> D, written again without some of its elements or links.
  function chainWithout(statement, statements, names, goneLinks, turned = new Map()) {
    const src = shown.src;
    const pieces = syntaxNodes(statement.node).sort((a, b) => a.range.start - b.range.start || a.range.end - b.range.end);
    const mentions = new Map();   // the fullest mention of each element in this chain
    const places = new Map();     // and where the first one is, to keep the order
    for (const n of pieces) {
      if (n.type !== 'Node' || names.has(n.name)) continue;
      const text = src.slice(n.range.start, n.range.end);
      if (!places.has(n.name)) places.set(n.name, n.range.start);
      if (!mentions.has(n.name) || text.length > mentions.get(n.name).length) mentions.set(n.name, text);
    }
    const written = new Set();
    const say = (name) => { const text = written.has(name) ? name : mentions.get(name) || name; written.add(name); return text; };
    const lines = [];
    let last = null;
    for (const n of pieces) {
      if (n.type !== 'Edge' || goneLinks.has(n.id) || names.has(n.from) || names.has(n.to)) continue;
      const { from, to, link } = turned.get(n.id) || { from: n.from, to: n.to, link: src.slice(n.linkRange.start, n.linkRange.end).trim() };
      if (last !== from || !lines.length) lines.push({ at: places.get(from), text: say(from) });
      lines[lines.length - 1].text += ` ${link} ${say(to)}`;
      last = to;
    }
    for (const [name, text] of mentions) {
      if (written.has(name)) continue;
      const isElsewhere = syntaxNodes(shown.parsed.ast).some((n) => n.type === 'Subgraph' && n.name === name) || statements.some((s) => s !== statement && s.node.type === 'Chain' && syntaxNodes(s.node).some((n) => n.type === 'Node' && n.name === name));
      // Being mentioned in a group is what puts an element in it.
      if (text !== name || !isElsewhere || statement.parent.type !== 'Document') lines.push({ at: places.get(name), text });
    }
    return lines.length
      ? { start: statement.start, end: statement.end, text: lines.sort((a, b) => a.at - b.at).map((l) => l.text).join('\n' + indentAt(src, statement.start)) }
      : cut(src, statement.start, statement.end);
  }

  // How to write an element that is mentioned nowhere else.
  const DECLARE = { classDiagram: (n) => `class ${n}`, sequence: (n) => `participant ${n}`, stateDiagram: (n) => n, er: (n) => n, usecase: (n) => n };

  // The edits that delete a shape, with the links that go with it. Null if there is no way to.
  function deletion(id) {
    const src = shown.src;
    const { parsed, type } = shown;
    const statements = statementsOf(parsed.ast);
    const [own] = isLink(id) ? [] : usesOf(id);
    if (!own && !isLink(id)) return null;
    const names = new Set(own ? [own.name] : []);
    const group = own && (links.places.get(id) || []).map((p) => p.node).find((n) => n && n.type === 'Subgraph');
    const symbols = (parsed.symbols || []).filter((s) => s.range);
    const uses = (s, some) => symbols.filter((u) => some.has(u.name) && u.range.start >= s.start && u.range.end <= s.end);
    const isFlow = FLOWS.includes(type);

    const goneLinks = new Set(isLink(id) ? [id] : []);
    for (const [other, places] of links.places) {
      if (!own || !isLink(other)) continue;
      if (places.some((p) => p.node && (isFlow ? names.has(p.node.from) || names.has(p.node.to) : uses(p, names).length))) goneLinks.add(other);
    }
    // A link can have a name too, as in A e1@--> B, with statements about it.
    for (const e of flowEdges()) if (goneLinks.has(e.ast) && e.isUserDefinedId) names.add(e.id);

    const edits = [];
    const short = [];   // the same, but only taking "& B" out of a chain
    const removed = [];
    for (const s of statements) {
      const mentions = uses(s, names);
      if (group && s.parent === group && s.node.type === 'Direction') { edits.push(cut(src, s.start, s.end)); continue; }
      if (isFlow && s.node.type === 'Chain') {
        const hasGone = syntaxNodes(s.node).some((n) => goneLinks.has(n.id));
        if (!mentions.length && !hasGone) continue;
        const edit = chainWithout(s, statements, names, goneLinks);
        const node = mentions.length === 1 && syntaxNodes(s.node).find((n) => n.type === 'Node' && names.has(n.name));
        const [before, after] = node ? [/[ \t]*&[ \t]*$/.exec(src.slice(s.start, node.range.start)), /^[ \t]*&[ \t]*/.exec(src.slice(node.range.end, s.end))] : [];
        short.push(after ? { start: node.range.start, end: node.range.end + after[0].length, text: '' }
          : before ? { start: node.range.start - before[0].length, end: node.range.end, text: '' } : edit);
        edits.push(edit);
        continue;
      }
      if (own ? !mentions.length : s.node.id !== id) continue;
      // Out of a list, as in `class A,B hot`, only the name goes.
      const inList = !isLink(s.node.id) && !s.node.macro && mentions.length === 1 && mentions[0].range;
      const [before, after] = inList ? [/[ \t]*,[ \t]*$/.exec(src.slice(s.start, inList.start)), /^[ \t]*,[ \t]*/.exec(src.slice(inList.end, s.end))] : [];
      if (after) edits.push({ start: inList.start, end: inList.end + after[0].length, text: '' });
      else if (before) edits.push({ start: inList.start - before[0].length, end: inList.end, text: '' });
      else { removed.push(s); edits.push(cut(src, s.start, s.end)); }
    }
    if (group) {
      const [top, bottom] = [lineBounds(src, group.range.start), lineBounds(src, group.range.end - 1)];
      if (top[0] === bottom[0] || src.slice(...bottom).trim() !== 'end') return null;
      edits.push(cut(src, group.range.start, top[1]), cut(src, ...bottom));
    }
    if (!edits.length) return null;

    // Elements that only the deleted statements mentioned stay, so they need a statement of their own.
    if (DECLARE[type] && removed.length) {
      const kinds = NAMED_NODES[type][0];
      const isInRemoved = (u) => removed.some((s) => u.range.start >= s.start && u.range.end <= s.end);
      // A style or a web link doesn't make the element it is for.
      const isAside = (u) => statements.some((s) => Array.isArray(s.node.refs) && u.range.start >= s.start && u.range.end <= s.end);
      const elements = symbols.filter((u) => kinds.includes(u.kind) && !names.has(u.name) && !isFixedName(u) && !isAside(u));
      const alone = [...new Set(elements.filter(isInRemoved).map((u) => u.name))].filter((n) => !elements.some((u) => u.name === n && !isInRemoved(u)));
      if (alone.length) {
        const first = edits.find((e) => e.text === '' && e.start <= removed[0].start && e.end >= removed[0].end);
        Object.assign(first, { start: removed[0].start, end: removed[0].end, text: alone.map(DECLARE[type]).join('\n' + indentAt(src, removed[0].start)) });
      }
    }
    const styles = stylesWithout(statements, goneLinks);
    const ways = [inOrder([...edits, ...styles], src)];
    if (isFlow && short.length) ways.unshift(inOrder([...edits.filter((e) => !statements.some((s) => s.node.type === 'Chain' && e.start <= s.start && e.end >= s.end)), ...short, ...styles], src));
    return { ways: ways.filter((w) => w.every((e, i) => !i || e.start >= w[i - 1].end)), goneLinks, isGroup: !!group };
  }

  async function deleteShape(given) {
    if (!(await isDrawnAsWritten())) { toast('Fix the error first: shapes are edited through their text', 'error'); return; }
    const id = given || picked || shapeAtCursor();
    if (!id || !abilities(id).canDelete) { toast(id ? 'This shape can’t be deleted here' : 'The text at the cursor has no shape of its own', 'info'); return; }
    const src = shown.src;
    const [own] = usesOf(id);
    const plan = deletion(id);
    const fromCanvas = document.activeElement === viewportEl;
    const node = diagramGraph().nodes.get(id);
    const [near] = node ? [...node.in, ...node.out].map((l) => l.to.id).filter((n) => n !== id) : [];
    // Its members and the notes about it go with an element, and so does a start or end it alone had.
    const goesToo = (s) => /\[\*\](?:start|end)$/.test(s.id) || (links.places.get(s.id) || []).some((p) => p.node && ['Member', 'Attribute', 'Note'].includes(p.node.type));
    for (const edits of plan ? plan.ways : []) {
      const change = await tryDrawing(withEdits(src, edits));
      if (!change || change.gained.length) continue;
      const lostLinks = change.lost.filter((s) => isLink(s.id));
      const others = change.lost.filter((s) => !isLink(s.id) && plainId(s.id) !== plainId(id) && !goesToo(s));
      const isGone = isLink(id) || change.lost.some((s) => s.id === id);
      if (!isGone || others.length || lostLinks.length !== plan.goneLinks.size) continue;
      if (code.value !== src) { toast('The text has changed. Try again.', 'error'); return; }
      unlinkRows();
      if (fromCanvas) pickNext = near || false;   // to go on from a neighbour
      applyEdits(src, edits, { start: edits[0].start, end: edits[0].start });
      if (fromCanvas) viewportEl.focus({ preventScroll: true });
      const n = plan.goneLinks.size;
      const withLinks = n ? ` and ${n} link${n === 1 ? '' : 's'}` : '';
      toast(isLink(id) ? 'Deleted the link' : `${plan.isGroup ? 'Removed the group' : 'Deleted'} “${own.name}”${withLinks}`);
      return;
    }
    toast('This can’t be deleted without changing something else. Edit the text instead.', 'error');
  }

  // A name for a new element, made from its label in the way the other names are written.
  function nameFor(label, more = []) {
    const { symbols = [] } = shown.parsed;
    const taken = new Set([...symbols.map((s) => s.name), ...more]);
    const others = symbols.filter((s) => (!NAMED_NODES[shown.type] || NAMED_NODES[shown.type][0].includes(s.kind)) && !isFixedName(s)).map((s) => s.name);
    const words = (label.match(/[\p{L}\p{N}]+/gu) || ['New']).slice(0, 4);
    const isLoud = others.length && others.every((n) => n.length > 1 && n === n.toUpperCase() && /\p{Lu}/u.test(n));
    const isSmall = others.length && others.every((n) => /^\p{Ll}/u.test(n));
    let name = isLoud ? words.join('_').toUpperCase() : words.map((w, i) => (i || !isSmall ? w[0].toUpperCase() + w.slice(1) : w[0].toLowerCase() + w.slice(1))).join('');
    if (/^\p{N}/u.test(name)) name = 'N' + name;
    let unique = name;
    for (let i = 2; taken.has(unique) || /^(?:end|graph|class|style|state|default|note)$/i.test(unique); i++) unique = name + i;
    return unique;
  }

  // How each diagram type writes a new element and a link to it. Each entry gets the name it comes
  // from, the new name, the label, whether the element is new, and the syntax of the one it comes
  // from. It gives the ways to try; each has lines for next to that element, and for the end.
  const quote = (t) => t.replace(/"/g, '#quot;');
  const CONNECT = {
    flow: (from, to, label, isNew) => (!isNew || label === to ? [[[`${from} --> ${to}`], []]]
      : [[[`${from} --> ${to}[${label}]`], []], [[`${from} --> ${to}["${quote(label)}"]`], []]]),
    stateDiagram: (from, to, label, isNew) => [[[`${from} --> ${to}`, ...(isNew && label !== to ? [`${to} : ${label}`] : [])], []]],
    classDiagram: (from, to, label, isNew) => [[[`${from} --> ${to}`, ...(isNew && label !== to ? [`class ${to}["${quote(label)}"]`] : [])], []]],
    er: (from, to, label, isNew) => [[[...(isNew && label !== to ? [`${to}["${quote(label)}"]`] : []), `${from} ||--o{ ${to} : has`], []]],
    sequence: (from, to, label, isNew) => [[[], [...(isNew ? [`participant ${to}${label === to ? '' : ` as ${label}`}`] : []), `${from}->>${to}: Message`]]],
    usecase: (from, to, label, isNew) => [[[...(isNew ? [`${to}("${quote(label)}")`] : [])], [`${from} --> ${to}`]], [[], [...(isNew ? [`${to}("${quote(label)}")`] : []), `${from} --> ${to}`]]],
    c4: (from, to, label, isNew, node) => {
      const macro = (/^(?:System|Container|Component)/.exec(node.macro || '') || /Context|Container|Component/.exec(shown.src) || ['System'])[0].replace('Context', 'System');
      return [[isNew ? [`${macro}(${to}, "${quote(label)}")`] : [], [`Rel(${from}, ${to}, "Uses")`]]];
    },
    architecture: (from, to, label, isNew, node) => {
      const group = /\sin\s+\S+\s*$/.exec(shown.src.slice(node.range.start, node.range.end));
      return ['R --> L', 'B --> T', 'L --> R', 'T --> B'].map((sides) => [isNew ? [`service ${to}(server)[${label}]${group ? group[0].trimEnd() : ''}`] : [],
        [`${from}:${sides.split(' --> ')[0]} --> ${sides.split(' --> ')[1]}:${to}`]]);
    },
    mindmap: (from, to, label, isNew) => (isNew ? [[['  ' + label], []]] : [])
  };
  const connectWays = (type) => CONNECT[FLOWS.includes(type) ? 'flow' : type];

  // The element that a text is the name or the label of.
  function elementCalled(text) {
    for (const [id, places] of links.places) {
      if (isLink(id)) continue;
      const [own] = usesOf(id);
      if (own && (own.name === text || places.some((p) => { const at = p.node && labelIn(p.node, shown.src); return at && shown.src.slice(at.start, at.end) === text; }))) return own.name;
    }
    return '';
  }

  async function connectTo(id, text) {
    const src = shown.src;
    const { parsed, type } = shown;
    const statements = statementsOf(parsed.ast);
    const declaration = declarationOf(id);
    const [own] = usesOf(id);
    const from = own ? own.name : '';
    const known = type === 'mindmap' ? '' : elementCalled(text);
    if (known === from && known) return { error: 'That is the element itself' };
    const to = known || nameFor(text);
    const group = (links.places.get(id) || []).map((p) => p.node).find((n) => n && CONTAINERS.has(n.type));
    const near = group ? group.range : statements.find((s) => declaration.start >= s.start && declaration.end <= s.end) || declaration;
    const [, beside] = lineBounds(src, near.end - 1 > near.start ? near.end - 1 : near.start);
    const end = src.trimEnd().length;
    const indent = indentAt(src, near.start);
    for (const [there, atEnd] of connectWays(type)(from, to, text, !known, declaration.node || {})) {
      const write = (lines, pad) => lines.map((l) => '\n' + pad + l).join('');
      const last = statements[statements.length - 1];
      const parts = [{ start: beside, end: beside, text: write(there, indent) }, { start: end, end, text: write(atEnd, last && last.parent.type === 'Document' ? indentAt(src, last.start) : '  ') }].filter((e) => e.text);
      const at = flowEdges().filter((e) => { const p = (links.places.get(e.ast) || [])[0]; return p && p.start < beside; }).length;
      const edits = [...parts, ...(flowEdges().length ? linkStyleEdits(statements, (n) => (n >= at ? n + 1 : n)) : [])].sort((a, b) => a.start - b.start);
      const change = await tryDrawing(withEdits(src, edits));
      if (!change || change.lost.length) continue;
      const newLinks = change.gained.filter((s) => isLink(s.id));
      const elements = change.gained.filter((s) => !isLink(s.id));
      const says = (s) => /fa:|mdi:|\$\$|[`*<&#]/.test(text) || s.text.includes(text.replace(/\s+/g, ''));
      if (newLinks.length !== (type === 'mindmap' ? 0 : 1) || elements.length !== (known ? 0 : 1) || !elements.every(says)) continue;
      // The new element's text is selected, or the new link's.
      const first = edits.find((e) => parts.includes(e));
      const shift = edits.slice(0, edits.indexOf(first)).reduce((n, e) => n + e.text.length - (e.end - e.start), 0);
      const inside = known ? first.text.lastIndexOf(to) : Math.max(first.text.indexOf(to), 0);
      const length = known || first.text.includes(to) ? to.length : 0;
      const from0 = first.start + shift + (length ? inside : first.text.length);
      return { edits, select: { start: from0, end: from0 + length }, known };
    }
    return { error: known ? `A link to “${known}” can’t be added here` : 'This can’t be added here' };
  }

  // Waits for a render that is due. False when the drawing doesn't belong to the text as it is now.
  async function isDrawnAsWritten() {
    for (let i = 0; i < 5 && hasMermaid && !isCurrentInput(shown) && !isCurrentInput(failed); i++) await renderDiagram();
    return isCurrentInput(shown);
  }

  function pick(id) {
    picked = id;
    chosenBefore = '';
    if (hasBeside()) markBefore();
    if (editing && editing.id !== id) closeForm();
    if (!id) { toolsEl.hidden = true; return; }
    const { uses, label, canConnect, canDelete, isGroup } = abilities(id);
    $('shape-connect').hidden = !canConnect;
    $('shape-delete').hidden = !canDelete;
    $('shape-delete').textContent = isGroup ? 'Ungroup' : 'Delete';
    const isFocusable = canFocus(id);
    $('shape-focus').hidden = !isFocusable;
    $('shape-focus').textContent = focus && focus.id === id ? 'Show all' : 'Focus';
    $('shape-label').hidden = !label;
    $('shape-label').textContent = label && !label.at ? 'Add label' : 'Edit label';
    $('shape-rename').hidden = !uses.length;
    $('shape-uses').hidden = uses.length < 2;
    $('shape-uses').textContent = `${uses.length} uses`;
    $('shape-refactor').hidden = !arrowOf(id);
    $('shape-fail').hidden = !failureFor(id);
    $('shape-breaks').hidden = isLink(id) || !failureFor(id);
    const decided = decisionsAt(id).length;
    $('shape-decisions').hidden = !(decided || given.decisions.size) || !decisionShape(id);
    $('shape-decisions').textContent = decided ? `${decided} decision${decided === 1 ? '' : 's'}` : 'Decisions';
    const inOthers = shapeInProject(id), n = inOthers ? joinProject().of.get(inOthers).diagrams.length : 0;
    $('shape-project').hidden = !inOthers;
    $('shape-project').textContent = n > 1 ? `In ${n} diagrams` : 'Project';
    followPick(id);
    toolsEl.hidden = !!editing || !(label || uses.length || canConnect || canDelete || isFocusable);
    placeTools();
  }

  // Above the shape, or below it where there is no room.
  function placeTools() {
    const el = editing ? formEl : toolsEl;
    if (el.hidden) return;
    const rects = drawnAs(editing ? editing.id : picked).map((r) => r.getBoundingClientRect()).filter((r) => r.width || r.height);
    if (!rects.length) return;
    const box = canvasEl.getBoundingClientRect();
    const top = Math.min(...rects.map((r) => r.top)) - box.top;
    const bottom = Math.max(...rects.map((r) => r.bottom)) - box.top;
    const middle = (Math.min(...rects.map((r) => r.left)) + Math.max(...rects.map((r) => r.right))) / 2 - box.left;
    el.style.left = '0';   // where it was last, there may be too little room beside it, so that it wraps
    const [w, h] = [el.offsetWidth, el.offsetHeight];
    const y = top - h - 10 >= 8 ? top - h - 10 : bottom + 10;
    el.style.left = clamp(middle - w / 2, 8, Math.max(8, box.width - w - 8)) + 'px';
    el.style.top = clamp(y, 8, Math.max(8, box.height - h - 8)) + 'px';
  }

  // Opens the field for a shape's label or name. Without a mode, whichever it has.
  async function editShape(mode, id) {
    if (!(await isDrawnAsWritten())) { toast('Fix the error first: shapes are edited through their text', 'error'); return; }
    id = id || picked || shapeAtCursor();
    if (!id || !diagramLinks() || !links.places.has(id)) { toast('The text at the cursor has no shape of its own', 'info'); return; }
    const { uses, label, canConnect } = abilities(id);
    mode = mode || (label ? 'label' : 'name');
    if (mode === 'connect') {
      if (!canConnect) { toast('Nothing can be connected to this shape here', 'info'); return; }
    } else if (mode === 'name' ? !uses.length : !label) {
      // A label that is the name itself, or the other way round.
      mode = mode === 'name' ? 'label' : 'name';
      if (mode === 'name' ? !uses.length : !label) { toast('This shape has no text that can be edited here', 'info'); return; }
    }
    if (state.layout === 'code') setLayout('split');
    setGlow(id);
    const at = mode === 'name' ? uses[0] : mode === 'label' ? label.at : null;
    editing = { id, mode, fromCanvas: document.activeElement === viewportEl, was: at ? shown.src.slice(at.start, at.end) : '' };
    toolsEl.hidden = true;
    $('shape-field-name').textContent = mode === 'connect' ? 'Connect to' : mode === 'label' ? 'Label' : uses.length > 1 ? `Rename in ${uses.length} places` : 'Rename';
    fieldEl.placeholder = mode !== 'connect' ? '' : shown.type === 'mindmap' ? 'A new topic' : 'A new element, or the name of one';
    $('shape-error').textContent = '';
    fieldEl.value = editing.was;
    formEl.hidden = false;
    placeTools();
    fieldEl.focus({ preventScroll: true });
    fieldEl.select();
  }

  function closeForm() {
    editing = null;
    formEl.hidden = true;
    if (picked) toolsEl.hidden = false;
  }

  async function commitForm() {
    if (!editing || editing.busy) return;
    const job = editing;
    const text = fieldEl.value.trim();
    if (!text || text === job.was) { closeForm(); placeTools(); if (job.fromCanvas) viewportEl.focus({ preventScroll: true }); return; }
    job.busy = true;
    const uses = usesOf(job.id);
    const src = shown.src;
    const { edits, error, select, known } = isCurrentInput(shown)
      ? await { name: renameWays, label: labelWays, connect: connectTo }[job.mode](job.id, text)
      : { error: 'The text has changed. Try again.' };
    job.busy = false;
    if (job.cancelled) return;
    const open = editing === job;   // or another shape has been clicked meanwhile
    if (error || code.value !== src) {
      const message = error || 'The text has changed. Try again.';
      if (!open) { toast(message, 'error'); return; }
      $('shape-error').textContent = message;
      placeTools();
      return;
    }
    if (open) closeForm();
    unlinkRows();
    pickNext = job.mode === 'connect' || job.fromCanvas;
    applyEdits(src, edits, select);
    if (job.fromCanvas) viewportEl.focus({ preventScroll: true });
    if (job.mode === 'connect' && known) toast(`Linked to “${known}”`);
    if (job.mode !== 'name') return;
    toast(`Renamed in ${edits.length} place${edits.length === 1 ? '' : 's'}`);
    const left = lineWith(uses[0].name);
    if (left) toast(`“${uses[0].name}” is still in other text, such as on line ${left}`, 'info');
  }

  // The first line, other than a comment, that has a word. Short ones are too common to mention.
  function lineWith(word) {
    if (word.length < 3) return 0;
    const plain = word.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
    const whole = new RegExp(`(?<![\\p{L}\\p{N}_])${plain}(?![\\p{L}\\p{N}_])`, 'u');
    return code.value.split('\n').findIndex((line) => !/^\s*%%/.test(line) && whole.test(line)) + 1;
  }

  // All of it in one step, so that one undo takes it back.
  function applyEdits(src, edits, select) {
    const [first, last] = [edits[0], edits[edits.length - 1]];
    const text = withEdits(src.slice(first.start, last.end), edits.map((e) => ({ start: e.start - first.start, end: e.end - first.start, text: e.text })));
    const { start, end } = select || { start: first.start, end: first.start + first.text.length };
    inEditor(() => edit(first.start, last.end, text, start, end));
  }

  // The browser keeps undo steps only for a text box that is on screen. Nothing is painted in between.
  function inEditor(act) {
    const hidden = state.layout === 'preview';
    if (hidden) workspaceEl.dataset.layout = 'split';
    act();
    if (hidden) { code.blur(); workspaceEl.dataset.layout = 'preview'; }
  }

  // Goes through the places that mention a shape, and marks all their lines.
  async function nextUse() {
    if (!(await isDrawnAsWritten())) { toast('Fix the error first: uses are found in the diagram', 'error'); return; }
    const id = picked || shapeAtCursor();
    const uses = id ? usesOf(id) : [];
    if (!uses.length) { toast('The text at the cursor names nothing in the diagram', 'info'); return; }
    const at = uses.findIndex((u) => u.start === code.selectionStart && u.end === code.selectionEnd);
    const use = uses[(at + 1) % uses.length];
    unlinkRows();
    const lineAt = (pos) => code.value.slice(0, pos).split('\n').length - 1;
    const rows = [...new Set([lineAt(use.start), ...uses.map((u) => lineAt(u.start))])].map((n) => edLines.children[n]);
    for (const row of rows) row.classList.add('is-linked');
    if (state.layout !== 'preview') code.focus({ preventScroll: true });
    code.setSelectionRange(use.start, use.end);
    linked = { start: use.start, end: use.end, rows };
    setGlow(id);
    pick(id);
    $('shape-uses').textContent = `${uses.indexOf(use) + 1} of ${uses.length} uses`;
    updateCursor();
    revealLinked();
  }

  $('shape-label').addEventListener('click', () => editShape('label'));
  $('shape-rename').addEventListener('click', () => editShape('name'));
  $('shape-uses').addEventListener('click', nextUse);
  $('shape-connect').addEventListener('click', () => editShape('connect'));
  $('shape-delete').addEventListener('click', () => deleteShape());
  $('shape-refactor').addEventListener('click', () => refactorArrow());
  $('shape-fail').addEventListener('click', () => whatIfItFails());
  $('shape-breaks').addEventListener('click', () => whatBreaksIt());
  formEl.addEventListener('submit', (e) => { e.preventDefault(); commitForm(); });
  formEl.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key !== 'Escape') return;
    e.preventDefault();
    const { fromCanvas } = editing || {};
    if (editing) editing.cancelled = true;
    closeForm();
    placeTools();
    if (fromCanvas) viewportEl.focus({ preventScroll: true });
  });
  fieldEl.addEventListener('input', () => { $('shape-error').textContent = ''; });
  // Going elsewhere keeps what was typed, if it can be used. When only the window loses focus, the
  // field stays the active one.
  fieldEl.addEventListener('blur', () => { if (document.activeElement !== fieldEl) commitForm(); });

  /* ============================================================
     EXPLORING — the outline, and focus on what depends on what
     ============================================================ */
  const outlineEl = $('outline');
  const outlineList = $('outline-list');
  const outlineSearch = $('outline-search');
  const focusBar = $('focusbar');
  const BOXES = new Set(['Subgraph', 'Flow', 'Composite', 'Namespace', 'Boundary', 'Group', 'Box']);
  // In these, a cycle is worth a look. In the others, going back is nothing special.
  const ACYCLIC = [...FLOWS, 'classDiagram', 'c4', 'architecture', 'requirement'];
  let graph = null;      // of the diagram on the canvas; made when first needed
  let focus = null;      // { id, dir: 'both', 'up' or 'down', direct, wasFitted }
  let faded = [];        // animations that hold still, like the glow
  let outlineView = 'all';

  function wayOf(id, edge) {
    const way = wayWith, said = wayOfEdge(edge);
    if (said !== null) return said;
    const { node } = links.places.get(id).find((p) => p.node) || {};
    if (!node) return 'on';
    if (node.macro) return /^BiRel/.test(node.macro) ? 'both' : /^Rel_Back/.test(node.macro) ? 'back' : 'on';   // C4
    if (node.lhs && node.rhs) return way(node.rhs.into, node.lhs.into);   // architecture
    if (node.arrow) return /^bidirectional/.test(node.arrow) ? 'both' : 'on';   // sequence
    if (!node.arrowRange) return 'on';
    const arrow = shown.src.slice(node.arrowRange.start, node.arrowRange.end).split(':')[0].trim();
    // A diamond is at the whole, which leads to its part.
    const isWhole = shown.type === 'classDiagram' ? /^[*o]|[*o]$/g : /(?!)/g;
    const wholes = [...arrow.matchAll(isWhole)].map((m) => m.index);
    return way(/(?:>|\(\))$/.test(arrow) || wholes.includes(0), /^(?:<|\(\))/.test(arrow) || wholes.some((i) => i > 0));
  }

  // The elements of a diagram, what contains them, and the links between them.
  function diagramGraph() {
    if (!diagramLinks()) return null;
    if (graph && graph.shown === shown) return graph;
    const { src, parsed, type } = shown;
    const named = new Set((parsed.symbols || []).map((s) => s.name));
    const lastPart = (id) => id.slice(id.lastIndexOf('/') + 1).replace(/^\w+:/, '');
    const nodes = new Map();
    const byName = new Map();
    const edges = new Map(((parsed.model && parsed.model.edges) || []).map((e) => [e.ast, e]));
    for (const [id, places] of links.places) {
      if (isLink(id) || !places.length || places.every((p) => p.node && ['Member', 'Attribute'].includes(p.node.type))) continue;
      const path = id.slice(id.indexOf(':') + 1);
      const name = lastPart(id);
      const box = places.find((p) => p.node && BOXES.has(p.node.type));
      const ordered = [declarationOf(id), ...places].filter((p) => p && p.node);
      let label = '';
      for (const p of ordered) {
        const at = labelIn(p.node, src);
        const text = at && src.slice(at.start, at.end);
        if (text && text !== name) { label = text; break; }
      }
      const node = { id, name, label: label || name, start: places[0].start, places, box: box && box.node, isNamed: named.has(path) || named.has(name), isHidden: /^\[\*\]/.test(name), parent: null, children: [], out: [], in: [] };
      nodes.set(id, node);
      for (const key of [path, name]) if (!byName.has(key)) byName.set(key, node);
    }
    for (const id of links.places.keys()) {
      const m = isLink(id) && /^\w+:(.+?)-?>(.+?)(?:#\d+)?$/.exec(id);
      const [from, to] = m ? [byName.get(m[1]), byName.get(m[2])] : [];
      const way = from && to && wayOf(id, edges.get(id));
      if (!way) continue;
      for (const [a, b] of way === 'on' || from === to ? [[from, to]] : way === 'back' ? [[to, from]] : [[from, to], [to, from]]) {
        a.out.push({ id, to: b, way });
        b.in.push({ id, to: a, way });
      }
    }
    const boxes = [...nodes.values()].filter((n) => n.box);
    for (const n of nodes.values()) {
      let size = Infinity;
      for (const b of boxes) {
        const { start, end } = b.box.range;
        if (b === n || end - start >= size || !n.places.some((p) => p.node && p.start > start && p.end <= end)) continue;
        n.parent = b;
        size = end - start;
      }
      const group = type === 'architecture' && /\sin\s+(\S+)\s*$/.exec(src.slice(n.places[0].start, n.places[0].end));
      if (group && byName.has(group[1])) n.parent = byName.get(group[1]);
    }
    const all = [...nodes.values()].sort((a, b) => a.start - b.start);
    for (const n of all) if (n.parent) n.parent.children.push(n);
    // Titles, notes and the like are listed only where nothing has a name.
    const listed = all.filter((n) => !n.isHidden && (n.isNamed || n.box || !all.some((m) => m.isNamed)));
    const hasLinks = all.some((n) => n.out.length);
    return (graph = {
      shown, nodes, listed,
      loose: hasLinks ? listed.filter((n) => n.isNamed && !n.box && !isLinked(n)) : [],
      cyclic: ACYCLIC.includes(type) ? cyclesOf(all) : []
    });
  }

  /* ---------- What leads where ---------- */

  // What an element leads to and what leads to it: { nodes, links }, as ids.
  function reach(id, dir, direct) {
    const start = allIn(graph.nodes.get(id));
    const found = { nodes: new Set([...start].map((n) => n.id)), links: new Set() };
    for (const way of dir === 'both' ? ['in', 'out'] : [dir === 'up' ? 'in' : 'out']) {
      const done = new Set();
      for (const n of direct ? start : routesFrom(start, { way }).keys()) {
        for (const { on } of leaving(n, way, done)) {
          found.links.add(on.id);
          for (const m of allIn(on.to)) found.nodes.add(m.id);
        }
      }
    }
    return found;
  }
  const canFocus = (id) => { const g = diagramGraph(); const n = g && g.nodes.get(id); return !!n && [...allIn(n)].some(isLinked); };

  function setFocus(next) {
    const started = next && !focus;
    const fit = !next && focus && focus.wasFitted;
    focus = next && { ...next, wasFitted: started ? view.auto : focus.wasFitted };
    const kept = applyFocus();
    if (fit) fitView({ cap: view.cap });
    else if (kept) {
      // When the whole path is too long to read, its nearest part is shown.
      const near = reach(focus.id, focus.dir, true).nodes;
      const choices = [kept, kept.filter((el) => near.has(el.dataset.ast)), drawnAs(focus.id)];
      showArea(choices.find((parts) => zoomFor(parts) >= .4) || choices[2], false);
    }
    if (picked) pick(picked);
  }

  // Fades all but what the focus is about. Returns the elements of the drawing that stay.
  function applyFocus() {
    for (const f of faded) f.cancel();
    faded = [];
    const g = focus && diagramGraph();
    if (!g || !canFocus(focus.id)) { focus = null; focusBar.hidden = true; return null; }
    const { nodes, links: lines } = reach(focus.id, focus.dir, focus.direct);
    const keep = new Set([...nodes, ...lines]);
    for (const id of nodes) for (let n = g.nodes.get(id).parent; n; n = n.parent) keep.add(n.id);   // the frames around them
    const kept = [];
    const isFaded = new Set();
    for (const el of outEl.querySelectorAll('[data-ast], [data-id]')) {
      const id = el.dataset.ast || links.twins.get(el.dataset.id);
      if (!id) continue;
      if (keep.has(id)) { if (nodes.has(id)) kept.push(el); continue; }
      let up = el.parentElement;
      let hasOwner = false;
      while (up && up !== outEl && !isFaded.has(up)) { hasOwner = hasOwner || !!up.dataset.ast; up = up.parentElement; }
      if (up !== outEl) continue;   // in something that is faded already
      if (hasOwner && !g.nodes.has(id) && !isLink(id)) continue;   // a part, such as a member of a class
      if ([...el.querySelectorAll('[data-ast]')].some((e) => keep.has(e.dataset.ast))) continue;
      isFaded.add(el);
      faded.push(el.animate({ opacity: [.13, .13] }, { duration: 0, fill: 'both' }));
    }
    const count = (set) => g.listed.filter((n) => !n.box && set.has(n.id)).length;
    $('focus-name').textContent = g.nodes.get(focus.id).label;
    $('focus-count').textContent = `${count(nodes)} of ${g.listed.filter((n) => !n.box).length}`;
    $('focus-direct').setAttribute('aria-pressed', String(!!focus.direct));
    focusBar.hidden = false;
    syncSegs();
    return kept;
  }

  async function toggleFocus(given) {
    if (!(await isDrawnAsWritten())) { toast('Fix the error first: the links are read from the diagram', 'error'); return; }
    const id = given || picked || shapeAtCursor();
    if (focus && (!id || focus.id === id)) { setFocus(null); return; }
    if (!id || !canFocus(id)) { toast(id ? 'Nothing is linked to this shape' : 'The text at the cursor has no shape of its own', 'info'); return; }
    if (state.layout === 'code') setLayout('split');
    setGlow(id);
    setFocus({ dir: 'both', direct: false, ...focus, id });
  }

  // The zoom at which parts of the drawing fill the canvas.
  function zoomFor(parts) {
    const rects = parts.map((el) => el.getBoundingClientRect()).filter((r) => r.width || r.height);
    const w = Math.max(...rects.map((r) => r.right)) - Math.min(...rects.map((r) => r.left));
    const h = Math.max(...rects.map((r) => r.bottom)) - Math.min(...rects.map((r) => r.top));
    return rects.length ? view.z * Math.min((viewportEl.clientWidth - 80) / w, (viewportEl.clientHeight - 110) / h) : 0;
  }

  // Moves and zooms the canvas so that parts of the drawing can be seen, and read when `isToRead`.
  // With `keepsZoom` it only moves, unless they don't fit.
  function showArea(parts, isToRead, keepsZoom) {
    const rects = parts.map((el) => el.getBoundingClientRect()).filter((r) => r.width || r.height);
    const box = viewportEl.getBoundingClientRect();
    if (!rects.length || !box.width) return;
    const [left, top] = [Math.min(...rects.map((r) => r.left)), Math.min(...rects.map((r) => r.top))];
    const [right, bottom] = [Math.max(...rects.map((r) => r.right)), Math.max(...rects.map((r) => r.bottom))];
    const isInView = left >= box.left && right <= box.right && top >= box.top && bottom <= box.bottom;
    const readable = .75;
    if (isInView && (keepsZoom || view.z >= readable)) return;
    const wanted = Math.min(zoomFor(parts), !keepsZoom && (isToRead || view.z < readable) ? 1 : view.z);
    const z = clamp(isInView ? Math.max(wanted, view.z) : wanted, ZOOM_MIN, ZOOM_MAX);
    const scale = z / view.z;
    // The middle of the area, from the corner of the diagram, at the new zoom.
    const x = ((left + right) / 2 - box.left - view.x) * scale;
    const y = ((top + bottom) / 2 - box.top - view.y) * scale;
    view.auto = false;
    setView(box.width / 2 - x, box.height / 2 - y, z, true);
  }

  /* ---------- From shape to shape with the arrow keys ---------- */
  const ARROWS = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, -1], ArrowDown: [1, 1] };   // across or down, and which way
  const BACK = { ArrowLeft: 'ArrowRight', ArrowRight: 'ArrowLeft', ArrowUp: 'ArrowDown', ArrowDown: 'ArrowUp' };
  let cameFrom = null;   // { at, key, id }: from the shape `at`, this key goes back to `id`

  // Where a shape is, across and down: [start, end] each.
  function extentOf(id) {
    const rects = drawnAs(id).map((el) => el.getBoundingClientRect()).filter((r) => r.width || r.height);
    if (!rects.length) return null;
    return [[Math.min(...rects.map((r) => r.left)), Math.max(...rects.map((r) => r.right))], [Math.min(...rects.map((r) => r.top)), Math.max(...rects.map((r) => r.bottom))]];
  }

  const gap = (a, b) => Math.max(0, b[0] - a[1], a[0] - b[1]);

  // Which way a diagram flows: 0 for across, 1 for down. Nearly all links have a gap between their
  // ends that way, and only some of them the other way.
  function flowOf(g) {
    if (g.flow === undefined) {
      const gaps = [0, 0];
      for (const n of g.nodes.values()) {
        const from = n.out.length && extentOf(n.id);
        for (const { to } of from ? n.out : []) {
          const there = to !== n && extentOf(to.id);
          if (there) [0, 1].forEach((axis) => { if (gap(from[axis], there[axis]) > 0) gaps[axis]++; });
        }
      }
      g.flow = gaps[0] >= gaps[1] ? 0 : 1;
    }
    return g.flow;
  }

  // The next shape in a direction: one that is linked, if the links go that way, or else the nearest.
  function shapeTowards(id, key) {
    const g = diagramGraph();
    const own = g && (g.nodes.get(id) || { in: [], out: [] });   // a link has no links of its own
    const here = own && extentOf(id);
    if (!here) return '';
    const inView = focus ? reach(focus.id, focus.dir, focus.direct).nodes : null;   // not to what is faded
    if (cameFrom && cameFrom.at === id && cameFrom.key === key && g.nodes.has(cameFrom.id) && (!inView || inView.has(cameFrom.id))) return cameFrom.id;
    const linkedTo = new Set([...own.in, ...own.out].map((l) => l.to.id));
    const [axis, sign] = ARROWS[key];
    const between = (a, b) => (b[0] + b[1] - a[0] - a[1]) / 2;   // from middle to middle
    let best = '';
    let least = Infinity;
    for (const n of g.listed) {
      if (n === own || n.box || (inView && !inView.has(n.id))) continue;
      const there = extentOf(n.id);
      const ahead = there ? between(here[axis], there[axis]) * sign : 0;
      if (ahead < 1) continue;
      // The gaps between the edges count most, so that a large shape is as near as it looks.
      const aside = gap(here[1 - axis], there[1 - axis]);
      const off = Math.abs(between(here[1 - axis], there[1 - axis]));
      const cost = gap(here[axis], there[axis]) + 2 * aside + .3 * off + .1 * ahead
        - (linkedTo.has(n.id) && (axis === flowOf(g) || !aside) && gap(here[axis], there[axis]) ? 1e6 : 0)
        + (aside && off > 2.5 * ahead ? 1e6 : 0);   // what is far to the side comes last, but can be reached
      if (cost < least) { best = n.id; least = cost; }
    }
    return best;
  }

  // Some shapes have a nearer one on every side. In order, each has its turn.
  function shapeInOrder(id, by) {
    const inView = focus ? reach(focus.id, focus.dir, focus.direct).nodes : null;
    const list = diagramGraph().listed.filter((n) => !inView || inView.has(n.id));
    const at = list.findIndex((n) => n.id === id);
    return at === -1 ? (list[0] || { id: '' }).id : list[(at + by + list.length) % list.length].id;
  }
  const TURNS = { PageDown: 1, PageUp: -1 };

  function walk(key) {
    if (!diagramGraph()) return;
    const from = picked;
    const to = TURNS[key] ? shapeInOrder(from, TURNS[key]) : shapeTowards(from, key);
    if (!to) return;
    showSource(to, false);
    cameFrom = TURNS[key] ? null : { at: to, key: BACK[key], id: from };
    showArea(drawnAs(to), false, true);
    announce(to);
  }

  // For screen readers, which can't follow the glow.
  function announce(id) {
    const n = diagramGraph() && graph.nodes.get(id);
    const count = (list, word) => `${list.length} link${list.length === 1 ? '' : 's'} ${word}`;
    $('canvas-says').textContent = n ? [n.label, n.parent && `in ${n.parent.label}`, (n.in.length || n.out.length) && `${count(n.in, 'in')}, ${count(n.out, 'out')}`].filter(Boolean).join(', ') : '';
  }

  // Picks a shape to start from: the one that glows, or else the first.
  function startWalk() {
    const g = diagramGraph();
    if (!g || !g.listed.length) return;
    const id = g.nodes.has(glowing) ? glowing : (g.listed.find((n) => !n.box) || g.listed[0]).id;
    showSource(id, false);
    showArea(drawnAs(id), false, true);
    announce(id);
  }

  // Undo belongs to the text, which has to have the focus for it.
  function undoFromCanvas(command) {
    if (picked) pickNext = picked;
    inEditor(() => { code.focus({ preventScroll: true }); document.execCommand(command); });
    viewportEl.focus({ preventScroll: true });
  }

  viewportEl.addEventListener('keydown', (e) => {
    const mod = isMac ? e.metaKey : e.ctrlKey;
    const key = e.key.toLowerCase();
    if (mod && !e.altKey && (key === 'z' || key === 'y')) undoFromCanvas(key === 'y' || e.shiftKey ? 'redo' : 'undo');
    else if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    else if (picked && (ARROWS[e.key] || TURNS[e.key])) walk(e.key);
    else if (e.key === 'Enter') { if (picked) showSource(picked, true); else startWalk(); }
    else if (picked && e.key === 'Delete') deleteShape();
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();   // without a shape, the same keys move the canvas
  }, true);

  /* ---------- The outline ---------- */
  function toggleOutline() {
    state.outline = !state.outline;
    if (state.outline && isReviewing) toggleReview();   // they have the same place
    if (state.outline && isComparing) toggleCompare();
    if (state.outline) { closeFailure(); closeDecisions(); closeProject(); }
    if (state.outline && state.layout === 'code') setLayout('split');
    syncOutline();
    persist();
    if (state.outline) outlineSearch.focus({ preventScroll: true });
  }

  function syncOutline() {
    outlineEl.hidden = !state.outline;
    $('btn-outline').setAttribute('aria-pressed', String(state.outline));
    if (state.outline) fillOutline();
  }

  function fillOutline() {
    const g = diagramGraph();
    const views = [['all', 'All', g ? g.listed : []], ['loose', 'Not linked', g ? g.loose : []], ['cyclic', 'In a cycle', g ? g.cyclic : []]]
      .filter(([value, , list]) => value === 'all' || list.length);
    if (!views.some(([value]) => value === outlineView)) outlineView = 'all';
    $('outline-views').hidden = views.length < 2;
    $('outline-views').innerHTML = views.map(([value, label, list]) =>
      `<button type="button" role="radio" aria-checked="${value === outlineView}" data-view="${value}">${label}<span>${list.length}</span></button>`).join('');
    const words = outlineSearch.value.trim().toLowerCase();
    const list = views.find(([value]) => value === outlineView)[2].filter((n) => !words || n.label.toLowerCase().includes(words) || n.name.toLowerCase().includes(words));
    // As nested as the diagram; a selection of it is flat, and says where each element is.
    const isTree = outlineView === 'all' && !words;
    const rows = [];
    const add = (n, depth) => {
      rows.push({ n, depth });
      if (isTree) for (const c of n.children) if (list.includes(c)) add(c, depth + 1);
    };
    const all = new Set(list);
    for (const n of list) if (!isTree || !n.parent || !all.has(n.parent)) add(n, 0);
    const links = (n) => (n.in.length || n.out.length ? `<span class="ol-links" data-tip="${n.in.length} lead${n.in.length === 1 ? 's' : ''} here, ${n.out.length} on from here">${n.in.length} › ${n.out.length}</span>` : '');
    outlineList.innerHTML = rows.map(({ n, depth }) => {
      const more = isTree ? (n.label !== n.name ? n.name : '') : [n.label !== n.name ? n.name : '', n.parent ? `in ${n.parent.label}` : ''].filter(Boolean).join(' · ');
      return `<li><button type="button" class="ol-row${n.box ? ' is-box' : ''}" data-shape="${esc(n.id)}" style="--depth:${depth}">`
        + `<span class="ol-text"><b>${esc(n.label)}</b>${more ? `<small>${esc(more)}</small>` : ''}</span>${links(n)}</button></li>`;
    }).join('');
    const none = $('outline-none');
    none.hidden = rows.length > 0;
    none.textContent = words ? 'Nothing matches' : 'This diagram has nothing to list';
    markOutline();
  }

  // The row of the shape that glows.
  function markOutline() {
    if (!state.outline) return;
    const old = outlineList.querySelector('[aria-current]');
    if (old) old.removeAttribute('aria-current');
    const row = glowing && outlineList.querySelector(`[data-shape="${CSS.escape(glowing)}"]`);
    if (!row) return;
    row.setAttribute('aria-current', 'true');
    if (!outlineList.contains(document.activeElement)) row.scrollIntoView({ block: 'nearest' });
  }

  outlineList.addEventListener('click', (e) => {
    const row = e.target instanceof Element ? e.target.closest('[data-shape]') : null;
    if (!row || !diagramLinks() || !links.places.has(row.dataset.shape)) return;
    // On a narrow screen it covers the diagram.
    if (stacked.matches) toggleOutline();
    showSource(row.dataset.shape, false);
    showArea(drawnAs(row.dataset.shape), true);
  });
  outlineEl.addEventListener('keydown', (e) => {
    const rows = [...outlineList.querySelectorAll('.ol-row')];
    const at = rows.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = at + (e.key === 'ArrowDown' ? 1 : -1);
      if (next < 0) outlineSearch.focus(); else if (rows[next]) rows[next].focus();
    } else if (e.key === 'Enter' && document.activeElement === outlineSearch) {
      e.preventDefault();
      if (rows[0]) rows[0].click();
    } else if (e.key === 'Escape' && document.activeElement === outlineSearch && outlineSearch.value) {
      e.stopPropagation();
      outlineSearch.value = '';
      fillOutline();
    }
  });
  outlineSearch.addEventListener('input', fillOutline);
  $('outline-views').addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-view]') : null;
    if (!b) return;
    outlineView = b.dataset.view;
    outlineSearch.value = '';
    fillOutline();
  });
  $('btn-outline').addEventListener('click', toggleOutline);
  $('shape-focus').addEventListener('click', () => toggleFocus());
  $('focus-end').addEventListener('click', () => setFocus(null));
  $('focus-direct').addEventListener('click', () => setFocus({ ...focus, direct: !focus.direct }));

  /* ============================================================
     RULESETS — standards that hold for many diagrams
     ============================================================ */
  // A ruleset is a file of its own, which is opened once and kept in this browser. What it can have, and how it is checked,
  // is in checks.js.

  /* ---------- The ruleset in use ---------- */
  const RULESET_KEY = 'mermaid_studio_ruleset';
  const MAX_RULESET_BYTES = 200 * 1024;
  const isRulesetFile = (name) => /\.(?:ya?ml|json)$/i.test(name);
  let ruled = null;        // what it finds in the diagram that is shown: { of, results, … } as from `checkRuleset`
  let openStandard = '';   // the rule that is open in the review, by its id
  function loadRuleset() {
    let kept = null;
    try { kept = JSON.parse(localStorage.getItem(RULESET_KEY)); } catch (_) { /* none, or no storage */ }
    given.ruleset = kept && typeof kept.text === 'string' ? readRuleset(kept.text, String(kept.file || 'ruleset.yml')) : null;
  }
  // Another tab may take another one.
  window.addEventListener('storage', (e) => { if (e.key === RULESET_KEY) { loadRuleset(); applyRuleset(); } });
  function applyRuleset() {
    ruled = null;
    judgedDecisions = null;   // their assumptions can speak of its kinds
    showRuleset();
    showDecisions();
    fillReview();
    fillCompare();
    fillDecisions();
  }
  async function takeRuleset(file) {
    if (file.size > MAX_RULESET_BYTES) { toast(`${file.name} is too large for a ruleset (200 KB max)`, 'error'); return; }
    let text;
    try { text = await file.text(); } catch (_) { toast(`Couldn’t read ${file.name}`, 'error'); return; }
    const next = readRuleset(text, file.name);
    if (next.problem) { toast(`${file.name} can’t be used as a ruleset: ${next.problem}.${given.ruleset ? ` ${given.ruleset.name} stays in use.` : ''}`, 'error'); return; }
    given.ruleset = next;
    openStandard = '';
    let isKept = true;
    try { localStorage.setItem(RULESET_KEY, JSON.stringify({ file: file.name, text })); } catch (_) { isKept = false; }
    applyRuleset();
    if (!isReviewing) toggleReview();
    toast(`${next.name}: ${next.rules.length} rule${next.rules.length === 1 ? '' : 's'}${isKept ? '' : ', but only until this tab is closed: the browser’s storage takes nothing now'}`, isKept ? undefined : 'info');
  }
  async function openRuleset() {
    let file;
    try {
      if (window.showOpenFilePicker) {
        const [handle] = await window.showOpenFilePicker({ types: [{ description: 'Ruleset', accept: { 'application/yaml': ['.yml', '.yaml'], 'application/json': ['.json'] } }] });
        file = await handle.getFile();
      } else file = await new Promise((resolve) => { const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.yml,.yaml,.json' }); input.onchange = () => resolve(input.files[0]); input.click(); });
    } catch (_) { return; }
    if (file) await takeRuleset(file);
  }
  function dropRuleset() {
    given.ruleset = null;
    openStandard = '';
    try { localStorage.removeItem(RULESET_KEY); } catch (_) { /* it wasn't kept there */ }
    applyRuleset();
  }
  const EXAMPLE_RULESET = `# A ruleset for MermaiDaC. Open it in the review (Alt+V), and each flowchart is checked against it.
architecture:
  name: Example standards
  version: 1

  # What counts as what. An element is of a kind when it has it as a class, as in Partner:::external, as its
  # type, as in Partner@{ type: external }, or when its name is listed here.
  # Stores, queues, consumers and publishers are known from the drawing.
  kinds:
    external: [Customer, Partner]
    gateway: [Gateway, API Gateway]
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

  const brokenOf = (all, severity) => all.results.filter((r) => r.state === 'broken' && r.rule.severity === severity).length;
  // The status bar has the short of it, and leads to the review.
  function showRuleset() {
    const el = $('st-ruleset');
    const canCheck = given.ruleset && !given.ruleset.problem && shown && !errorLine && !failed;
    if (canCheck && isFlowchart(shown.type) && (!ruled || ruled.of !== shown)) ruled = { of: shown, ...standardsIn(versionShown()) };
    if (!canCheck || !isFlowchart(shown.type)) ruled = null;
    el.hidden = !canCheck;
    if (el.hidden) return;
    const count = (n, word) => n && `${n} ${word}${n === 1 ? '' : 's'}`;
    const isPartial = !!(shown.swallowed.length || shown.leftOut.length);
    const [errors, warnings, unread] = ruled ? [brokenOf(ruled, 'error'), brokenOf(ruled, 'warning'), ruled.results.filter((r) => r.state === 'unread').length] : [0, 0, 0];
    const said = !ruled ? 'only for flowcharts' : [count(errors, 'error'), count(warnings, 'warning'), unread && `${unread} not checked`].filter(Boolean).join(', ') || (isPartial ? 'not certain' : ruled.results.some((r) => r.state === 'kept' || r.state === 'approved') ? 'kept' : 'nothing to check');
    el.textContent = `${given.ruleset.name.length > 28 ? `${given.ruleset.name.slice(0, 27)}…` : given.ruleset.name}: ${said}`;
    el.classList.toggle('is-error', errors > 0);
    el.classList.toggle('is-broken', !errors && !!(warnings || unread || (ruled && isPartial)));
    el.dataset.tip = `${given.ruleset.name}${given.ruleset.version ? `, version ${given.ruleset.version}` : ''}. Open the review to see each rule.`;
  }

  // The part of the review for it: a row for each rule, before what stands out. Without a ruleset, how to get
  // one, after it.
  const STANDARD_ORDER = ['broken', 'unread', 'approved', 'kept', 'idle'];
  function rulesetPart() {
    const act = (name, words) => `<button type="button" class="rv-pattern" data-act="${name}">${words}</button>`;
    const offer = `<li class="rs-offer">You can check it against the standards of your company as well: ${act('ruleset', 'open a ruleset')} or ${act('example', 'get an example')}.</li>`;
    if (!given.ruleset) return ['', offer];
    const head = `<li class="rv-part">${esc(given.ruleset.name)}${given.ruleset.version ? `, version ${esc(given.ruleset.version)}` : ''}</li>`;
    const foot = `<li class="rs-offer">This ruleset is from ${esc(given.ruleset.file)}. ${act('ruleset', 'Change…')} ${act('no-ruleset', 'Remove')}</li>`;
    if (given.ruleset.problem) return [`${head}<li class="rv-note">It can’t be used: ${esc(given.ruleset.problem)}.</li>${foot}`, ''];
    if (!ruled) return [`${head}<li class="rv-note">${shown && !errorLine && !failed ? 'It is only checked in flowcharts so far.' : 'It is checked once the diagram can be drawn.'}</li>${foot}`, ''];
    const rank = (r) => STANDARD_ORDER.indexOf(r.state) * 2 + (r.rule.severity === 'error' ? 0 : 1);
    const isPartial = !!(shown.swallowed.length || shown.leftOut.length);
    const some = (names) => inWords(names, 5);
    const row = (r, i) => {
      const { rule, state: is, covered, cases, why } = r;
      const open = openCases(r);
      const isOpen = openStandard === rule.id;
      const [chip, tone] = is === 'broken' ? (rule.severity === 'error' ? ['Error', 'broken'] : ['Warning', 'likely']) : { unread: [cases.length || r.isDoubted ? 'Not certain' : 'Not checked', 'likely'], approved: isPartial ? ['Not certain', 'likely'] : ['Approved', 'waiting'], kept: isPartial ? ['Not certain', 'likely'] : ['Kept', 'added'], idle: ['No case', 'changed'] }[is];
      const short = is === 'broken' ? `${r.isAll === false ? 'At least ' : ''}${open.length} case${open.length === 1 ? '' : 's'}${cases.length > open.length ? `, and ${cases.length - open.length} approved` : ''}` : is === 'approved' ? `${cases.length} approved` : is === 'kept' ? `Looked at ${some(covered)}` : is === 'idle' ? `Nothing to check: ${why}` : why;
      const one = (c, k) => `<div class="rs-case"><p>${esc(c.text)}</p>`
        + (c.approval ? `<p><b>Approved</b> by ${esc(c.approval.owner)} until ${c.approval.until}: ${esc(c.approval.because)} (line ${c.approval.line}).</p>` : c.over ? `<p><b>Its approval ran out</b> on ${c.over.until}. It was by ${esc(c.over.owner)}: ${esc(c.over.because)} (line ${c.over.line}).</p>` : '')
        + `<div class="cp-acts">${c.lines.slice(0, 4).map((line) => `<button type="button" class="btn btn-soft" data-act="rule-line" data-line="${line}">Line ${line}</button>`).join('')}`
        + (c.approval || c.over ? `<button type="button" class="btn btn-soft" data-act="disapprove" data-case="${k}">Take the approval out</button>` : '') + '</div>'
        + (c.approval || c.over ? '' : `<details><summary>Approve this one…</summary><form data-act="approve" data-case="${k}"><label>Approved by<input name="owner" type="text" maxlength="80" autocomplete="off" pattern=".*[\\p{L}\\p{N}].*" title="A name" required></label><label>Until<input name="until" type="date" min="${isoToday()}" max="9999-12-31" required></label><label>Because<input name="because" type="text" maxlength="200" autocomplete="off" pattern=".*[\\p{L}\\p{N}].*" title="A reason" required></label><button type="submit" class="btn btn-soft">Approve</button></form></details>`) + '</div>';
      return `<li class="rv-item" data-row="rule ${esc(rule.id)}"><button type="button" class="rv-row" data-act="standard" aria-expanded="${isOpen}" aria-controls="standard-${i}">`
        + `<span class="rv-basis cp-chip" data-tone="${tone}">${chip}</span><span class="rv-text"><b>${esc([rule.id, rule.description].filter(Boolean).join(': '))}</b><small>${esc(short.length > 160 ? `${short.slice(0, 159)}…` : short)}</small></span></button>`
        + `<div class="rv-more" id="standard-${i}"${isOpen ? '' : ' hidden'}>${!isOpen ? '' : `${cases.slice(0, 30).map(one).join('')}${cases.length > 30 ? `<p>There are ${cases.length - 30} more.</p>` : ''}`
        + `${is === 'unread' ? `<p>${esc(why[0].toUpperCase() + why.slice(1))}.</p>` : is === 'broken' && r.isAll === false ? '<p>There are more ways round than can be looked at, so these aren’t all.</p>' : ''}${rule.check ? `<p><b>Its check:</b> ${esc(rule.check)}</p>` : ''}${covered.length ? `<p><b>Looked at ${covered.length}:</b> ${esc(inWords(covered, 20))}.</p>` : ''}`}</div></li>`;
    };
    const { untyped, notes } = ruled;
    const said = [
      isPartial && 'A line is missing from the diagram, so more could break it.',
      untyped.length && `${inWords(untyped.map(wordOf), 8)} ${untyped.length === 1 ? 'is' : 'are'} of no kind that the ruleset speaks of, so its rules for kinds don’t look at ${untyped.length === 1 ? 'it' : 'them'}. Say it with a class, as in ${esc(calledSo(untyped[0]))}:::${[...given.ruleset.kinds.keys()][0] || 'service'}.`,
      ...notes, ...given.ruleset.notes.map((note) => `In the ruleset, ${note}.`),
      ...readBreaks(shown.src).filter((b) => !b.why).map((b) => `Line ${b.line} says that this diagram breaks ${inWords(b.ids)}${b.because ? `, because ${b.because.replace(/[.\s]+$/, '')}` : ''}. The rules count all the same.`)
    ].filter(Boolean);
    return [`${head}${[...ruled.results].sort((a, b) => rank(a) - rank(b)).map(row).join('')}${said.map((note) => `<li class="rv-note">${esc(note)}</li>`).join('')}${foot}<li class="rv-part">What stands out</li>`, ''];
  }
  const standardAt = (el) => (ruled ? ruled.results.find((r) => `rule ${r.rule.id}` === el.closest('[data-row]').dataset.row) : null);
  // Each once, as many cases can be about the same ones.
  const standardMarks = (r) => ({ elements: [...new Set(openCases(r).flatMap((c) => c.elements))], links: [...new Map(openCases(r).flatMap((c) => (c.links.length ? c.links : c.lines.map((line) => ({ id: '', line })))).map((l) => [`${l.id} ${l.line}`, l])).values()] });
  function rulesetAct(b) {
    const { act } = b.dataset;
    if (act === 'ruleset') openRuleset();
    else if (act === 'no-ruleset') dropRuleset();
    else if (act === 'example') download(new Blob([EXAMPLE_RULESET], { type: 'application/yaml' }), 'architecture-rules.yml');
    else if (act === 'rule-line') { if (state.layout === 'preview') setLayout('split'); jumpToLine(Number(b.dataset.line)); }
    else if (act === 'disapprove') { const c = standardAt(b).cases[Number(b.dataset.case)]; dropComment((c.approval || c.over).start); }
    else if (act === 'standard') {
      const { rule } = standardAt(b);
      openStandard = openStandard === rule.id ? '' : rule.id;
      openQueue = openAsk = '';
      openFinding = openMeasure = openKind = '';
      fillReview();
      const r = openStandard && ruled && ruled.results.find((one) => one.rule.id === openStandard);
      if (r) showArea(drawnFor(standardMarks(r)), false, true);
    }
  }
  function approveCase(form) {
    const r = standardAt(form);
    const [owner, until, because] = ['owner', 'until', 'because'].map((name) => form.elements[name].value.trim());
    if (!r || !owner || !until || !because) return;
    const names = [...new Set(r.cases[Number(form.dataset.case)].elements)].map((e) => inQuotes(calledSo(e)));
    addComment(`approved: ${r.rule.id} for ${names.join(', ')} by ${owner.replace(/(^|\s)(?:until|because)(?=\s|$)/gi, '$1').trim()} until ${until} because ${because}`, 'Approved, with the owner, the end date and the reason in the diagram');
  }
  $('st-ruleset').addEventListener('click', () => { if (!isReviewing) toggleReview(); reviewList.scrollTop = 0; });
  loadRuleset();
  setTimeout(loadDecisions);   // once all of this is set up

  /* ============================================================
     DECISIONS — why it is built so, and whether that still holds
     ============================================================ */
  // Architecture Decision Records are Markdown files in a folder. They are only read here, and a copy stays in this
  // browser. How they are read, and what can be said about them, is in checks.js.

  /* ---------- The folder ---------- */
  // It stays in a small database of its own: { name, handle, at, files: [{ name, at, size, text }], left }, where
  // files that are no decisions have no text. The browser may ask again before the folder can be read after a
  // restart. Until then, what was read last is used, and the panel says from when it is.
  const DECISIONS_KEY = 'mermaid_studio_decisions';   // changes when the kept folder does, for the other tabs
  const MAX_DECISION_BYTES = 200 * 1024, MAX_DECISIONS = 1000, MAX_ENTRIES = 5000, MAX_DEPTH = 3;
  let decisionNotes = [];
  const inDecisionStore = (mode, work) => inStore('mermaidac-decisions', 'folder', mode, work);
  // Does something in a database with a single store, and resolves to its result once all of it is done.
  function inStore(database, name, mode, work) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(database, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(name);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const end = (then) => () => { db.close(); then(); };
        try {
          const transaction = db.transaction(name, mode, { durability: mode === 'readwrite' ? 'strict' : 'default' });
          const asked = work(transaction.objectStore(name));
          transaction.oncomplete = end(() => resolve(asked.result));
          transaction.onabort = transaction.onerror = end(() => reject(transaction.error));
        } catch (err) { db.close(); reject(err); }
      };
    });
  }
  const tellTabs = () => { try { localStorage.setItem(DECISIONS_KEY, `${Date.now()} ${Math.random()}`); } catch (_) { /* they see it after a restart */ } };
  async function keepDecisions(isNew = true) {
    if (!(await keepFolder(inDecisionStore, given.decisionFolder))) return false;
    if (isNew) tellTabs();
    return true;
  }
  async function loadDecisions(isTold = false) {
    let kept = null;
    try { kept = await inDecisionStore('readonly', (store) => store.get('last')); } catch (_) { /* none, or no storage */ }
    if (!kept || !Array.isArray(kept.files)) kept = null;
    if (isTold ? !kept && !given.decisionFolder : !kept || given.decisionFolder) return;
    given.decisionFolder = kept && { ...kept, isFresh: false };
    useDecisions();
    await rereadDecisions();
  }
  window.addEventListener('storage', (e) => { if (e.key === DECISIONS_KEY) loadDecisions(true); });
  function useDecisions() {
    given.decisions = new Map();
    decisionNotes = [];
    for (const { name, text } of (given.decisionFolder && given.decisionFolder.files) || []) {
      if (text === null) continue;
      let one = null;
      try { one = readDecision(text, name); } catch (err) { console.error(err); decisionNotes.push(`${name} can’t be read.`); }
      if (!one) continue;
      if (given.decisions.has(one.key)) decisionNotes.push(`${one.id} is in two files. ${given.decisions.get(one.key).file} is used, and ${name} isn’t.`);
      else given.decisions.set(one.key, one);
    }
    // Nothing is left out without a word.
    const { large = 0, unread = 0, deep = 0, isCut = false } = (given.decisionFolder && given.decisionFolder.left) || {};
    const some = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
    if (isCut) decisionNotes.push(`Only a part of the folder was read, as there are more than ${MAX_ENTRIES.toLocaleString('en-US')} entries or ${MAX_DECISIONS.toLocaleString('en-US')} Markdown files in it. Open the folder that has only the decisions.`);
    if (large) decisionNotes.push(`${some(large, 'Markdown file')} of more than 200 KB ${large === 1 ? 'was' : 'were'} left out.`);
    if (unread) decisionNotes.push(`${some(unread, 'file')} couldn’t be read.`);
    if (deep) decisionNotes.push(`${some(deep, 'folder')} more than ${MAX_DEPTH} deep ${deep === 1 ? 'was' : 'were'} left out.`);
    useRequirements();
    judgedDecisions = null;
    showDecisions();
    fillDecisions();
    fillCompare();
  }
  // The requirements are in tables, in either of the two folders. The same one is taken once.
  function useRequirements() {
    const all = new Map(), files = [...((given.decisionFolder && given.decisionFolder.files) || []), ...((project && project.files) || [])].filter((file) => file.text && isMarkdown(file.name));
    for (const file of files) try { for (const r of readRequirements(file.text, file.name)) { const key = `${r.id.toLowerCase()}\n${r.text}`; if (!all.has(key)) all.set(key, r); } } catch (err) { console.error(err); }
    given.requirements = [...all.values()];
    affects = { of: null, joint: null, all: new Map() };
  }
  const hasRequirements = (text, name) => { try { return isMarkdown(name) && readRequirements(text, name).length > 0; } catch (_) { return false; } };
  const isDecision = (text, name) => { try { return !!readDecision(text, name); } catch (_) { return true; } };   // the panel tells of it
  // What is looked for in a folder: which files, whose text is kept, and how far.
  // `as` changes with what is kept: a file that was left out before is then read again.
  const DECISION_FILES = { as: 2, isOwn: (name) => isMarkdown(name), isKept: (text, name) => isDecision(text, name) || hasRequirements(text, name), bytes: MAX_DECISION_BYTES, files: MAX_DECISIONS, entries: MAX_ENTRIES, depth: MAX_DEPTH };
  // The files among `entries`, a list of [path, () => File, handle]. One that hasn't changed isn't read again.
  async function readFiles(entries, left, old = [], want = DECISION_FILES) {
    const known = new Map(old.map((file) => [file.name, file]));
    const files = [];
    for (const [name, get, handle] of entries) {
      try {
        const file = await get();
        const was = known.get(name);
        if (file.size > want.bytes) left.large++;
        else if (was && was.at === file.lastModified && was.size === file.size && (was.text !== null || was.as === want.as)) files.push(was);
        else { const text = await file.text(); files.push({ name, at: file.lastModified, size: file.size, as: want.as, text: want.isKept(text, name) ? text : null, ...(want.hasHandles && handle ? { handle } : {}) }); }
      } catch (_) { left.unread++; }
    }
    return { files: files.sort((a, b) => (a.name < b.name ? -1 : 1)), left };
  }
  const noneLeft = () => ({ large: 0, unread: 0, deep: 0, isCut: false });
  // Those in a folder and in the folders in it. The ones nearest to the top come first, in case it is a large one.
  async function filesIn(handle, old, want = DECISION_FILES) {
    const entries = [], left = noneLeft(), folders = [[handle, '', 0]];
    let seen = 0;
    for (const [folder, path, depth] of folders) {
      if (left.isCut) break;
      for await (const [name, entry] of folder.entries()) {
        if (++seen > want.entries || entries.length >= want.files) { left.isCut = true; break; }
        if (entry.kind !== 'directory') { if (want.isOwn(name)) entries.push([path + name, () => entry.getFile(), entry]); }
        else if (/^\.|^node_modules$/.test(name)) continue;
        else if (depth < want.depth) folders.push([entry, `${path}${name}/`, depth + 1]);
        else left.deep++;
      }
    }
    return readFiles(entries, left, old, want);
  }
  // Whether a folder or a file may be read. Asking the user for it takes a click.
  async function mayRead(handle, canAsk = false) {
    if (!handle) return false;
    let may = handle.queryPermission ? await handle.queryPermission({ mode: 'read' }) : 'granted';
    if (may !== 'granted' && canAsk && handle.requestPermission) may = await handle.requestPermission({ mode: 'read' });
    return may === 'granted';
  }
  // Reads an opened folder once more: { …, files, left, isSame }, or null when that isn't allowed.
  async function readAgain(folder, want, canAsk) {
    if (!(await mayRead(folder.handle, canAsk))) return null;
    const { files, left } = await filesIn(folder.handle, folder.files, want);
    const isSame = files.length === folder.files.length && files.every((file, i) => file === folder.files[i]) && JSON.stringify(left) === JSON.stringify(folder.left);
    return { ...folder, files, left, at: Date.now(), isFresh: true, isSame };
  }
  // Keeps a folder and what was read from it. Some handles can't be kept, but what was read can.
  async function keepFolder(inOwnStore, { name, handle, at, files, left }) {
    const put = (value) => inOwnStore('readwrite', (store) => store.put(value, 'last'));
    try { await put({ name, handle, at, files, left }); } catch (_) {
      try { await put({ name, handle: null, at, files: files.map(({ handle: _own, ...file }) => file), left }); } catch (__) { return false; }
    }
    return true;
  }
  async function takeDecisions(name, handle, { files, left }) {
    const old = given.decisionFolder;
    given.decisionFolder = { name, handle, at: Date.now(), files, left, isFresh: true };
    useDecisions();
    if (!given.decisions.size) {
      given.decisionFolder = old;
      useDecisions();
      toast(`No decisions were found in “${name}”: they are Markdown files with a number in their name, such as 0014-use-a-broker.md, or with a status`, 'error');
      return;
    }
    const isKept = await keepDecisions();
    toast(`${name}: ${given.decisions.size} decision${given.decisions.size === 1 ? '' : 's'}${isKept ? '' : ', but only until this tab is closed: the browser’s storage takes nothing now'}`, isKept ? undefined : 'info');
  }
  async function openDecisionFolder() {
    try {
      if (window.showDirectoryPicker) {
        const handle = await window.showDirectoryPicker({ mode: 'read', id: 'decisions' });
        await takeDecisions(handle.name, handle, await filesIn(handle));
        return;
      }
      const chosen = await new Promise((resolve) => { const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.md,.markdown', multiple: true }); input.onchange = () => resolve([...input.files]); input.click(); });
      const own = chosen.filter((file) => isMarkdown(file.name));
      await takeDecisions(`${own.length} file${own.length === 1 ? '' : 's'}`, null, await readFiles(own.slice(0, MAX_DECISIONS).map((file) => [file.name, () => file]), { ...noneLeft(), isCut: own.length > MAX_DECISIONS }));
    } catch (err) { if (!err || err.name !== 'AbortError') toast('The folder couldn’t be read', 'error'); }
  }
  // Reads the folder once more, when the browser allows it. Asking for that takes a click.
  // Asked for again while it is being read, it is read once more after that: a file can have changed since.
  let isRereading = false, isDueAgain = false;
  async function rereadDecisions(canAsk = false) {
    const folder = given.decisionFolder;
    if (!folder || !folder.handle) return false;
    if (isRereading) { isDueAgain = true; return false; }
    isRereading = true;
    try {
      const next = await readAgain(folder, DECISION_FILES, canAsk);
      if (!next || folder !== given.decisionFolder) return false;
      const { isSame, ...now } = next;
      if (isSame && folder.isFresh) return true;
      given.decisionFolder = now;
      useDecisions();
      await keepDecisions(!isSame);
      return true;
    } catch (_) { return false; } finally {
      isRereading = false;
      if (isDueAgain) { isDueAgain = false; setTimeout(rereadDecisions); }
    }
  }
  window.addEventListener('focus', () => { if (given.decisionFolder && given.decisionFolder.isFresh) rereadDecisions(); });
  function forgetDecisions() {
    given.decisionFolder = null;
    useDecisions();
    inDecisionStore('readwrite', (store) => store.delete('last')).then(tellTabs, () => {});
  }

  /* ---------- What a diagram says about them ---------- */

  /* ---------- The panel ---------- */
  const decisionsEl = $('decisions');
  const decisionList = $('decisions-list');
  let isDeciding = false;
  let judgedDecisions = null;   // those of the diagram that is shown: { of, all, notes }
  let decidingAbout = null;     // the shape whose decisions are shown: { key, isLink }, or null for all
  let affects = { of: null, joint: null, all: new Map() };   // what hangs on the decisions of a diagram, once it was asked for
  const showsAffects = new Set();   // the decisions for which it is shown although they hold
  let openDecision = '';
  let decisionLook = '';
  let decisionRows = [], decisionGlows = [];
  function judgeDecisions() {
    if (!shown || errorLine || failed || !canDecide(shown.type)) judgedDecisions = null;
    else if (!judgedDecisions || judgedDecisions.of !== shown) {
      try {
        judgedDecisions = { of: shown, ...decisionsIn(decisionVersion()) };
        // With a line that Mermaid left out, more could be against an assumption.
        if (shown.swallowed.length || shown.leftOut.length) for (const d of judgedDecisions.all) if (d.assumptions.some((a) => a.state === 'holds')) {
          d.says.push({ state: 'unknown', text: 'A line is missing from the drawing, so whether its assumptions hold isn’t certain.', lines: [] });
          if (['proposed', 'said', 'holds'].includes(d.state)) d.state = 'unknown';
        }
      } catch (err) { console.error(err); judgedDecisions = { of: shown, all: [], notes: ['Something went wrong in the editor, so no decision was looked at.'] }; }
    }
    return judgedDecisions;
  }
  function showDecisions() {
    const now = judgeDecisions();
    const el = $('st-decisions');
    el.hidden = !now || !now.all.length;
    if (el.hidden) return;
    const count = (state) => now.all.filter((d) => d.state === state).length;
    const said = [['reconsider', 'to reconsider'], ['outdated', 'outdated'], ['reread', 'to read again'], ['unknown', 'not certain']].map(([state, words]) => count(state) && `${count(state)} ${words}`).filter(Boolean);
    el.textContent = `${now.all.length === 1 ? '1 decision' : `${now.all.length} decisions`}${said.length ? `: ${said.join(', ')}` : ''}`;
    el.classList.toggle('is-error', !!(count('reconsider') + count('outdated')));
    el.classList.toggle('is-broken', !(count('reconsider') + count('outdated')) && said.length > 0);
    el.dataset.tip = 'The decisions that this diagram names';
  }
  // Decisions are for flowcharts and for sequences. The version of the diagram for them, with all messages of a
  // sequence as its links, also those that nobody waits for.
  const canDecide = (type) => isFlowchart(type) || type === 'sequence';
  let sequenceShown = { of: null, version: null };
  function decisionVersion() {
    if (isFlowchart(shown.type)) return versionShown();
    if (sequenceShown.of !== shown) sequenceShown = { of: shown, version: drawnVersion(shown.src, shown.parsed, shown.type) };
    return sequenceShown.version;
  }
  // By which id an element is on the canvas. A participant is drawn twice, above and below.
  const shapeOn = (e) => e.id || drawnBy(e);
  // The shape that decisions are for, by its id: an element, a group or a link, or a participant or a message.
  function decisionShape(id) {
    if (!id || !shown || !canDecide(shown.type)) return null;
    const { elements, links, sends = [] } = decisionVersion(), link = [...links, ...sends].find((l) => l.id === id);
    if (link) return { key: link.key, isLink: true };
    const e = elements.find((one) => shapeOn(one) === (shown.type === 'sequence' ? id.replace(/@\d+$/, '') : id));
    return e && canBeCalled(e) ? { key: standsFor(e), isLink: false } : null;
  }
  const shapeFor = (about) => { const { elements, links: own, sends = [] } = decisionVersion(), links = [...own, ...sends]; return about.isLink ? links.find((l) => l.key === about.key) : elements.find((e) => standsFor(e) === about.key); };
  const isAbout = (d, shape, isOfLink) => d.targets.some((t) => (isOfLink ? !!t.links && t.links.some((l) => l.id === shape.id) : t.element === shape));
  const decisionsAt = (id) => { const about = decisionShape(id), now = about && judgeDecisions(); return now ? now.all.filter((d) => isAbout(d, shapeFor(about), about.isLink)) : []; };

  async function openDecisions(fromShape = true) {
    if (modals.length) return;
    await isDrawnAsWritten();
    const next = fromShape ? decisionShape(picked || shapeAtCursor()) : null;
    if (isDeciding && (!next || (decidingAbout && decidingAbout.key === next.key))) { closeDecisions(); return; }
    if (state.outline) toggleOutline();
    if (isReviewing) toggleReview();
    if (isComparing) toggleCompare();
    closeFailure();
    closeProject();
    if (state.layout === 'code') setLayout('split');
    isDeciding = true;
    decidingAbout = next;
    decisionLook = '';
    const own = next ? decisionsAt(shapeIdFor(next)) : [];
    openDecision = own.length ? own[0].key : '';
    decisionsEl.hidden = false;
    fillDecisions();
    if (view.auto) fitView({ animate: false });
    (decisionList.querySelector('button, select') || decisionsEl).focus({ preventScroll: true });
  }
  const shapeIdFor = (about) => { const shape = shapeFor(about); return about.isLink ? shape.id : shapeOn(shape); };
  function closeDecisions() {
    if (!isDeciding) return;
    if (decisionsEl.contains(document.activeElement)) viewportEl.focus({ preventScroll: true });
    isDeciding = false;
    decidingAbout = null;
    openDecision = '';
    decisionsEl.hidden = true;
    fillDecisions();
  }
  function markDecision(d) {
    for (const row of decisionRows) row.classList.remove('in-finding');
    for (const g of decisionGlows) g.cancel();
    decisionRows = decisionGlows = [];
    if (!d || !shown || shown.src !== code.value) return;
    const lines = [...d.own.map((l) => l.line), ...d.says.flatMap((s) => s.lines)];
    decisionRows = [...new Set(lines.map((line) => edLines.children[line - 1]))].filter(Boolean);
    for (const row of decisionRows) row.classList.add('in-finding');
    const ids = d.targets.flatMap((t) => (t.element ? [shapeOn(t.element)] : t.links ? [...t.ends.map(shapeOn), ...t.links.map((l) => l.id)] : []));
    decisionGlows = [...new Set(ids)].flatMap(drawnAs).map((el) => el.animate({ filter: [GLOW, GLOW] }, { duration: 0, fill: 'both' }));
  }

  const actLink = (name, words) => `<button type="button" class="rv-pattern" data-act="${name}">${words}</button>`;

  /* ---------- What a decision affects ---------- */
  // What has to be looked at again when a decision doesn't hold. For one that does, the same can be asked for.
  const isTroubled = (d) => ['reconsider', 'outdated', 'reread'].includes(d.state);
  function affectsOf(d) {
    const now = joinProject();
    if (affects.of !== judgedDecisions || affects.joint !== now) affects = { of: judgedDecisions, joint: now, all: new Map() };
    if (!affects.all.has(d.key)) affects.all.set(d.key, affectedBy(d, decisionVersion(), now));
    return affects.all.get(d.key);
  }
  const HOLDS_WORDS = { broken: 'Doesn’t hold either', unknown: 'Not certain', holds: 'Still holds', absent: 'Not shown here' };
  const saysOf = (l) => `${linkWords(l)}${l.says ? `: ${l.says.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()}` : ''}`;
  // In words, for the panel and the report: [title, [{ title, text, act, key, line }]].
  function affectsSaid(d) {
    const { decisions, diagrams, options, requirements } = affectsOf(d);
    const some = (links, from = 0) => { const all = links.map((l) => `${saysOf(l)} (line ${l.line + from})`); return `${all.slice(0, 5).join('; ')}${all.length > 5 ? `; and ${all.length - 5} more` : ''}`; };
    return [
      [isTroubled(d) ? 'Requirements to confirm again' : 'Requirements it was made for', requirements.map((r) => ({
        title: r.id, text: [r.text && `${r.text.replace(/[.\s]+$/, '')}.`, r.file && `${r.file}, line ${r.line}.`, r.broken.length && `${inWords(r.broken)} ${r.broken.length === 1 ? 'is' : 'are'} broken now.`, !r.isOwn && `By ${r.by}.`].filter(Boolean).join(' ')
      }))],
      ['Other decisions about the same', decisions.map((o) => ({ title: `${o.d.id}: ${o.d.adr.title}`, text: `${HOLDS_WORDS[o.state] || 'To be read'}: “${o.text}”.`, tone: o.state === 'broken' ? 'broken' : '' }))],
      ['Diagrams and what happens in them', diagrams.map(({ diagram, isNamed, links, titles, isGuess }) => ({
        title: diagram.isOpen ? 'This diagram' : whereIs(diagram), act: 'diagram', key: diagram.key, line: links.length ? links[0].line : 0,
        text: [isNamed && !diagram.isOpen && 'It names this decision.', links.length ? `${some(links, diagram.at)}.` : titles.length ? `It shows ${inWords(titles, 5)}.` : '', isGuess && 'Told by the names.'].filter(Boolean).join(' ')
      }))],
      ['What was considered then', options.map((text) => ({ title: '', text }))]
    ].filter(([, list]) => list.length);
  }
  function affectsLook(d) {
    if (!d.adr) return '';
    const isAsked = showsAffects.has(d.key);
    if (!isTroubled(d) && !isAsked) return `<div class="cp-acts"><button type="button" class="btn btn-soft" data-act="affects">What hangs on it</button></div>`;
    let parts;
    try { parts = affectsSaid(d); } catch (err) { console.error(err); return '<p>Something went wrong in the editor, so what it affects wasn’t worked out.</p>'; }
    const item = ({ title, text, tone = '', act = '', key = '', line = 0 }) => `<li${tone ? ` data-tone="${tone}"` : ''}>${!title ? '' : act ? `<button type="button" class="pj-place" data-act="${act}" data-diagram="${esc(key)}" data-line="${line || ''}">${esc(title)}</button> ` : `<b>${esc(title)}</b> `}<span>${esc(text)}</span></li>`;
    const lacks = [
      !given.requirements.length && 'No requirement is known. They are read from tables in Markdown with the columns “No.”, “Requirement” and “Decision”, in the folder of the decisions or of the project.',
      !project && 'Only this diagram is looked at. Open the folder with the others in the project, and they are named here as well.'
    ].filter(Boolean);
    return `<div class="ad-affects"><p><b>${isTroubled(d) ? 'What to look at again' : 'What hangs on it'}</b></p>`
      + parts.map(([title, list]) => `<p class="ad-group">${title}</p><ul>${list.map(item).join('')}</ul>`).join('')
      + (d.adr.options.length ? '<p>Which of them was chosen, and why, is in the decision.</p>' : '') + lacks.map((text) => `<p>${esc(text)}</p>`).join('')
      + `<div class="cp-acts">${project ? '' : '<button type="button" class="btn btn-soft" data-act="to-project">Open the project…</button>'}<button type="button" class="btn btn-soft" data-act="copy-affects">Copy this list</button>${isAsked && !isTroubled(d) ? '<button type="button" class="btn btn-soft" data-act="affects">Hide it</button>' : ''}</div></div>`;
  }
  function affectsReport(d) {
    const plain = (text) => String(text).replace(/\s+/g, ' ').trim().replace(/[\\`*_[\]<>|#~]/g, '\\$&');
    return [
      `# ${plain(`${d.id}: ${d.adr.title}`)}`, '', `${isTroubled(d) ? `${DECIDED[d.state][0]}, going by` : 'What hangs on it, going by'} ${plain(docLabel())}, on ${isoToday()}.`, '', ...d.says.flatMap((s) => [plain(s.text), '']),
      ...affectsSaid(d).flatMap(([title, list]) => [`## ${title}`, '', ...list.map(({ title: one, text }) => `- ${one ? `**${plain(one)}** ` : ''}${plain(text)}`), '']),
      'That something is listed doesn’t say that it is wrong. What the diagrams don’t show can be affected as well.', ''
    ].join('\n');
  }

  function fillDecisions() {
    if (!isDeciding) { markDecision(null); return; }
    const now = judgeDecisions();
    let look = '';
    if (!now) look = `<li class="rv-note">${shown && !errorLine && !failed ? 'Decisions can only be linked in flowcharts and sequence diagrams so far.' : 'This comes back once the diagram can be drawn.'}</li>`;
    else look = decisionsNow(now);
    look += decisionFoot();
    if (look !== decisionLook) { decisionLook = look; refill(decisionList, look, decisionsEl); }
    markDecision(now && now.all.find((d) => d.key === openDecision));
  }
  function decisionFoot() {
    const weigh = `<li class="rs-offer">Not decided yet? ${actLink('weigh', 'Weigh alternatives')}</li>`;
    if (!given.decisionFolder) return `<li class="rs-offer">The decisions are Markdown files, one for each (ADRs). They are only read, and stay on this computer. ${actLink('folder', 'Open their folder')} or ${actLink('adr-example', 'get an example')}.</li>${weigh}`;
    const { name, handle, at, isFresh } = given.decisionFolder;
    const when = new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    return decisionNotes.map((note) => `<li class="rv-note">${esc(note)}</li>`).join('')
      + `<li class="rs-offer">${given.decisions.size} decision${given.decisions.size === 1 ? '' : 's'} from “${esc(name)}”${isFresh ? '' : `, as they were on ${when}`}. ${handle && !isFresh ? `${actLink('reread', 'Read again')} ` : ''}${actLink('folder', 'Other folder…')} ${actLink('no-folder', 'Forget')}</li>${given.requirements.length ? `<li class="rs-offer">${given.requirements.length === 1 ? '1 requirement is' : `${given.requirements.length} requirements are`} known, and the decisions they led to.</li>` : ''}${weigh}`;
  }
  function decisionsNow({ all, notes }) {
    const shape = decidingAbout && shapeFor(decidingAbout);
    if (decidingAbout && !shape) decidingAbout = null;
    const called = !shape ? '' : decidingAbout.isLink ? `${wordOf(shape.from)} ${POINTERS[shape.way]} ${wordOf(shape.to)}` : wordOf(shape);
    const own = shape ? all.filter((d) => isAbout(d, shape, decidingAbout.isLink)) : all;
    if (!own.some((d) => d.key === openDecision)) openDecision = '';
    const row = (d, i) => {
      const { adr } = d;
      const [chip, tone] = DECIDED[d.state];
      const isOpen = d.key === openDecision;
      const [holds, absent, prose] = ['holds', 'absent', 'prose'].map((state) => d.assumptions.filter((a) => a.state === state).length);
      const all = d.assumptions.length;
      const short = d.says.length ? d.says.slice().sort((a, b) => DECISION_STATES.indexOf(a.state) - DECISION_STATES.indexOf(b.state)).map((s) => s.short || s.text)[0]
        : !all ? 'It names no assumptions'
        : holds === all ? (all === 1 ? 'Its assumption holds' : `All ${all} assumptions hold`)
        : [all === 1 ? 'Its assumption' : `Of ${all} assumptions,`, inWords([holds && `${holds} hold${holds === 1 ? 's' : ''}`, absent && `${all === 1 ? '' : `${absent} `}can’t be seen in this diagram`, prose && `${all === 1 ? '' : `${prose} `}can only be read`].filter(Boolean))].join(' ');
      const fact = (word, text) => (text ? `<dt>${word}</dt><dd>${esc(text)}</dd>` : '');
      const isOne = shown.type === 'sequence', mark = { holds: isOne ? '✓ Holds here' : '✓ Holds', broken: '✗ Doesn’t hold', unknown: '? Not certain', absent: 'Not shown here', prose: 'To be read' };
      const lines = [...new Set([...d.own.map((l) => l.line), ...d.says.flatMap((s) => s.lines)])].sort((a, b) => a - b);
      return `<li class="rv-item" data-row="${esc(d.key)}"><button type="button" class="rv-row" data-act="decision" aria-expanded="${isOpen}" aria-controls="decision-${i}">`
        + `<span class="rv-basis cp-chip" data-tone="${tone}">${chip}</span><span class="rv-text"><b>${esc(adr ? `${d.id}: ${adr.title}` : d.id)}</b><small>${esc(short.length > 150 ? `${short.slice(0, 149)}…` : short)}</small></span></button>`
        + `<div class="rv-more" id="decision-${i}"${isOpen ? '' : ' hidden'}>${!isOpen ? '' : d.says.map((s) => `<p class="ad-says" data-tone="${DECIDED[s.state][1]}">${esc(s.text)}</p>`).join('')
        + (adr ? `<dl class="ad-facts">${fact('Status', adr.said)}${fact('Rationale', adr.rationale)}${fact('Alternatives', adr.alternatives)}${fact('Consequences', adr.consequences)}`
          + (d.assumptions.length ? `<dt>Assumptions</dt><dd><ul>${d.assumptions.map((a) => `<li><b data-state="${a.state}">${mark[a.state]}:</b> ${esc(a.text)}${a.state === 'absent' ? ` <small>${esc(a.why)}</small>` : ''}</li>`).join('')}</ul></dd>` : '')
          + `${fact(DAY.test(adr.revisit) ? 'Look again' : 'Revisit when', adr.revisit)}${fact('About', d.targets.length ? inWords(d.targets.map((t) => t.said), 8) : 'The whole diagram')}${fact('File', adr.file)}</dl>` : '') + affectsLook(d)
        + `<div class="cp-acts">${lines.slice(0, 4).map((line) => `<button type="button" class="btn btn-soft" data-act="line" data-line="${line}">Line ${line}</button>`).join('')}${d.own.length ? '<button type="button" class="btn btn-soft" data-act="unlink">Take the link out</button>' : ''}${adr && adr.hasComparison ? '<button type="button" class="btn btn-soft" data-act="weigh-it">Open its comparison</button>' : ''}</div>`}</div></li>`;
    };
    const rank = (d) => DECISION_STATES.indexOf(d.state);
    const rows = [...own].sort((a, b) => rank(a) - rank(b));
    const free = [...given.decisions.values()].filter((adr) => !own.some((d) => d.key === adr.key)).sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
    const link = shape && free.length ? `<li class="ad-link"><form><label>Link a decision to ${esc(called)}<select name="adr">${free.map((adr) => `<option value="${esc(adr.key)}">${esc(`${adr.id}: ${adr.title}`.slice(0, 90))}</option>`).join('')}</select></label><button type="submit" class="btn btn-soft">Link</button></form></li>` : '';
    return (shape ? `<li class="rv-note rc-head">About <b class="ad-about">${esc(called)}</b>. ${all.length > own.length ? actLink('all-decisions', `Show all ${all.length}`) : ''}</li>` : '')
      + (rows.length ? rows.map(row).join('') : `<li class="rv-note">${shape ? 'No decision is linked to it.' : 'This diagram names no decision. Pick a shape or an arrow, and link one to it.'}</li>`)
      + link + [...notes, shown.type === 'sequence' && rows.length && 'A sequence shows one scenario. An assumption that holds in it can still be broken in another.'].filter(Boolean).map((note) => `<li class="rv-note">${esc(note)}</li>`).join('');
  }
  const EXAMPLE_DECISION = `---
status: accepted
date: 2026-12-23
# An assumption that is written as a check can be judged, as in a ruleset. All others are only shown.
assumes:
  - Order Service must go through "Message broker" to Payment Service
  - Payment Service must declare confirmation = asynchronous
  - Order Service must declare peak below 5000
revisit: Ordering requirements change
---

# ADR-014: Adopt asynchronous communication

## Context and Problem Statement

Orders wait for the payment provider, and fail when it is slow.

## Considered Options

- REST
- Database polling
- A message broker

## Decision Outcome

A message broker, as it decouples payment processing from orders.

### Consequences

- Orders and payments agree only after a while (eventual consistency)
- There is a broker to run
`;

  decisionList.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button[data-act]') : null;
    if (!b) return;
    const { act } = b.dataset;
    const row = b.closest('[data-row]');
    const d = row && judgedDecisions ? judgedDecisions.all.find((one) => one.key === row.dataset.row) : null;
    if (act === 'folder') openDecisionFolder();
    else if (act === 'no-folder') forgetDecisions();
    else if (act === 'reread') rereadDecisions(true).then((isRead) => { if (!isRead) toast('The browser didn’t allow reading the folder. Open it again.', 'info'); });
    else if (act === 'adr-example') download(new Blob([EXAMPLE_DECISION], { type: 'text/markdown;charset=utf-8' }), '0014-adopt-asynchronous-communication.md');
    else if (act === 'all-decisions') { decidingAbout = null; fillDecisions(); }
    else if (act === 'weigh') openWeighing();
    else if (d && act === 'weigh-it') openWeighing(d.key);
    else if (d && act === 'affects') { if (!showsAffects.delete(d.key)) showsAffects.add(d.key); fillDecisions(); }
    else if (d && act === 'copy-affects') copyText(affectsReport(d), 'Copied as Markdown');
    else if (act === 'to-project') openProject(false);
    else if (act === 'diagram') {
      const now = joinProject(), diagram = now && now.diagrams.find((one) => one.key === b.dataset.diagram), line = Number(b.dataset.line);
      if (diagram && !diagram.isOpen) openFromProject(diagram, line);
      else if (line) { if (state.layout === 'preview') setLayout('split'); jumpToLine(line); }
    }
    else if (act === 'line') { if (state.layout === 'preview') setLayout('split'); jumpToLine(Number(b.dataset.line)); }
    else if (d && act === 'unlink') {
      // The comment about the shape that is shown, when there are several.
      const shape = decidingAbout && shapeFor(decidingAbout);
      dropComment(((shape && d.own.find((l) => isAbout({ targets: l.targets }, shape, decidingAbout.isLink))) || d.own[0]).start);
    }
    else if (d && act === 'decision') {
      openDecision = openDecision === d.key ? '' : d.key;
      fillDecisions();
      if (openDecision) showArea(d.targets.flatMap((t) => (t.element ? [shapeOn(t.element)] : (t.links || []).map((l) => l.id))).flatMap(drawnAs), false, true);
    }
  });
  decisionList.addEventListener('submit', (e) => {
    e.preventDefault();
    const adr = given.decisions.get(e.target.elements.adr.value);
    const shape = adr && decidingAbout && shapeFor(decidingAbout);
    if (!shape) return;
    const called = (one) => (/^(?:to|for)$/i.test(calledSo(one)) ? `"${calledSo(one)}"` : inQuotes(calledSo(one)));
    openDecision = adr.key;
    addComment(`decision: ${/\s/.test(adr.id) ? adr.id.replace(/\s+/g, '-') : adr.id} for ${decidingAbout.isLink ? `${called(shape.from)} to ${called(shape.to)}` : called(shape)}`, `${adr.id} is linked, in a comment in the diagram`);
  });
  $('decisions-close').addEventListener('click', closeDecisions);
  $('st-decisions').addEventListener('click', () => { if (!isDeciding || decidingAbout) { closeDecisions(); openDecisions(false); } });
  $('shape-decisions').addEventListener('click', () => openDecisions());

  /* ============================================================
     PROJECT — one component in all the diagrams of a folder
     ============================================================ */
  // The diagrams in a folder, in files of their own and in Markdown. They are only read here, and a copy stays in
  // this browser, as with the decisions. Which shapes are one component, who depends on whom, and what a change to
  // one diagram means for the others, is worked out in checks.js.

  /* ---------- The folder ---------- */
  // { name, handle, at, files: [{ name, at, size, text, handle }], left, isFresh }, and once they are read:
  // `diagrams`, `unread` with those that Mermaid can't read, and `others`, how many there are of types without
  // components. The diagram that is open is in it by its key, `openKey`, or stands beside the others.
  const PROJECT_KEY = 'mermaid_studio_project';   // changes when the kept folder does, for the other tabs
  const isDiagramFile = (name) => /\.(?:mmd|mermaid)$/i.test(name);
  const PROJECT_FILES = { as: 2, isOwn: (name) => isMarkdown(name) || isDiagramFile(name), isKept: (text, name) => isDiagramFile(name) || mermaidBlocks(text).length > 0 || hasRequirements(text, name), hasHandles: true, bytes: 2 * 1024 * 1024, files: 2000, entries: 20000, depth: 8 };
  let project = null;
  let readSoFar = new Map();   // by key: { source, diagram, type, line }, so that what is as it was isn't read again
  let openKey = '', openFor = [];
  let joint = null;            // all diagrams together, with the one on the canvas as it is now
  const inProjectStore = (mode, work) => inStore('mermaidac-project', 'folder', mode, work);
  const tellProject = () => { try { localStorage.setItem(PROJECT_KEY, `${Date.now()} ${Math.random()}`); } catch (_) { /* they see it after a restart */ } };

  async function loadProject(isTold = false) {
    let kept = null;
    try { kept = await inProjectStore('readonly', (store) => store.get('last')); } catch (_) { /* none, or no storage */ }
    if (!kept || !Array.isArray(kept.files)) kept = null;
    if (isTold ? !kept && !project : !kept || project) return;
    project = kept && { ...kept, isFresh: false };
    if (!project) { dropProject(); return; }
    await readDiagrams(project);
    await rereadProject();
  }
  window.addEventListener('storage', (e) => { if (e.key === PROJECT_KEY) loadProject(true); });
  window.addEventListener('focus', () => { if (project && project.isFresh) rereadProject(); });

  // Reads the diagrams in the files, one at a time, so that typing goes on. False when another folder came meanwhile.
  async function readDiagrams(of) {
    const all = of.files.filter((file) => file.text !== null).flatMap((file) => (isMarkdown(file.name)
      ? mermaidBlocks(file.text.replace(/\r\n?/g, '\n')).map((block) => ({ key: `${file.name}\n${block.at}`, file: file.name, heading: block.heading || '', at: block.line, block: block.at, source: block.source, handle: file.handle || null }))
      : [{ key: file.name, file: file.name, heading: '', at: 0, block: null, source: file.text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'), handle: file.handle || null }]));
    const read = new Map();
    let told = performance.now();
    for (const [i, one] of all.entries()) {
      const had = readSoFar.get(one.key);
      let got = had && had.source === one.source ? had : null;
      if (!got) {
        got = { source: one.source };
        try {
          const { parse, diagramType, warnings } = await enqueue(() => { if (!hasMermaid) throw new Error('Mermaid isn’t there'); return mermaid.prepare(one.source); });
          got.type = diagramType || mermaid.detectType(one.source);
          const version = drawnVersion(one.source, parse, got.type);
          if (version) got.diagram = inProject(one, version, got.type);
          got.isPartial = !!version && isFlowchart(got.type) && ((await findSwallowed(one.source, parse)).length > 0 || leftOutOf(warnings).length > 0);
        } catch (err) { got.line = describeError(err, one.source).line || 1; }
        if (project !== of) return false;
        if (performance.now() - told > 120) { told = performance.now(); of.progress = [i + 1, all.length]; fillProject(); await new Promise((resolve) => setTimeout(resolve)); }
      }
      read.set(one.key, got);
      if (got.diagram) got.diagram = Object.assign({}, got.diagram, one);
    }
    if (project !== of) return false;
    readSoFar = read;
    const list = [...read].map(([key, got]) => ({ ...got, one: all.find((d) => d.key === key) }));
    Object.assign(of, {
      progress: null, diagrams: list.filter((got) => got.diagram).map((got) => got.diagram), partial: list.filter((got) => got.isPartial).map((got) => got.one),
      unread: list.filter((got) => got.line).map((got) => ({ ...got.one, line: got.line })), others: list.filter((got) => got.type && !got.diagram).map((got) => got.type)
    });
    openFor = [];
    showProject();
    return true;
  }
  async function takeProject(name, handle, { files, left }) {
    const old = [project, readSoFar];
    const next = project = { name, handle, at: Date.now(), files, left, isFresh: true };
    joint = null;
    fillProject();
    if (!(await readDiagrams(next))) return;
    if (!next.diagrams.length) {
      [project, readSoFar] = old;
      openFor = [];
      showProject();
      toast(`No diagrams with components were found in “${name}”: they are flowcharts, sequence, C4 and architecture diagrams, in .mmd files or in Markdown`, 'error');
      return;
    }
    const isKept = await keepFolder(inProjectStore, next);
    if (isKept) tellProject();
    toast(`${name}: ${next.diagrams.length} diagram${next.diagrams.length === 1 ? '' : 's'}${isKept ? '' : ', but only until this tab is closed: the browser’s storage takes nothing now'}`, isKept ? undefined : 'info');
  }
  async function openProjectFolder() {
    try {
      if (window.showDirectoryPicker) {
        const handle = await window.showDirectoryPicker({ mode: 'read', id: 'project' });
        await takeProject(handle.name, handle, await filesIn(handle, [], PROJECT_FILES));
        return;
      }
      // Other browsers hand over the files of a folder once, so it can't be read again.
      const chosen = await new Promise((resolve) => { const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true, webkitdirectory: true }); input.onchange = () => resolve([...input.files]); input.click(); });
      const paths = chosen.map((file) => [file.webkitRelativePath || file.name, file]).filter(([path]) => PROJECT_FILES.isOwn(path) && !/(?:^|\/)(?:\.|node_modules\/)/.test(path));
      const top = /^([^/]+)\//.exec((paths[0] || [''])[0]);
      await takeProject(top ? top[1] : 'Files', null, await readFiles(paths.slice(0, PROJECT_FILES.files).map(([path, file]) => [top ? path.slice(top[0].length) : path, () => file]), { ...noneLeft(), isCut: paths.length > PROJECT_FILES.files }, [], PROJECT_FILES));
    } catch (err) { if (!err || err.name !== 'AbortError') { console.error(err); toast('The folder couldn’t be read', 'error'); } }
  }
  let isRereadingProject = false, isProjectDue = false;   // as with the decisions
  async function rereadProject(canAsk = false) {
    const folder = project;
    if (!folder || !folder.handle || !folder.diagrams) return false;
    if (isRereadingProject) { isProjectDue = true; return false; }
    isRereadingProject = true;
    try {
      const next = await readAgain(folder, PROJECT_FILES, canAsk);
      if (!next || project !== folder) return false;
      if (next.isSame) { Object.assign(folder, { isFresh: true, at: next.at }); showProject(); return true; }
      project = Object.assign(next, { diagrams: folder.diagrams, unread: folder.unread, others: folder.others, partial: folder.partial });
      if (!(await readDiagrams(next))) return true;
      await keepFolder(inProjectStore, next);
      tellProject();
      return true;
    } catch (_) { return false; } finally {
      isRereadingProject = false;
      if (isProjectDue) { isProjectDue = false; setTimeout(rereadProject); }
    }
  }
  function dropProject() {
    project = joint = null;
    readSoFar = new Map();
    openKey = '';
    openFor = [];
    projectAbout = null;
    showProject();
  }
  function forgetProject() {
    dropProject();
    inProjectStore('readwrite', (store) => store.delete('last')).then(tellProject, () => {});
  }

  /* ---------- The open diagram among the others ---------- */
  // Which one of the folder it is. Its file tells, or else its text, when only one there has it.
  async function findOpenDiagram() {
    const now = [project, docTurn, state.fileHandle, state.savedText, state.block];
    if (!project || !project.diagrams || (openFor.length && now.every((one, i) => one === openFor[i]))) return;
    if (openFor[0] === project && openFor[3] !== state.savedText && project.isFresh) setTimeout(rereadProject);   // one of its files may just have been saved
    openFor = now;
    let key = '';
    const { files, diagrams } = project, { fileHandle: handle, block } = state;
    if (handle && typeof handle.isSameEntry === 'function') {
      for (const file of files) {
        if (!file.handle || file.name.replace(/^.*\//, '') !== handle.name || !(await handle.isSameEntry(file.handle).catch(() => false))) continue;
        const own = block && file.text !== null && findBlock(blocksIn(file.text.replace(/\r\n?/g, '\n')), block);
        key = !block ? file.name : own ? `${file.name}\n${own.at}` : '';
        break;
      }
    }
    if (!key) {
      const same = diagrams.filter((d) => state.savedText.trim() && d.source.trimEnd() === state.savedText.trimEnd());
      if (same.length === 1) key = same[0].key;
    }
    if (openFor !== now || key === openKey) return;
    openKey = key;
    showProject();
  }
  // The diagrams of the project without the open one.
  const otherDiagrams = () => (project && project.diagrams ? project.diagrams.filter((d) => d.key !== openKey) : null);
  function joinProject() {
    if (!project || !project.diagrams) return null;
    const isDrawn = !!shown && !errorLine && !failed;
    if (joint && joint.from === project.diagrams && joint.open === openKey && joint.shown === (isDrawn ? shown : null)) return joint;
    let own = null;
    try {
      const version = isDrawn && (isFlowchart(shown.type) ? Object.assign({}, versionShown(), { sends: [] }) : drawnVersion(shown.src, shown.parsed, shown.type));
      own = version ? Object.assign(inProject({ key: 'open', file: docLabel(), heading: '' }, version, shown.type), { isOpen: true }) : null;
    } catch (err) { console.error(err); }
    joint = { from: project.diagrams, open: openKey, shown: isDrawn ? shown : null, own, ...projectOf(own ? [own, ...otherDiagrams()] : project.diagrams) };
    return joint;
  }

  /* ---------- The panel ---------- */
  const projectEl = $('project');
  const projectList = $('project-list');
  const projectSearch = $('project-search');
  let isInProject = false;     // whether the panel is open
  let projectAbout = null;     // what it is about: { id } of a shape, { key } of a component, or null for all
  let wholeLists = new Set();  // the lists that are shown to their end
  let projectLook = '';
  let projectMarks = [], projectGlows = [];
  const isShared = (c) => c.diagrams.length > 1;
  const isKnownAs = (c) => c.key.startsWith('~');   // others stand for themselves only
  function shapeInProject(id) {
    const now = id && !isLink(id) ? joinProject() : null;
    if (!now || !now.own) return null;
    const bare = id.replace(/@\d+$/, '');
    return now.own.version.elements.find((e) => (e.id || drawnBy(e)) === bare) || null;
  }
  function aboutNow(now) {
    if (!projectAbout) return null;
    const element = projectAbout.id ? shapeInProject(projectAbout.id) : null;
    const component = element ? now.of.get(element) : now.components.get(projectAbout.key);
    if (!component) return null;
    const here = component.places.find((p) => p.diagram.isOpen);
    return { component, element: element || (here ? here.element : null) };
  }

  async function openProject(fromShape = true) {
    if (modals.length) return;
    await isDrawnAsWritten();
    const id = fromShape ? picked || shapeAtCursor() : null;
    const next = id && shapeInProject(id) ? { id } : null;
    if (isInProject && (!next || (projectAbout && projectAbout.id === next.id))) { closeProject(); return; }
    if (state.outline) toggleOutline();
    if (isReviewing) toggleReview();
    if (isComparing) toggleCompare();
    closeFailure();
    closeDecisions();
    if (state.layout === 'code') setLayout('split');
    isInProject = true;
    projectAbout = next;
    wholeLists = new Set();
    projectLook = '';
    projectEl.hidden = false;
    fillProject();
    if (view.auto) fitView({ animate: false });
    (projectList.querySelector('button') || projectEl).focus({ preventScroll: true });
  }
  function closeProject() {
    if (!isInProject) return;
    if (projectEl.contains(document.activeElement)) viewportEl.focus({ preventScroll: true });
    isInProject = false;
    projectAbout = null;
    projectEl.hidden = true;
    fillProject();
  }
  // The project is another one, or another diagram of it is open: all that rests on it is shown anew.
  function showProject() {
    joint = null;
    useRequirements();
    fillProject();
    fillDecisions();
    fillCompare();
    if (picked) pick(picked);
  }
  // With the panel open, it goes along with the shape that is picked.
  function followPick(id) {
    if (!isInProject || !shapeInProject(id) || (projectAbout && projectAbout.id === id)) return;
    projectAbout = { id };
    wholeLists = new Set();
    fillProject();
  }

  function fillProject() {
    findOpenDiagram();
    if (!isInProject) { markInProject(null); return; }
    let look = '', about = null;
    const now = joinProject();
    if (!project) look = `<li class="rs-offer">A project is a folder with diagrams: <code>.mmd</code> files, and Markdown files with <code>mermaid</code> blocks. They are only read, and stay on this computer. ${actLink('folder', 'Open the folder')}</li>`
      + '<li class="rv-note">You then see where else a component is drawn, what depends on it in all of them, and what your changes mean for the other diagrams.</li>';
    else if (!now) look = `<li class="rv-note">${project.progress ? `Reading diagram ${project.progress[0]} of ${project.progress[1]}…` : 'Reading the diagrams…'}</li>`;
    else {
      about = aboutNow(now);
      if (projectAbout && !about) projectAbout = null;
      look = (about ? componentPart(now, about) : projectPart(now)) + projectFoot(now);
    }
    $('project-find').hidden = !now || !!about;
    if (look !== projectLook) { projectLook = look; refill(projectList, look, projectEl); }
    markInProject(about);
  }
  function markInProject(about) {
    for (const row of projectMarks) row.classList.remove('in-finding');
    for (const g of projectGlows) g.cancel();
    projectMarks = projectGlows = [];
    if (!about || !shown || shown.src !== code.value) return;
    const own = about.component.places.filter((p) => p.diagram.isOpen).map((p) => p.element);
    projectMarks = [...new Set(own.map((e) => edLines.children[e.line - 1]))].filter(Boolean);
    for (const row of projectMarks) row.classList.add('in-finding');
    projectGlows = own.map((e) => e.id || drawnBy(e)).flatMap(drawnAs).map((el) => el.animate({ filter: [GLOW, GLOW] }, STILL));
  }

  const someDiagrams = (n) => `${n} diagram${n === 1 ? '' : 's'}`;
  const componentLink = (c) => `<button type="button" class="rv-pattern" data-act="component" data-key="${esc(c.key)}">${esc(c.title)}</button>`;
  const placeLink = ({ diagram, line }) => `<button type="button" class="pj-place" data-act="place" data-diagram="${esc(diagram.key)}" data-line="${line || ''}">${esc(diagram.isOpen ? `here${line ? `, line ${line}` : ''}` : whereIs(diagram, line))}</button>`;
  // A list with a name. One that is long shows its beginning, and says how many there are.
  const LISTED = 8;
  function projectFact(id, name, items) {
    if (!items.length) return '';
    const isAll = wholeLists.has(id) || items.length <= LISTED + 1;
    return `<dt>${name}</dt><dd><ul>${(isAll ? items : items.slice(0, LISTED)).map((item) => `<li>${item}</li>`).join('')}</ul>${isAll ? '' : `<button type="button" class="rv-pattern" data-act="whole" data-list="${id}">Show all ${items.length}</button>`}</dd>`;
  }
  const placeLinks = (list, hasVia = true) => `<span class="pj-at">${list.map((p) => `<span>${placeLink(p)}${p.via && hasVia ? ` <small>at ${esc(p.via)}</small>` : ''}</span>`).join('')}</span>`;

  function componentPart(now, { component, element }) {
    const about = aboutComponent(now, component.key);
    const { users, uses, further, decisions, rules, unlike } = about;
    const others = component.diagrams.filter((d) => !d.isOpen), title = esc(component.title);
    const said = new Set(component.places.filter((p) => p.isSaid).map((p) => p.diagram)).size;
    const words = element ? wordsOf(titleOf(element)) : '';
    const alike = now.general.get(words);
    const basis = !isKnownAs(component) ? (isGeneral(words) ? `Many things are called “${title}”, so it isn’t looked for in the other diagrams.${alike && new Set(alike.map((one) => one.diagram)).size > 1 ? ` ${someDiagrams(new Set(alike.map((one) => one.diagram)).size)} have one.` : ''} Give it a name to link it with others.` : 'It is no component by its shape, so it isn’t looked for in the other diagrams.')
      : !isShared(component) ? `No other diagram has it, as far as the names tell.${said ? ` It is named “${esc(component.id)}”.` : ''}`
      : said === component.diagrams.length ? `All ${said} diagrams name it “${esc(component.id)}”, so it is certain that it is one component.`
      : said ? `It is named “${esc(component.id)}” in ${said} of ${someDiagrams(component.diagrams.length)}. In the others it is called so, and that it is the same is a reading.`
      : 'It is taken for one component because it is called so in all of them. That is a reading: another thing can have the same name.';
    const place = (p) => ({ diagram: p.diagram, line: p.element.line });
    const facts = projectFact('in', 'Drawn in', component.places.map((p) => placeLink(place(p))))
      + projectFact('users', 'Depends on it', users.map((u) => `${componentLink(u.component)} ${esc(u.says)}${u.kind === 'through' ? '' : ' it'}${placeLinks(u.at, u.kind !== 'through')}`))
      + projectFact('further', 'Depends on it through others', further.map((f) => `${componentLink(f.component)}, through ${inWords(f.way.slice(1).map((s) => esc(s.from.title)), 4)}`))
      + projectFact('uses', 'It depends on', uses.map((u) => `It ${esc(u.says)} ${componentLink(u.component)}${placeLinks(u.at)}`))
      + projectFact('unlike', 'The diagrams don’t agree', unlike.flatMap(({ name, values }) => values.map((v) => `<b>${esc(name)}</b> is ${esc(v.value)}${placeLinks(v.places)}`)))
      + projectFact('decisions', 'Decisions', decisions.map((d) => { const adr = given.decisions.get(d.key); return `${esc(adr ? `${adr.id}: ${adr.title}` : d.id)}${placeLinks([d])}`; }))
      + projectFact('rules', 'Rules', rules.map((r) => `${esc(r.said)}${placeLinks([r])}`));
    const own = element && now.own.names.find((n) => n.targets.some((t) => t.element === element));
    const guess = isGeneral(words) ? '' : words.replace(/ /g, '-');
    const known = [...now.components.values()].filter((c) => isKnownAs(c) && c !== component).map((c) => c.id || wordsOf(c.title).replace(/ /g, '-'));
    const naming = !element ? '' : own ? `<li class="rs-offer">Line ${own.line} names it “${esc(own.id)}”. ${actLink('unname', 'Take the name out')}</li>`
      : `<li class="ad-link"><form><label>Its name in the project<input name="id" list="project-names" autocomplete="off" spellcheck="false" value="${esc(guess)}" placeholder="${esc(`orders-${words.replace(/ /g, '-') || 'service'}`)}"></label><button type="submit" class="btn btn-soft">Name it</button><datalist id="project-names">${[...new Set(known)].slice(0, 400).map((id) => `<option value="${esc(id)}"></option>`).join('')}</datalist></form></li>`
        + '<li class="rv-note">The name counts in place of what is written on the shape. So it links shapes that are called something else, and keeps apart those that are only called the same. It is written into this diagram, as a comment.</li>';
    return `<li class="rv-note rc-head">About <b class="ad-about">${title}</b>${others.length ? `, in ${others.length === component.diagrams.length ? '' : 'this and '}${others.length === component.diagrams.length ? someDiagrams(others.length) : `${others.length} other diagram${others.length === 1 ? '' : 's'}`}` : ''}. ${actLink('all', 'All components')}</li>`
      + `<li class="rv-note">${basis}</li><li class="pj-facts"><dl class="ad-facts">${facts}</dl></li>`
      + (users.length || uses.length ? '<li class="rv-note">An arrow is read as a call: who calls depends on what is called. This is about the drawings, and not about how the system is built.</li>' : '')
      + `<li class="cp-choices">${isShared(component) || users.length ? '<button type="button" class="btn btn-soft" data-act="copy">Copy as Markdown</button>' : ''}</li>` + naming;
  }

  function projectPart(now) {
    const all = [...now.components.values()].filter(isKnownAs);
    const word = projectSearch.value.trim().toLowerCase();
    const shared = all.filter(isShared);
    const list = (word ? all.filter((c) => [c.title, c.id, ...c.places.map((p) => titleOf(p.element))].some((one) => one.toLowerCase().includes(word))) : shared).sort((a, b) => b.diagrams.length - a.diagrams.length || a.title.localeCompare(b.title, 'en'));
    const isAll = wholeLists.has('all') || list.length <= 60;
    const row = (c) => {
      const n = new Set((now.into.get(c.key) || []).map((need) => now.of.get(need.who).key)).size;
      return `<li class="rv-item" data-row="${esc(c.key)}"><button type="button" class="rv-row" data-act="component" data-key="${esc(c.key)}"><span class="rv-basis cp-chip">${someDiagrams(c.diagrams.length)}</span><span class="rv-text"><b>${esc(c.title)}</b><small>${[n ? `${n} depend${n === 1 ? 's' : ''} on it` : 'Nothing depends on it', c.places.some((p) => p.diagram.isOpen) && isShared(c) ? 'also in this diagram' : ''].filter(Boolean).join(', ')}</small></span></button></li>`;
    };
    const differs = word ? [] : shared.flatMap((c) => unlikeIn(c).map((one) => ({ c, ...one })));
    const vague = word ? [] : [...now.general].map(([words, places]) => [titleOf(places[0].element), new Set(places.map((p) => p.diagram)).size]).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);
    const isChanged = isFlowchart(shown ? shown.type : '') && state.savedToDisk && !!state.savedText.trim() && state.savedText !== code.value && now.from.length > (openKey ? 1 : 0);
    return (isChanged ? `<li class="rs-offer">This diagram was changed since it was saved. ${actLink('changes', 'What that means for the others')}</li>` : '')
      + (differs.length ? `<li class="rv-part">The diagrams don’t agree</li>${differs.map(({ c, name, values }) => `<li class="rv-item" data-row="?${esc(`${c.key} ${name}`)}"><button type="button" class="rv-row" data-act="component" data-key="${esc(c.key)}"><span class="rv-basis cp-chip" data-tone="likely">Differs</span><span class="rv-text"><b>${esc(`${c.title}: ${name}`)}</b><small>${esc(inWords(values.map((v) => v.value), 4))}</small></span></button></li>`).join('')}` : '')
      + `<li class="rv-part">${word ? 'Found' : 'In two or more diagrams'}</li>`
      + (list.length ? (isAll ? list : list.slice(0, 50)).map(row).join('') : `<li class="rv-note">${word ? 'No component is called so.' : 'No name is in two diagrams.'}</li>`)
      + (isAll ? '' : `<li class="rv-note"><button type="button" class="rv-pattern" data-act="whole" data-list="all">Show all ${list.length}</button></li>`)
      + (word || all.length === shared.length ? '' : `<li class="rv-note">${all.length - shared.length} other${all.length - shared.length === 1 ? ' is' : 's are'} in one diagram only. The search finds them as well.</li>`)
      + (vague.length ? `<li class="rv-note">Not told apart, as many things are called so: ${esc(inWords(vague.map(([title, n]) => `“${title}” (${someDiagrams(n)})`), 8))}. Pick one in its diagram, and give it a name.</li>` : '');
  }
  function projectFoot(now) {
    const { name, handle, at, isFresh, diagrams, unread, others, partial, left } = project;
    const when = new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    const { large = 0, unread: held = 0, deep = 0, isCut = false } = left || {};
    const some = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
    const names = [...now.diagrams.flatMap((d) => d.names.filter((n) => n.why).map((n) => `${d.isOpen ? `Line ${n.line}` : whereIs(d, n.line)} names no component: ${n.why}.`))];
    const notes = [
      now.shown && !openKey && now.own && 'The open diagram isn’t one of them, as far as can be told. It is looked at together with them.',
      !now.shown && 'The open diagram can’t be drawn now, so it counts as it was in the folder.',
      isCut && `Only a part of the folder was read, as there are more than ${PROJECT_FILES.entries.toLocaleString('en-US')} entries or ${PROJECT_FILES.files.toLocaleString('en-US')} files with diagrams in it.`,
      large && `${some(large, 'file')} of more than 2 MB ${large === 1 ? 'was' : 'were'} left out.`, held && `${some(held, 'file')} couldn’t be read.`,
      deep && `${some(deep, 'folder')} more than ${PROJECT_FILES.depth} deep ${deep === 1 ? 'was' : 'were'} left out.`,
      unread.length && `Mermaid can’t read ${some(unread.length, 'diagram')}, so ${unread.length === 1 ? 'it isn’t' : 'they aren’t'} looked at: ${inWords(unread.map((d) => whereIs(d, d.line)), 6)}.`,
      partial.length && `A line is missing from the drawing of ${inWords(partial.map((d) => whereIs(d)), 6)}, so there can be more than is told here.`,
      others.length && `${some(others.length, 'diagram')} of other types ${others.length === 1 ? 'isn’t' : 'aren’t'} looked at: only flowcharts, sequence, C4 and architecture diagrams have components.`,
      ...names
    ].filter(Boolean);
    return notes.map((note) => `<li class="rv-note">${esc(note)}</li>`).join('')
      + `<li class="rs-offer">${someDiagrams(diagrams.length)} from “${esc(name)}”${isFresh ? '' : `, as they were on ${when}`}. ${handle && !isFresh ? `${actLink('reread', 'Read again')} ` : ''}${actLink('folder', 'Open another')} ${actLink('no-folder', 'Close it')}</li>`;
  }

  // All about a component, for a pull request or a review.
  function componentReport(now, component) {
    const { users, uses, further, decisions, rules, unlike } = aboutComponent(now, component.key);
    const plain = (text) => String(text).replace(/\s+/g, ' ').trim().replace(/[\\`*_[\]<>|#~]/g, '\\$&');
    const at = (list) => list.map((p) => plain(p.diagram.isOpen ? `${ownName()}${p.line ? `, line ${p.line}` : ''}` : whereIs(p.diagram, p.line)) + (p.via ? `, drawn at ${plain(p.via)}` : '')).join('; ');
    const part = (title, rows) => (rows.length ? [`## ${title}`, '', ...rows.map((row) => `- ${row}`), ''] : []);
    const isSaid = component.places.every((p) => p.isSaid);
    return [
      `# ${plain(component.title)} in ${plain(project.name)}`, '', `From ${someDiagrams(now.diagrams.length)}, on ${isoToday()}. ${isSaid ? `All name it “${plain(component.id)}”.` : 'That it is one component is a reading of its name where no comment says so.'}`, '',
      ...part('Drawn in', component.places.map((p) => at([{ diagram: p.diagram, line: p.element.line }]))),
      ...part('Depends on it', users.map((u) => `**${plain(u.component.title)}** ${plain(u.says)}${u.kind === 'through' ? '' : ' it'} (${at(u.at)})`)),
      ...part('Depends on it through others', further.map((f) => `**${plain(f.component.title)}**, through ${plain(inWords(f.way.slice(1).map((s) => s.from.title), 6))} (${at(f.way)})`)),
      ...part('It depends on', uses.map((u) => `It ${plain(u.says)} **${plain(u.component.title)}** (${at(u.at)})`)),
      ...part('Said differently', unlike.map(({ name, values }) => `${plain(name)}: ${values.map((v) => `${plain(v.value)} (${at(v.places)})`).join(', ')}`)),
      ...part('Decisions', decisions.map((d) => { const adr = given.decisions.get(d.key); return `${plain(adr ? `${adr.id}: ${adr.title}` : d.id)} (${at([d])})`; })),
      ...part('Rules', rules.map((r) => `${plain(r.said)} (${at([r])})`)),
      'An arrow is read as a call. This is about the drawings, and can’t tell whether the system is built that way.', ''
    ].join('\n');
  }

  // Opens another diagram of the project, at a line, and stays at the same component.
  async function openFromProject(diagram, line) {
    const about = aboutNow(joinProject());
    if (!(await confirmDiscard(`Opening ${diagram.file}`))) return;
    const agreed = code.value;
    let file = null;
    try {
      if (diagram.handle && await mayRead(project.handle, true)) file = await diagram.handle.getFile();
    } catch (_) { /* what was read of it is there */ }
    const kept = project.files.find((one) => one.name === diagram.file);
    const handle = file ? diagram.handle : null;
    if (!file) file = new File([kept.text], kept.name.replace(/^.*\//, ''), { lastModified: kept.at });
    const turn = docTurn;
    await readFileInto(file, handle, agreed, (blocks) => blocks.find((b) => b.at === diagram.block && b.source === diagram.source) || (blocks.filter((b) => b.source === diagram.source).length === 1 ? blocks.find((b) => b.source === diagram.source) : null));
    if (docTurn === turn) return;
    if (about && isInProject) projectAbout = { key: about.component.key };
    if (line) jumpToLine(line);
  }

  projectList.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button[data-act]') : null;
    if (!b) return;
    const { act } = b.dataset;
    if (act === 'folder') openProjectFolder();
    else if (act === 'no-folder') forgetProject();
    else if (act === 'reread') rereadProject(true).then((isRead) => { if (!isRead) toast('The browser didn’t allow reading the folder. Open it again.', 'info'); });
    else if (act === 'all') { projectAbout = null; wholeLists = new Set(); fillProject(); projectSearch.focus({ preventScroll: true }); }
    else if (act === 'whole') { wholeLists.add(b.dataset.list); fillProject(); }
    else if (act === 'component') {
      projectAbout = { key: b.dataset.key };
      wholeLists = new Set();
      fillProject();
      projectList.scrollTop = 0;
      (projectList.querySelector('button') || projectEl).focus({ preventScroll: true });
      const about = aboutNow(joinProject());
      if (about && about.element) showArea(drawnAs(about.element.id || drawnBy(about.element)), false, true);
    } else if (act === 'place') {
      const now = joinProject(), diagram = now && now.diagrams.find((d) => d.key === b.dataset.diagram), line = Number(b.dataset.line);
      if (!diagram) return;
      if (!diagram.isOpen) openFromProject(diagram, line);
      else if (line) { if (state.layout === 'preview') setLayout('split'); jumpToLine(line); }
    } else if (act === 'unname') {
      const now = joinProject(), { element } = aboutNow(now);
      const own = now.own.names.find((n) => n.targets.some((t) => t.element === element));
      projectAbout = { id: element.id || drawnBy(element) };
      dropComment(own.start);
    } else if (act === 'changes') { if (!isComparing) toggleCompare(); compareWithSaved(); }
    else if (act === 'copy') { const now = joinProject(); copyText(componentReport(now, aboutNow(now).component), 'Copied as Markdown'); }
  });
  projectList.addEventListener('submit', (e) => {
    e.preventDefault();
    const about = aboutNow(joinProject()), id = e.target.elements.id.value.replace(/["\s]+/g, ' ').trim();
    if (!about || !about.element) return;
    if (!wordsOf(id)) { toast('Type a name first, such as payment-service', 'info'); return; }
    const { element } = about, called = calledSo(element);
    projectAbout = { id: element.id || drawnBy(element) };
    addComment(`component: ${/\sfor\s/i.test(` ${id} `) ? `"${id}"` : id} for ${inQuotes(called)}`, `Named “${id}”, in a comment in the diagram`);
  });
  projectSearch.addEventListener('input', () => { wholeLists.delete('all'); fillProject(); });
  $('project-close').addEventListener('click', closeProject);
  $('shape-project').addEventListener('click', () => { if (isInProject) followPick(picked); else openProject(); });

  /* ============================================================
     ALTERNATIVES — which way to build it, and what that hangs on
     ============================================================ */
  // The user rates alternatives by criteria. What is mandatory rules out, and the rest is put in an order by weight.
  // No total is ever shown, as it would look more exact than ratings are: what is said is who comes first, on which
  // criteria that rests, and which single change would turn it around. A rating can hang on a condition that nobody
  // has answered yet. Then the result is worked out both ways, and never for one of them in silence.
  //   { title, need, options: [name], conditions: [{ text, holds, check }], criteria: [{ name, better, weight, least, cells }] }
  // `holds` is 'yes', 'no' or '' when it is open, `better` is 'more', 'less' or 'yes', and `weight` is 0 to 5 or 'must'.
  // A cell is { level, on, other, why }: its level, or with `on`, the level when that condition holds, and else.
  const GRADES = ['low', 'low–medium', 'medium', 'medium–high', 'high'];
  const MAX_OPTIONS = 6, MAX_CRITERIA = 20, MAX_CONDITIONS = 6;
  const gradesOf = (c) => (c.better === 'yes' ? ['no', 'yes'] : GRADES);
  const goodness = (c, level) => (c.better === 'yes' ? (level === 'yes' ? 4 : 0) : c.better === 'less' ? 4 - GRADES.indexOf(level) : GRADES.indexOf(level));
  const leastOf = (c) => (c.better === 'yes' ? 'yes' : c.least);
  const doesCount = (c) => c.weight !== 0;
  // The names, with a stand-in for those that have none, and a number when two are the same.
  function namesFor(list, what) {
    const all = list.map((name, i) => name.replace(/\s+/g, ' ').trim() || `${what} ${i + 1}`);
    return all.map((name, i) => { const n = all.slice(0, i).filter((one) => one.toLowerCase() === name.toLowerCase()).length; return n ? `${name} (${n + 1})` : name; });
  }
  const optionNames = (a) => namesFor(a.options, 'Alternative');
  const criterionNames = (a) => namesFor(a.criteria.map((c) => c.name), 'Criterion');
  const conditionNames = (a) => namesFor(a.conditions.map((q) => q.text), 'Condition');
  const holdsOf = (words, holds) => `“${words}” ${holds ? 'holds' : 'doesn’t hold'}`;

  // What comes out when the conditions are as in `holds`, a list of true and false.
  function outcomeOf(a, holds) {
    const gradeOf = (c, i) => { const { level, on, other } = c.cells[i]; return goodness(c, on === null || holds[on] ? level : other); };
    const out = a.options.map((_, i) => a.criteria.some((c) => c.weight === 'must' && gradeOf(c, i) < goodness(c, leastOf(c))));
    const score = a.options.map((_, i) => a.criteria.reduce((sum, c) => sum + (c.weight === 'must' ? 0 : c.weight * gradeOf(c, i)), 0));
    const order = [];   // [[the first, or all that are even there], [the next], …]
    for (const i of a.options.map((_, i) => i).filter((i) => !out[i]).sort((x, y) => score[y] - score[x] || x - y)) {
      if (order.length && score[order[order.length - 1][0]] === score[i]) order[order.length - 1].push(i); else order.push([i]);
    }
    return { out, order, gradeOf };
  }
  // The ratings that are missing among those that count: [criterion, option].
  const unratedIn = (a) => a.criteria.flatMap((c, k) => (doesCount(c) ? c.cells.flatMap((cell, i) => (cell.level && (cell.on === null || cell.other) ? [] : [[k, i]])) : []));
  // All cases of the conditions that are open, put together where the same comes out:
  // [{ when: [[condition, holds]], order, out, worlds }], where `worlds` are the outcomes that belong to a case.
  function casesFor(a) {
    const isUsed = a.conditions.map((_, q) => a.criteria.some((c) => doesCount(c) && c.cells.some((cell) => cell.on === q)));
    const open = a.conditions.map((_, q) => q).filter((q) => isUsed[q] && !a.conditions[q].holds);
    const worlds = Array.from({ length: 1 << open.length }, (_, bits) => outcomeOf(a, a.conditions.map((q, i) => (open.includes(i) ? !!(bits >> open.indexOf(i) & 1) : q.holds === 'yes'))));
    const keys = worlds.map(({ order, out }) => JSON.stringify([order, out]));
    const known = new Map();
    // Asks for one condition after the other, in the order that leaves the fewest cases.
    const split = (mask, value) => {
      const id = mask * 64 + value;
      if (known.has(id)) return known.get(id);
      const own = keys.map((_, bits) => bits).filter((bits) => (bits & mask) === value);
      let best = null;
      if (own.every((bits) => keys[bits] === keys[own[0]])) best = [{ mask, value, own }];
      else for (let i = 0; i < open.length; i++) if (!(mask >> i & 1)) { const both = [...split(mask | 1 << i, value | 1 << i), ...split(mask | 1 << i, value)]; if (!best || both.length < best.length) best = both; }
      known.set(id, best);
      return best;
    };
    return split(0, 0).map(({ mask, value, own }) => ({ when: open.map((q, i) => [q, !!(value >> i & 1)]).filter((_, i) => mask >> i & 1), order: worlds[own[0]].order, out: worlds[own[0]].out, worlds: own.map((bits) => worlds[bits]) }));
  }
  // On which criteria option `i` is ahead of `j` in a case, the ones that weigh most first, and on which behind. Where
  // that hangs on something that is open, it is only perhaps so, or can go either way.
  function sidesOf(a, { worlds }, i, j) {
    const sides = { ahead: [], perhapsAhead: [], behind: [], perhapsBehind: [], either: [] };
    a.criteria.forEach((c, k) => {
      if (c.weight === 'must' || !c.weight) return;
      const by = worlds.map((w) => c.weight * (w.gradeOf(c, i) - w.gradeOf(c, j)));
      if (by.every((d) => !d)) return;
      sides[by.every((d) => d > 0) ? 'ahead' : by.every((d) => d < 0) ? 'behind' : by.every((d) => d >= 0) ? 'perhapsAhead' : by.every((d) => d <= 0) ? 'perhapsBehind' : 'either'].push({ k, by: Math.max(...by.map(Math.abs)) });
    });
    for (const list of Object.values(sides)) list.sort((x, y) => y.by - x.by || x.k - y.k);
    return sides;
  }
  const firstOf = (a) => [...new Set(casesFor(a).map(({ order }) => JSON.stringify(order[0] || [])))];
  // The single changes after which another one comes first: { text, then }. Each condition the other way, each weight
  // up or down to where it matters, each rating by one step, and what is mandatory taken as only very important.
  function whatTurns(a) {
    const base = firstOf(a);
    if (base.length > 1) return null;   // that hangs on what is open
    const [options, criteria, conditions] = [optionNames(a), criterionNames(a), conditionNames(a)];
    const found = [];
    const tries = (text, change) => {
      const other = { ...a, criteria: a.criteria.map((c) => ({ ...c, cells: c.cells.map((cell) => ({ ...cell })) })), conditions: a.conditions.map((q) => ({ ...q })) };
      change(other);
      const then = firstOf(other);
      if (then.length === 1 && then[0] === base[0]) return false;
      const first = then.length === 1 ? JSON.parse(then[0]) : null;
      found.push({ text, then: !first ? 'it hangs on what is open' : !first.length ? 'none of them is left' : first.length === 1 ? `${options[first[0]]} comes first` : `${inWords(first.map((i) => options[i]))} are even` });
      return true;
    };
    a.conditions.forEach((q, i) => { if (q.holds) tries(holdsOf(conditions[i], q.holds === 'no'), (o) => { o.conditions[i].holds = q.holds === 'yes' ? 'no' : 'yes'; }); });
    a.criteria.forEach((c, k) => {
      if (c.weight === 'must') tries(`“${criteria[k]}” were very important instead of mandatory`, (o) => { o.criteria[k].weight = 5; });
      else for (const weight of [0, 1, 2, 3, 4, 5].filter((w) => w !== c.weight && c.weight).sort((x, y) => Math.abs(x - c.weight) - Math.abs(y - c.weight) || y - x)) if (tries(weight ? `“${criteria[k]}” had a weight of ${weight} instead of ${c.weight}` : `“${criteria[k]}” didn’t count`, (o) => { o.criteria[k].weight = weight; })) break;
    });
    // Between those that are even, each step tips it.
    if (JSON.parse(base[0]).length > 1) { if (a.criteria.some((c) => c.weight !== 'must' && c.weight)) found.push({ text: 'any rating of theirs that has a weight were a step higher or lower', then: 'they aren’t even any more' }); return found; }
    a.criteria.forEach((c, k) => {
      const grades = gradesOf(c);
      if (doesCount(c)) c.cells.forEach((cell, i) => {
        // The part of a rating that counts now. When its condition is open, each part on its own.
        const parts = cell.on === null ? ['level'] : { yes: ['level'], no: ['other'], '': ['level', 'other'] }[a.conditions[cell.on].holds];
        for (const part of parts) for (const step of [1, -1]) {
          const level = grades[grades.indexOf(cell[part]) + step];
          if (level) tries(`“${criteria[k]}” were ${level} instead of ${cell[part]} for ${options[i]}`, (o) => { o.criteria[k].cells[i][part] = level; });
        }
      });
    });
    return found;
  }
  // What is worth a second look in the table itself.
  function doubtsIn(a) {
    const [options, criteria] = [optionNames(a), criterionNames(a)];
    const notes = [];
    const worlds = casesFor(a).flatMap((one) => one.worlds);
    const all = a.options.map((_, i) => i);
    const counted = a.criteria.map((c, k) => ({ c, k })).filter(({ c }) => c.weight !== 'must' && c.weight);
    // Two criteria that order the alternatives alike, and speak of the same thing or rate them all the same.
    const wordsOf = (name) => new Set((name.toLowerCase().match(/\p{L}{6,}/gu) || []));
    counted.forEach(({ c, k }, n) => {
      for (const { c: d, k: l } of counted.slice(n + 1)) {
        const pairs = worlds.flatMap((w) => all.flatMap((i) => all.filter((j) => j > i).map((j) => [w.gradeOf(c, i) - w.gradeOf(c, j), w.gradeOf(d, i) - w.gradeOf(d, j)])));
        if (pairs.some(([x, y]) => x * y < 0) || !pairs.some(([x, y]) => x * y > 0)) continue;
        const isSame = all.length > 2 && worlds.every((w) => all.every((i) => w.gradeOf(c, i) === w.gradeOf(d, i)));
        const other = wordsOf(criteria[l]);
        if (isSame || [...wordsOf(criteria[k])].some((word) => other.has(word))) notes.push(`“${criteria[k]}” and “${criteria[l]}” ${isSame ? 'rate all alternatives alike' : 'may speak of the same need'}. If they are one need, it counts twice.`);
      }
    });
    // One that has nothing over another.
    const rated = a.criteria.filter(doesCount);
    for (const i of all) {
      const over = all.find((j) => j !== i && worlds.every((w) => rated.every((c) => w.gradeOf(c, j) >= w.gradeOf(c, i))) && worlds.some((w) => rated.some((c) => w.gradeOf(c, j) > w.gradeOf(c, i))));
      if (over !== undefined) notes.push(`${options[i]} is nowhere better than ${options[over]}.`);
    }
    return notes;
  }

  /* ---------- In words ---------- */
  const levelsOf = (a, k, i) => {
    const { level, on, other } = a.criteria[k].cells[i];
    const holds = on === null ? 'yes' : a.conditions[on].holds;
    return holds === 'yes' ? level : holds === 'no' ? other : level === other ? level : `${level} or ${other}`;
  };
  const mustWords = (c) => (c.better === 'yes' ? 'has to be yes' : c.better === 'less' ? `has to be ${c.least === 'low' ? 'low' : `at most ${c.least}`}` : `has to be ${c.least === 'high' ? 'high' : `at least ${c.least}`}`);
  // What rules an option out: [{ i, text }], also when that hangs on a condition that is open.
  function ruledOut(a) {
    const [options, criteria, conditions] = [optionNames(a), criterionNames(a), conditionNames(a)];
    return a.options.flatMap((_, i) => {
      const always = [], when = [];
      a.criteria.forEach((c, k) => {
        if (c.weight !== 'must') return;
        const { level, on, other } = c.cells[i];
        const fails = (one) => goodness(c, one) < goodness(c, leastOf(c));
        const holds = on === null ? 'yes' : a.conditions[on].holds;
        const [ifSo, ifNot] = [fails(level), fails(other)];
        const says = (one) => `“${criteria[k]}” is ${one}, and ${mustWords(c)}`;
        if (holds === 'yes' ? ifSo : holds === 'no' ? ifNot : ifSo && ifNot) always.push(says(holds === 'no' ? other : level));
        else if (!holds && (ifSo || ifNot)) when.push(`if ${holdsOf(conditions[on], ifSo)}: then ${says(ifSo ? level : other)}`);
      });
      return always.length ? [{ i, text: `${options[i]} is out: ${always.join('. ')}.` }] : when.length ? [{ i, text: `${options[i]} is out ${when.join(', or ')}.` }] : [];
    });
  }
  const orderWords = (a, { order }) => {
    const names = optionNames(a);
    if (!order.length) return 'None of them meets all that is mandatory.';
    const said = order.map((group) => inWords(group.map((i) => names[i])));
    if (order.length === 1) return order[0].length === 1 ? `Only ${said[0]} is left.` : `${said[0]} are even.`;
    return `${said[0]} ${order[0].length === 1 ? 'comes' : 'are even, and come'} first, then ${said.slice(1).join(', then ')}.`;
  };
  const whenWords = (a, when) => { const names = conditionNames(a); return `If ${when.map(([q, holds]) => holdsOf(names[q], holds)).join(' and ')}`; };
  // Why the first one is ahead of the next, or why two are even.
  function reasonsFor(a, one) {
    const [first, against] = one.order.flat();
    if (against === undefined) return '';
    const names = optionNames(a), criteria = criterionNames(a);
    const sides = sidesOf(a, one, first, against);
    // As the conditions are in this case.
    const here = { ...a, conditions: a.conditions.map((q, i) => { const own = one.when.find(([n]) => n === i); return own ? { ...q, holds: own[1] ? 'yes' : 'no' } : q; }) };
    const list = (of) => inWords(of.map(({ k }) => `${criteria[k]} (${levelsOf(here, k, first)} against ${levelsOf(here, k, against)})`));
    const said = [['ahead', ' of', sides.ahead, sides.perhapsAhead], ['behind', '', sides.behind, sides.perhapsBehind]].filter(([, , is, may]) => is.length || may.length)
      .map(([word, of, is, may], n) => `${word}${n ? '' : `${of} ${names[against]}`} ${[is.length && `on ${list(is)}`, may.length && `perhaps on ${list(may)}`].filter(Boolean).join(', and ')}`);
    const either = sides.either.length ? `Between ${names[first]} and ${names[against]}, ${list(sides.either)} can go either way.` : '';
    return [said.length ? `${names[first]} is ${said.join(', but ')}.` : either ? '' : `${names[first]} and ${names[against]} are rated alike in all that counts.`, either].filter(Boolean).join(' ');
  }

  /* ---------- As an ADR, and back ---------- */
  const UNRATED = 'not rated';
  const inMarkdown = (text) => text.replace(/\s+/g, ' ').trim().replace(/[\\|<`*_[\]]/g, '\\$&');
  const fromMarkdown = (text) => text.replace(/\\([\\|<`*_[\]#=~-])/g, '$1').trim();
  const paragraphs = (text) => text.trim().split('\n').map((line) => inMarkdown(line).replace(/^(#|-{3,}|={3,}|~{3,})/, '\\$1')).join('\n');
  const asSentence = (text) => { const t = inMarkdown(text); return !t || /[.!?…]$/.test(t) ? t : `${t}.`; };
  // The draft. `chosen` is the option that is proposed, or null when none is yet. `id` is as in ADR-0015, or empty.
  function draftDecision(a, chosen, id = '') {
    const [options, criteria, conditions] = [optionNames(a).map(inMarkdown), criterionNames(a), conditionNames(a)];
    const cases = casesFor(a);
    const words = (one) => `${one.when.length ? `${whenWords(a, one.when)}: ` : ''}${orderWords(a, one)}`;
    const reasons = (one) => reasonsFor(a, one);
    const all = cases.map((one) => inMarkdown(`${words(one)} ${reasons(one)}`));
    const isFirst = chosen !== null && cases.every(({ order }) => order.length && order[0].length === 1 && order[0][0] === chosen);
    const isOnly = isFirst && cases.every(({ order }) => order.length === 1);
    const isOut = chosen !== null && ruledOut(a).find(({ i }) => i === chosen);
    const outcome = chosen === null ? ['No option is chosen yet.', ...all]
      : isFirst ? [`Chosen option: "${options[chosen]}", because it ${isOnly ? 'is the only one that meets what is mandatory' : 'comes first in the comparison below'}. ${[...new Set(cases.map((one) => inMarkdown(reasons(one))))].join(' ')}`.trim()]
      : [`Chosen option: "${options[chosen]}".`, isOut ? inMarkdown(isOut.text) : '', `In the comparison below, it isn’t the first${cases.length > 1 ? ' in every case' : ''}:`, ...all, 'Say here why it is chosen all the same.'].filter(Boolean);
    const turns = whatTurns(a);
    const levelWords = ({ level, on, other }) => (on === null ? level || UNRATED : `${level || UNRATED} if ${on + 1}, else ${other || UNRATED}`);
    const why = (k, i) => `${levelsOf(a, k, i) || UNRATED}.${a.criteria[k].cells[i].why.trim() ? ` ${asSentence(a.criteria[k].cells[i].why)}` : ''}`;
    // Good and bad in what counts, for the one that is proposed.
    const effect = chosen === null ? [] : a.criteria.map((c, k) => {
      if (!doesCount(c)) return '';
      const grades = levelsOf(a, k, chosen).split(' or ').map((level) => goodness(c, level));
      return `* ${grades.every((g) => g >= 3) ? 'Good' : grades.every((g) => g <= 1) ? 'Bad' : 'Neutral'}: ${inMarkdown(criteria[k])}, ${why(k, chosen)}`;
    }).filter(Boolean);
    // What it rests on: the conditions after which another one would be first, or all when it isn't the first itself.
    // One that can be checked in a diagram goes in as its check.
    const isNeeded = (q) => !isFirst || JSON.stringify(firstOf({ ...a, conditions: a.conditions.map((one) => (one === q ? { ...q, holds: q.holds === 'yes' ? 'no' : 'yes' } : one)) })) !== JSON.stringify(firstOf(a));
    const rests = a.conditions.map((q, i) => ({ q, name: conditions[i] })).filter(({ q }) => q.holds && isNeeded(q)).map(({ q, name }) => (q.holds === 'no' ? `Not so: ${name}` : q.check.trim() && readCheck(q.check) ? q.check.trim() : name));
    const weightWords = (weight) => (weight ? `weight ${weight} of 5` : 'doesn’t count');
    const row = (cells) => `| ${cells.join(' | ')} |`;
    return [
      '---', 'status: proposed', `date: ${isoToday()}`, ...(rests.length ? ['assumes:', ...rests.map((text) => `  - ${JSON.stringify(text)}`)] : []), '---', '',
      `# ${id ? `${id}: ` : ''}${inMarkdown(a.title) || 'Choose between the alternatives'}`, '',
      '## Context and Problem Statement', '', a.need.trim() ? paragraphs(a.need) : 'Say here what has to be decided, and why.', '',
      '## Decision Drivers', '', ...a.criteria.map((c, k) => `* ${inMarkdown(criteria[k])}: ${c.weight === 'must' ? `mandatory, ${mustWords(c)}` : weightWords(c.weight)}`), '',
      '## Considered Options', '', ...options.map((name) => `* ${name}`), '',
      '## Decision Outcome', '', outcome.join('\n\n'), '',
      ...(effect.length ? ['### Consequences', '', ...effect, ''] : []),
      '## Comparison of the Options', '',
      row(['Criterion', 'Better', 'Importance', ...options]), row(['---', '---', '---', ...options.map(() => '---')]),
      ...a.criteria.map((c, k) => row([inMarkdown(criteria[k]), c.better, c.weight === 'must' ? `mandatory: ${leastOf(c)}` : String(c.weight), ...c.cells.map(levelWords)])), '',
      ...a.conditions.map((q, i) => `${i + 1}. ${inMarkdown(conditions[i])}: **${q.holds || 'open'}**${q.check.trim() ? ` (check: ${inMarkdown(q.check)})` : ''}`), ...(a.conditions.length ? [''] : []),
      ...(turns && turns.length ? ['### What would change it', '', ...turns.map(({ text, then }) => `* If ${inMarkdown(text)}: ${inMarkdown(then)}`), ''] : []),
      '## Pros and Cons of the Options', '',
      ...options.flatMap((name, i) => [`### ${name}`, '', ...a.criteria.map((c, k) => `* ${inMarkdown(criteria[k])}, ${why(k, i)}`), ''])
    ].join('\n').trimEnd() + '\n';
  }
  // The comparison in an ADR, from its table, or null when there is none. The table is what counts, so that it can be
  // changed by hand as well. `unread` is how many of its entries aren't understood; they are left open. `isCut` is
  // true when it has more criteria than fit.
  function readComparison(text) {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    const at = lines.findIndex((line) => TABLE_HEAD.test(line));
    if (at < 0) return null;
    const cellsIn = (line) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(fromMarkdown);
    const options = cellsIn(lines[at]).slice(3);
    if (options.length < 2 || options.length > MAX_OPTIONS) return null;
    let unread = 0, n = at + 2;
    const criteria = [];
    for (; n < lines.length && /^\s*\|/.test(lines[n]) && criteria.length < MAX_CRITERIA; n++) {
      const [name = '', better = '', importance = '', ...levels] = cellsIn(lines[n]);
      const c = { name, better: /^(?:less|yes)$/i.test(better) ? better.toLowerCase() : 'more', weight: 3, least: 'high', cells: [] };
      if (!/^(?:more|less|yes)$/i.test(better)) unread++;
      const [, least = ''] = /^mandatory(?::\s*(.+))?$/i.exec(importance) || [];
      const levelIn = (word) => { const own = word.trim().toLowerCase().replace(/\s*[-‐‑—]\s*/g, '–'); if (gradesOf(c).includes(own)) return own; if (own !== UNRATED) unread++; return ''; };
      if (/^mandatory/i.test(importance)) { c.weight = 'must'; if (c.better !== 'yes') c.least = levelIn(least) || 'high'; } else if (/^[0-5]$/.test(importance)) c.weight = Number(importance); else unread++;
      c.cells = options.map((_, i) => {
        const [, level, on, other] = /^(.+?) if (\d), else (.+)$/i.exec(levels[i] || '') || [];
        return on ? { level: levelIn(level), on: Number(on) - 1, other: levelIn(other), why: '' } : { level: levelIn(levels[i] || ''), on: null, other: '', why: '' };
      });
      criteria.push(c);
    }
    if (!criteria.length) return null;
    const isCut = n < lines.length && /^\s*\|/.test(lines[n]);
    const conditions = [];
    for (; n < lines.length && !/^#/.test(lines[n]); n++) {
      const m = /^\d+\.\s+(.*): \*\*(yes|no|open)\*\*(?: \(check: (.*)\))?\s*$/i.exec(lines[n]);
      if (m && conditions.length < MAX_CONDITIONS) conditions.push({ text: fromMarkdown(m[1]), holds: /open/i.test(m[2]) ? '' : m[2].toLowerCase(), check: fromMarkdown(m[3] || '') });
    }
    for (const c of criteria) for (const cell of c.cells) if (cell.on !== null && !conditions[cell.on]) { unread++; cell.on = null; cell.other = ''; }
    // The reasons, under the heading of each option.
    const start = lines.findIndex((line) => /^##\s+Pros and Cons/i.test(line));
    let option = -1;
    for (const line of start < 0 ? [] : lines.slice(start + 1)) {
      if (/^##\s/.test(line)) break;
      if (/^###\s/.test(line)) { option = options.indexOf(fromMarkdown(line.replace(/^###\s+/, ''))); continue; }
      const own = option >= 0 && /^\*\s/.test(line) ? fromMarkdown(line.slice(2)) : '';
      const c = own && criteria.find((one) => own.startsWith(`${one.name}, `));
      if (c) c.cells[option].why = own.slice(c.name.length + 2).replace(/^[^.]*\.\s*/, '').replace(/([^.])\.$/, '$1');
    }
    const under = (heading) => { const i = lines.findIndex((line) => heading.test(line)); if (i < 0) return ''; const end = lines.findIndex((line, k) => k > i && /^#{1,3}\s/.test(line)); return lines.slice(i + 1, end < 0 ? undefined : end).map(fromMarkdown).join('\n').trim(); };
    const need = under(/^##\s+Context and Problem Statement/i);
    const title = fromMarkdown((lines.find((line) => /^#\s/.test(line)) || '').replace(/^#\s+/, '')).replace(/^(?:adr[-_ #]*)?\d+\s*[.:–—-]\s*/i, '');
    return { comparison: { title, need: need === 'Say here what has to be decided, and why.' ? '' : need, options, conditions, criteria }, unread, isCut };
  }

  /* ---------- Where to start ---------- */
  const asCells = (rows) => rows.map(([level, why, on = null, other = '']) => ({ level, on, other, why }));
  const START_COMPARISON = () => ({
    title: 'Run work in the background',
    need: 'Work such as sending receipts has to go on after the answer to the user, and must not be lost when a process stops.',
    options: ['In-memory queue', 'Database-backed queue', 'Message broker'],
    conditions: [{ text: 'The broker is set up to be durable', holds: '', check: '"Message broker" must declare durable = yes' }, { text: 'There is a database already', holds: '', check: '' }],
    criteria: [
      { name: 'Restart durability', better: 'more', weight: 'must', least: 'high', cells: asCells([['low', 'What waits is lost when the process stops'], ['high', 'Each piece of work is a row, kept like all other data'], ['high', 'Only with durable queues and messages that are stored', 0, 'low']]) },
      { name: 'Infrastructure overhead', better: 'less', weight: 3, least: 'low', cells: asCells([['low', 'It is a part of the application'], ['low–medium', 'A table, and a process that looks into it'], ['medium–high', 'A system of its own, often with several nodes']]) },
      { name: 'Horizontal scaling', better: 'more', weight: 3, least: 'high', cells: asCells([['low', 'Each process has a queue of its own'], ['medium', 'Many workers get in each other’s way at the table'], ['high', 'Made for many workers']]) },
      { name: 'Operational complexity', better: 'less', weight: 3, least: 'low', cells: asCells([['low', 'Nothing more to run'], ['medium', 'Repeating, cleaning up and watching it are yours to build'], ['high', 'To be updated, sized and watched']]) },
      { name: 'Independent consumers', better: 'more', weight: 3, least: 'high', cells: asCells([['low', 'Only inside the same process'], ['medium', 'Each one needs a mark of its own in the table'], ['high', 'Each one gets the messages in a queue of its own']]) },
      { name: 'No additional infrastructure', better: 'yes', weight: 3, least: 'high', cells: asCells([['yes', ''], ['yes', '', 1, 'no'], ['no', 'Unless one is in use already']]) }
    ]
  });
  const emptyCell = () => ({ level: '', on: null, other: '', why: '' });
  const emptyCriterion = (n) => ({ name: '', better: 'more', weight: 3, least: 'high', cells: Array.from({ length: n }, emptyCell) });
  const emptyComparison = () => ({ title: '', need: '', options: ['', ''], conditions: [], criteria: [emptyCriterion(2), emptyCriterion(2)] });

  /* ---------- The dialog ---------- */
  // What is in it stays in this browser: { now, start, past }. `past` has what was there before another start was taken
  // or something was removed, the latest last. `start` is what it was at first, as a text.
  const WEIGH_KEY = 'mermaid_studio_alternatives';
  const weighEl = $('modal-weigh');
  let weighed = null;
  let proposed = '';         // the option for the ADR, as the user chose it: '' for the one that comes first
  let weighNote = '';
  let isWeighedKept = true;  // false while the storage doesn't have what is here
  const isComparisonLike = (a) => !!a && typeof a.title === 'string' && Array.isArray(a.options) && a.options.length > 1 && Array.isArray(a.conditions) && Array.isArray(a.criteria) && a.criteria.length > 0 && a.criteria.every((c) => c && Array.isArray(c.cells) && c.cells.length === a.options.length);
  const beginWith = (now, past = []) => ({ now, start: JSON.stringify(now), past });
  function loadWeighed() {
    try { const { now, start, past } = JSON.parse(localStorage.getItem(WEIGH_KEY)); if (isComparisonLike(now)) return { now, start: String(start), past: (Array.isArray(past) ? past : []).filter(isComparisonLike) }; } catch (_) { /* none, or no storage */ }
    return null;
  }
  // Puts a copy of what is there aside, unless it is as it was at the start.
  function putAside() {
    const text = JSON.stringify(weighed.now);
    if (text !== weighed.start) weighed.past = [...weighed.past, JSON.parse(text)].slice(-10);
  }
  function keepWeighed() {
    try { localStorage.setItem(WEIGH_KEY, JSON.stringify(weighed)); weighNote = ''; isWeighedKept = true; } catch (_) { isWeighedKept = false; weighNote = 'The browser’s storage takes nothing now, so this is only here until the tab is closed. Save it as an ADR, or copy it.'; }
  }
  window.addEventListener('storage', (e) => {
    if (e.key !== WEIGH_KEY || !isModalOpen(weighEl)) return;
    weighNote = 'It was changed in another tab as well. What is changed last is what stays.';
    fillWeighed();
  });
  function openWeighing(from = null) {
    if (modals.length) return;
    // What couldn't be kept is newer than what the storage has.
    if (isWeighedKept || !weighed) { weighed = loadWeighed() || weighed || beginWith(START_COMPARISON()); weighNote = ''; } else keepWeighed();
    if (from) startFrom(from); else { fillStarts(); fillWeighing(); }
    openModal(weighEl, $('weigh-title'), closeWeighing);
  }
  const closeWeighing = () => closeModal(weighEl);
  // The decisions that have a comparison in them, newest first: [adr, text].
  const comparedDecisions = () => [...given.decisions.values()].filter((adr) => adr.hasComparison).reverse();
  function fillStarts() {
    $('weigh-start').innerHTML = `<option value="">Start from…</option><option value="example">Example: work in the background</option><option value="empty">An empty table</option>${comparedDecisions().map((adr) => `<option value="${esc(adr.key)}">${esc(`${adr.id}: ${adr.title}`.slice(0, 80))}</option>`).join('')}`;
    $('weigh-back').hidden = !weighed.past.length;
  }
  // Takes another start. What was there can be brought back.
  function startFrom(what) {
    let next = null, note = '';
    if (what === 'example') next = START_COMPARISON();
    else if (what === 'empty') next = emptyComparison();
    else {
      const adr = given.decisions.get(what);
      const file = adr && given.decisionFolder.files.find((one) => one.name === adr.file);
      const read = file && file.text && readComparison(file.text);
      if (read) next = read.comparison;
      if (!read) note = `The table in ${adr ? adr.id : 'it'} can’t be opened here: it needs 2 to ${MAX_OPTIONS} alternatives, and a criterion. What was here before is still here.`;
      else note = [read.unread && `${read.unread} ${read.unread === 1 ? 'entry' : 'entries'} of its table couldn’t be understood, and ${read.unread === 1 ? 'is' : 'are'} open here.`, read.isCut && `Only the first ${MAX_CRITERIA} criteria of its table are here.`].filter(Boolean).join(' ');
    }
    if (next) { putAside(); weighed = beginWith(next, weighed.past); proposed = ''; keepWeighed(); }
    weighNote = [note, isWeighedKept ? '' : weighNote].filter(Boolean).join(' ');
    fillStarts();
    fillWeighing();
  }

  const optionList = (list, value) => list.map(([is, text]) => `<option value="${esc(String(is))}"${String(is) === String(value) ? ' selected' : ''}>${esc(text)}</option>`).join('');
  const capital = (word) => word[0].toUpperCase() + word.slice(1);
  // The table and the conditions. Each field says with data-f where it belongs.
  function fillWeighing(focusOn = '') {
    const { now: a } = weighed;
    const field = (f, value, hint, more = '') => `<input type="text" data-f="${f}" value="${esc(value)}" placeholder="${hint}" maxlength="200" autocomplete="off"${more}>`;
    const choice = (f, list, value) => `<select data-f="${f}">${optionList(list, value)}</select>`;
    const drop = (what) => `<button type="button" class="icon-btn sm" data-do="${what}"><svg class="ic ic-sm"><use href="#i-x"/></svg></button>`;
    const levels = (c) => [['', 'Not rated'], ...gradesOf(c).map((one) => [one, capital(one)])];
    const cellOf = (c, k, i) => {
      const cell = c.cells[i], f = `cell.${k}.${i}`;
      return `<td>${choice(`${f}.level`, [...levels(c), ...(cell.on === null ? [['on', 'It depends…']] : [])], cell.level)}`
        + (cell.on === null ? '' : `<span class="wg-if">if ${choice(`${f}.on`, [...a.conditions.map((_, q) => [q, '']), ...(a.conditions.length < MAX_CONDITIONS ? [['new', 'Something else…']] : []), ['', 'Always']], cell.on)}</span><span class="wg-if">else ${choice(`${f}.other`, levels(c), cell.other)}</span>`)
        + `${field(`${f}.why`, cell.why, 'Why?')}</td>`;
    };
    $('weigh-title').value = a.title;
    $('weigh-need').value = a.need;
    $('weigh-table').innerHTML = `<thead><tr><th scope="col">Criterion</th>${a.options.map((name, i) => `<th scope="col"><span class="wg-name">${field(`option.${i}`, name, `Alternative ${i + 1}`)}${a.options.length > 2 ? drop(`option.${i}`) : ''}</span></th>`).join('')}</tr></thead><tbody>`
      + a.criteria.map((c, k) => `<tr class="${doesCount(c) ? '' : 'is-off'}"><th scope="row"><span class="wg-name">${field(`criterion.${k}.name`, c.name, `Criterion ${k + 1}`)}${a.criteria.length > 1 ? drop(`criterion.${k}`) : ''}</span>`
        + `<span class="wg-row">${choice(`criterion.${k}.better`, [['more', 'More is better'], ['less', 'Less is better'], ['yes', 'Yes is better']], c.better)}`
        + `${choice(`criterion.${k}.weight`, [['must', 'Mandatory'], [5, '5, very important'], [4, '4'], [3, '3, important'], [2, '2'], [1, '1, minor'], [0, 'Doesn’t count']], c.weight)}</span>`
        + (c.weight === 'must' && c.better !== 'yes' ? `<span class="wg-if">${c.better === 'less' ? 'at most' : 'at least'} ${choice(`criterion.${k}.least`, GRADES.map((one) => [one, capital(one)]), c.least)}</span>` : '')
        + `</th>${a.options.map((_, i) => cellOf(c, k, i)).join('')}</tr>`).join('') + '</tbody>';
    $('weigh-conditions').innerHTML = !a.conditions.length ? '' : `<h3>What some ratings depend on</h3><ol>${a.conditions.map((q, i) => `<li><span class="wg-name">${field(`condition.${i}.text`, q.text, 'Such as: there is a database already')}`
      + `${choice(`condition.${i}.holds`, [['', 'Not known yet'], ['yes', 'It holds'], ['no', 'It doesn’t hold']], q.holds)}${drop(`condition.${i}`)}</span>`
      + `<label class="wg-if">Check in the diagram ${field(`condition.${i}.check`, q.check, 'Optional, such as: Orders must declare durable = yes', ' spellcheck="false"')}</label><small data-hint="${i}"></small></li>`).join('')}</ol>`;
    $('weigh-add-option').disabled = a.options.length >= MAX_OPTIONS;
    $('weigh-add-criterion').disabled = a.criteria.length >= MAX_CRITERIA;
    nameFields();
    fillWeighed();
    if (focusOn) { const el = weighEl.querySelector(`[data-f="${focusOn}"]`); if (el) el.focus(); }
  }
  // The names of alternatives, criteria and conditions where they are spoken of. They follow while one is typed.
  function nameFields() {
    const { now: a } = weighed;
    const [options, criteria, conditions] = [optionNames(a), criterionNames(a), conditionNames(a)];
    for (const el of weighEl.querySelectorAll('[data-f], [data-do*="."]')) {
      const [what, n, x, y] = (el.dataset.f || el.dataset.do).split('.');
      const label = el.dataset.do ? `Remove ${what === 'option' ? options[n] : what === 'criterion' ? criteria[n] : `condition ${Number(n) + 1}`}`
        : what === 'option' ? `Alternative ${Number(n) + 1}`
        : what === 'criterion' ? { name: `Criterion ${Number(n) + 1}`, better: `${criteria[n]}: what is better`, weight: `${criteria[n]}: importance`, least: `${criteria[n]}: the limit` }[x]
        : what === 'condition' ? { text: `Condition ${Number(n) + 1}`, holds: `${conditions[n]}: does it hold`, check: `${conditions[n]}: how to check it` }[x]
        : `${criteria[n]}, ${options[x]}${{ level: '', on: ': when', other: ': otherwise', why: ': why' }[y]}`;
      el.setAttribute('aria-label', label);
      if (el.dataset.do) el.dataset.tip = label;
      if (y === 'why') el.title = el.value;   // a long one is cut off
      if (y === 'on') for (const o of el.options) if (/^\d$/.test(o.value)) o.textContent = `${Number(o.value) + 1}: ${conditions[o.value]}`.slice(0, 60);
    }
  }
  // What the open diagram says about a condition. It never answers it: a diagram doesn't show everything.
  function hintFor({ text, check }) {
    if (!shown || !isFlowchart(shown.type)) return check.trim() && !readCheck(check) ? 'This isn’t a check that is understood, so it can only be read.' : '';
    if (check.trim()) {
      const read = readCheck(check);
      if (!read || ['round', 'links'].includes(read.form)) return 'This isn’t a check that is understood, so it can only be read.';
      const [r] = checkRuleset({ kinds: (given.ruleset && given.ruleset.kinds) || new Map(), rules: [{ id: 'one', severity: 'error', check, why: '', ...read }] }, versionShown()).results;
      return `In the open diagram: ${r.state === 'kept' ? 'it holds.' : r.cases.length ? textsOf(r.cases) : `${r.why.replace(/ in the diagram$/, '')}.`}`;
    }
    const [is, what] = /database|\bdata ?store/i.test(text) ? [isStore, 'store'] : /broker|queue/i.test(text) ? [isQueue, 'queue'] : [];
    const own = is ? versionShown().elements.filter((e) => !e.isGroup && is(e)) : [];
    return own.length ? `In the open diagram: ${inWords(own.map(wordOf), 4)} ${own.length === 1 ? `is a ${what}` : `are ${what}s`}.` : '';
  }
  // The result, which follows each change.
  function fillWeighed() {
    const { now: a } = weighed;
    const names = optionNames(a), criteria = criterionNames(a);
    const missing = unratedIn(a);
    const part = (title, items) => (items.length ? `<h3>${title}</h3><ul>${items.map((text) => `<li>${text}</li>`).join('')}</ul>` : '');
    let look = '', short = '';
    let first = null;
    if (missing.length) short = `${missing.length} rating${missing.length === 1 ? '' : 's'} missing`;
    if (missing.length) look = `<p class="wg-first">${missing.length === 1 ? 'One rating is' : `${missing.length} ratings are`} missing, so nothing is said yet: ${esc(inWords(missing.map(([k, i]) => `${criteria[k]} of ${names[i]}`), 4))}.</p>`;
    else {
      const cases = casesFor(a);
      const turns = whatTurns(a);
      if (cases.every(({ order }) => order.length && order[0].length === 1 && order[0][0] === cases[0].order[0][0])) [[first]] = cases[0].order;
      short = cases.length === 1 ? orderWords(a, cases[0]) : first !== null ? `${names[first]} comes first in each case` : 'It depends on what is open';
      const line = (one) => `<b>${esc(`${one.when.length ? `${whenWords(a, one.when)}: ` : ''}${orderWords(a, one)}`)}</b> ${esc(reasonsFor(a, one))}`;
      look = (cases.length === 1 ? `<p class="wg-first">${line(cases[0])}</p>` : part('What comes first depends on what is open', cases.map(line)))
        + part('Out', ruledOut(a).map(({ text }) => esc(text)))
        + (turns === null ? '' : turns.length ? part('What would change it', turns.slice(0, 6).map(({ text, then }) => esc(`If ${text}: ${then}.`))) + (turns.length > 6 ? `<details><summary>${turns.length - 6} more</summary><ul>${turns.slice(6).map(({ text, then }) => `<li>${esc(`If ${text}: ${then}.`)}</li>`).join('')}</ul></details>` : '')
          : '<h3>What would change it</h3><p>No single weight, no rating by one step, and no answer to a condition.</p>')
        + part('Worth a second look', doubtsIn(a).map(esc));
    }
    $('weigh-result').innerHTML = look;
    if ($('weigh-short').textContent !== short) $('weigh-short').textContent = short;
    for (const el of $('weigh-conditions').querySelectorAll('[data-hint]')) { try { el.textContent = hintFor(a.conditions[Number(el.dataset.hint)]); } catch (err) { console.error(err); el.textContent = ''; } }
    $('weigh-note').textContent = weighNote;
    $('weigh-note').hidden = !weighNote;
    if (proposed !== '' && proposed !== 'none' && !a.options[proposed]) proposed = '';
    $('weigh-choice').innerHTML = optionList([['', first === null ? 'None yet' : `${names[first]}, the first`], ...names.map((name, i) => [i, name]), ...(first === null ? [] : [['none', 'None yet']])], proposed);
    for (const id of ['weigh-copy', 'weigh-save']) $(id).disabled = missing.length > 0;
    weighEl.dataset.first = first === null ? '' : first;
  }
  const choiceNow = () => (proposed === '' ? (weighEl.dataset.first === '' ? null : Number(weighEl.dataset.first)) : proposed === 'none' ? null : Number(proposed));

  // Takes over what was typed or chosen. The table is only made anew when its form changes, so that the cursor stays.
  function takeField(el) {
    const { now: a } = weighed;
    const [what, n, ...rest] = el.dataset.f.split('.');
    const { value } = el;
    let focusOn = el.dataset.f;
    if (what === 'option') a.options[n] = value;
    else if (what === 'condition') a.conditions[n][rest[0]] = value;
    else if (what === 'criterion') {
      const c = a.criteria[n];
      if (rest[0] === 'better' && (value === 'yes') !== (c.better === 'yes')) {
        const turn = (level) => (!level ? '' : value === 'yes' ? { 0: 'no', 1: 'no', 2: '', 3: 'yes', 4: 'yes' }[GRADES.indexOf(level)] : level === 'yes' ? 'high' : 'low');
        for (const cell of c.cells) Object.assign(cell, { level: turn(cell.level), other: turn(cell.other) });
      }
      c[rest[0]] = rest[0] === 'weight' && value !== 'must' ? Number(value) : value;
    } else {
      const cell = a.criteria[n].cells[rest[0]], part = rest[1];
      const isNew = value === 'new' || (value === 'on' && !a.conditions.length);
      if (isNew) { a.conditions.push({ text: '', holds: '', check: '' }); focusOn = `condition.${a.conditions.length - 1}.text`; }
      if (part === 'level' && value === 'on') cell.on = isNew ? a.conditions.length - 1 : 0;
      else if (part === 'on') { cell.on = isNew ? a.conditions.length - 1 : value === '' ? null : Number(value); if (cell.on === null) { cell.other = ''; focusOn = `cell.${n}.${rest[0]}.level`; } }
      else cell[part] = value;
    }
    keepWeighed();
    if (el.localName === 'select') fillWeighing(focusOn);
    else { nameFields(); fillWeighed(); }
  }
  weighEl.addEventListener('input', (e) => { if (e.target.dataset.f && e.target.localName === 'input') takeField(e.target); });
  weighEl.addEventListener('change', (e) => { if (e.target.dataset.f && e.target.localName === 'select') takeField(e.target); });

  for (const [id, key] of [['weigh-title', 'title'], ['weigh-need', 'need']]) $(id).addEventListener('input', (e) => { weighed.now[key] = e.target.value; keepWeighed(); fillWeighed(); });
  weighEl.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-do]') : null;
    if (!b) return;
    const { now: a } = weighed;
    const [what, n] = b.dataset.do.split('.').map((one, i) => (i ? Number(one) : one));
    let focusOn = '';
    if (what === 'add-option') { a.options.push(''); for (const c of a.criteria) c.cells.push(emptyCell()); focusOn = `option.${a.options.length - 1}`; }
    else if (what === 'add-criterion') { a.criteria.push(emptyCriterion(a.options.length)); focusOn = `criterion.${a.criteria.length - 1}.name`; }
    else {
      weighed.start = '';   // it isn't as it was at the start any more, so that it can be brought back
      putAside();
      if (what === 'option') { a.options.splice(n, 1); for (const c of a.criteria) c.cells.splice(n, 1); if (proposed !== 'none') proposed = ''; focusOn = 'option.0'; }
      else if (what === 'criterion') { a.criteria.splice(n, 1); focusOn = 'criterion.0.name'; }
      else {
        a.conditions.splice(n, 1);
        for (const c of a.criteria) for (const cell of c.cells) if (cell.on === n) Object.assign(cell, { on: null, other: '' }); else if (cell.on > n) cell.on--;
        focusOn = 'criterion.0.name';
      }
    }
    keepWeighed();
    fillStarts();
    fillWeighing(focusOn);
  });
  $('weigh-start').addEventListener('change', (e) => { if (e.target.value) startFrom(e.target.value); });
  // Goes round through all that was put aside, so that nothing is lost by it.
  $('weigh-back').addEventListener('click', () => {
    const now = weighed.past.pop();
    weighed = { now, start: '', past: [weighed.now, ...weighed.past] };
    proposed = '';
    keepWeighed();
    fillStarts();
    fillWeighing('option.0');
  });
  $('weigh-choice').addEventListener('change', (e) => { proposed = e.target.value; fillWeighed(); });
  $('weigh-close').addEventListener('click', closeWeighing);
  $('weigh-copy').addEventListener('click', () => copyText(draftDecision(weighed.now, choiceNow(), nextDecision(weighed.now.title).id), 'Copied as Markdown'));
  // The number after the last one in the folder, written as the files there are. Without a folder, there is none.
  const slugOf = (title, other) => title.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60).replace(/-$/, '') || other;
  function nextDecision(title) {
    const slug = slugOf(title, 'decision');
    const last = [...given.decisions.values()].filter((adr) => /^#\d{1,6}$/.test(adr.key)).sort((x, y) => Number(y.key.slice(1)) - Number(x.key.slice(1)))[0];
    if (!last) return { id: '', name: `${slug}.md` };
    const next = String(Number(last.key.slice(1)) + 1);
    const [, before = '', digits = '0000', after = '-'] = /^(adr[-_ ]?)?(\d+)([-_ ])?/i.exec(last.file.replace(/^.*\//, '')) || [];
    const [idDigits] = /\d+$/.exec(last.id) || [digits];
    return { id: `ADR-${next.padStart(idDigits.length, '0')}`, name: `${before}${next.padStart(digits.length, '0')}${after}${slug}.md` };
  }
  $('weigh-save').addEventListener('click', async () => {
    const { id, name } = nextDecision(weighed.now.title);
    const text = draftDecision(weighed.now, choiceNow(), id);
    const isKnown = !!given.decisionFolder && !!given.decisionFolder.handle;
    const to = await saveAsNew(text, name, {
      title: 'Save as an ADR', startIn: isKnown ? given.decisionFolder.handle : null,
      body: `A new file with the status “proposed”.${id ? ` ${id} is the next number in “${given.decisionFolder.name}”.` : ' Open your decisions first if it is to get the next number there.'} No other file is changed.`
    });
    if (!to) return;
    if (to.download) { download(new Blob([text], { type: 'text/markdown;charset=utf-8' }), to.download); return; }
    toast(`Saved as ${to.file.name} in “${to.folder}”${to.why}`);
    await rereadDecisions();
    if (isModalOpen(weighEl)) fillStarts();
  });

  /* ============================================================
     REVIEW — what stands out in an architecture
     ============================================================ */

  // What the catalogue of anti-patterns says about each kind.
  const ANTI_OF = { cycle: 'cyclic-dependencies', shared: 'shared-database', monolith: 'distributed-monolith', chatty: 'chatty-services', centre: 'god-service' };

  // The comments that accept a finding: { kind, names, by, because }, and where they are.
  const inQuotes = (name) => (/^[^\s,"]+$/.test(name) && name !== 'by' ? name : `"${name.replace(/"/g, '\u2019')}"`);

  /* ---------- In numbers ---------- */

  let isMeasuring = false;
  let openMeasure = '';
  function measuresPart() {
    const button = `<li class="rv-show"><button type="button" class="rv-pattern" data-act="measures" aria-expanded="${isMeasuring}">${isMeasuring ? 'Hide the numbers' : 'Show it in numbers'}</button></li>`;
    if (!isMeasuring) return button;
    let all;
    try { all = measuresOf(versionShown()); } catch (err) { console.error(err); return `${button}<li class="rv-note">Something went wrong in the editor, so nothing was counted.</li>`; }
    const isPartial = !!(shown.swallowed.length || shown.leftOut.length);
    return '<li class="rv-part">In numbers</li>' + all.map((m) => {
      const isOpen = m.id === openMeasure;
      const lines = [...new Set(m.mark.links.map((l) => l.line))].sort((a, b) => a - b);
      return `<li class="rv-item" data-row="measure ${m.id}"><button type="button" class="rv-row" data-act="measure" data-measure="${m.id}" aria-expanded="${isOpen}" aria-controls="measure-${m.id}">`
        + `<span class="rv-basis cp-chip" data-tone="changed">${m.shown}</span><span class="rv-text"><b>${m.title}</b><small>${esc(m.short)}</small></span></button>`
        + `<div class="rv-more" id="measure-${m.id}"${isOpen ? '' : ' hidden'}>${!isOpen ? '' : `${m.parts.length ? `<ul>${m.parts.map((p) => `<li>${esc(p.text)}${p.links.length ? ` <small>(${linesOf(p.links)})</small>` : ''}</li>`).join('')}</ul>` : ''}<p><b>What is counted:</b> ${esc(m.how)}</p>`
        + `<div class="cp-acts">${lines.slice(0, 4).map((line) => `<button type="button" class="btn btn-soft" data-act="rule-line" data-line="${line}">Line ${line}</button>`).join('')}</div>`}</div></li>`;
    }).join('') + (isPartial ? '<li class="rv-note">A line is missing from the diagram, so the numbers can be too low.</li>' : '') + '<li class="rv-note">What is too much depends on what it is for, so nothing here is good or bad.</li>' + button;
  }

  /* ---------- What came from another file ---------- */
  // Allograph reads drawings, models and files such as Docker Compose, and exports what it knows of one as an
  // interchange file: the diagram, where each component is written, what was lost on the way, what it only inferred,
  // and what is still open. That file is only read. What isn't certain goes into the diagram as a comment, so that no
  // rule is kept by it, here and on the command line, and the review asks the architect about it:
  //   %% inferred: Worker to Queue because the file only says “depends on”
  // The file itself is kept as it is, byte by byte, apart from the diagram: what is shown is read from it each time, so
  // nothing that this editor doesn't know yet is lost. The diagram only names it, by the start of its SHA-256:
  //   %% origin: compose.yml, 3f2a9c1b7d40e6aa
  // So it is found again from any copy of the diagram. The files are in a small database of their own, the last few.
  const INTERCHANGE = 'allograph-interchange', INTERCHANGE_VERSION = 2, MAX_INTERCHANGE_BYTES = 4 * 1024 * 1024;
  const MOST_ORIGINS = 20, MOST_GUESSES = 20, MOST_LISTED = 200;
  const ORIGIN_SAID = /^[ \t]*%%[ \t]*origin:[ \t]*(.+?),[ \t]*([0-9a-z]{16})[ \t]*$/im;
  let origin = null;            // what the file of this diagram says: { key, isKept, unplaced, misplaced, by, source, components, … }
  let search = { key: '', is: '' };   // the one that is looked for: 'looking', 'here' or 'gone'
  let isShowingOrigin = false;
  const records = new Map();    // those of this tab, by their key: { key, at, name, bytes, unplaced, misplaced }
  const isInterchange = (text) => /^\uFEFF?\s*\{/.test(text) && new RegExp(`"format"\\s*:\\s*"${INTERCHANGE}"`).test(text);
  const isInterchangeFile = async (file) => /\.json$/i.test(file.name) && file.size <= MAX_INTERCHANGE_BYTES && isInterchange(await file.text().catch(() => ''));
  const inOriginStore = (mode, work) => inStore('mermaidac-origins', 'origin', mode, work);
  // Keeps one, as the last that was used. The oldest go, and so do those of 2.27.0, which had no file in them.
  async function keepRecord(record) {
    records.set(record.key, record);
    try {
      await inOriginStore('readwrite', (store) => {
        store.openCursor().onsuccess = ({ target: { result: cursor } }) => {
          if (!cursor) return;
          if (!cursor.value.bytes) cursor.delete();
          cursor.continue();
        };
        store.getAll().onsuccess = (e) => { for (const old of e.target.result.filter((one) => one.bytes && one.key !== record.key).sort((a, b) => b.at - a.at).slice(MOST_ORIGINS - 1)) store.delete(old.key); };
        return store.put(record, record.key);
      });
      return true;
    } catch (_) { return false; }
  }
  // A page that isn't served over https can't work it out. Then a name of its own does, and only this browser knows it.
  async function fingerprintOf(bytes) {
    if (!window.crypto.subtle) return '';
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 8).map((n) => n.toString(16).padStart(2, '0')).join('');
  }
  const originNamed = (text) => { const m = ORIGIN_SAID.exec(text); return m && { name: m[1], key: m[2].toLowerCase() }; };
  // The file that the diagram names. It is looked up when it is another one than before.
  function followOrigin() {
    const named = shown ? originNamed(shown.src) : null;
    if (!named) { origin = null; search = { key: '', is: '' }; return null; }
    if (search.key !== named.key) { origin = null; search = { key: named.key, is: 'looking' }; findRecord(named.key); }
    return named;
  }
  async function findRecord(key) {
    let record = records.get(key) || null, isKept = !!record && record.isKept !== false;
    if (!record) try { record = await inOriginStore('readonly', (store) => store.get(key)); isKept = !!record; } catch (_) { /* no storage */ }
    if (search.key !== key) return;
    const { got } = record && record.bytes ? readInterchange(new TextDecoder().decode(record.bytes)) : {};
    search = { key, is: got ? 'here' : 'gone' };
    origin = got ? { ...got, key, isKept, unplaced: record.unplaced, misplaced: record.misplaced } : null;
    if (got) { if (isKept && Date.now() - record.at > 60000) keepRecord({ ...record, at: Date.now() }); else records.set(key, record); }
    fillReview();
  }

  // What such a file says, as { got } or { why }. Nothing in it is taken for granted, as anybody can have written it.
  function readInterchange(text) {
    let all;
    try { all = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (_) { return { why: 'it isn’t complete' }; }
    const words = (value, most = 300) => (typeof value === 'string' || typeof value === 'number' ? String(value).replace(/[\s\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim().slice(0, most) : '');
    const part = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
    const list = (value) => (Array.isArray(value) ? value : []);
    const number = (value) => (Number.isInteger(value) && value > 0 ? value : 0);
    if (part(all).format !== INTERCHANGE) return { why: 'it isn’t an interchange file' };
    if (all.version !== INTERCHANGE_VERSION) return { why: `it is in version ${words(all.version, 20) || 'unknown'} of the format, and MermaiDaC reads version ${INTERCHANGE_VERSION}. ${all.version < INTERCHANGE_VERSION ? 'Export it again with a newer Allograph.' : 'A newer MermaiDaC may read it.'}` };
    const diagram = typeof part(all.mermaid).text === 'string' ? all.mermaid.text.replace(/\r\n?/g, '\n') : '';
    if (!diagram.trim()) return { why: 'there is no diagram in it' };
    if (diagram.length > MAX_FILE_BYTES) return { why: 'its diagram is too large (2 MB max)' };
    const fidelity = part(all.fidelity);
    return { diagram, got: {
      by: `Allograph${words(all.allograph, 20) ? ` ${words(all.allograph, 20)}` : ''}`, made: words(all.made, 20),
      source: { name: words(part(all.source).name, 120) || 'a file', what: words(part(all.source).what, 80), lines: number(part(all.source).lines) },
      components: list(all.components).map(part).filter((c) => !c.aside && words(c.name)).map((c) => ({
        id: words(c.id), name: words(c.name, 120), scope: (list(c.scope).length ? list(c.scope) : [c.group]).map((g) => words(g, 120)).filter(Boolean), occurrence: words(part(c.identity).occurrence), shape: words(c.mermaid), line: number(part(c.source).line),
        stated: list(c.stated).map(part).map((s) => ({ what: words(s.what, 60), value: words(s.value, 160), line: number(s.line) })).filter((s) => s.what && s.value).slice(0, 12)
      })),
      dependencies: list(all.dependencies).map(part).map((d) => ({ from: words(d.from), to: words(d.to), direction: words(d.direction, 12), kind: words(d.kind, 60), inferred: words(d.inferred, 200), line: number(part(d.source).line) })),
      inferred: list(all.inferred).map(part).map((d) => ({ from: words(d.from), to: words(d.to), why: words(d.why, 200) })),
      alike: list(all.questions).map(part).map((q) => list(q.things).map((t) => words(part(t).id))).filter((ids) => ids.length > 1),
      features: list(fidelity.features).map(part).map((f) => ({ feature: words(f.feature, 80), kept: number(f.kept), changed: number(f.changed), lost: number(f.lost), items: [...list(f.changed_items), ...list(f.lost_items)].map(part).map((i) => ({ what: words(i.what, 120), said: words(i.said, 160), line: number(i.line) })).filter((i) => i.what).slice(0, MOST_LISTED) })).filter((f) => f.feature),
      unmeasured: words(fidelity.not_measured), notes: list(all.notes).map((n) => words(n)).filter(Boolean).slice(0, 40)
    } };
  }
  // What an image is, by the last part of its name: “docker.io/bitnami/kafka:4” is a queue. What isn't listed says nothing.
  const QUEUE_IMAGES = /^(?:rabbitmq|kafka|kafka-native|cp-kafka|cp-server|redpanda|activemq|activemq-classic|activemq-artemis|artemis|nats|nats-streaming|pulsar|mosquitto|eclipse-mosquitto|emqx|nsq)$/;
  const STORE_IMAGES = /^(?:postgres|postgresql|postgis|timescaledb|mysql|mysql-server|mariadb|percona|mongo|mongodb|mongodb-community-server|redis|redis-stack|valkey|memcached|cassandra|scylla|couchdb|couchbase|neo4j|influxdb|clickhouse|clickhouse-server|cockroach|elasticsearch|opensearch|minio)$/;
  const imageOf = (c) => c.stated.find((s) => /^image$/i.test(s.what));
  function kindOfImage(c) {
    const image = imageOf(c), name = image ? image.value.replace(/@.*$/, '').split('/').pop().replace(/:.*$/, '').toLowerCase() : '';
    return QUEUE_IMAGES.test(name) ? 'queue' : STORE_IMAGES.test(name) ? 'store' : '';
  }
  // The comments about what isn't certain in a flowchart, and what of it has no line there.
  function guessesOf(got, version) {
    const shapes = new Map(version.elements.map((e) => [e.name, e])), byId = new Map(got.components.map((c) => [c.id, shapes.get(c.shape)]));
    const named = new Set(byId.values()), calls = new Map();
    for (const c of got.components) calls.set(c.occurrence, calls.has(c.occurrence) ? null : byId.get(c.id));
    const between = (a, b) => version.links.filter((l) => (l.from === a && l.to === b) || (l.from === b && l.to === a));
    const lines = new Map(), kinds = [], unplaced = [];
    const guess = (a, b, why) => { const key = [a.name, b.name].sort().join('\n'); if (!lines.has(key)) lines.set(key, `inferred: ${inQuotes(calledSo(a))} to ${inQuotes(calledSo(b))} because ${why}`); };
    const small = (why) => (why ? `${why[0].toLowerCase()}${why.slice(1)}` : 'the file doesn’t say it');
    const isTaken = new Set();   // kinds that the file says
    for (const c of got.components) {
      const element = byId.get(c.id), is = kindOfImage(c);
      if (!element || !is) continue;
      if (is === 'queue') isTaken.add(element);
      const r = readingOf(element);
      if (!r.isSaid && (r.is !== is || r.could.length)) kinds.push(`inferred: ${inQuotes(calledSo(element))} is ${KIND_WORDS[is]} because the file says “${imageOf(c).value}”`);
    }
    for (const d of got.dependencies) {
      const [a, b] = [byId.get(d.from), byId.get(d.to)], all = a && b && a !== b ? between(a, b) : [];
      if (!all.length) continue;
      if (d.inferred) guess(a, b, small(d.inferred));
      else if (d.direction === 'none' && all.some((l) => l.way === 'open')) guess(a, b, 'the file says no direction');
      else if (/^depends[\s_-]on$/i.test(d.kind) && (isTaken.has(b) || isQueue(b))) guess(a, b, `the file only says “${d.kind}”`);
    }
    // Two lines that meet in a shape without a name were read as one. Then it is the way on from there that is open.
    for (const one of got.inferred) {
      const [a, b] = [calls.get(one.from), calls.get(one.to)];
      if (a && b && between(a, b).some((l) => lines.has([l.from.name, l.to.name].sort().join('\n')))) continue;
      const came = new Map(a && b ? [[a, null]] : []);
      for (const at of came.keys()) for (const l of version.links) {
        const to = l.from === at ? l.to : l.to === at ? l.from : null;
        if (to && !came.has(to) && (to === b ? at !== a : !named.has(to) && !to.isGroup) && !came.has(b)) came.set(to, at);
      }
      if (came.has(b)) guess(came.get(b), b, small(one.why));
      else unplaced.push(`${one.from} to ${one.to}: ${small(one.why)}`);
    }
    // A drawing can leave out some of the groups around a component. That it shows another one is a mistake in it.
    const misplaced = got.components.map((c) => ({ shape: c.shape, element: byId.get(c.id), says: c.scope })).filter(({ element, says }) => element && says.length)
      .map(({ shape, element, says }) => ({ shape, says, drawn: groupsAround(element) })).filter(({ says, drawn }) => { let at = 0; for (const group of drawn) { while (at < says.length && wordsOf(says[at]) !== wordsOf(group)) at++; if (at++ >= says.length) return true; } return false; });
    return { comments: [...kinds, ...lines.values()], unplaced, misplaced };
  }
  // The groups around an element, with the outermost first.
  function groupsAround(e) {
    const all = [];
    for (let g = e.parent; g; g = g.parent) all.unshift(wordOf(g));
    return all;
  }
  // The file that this diagram was made from, once more: what it says comes back, and the diagram stays as it is.
  async function bringsBack(file) {
    const named = originNamed(code.value);
    if (!named || (search.key === named.key && search.is === 'here') || !(await isInterchangeFile(file))) return false;
    const bytes = await file.arrayBuffer().catch(() => null);
    if (!bytes || (await fingerprintOf(bytes)) !== named.key) return false;
    const { got, diagram } = readInterchange(new TextDecoder().decode(bytes));
    if (!got) return false;
    await takeRecord({ key: named.key, name: file.name, bytes }, got, diagram);
    search = { key: '', is: '' };
    if (!isReviewing) toggleReview(); else fillReview();
    toast(`This diagram was made from ${file.name}. What it says is here again, and the diagram stays as it is.`);
    return true;
  }
  // Reads the diagram in the file, and keeps the file. Gives what isn't certain in it.
  async function takeRecord({ key, name, bytes }, got, diagram) {
    const read = await enqueue(() => { applyConfig(); return mermaid.prepare(diagram); }).catch(() => null);
    const isFlow = !!read && isFlowchart(read.diagramType);
    const { comments, unplaced, misplaced } = isFlow ? guessesOf(got, versionOf(diagram, read.parse)) : { comments: [], unplaced: got.inferred.map((one) => `${one.from} to ${one.to}: ${one.why}`), misplaced: [] };
    const record = { key, at: Date.now(), name, bytes, unplaced, misplaced };
    if (!(await keepRecord(record))) records.set(key, { ...record, isKept: false });
    return { comments, misplaced, isFlow };
  }
  async function openInterchange(file, isStillAgreed) {
    if (await bringsBack(file)) return;
    let bytes;
    try { bytes = await file.arrayBuffer(); } catch (_) { toast(`Couldn’t read ${file.name}`, 'error'); return; }
    const { why, got, diagram } = readInterchange(new TextDecoder().decode(bytes));
    if (why) { toast(`${file.name} can’t be opened: ${why}`, 'error'); return; }
    if (!(await isStillAgreed())) return;
    const agreed = code.value, key = (await fingerprintOf(bytes)) || newMark() + newMark();
    const { comments, misplaced, isFlow } = await takeRecord({ key, name: file.name, bytes }, got, diagram);
    if (code.value !== agreed && !(await isStillAgreed())) return;
    const open = comments.length + (isFlow ? got.alike.filter((ids) => got.components.filter((c) => c.shape && ids.includes(c.id)).length > 1).length : 0);
    loadDocument([diagram.trimEnd(), ...[`origin: ${got.source.name}, ${key}`, ...comments].map((c) => `  %% ${c}`)].join('\n') + '\n', `${baseName(got.source.name)}.mmd`, null, false);
    search = { key: '', is: '' };
    if (!isReviewing) toggleReview(); else fillReview();
    toast(`Opened “${got.source.name}” from ${got.by}, as a diagram of its own${open ? `. ${open === 1 ? 'One question about it is' : `${open} questions about it are`} open, in the review` : ''}${misplaced.length ? `. ${misplaced.length === 1 ? 'One component is' : `${misplaced.length} components are`} drawn in another group than the file says` : ''}`, misplaced.length ? 'info' : undefined);
  }
  // Another try for a file that isn't here any more. It is only read, and nothing else is opened.
  async function findOriginFile() {
    const file = await new Promise((resolve) => { const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json' }); input.onchange = () => resolve(input.files[0] || null); input.oncancel = () => resolve(null); input.click(); });
    if (file && !(await bringsBack(file))) toast(`${file.name} isn’t the file that this diagram was made from`, 'error');
  }

  /* ---------- Asking about it ---------- */
  const partOf = (e) => (origin && origin.components.find((c) => c.shape === e.name)) || null;
  const lineOfFile = (line) => (line ? `, line ${line}` : '');
  // Where something is written in the file, and what is said of it there.
  const scopeOf = (c) => c.scope.join(' \u203a ');
  const inFile = (c) => `${origin.source.name}${lineOfFile(c.line)}${c.stated.length ? `: ${c.stated.map((s) => `${s.what} ${s.value}`).join(', ')}` : ''}`;
  // The guesses about lines that are still open: { said, lines }.
  function openGuesses(version) {
    const all = guessedLines(version);
    return readInferred(shown.src, version.elements).filter((said) => said.ends && !said.why).map((said) => ({ said, lines: all.filter((g) => g.said.start === said.start) }));
  }
  // Components of one name, as long as no comment says which they are.
  function openTwins(version) {
    if (!origin) return [];
    const known = new Set(readNames(version).filter((n) => !n.why).flatMap((n) => n.targets.map((t) => t.element)));
    return origin.alike.map((ids) => ids.map((id) => origin.components.find((c) => c.id === id)).map((c) => c && { c, element: version.elements.find((e) => e.name === c.shape) }).filter((one) => one && one.element))
      .filter((same) => same.length > 1 && !same.every(({ element }) => known.has(element)));
  }
  // The questions about what something is come first, as those about its lines depend on the answer.
  function originPart(isFlow, kinds) {
    const from = followOrigin();
    const version = isFlow ? versionShown() : null, named = version && namesIn(version.elements);
    const name = (e) => (/[\p{L}\p{N}]/u.test(named(e)) ? named(e) : `“${e.name}”`);   // a shape can have no name
    const guesses = version ? openGuesses(version) : [], twins = version ? openTwins(version) : [];
    const wrong = version ? readInferred(shown.src, version.elements).filter((c) => c.why).map((c) => `Line ${c.line} infers nothing: ${c.why}${c.why.endsWith('?') ? '' : '.'}`) : [];
    if (!from && !guesses.length && !wrong.length && !kinds.length) return '';
    const button = (act, more, words) => `<button type="button" class="btn btn-soft" data-act="${act}"${more}>${esc(words)}</button>`;
    const asked = guesses.filter((g) => g.lines.length).map(({ said, lines }) => {
      const [a, b] = said.ends, queue = [b, a].find(isQueue), other = queue === b ? a : b, isOpen = lines.every((g) => g.way === 'open');
      const [into, out] = queue === b ? ['on', 'back'] : ['back', 'on'];
      const places = [a, b].filter((e) => partOf(e) && (partOf(e).line || partOf(e).stated.length)).map((e) => `${name(e)}: ${inFile(partOf(e))}`);
      const ways = queue ? [[into, `${name(other)} puts messages in`], [out, `${name(other)} takes them out`], ['both', 'Both']] : [['on', `${name(a)} → ${name(b)}`], ['back', `${name(b)} → ${name(a)}`], ['both', 'Both ways']];
      return `<li class="rv-item" data-row="guess ${esc(`${a.name} ${b.name}`)}"><button type="button" class="rv-row" data-act="guess-show" data-at="${said.start}"><span class="rv-basis" data-basis="Question">Question</span>`
        + `<span class="rv-text"><b>${esc(queue ? `Does ${name(other)} put messages into ${name(queue)}, or take them out?` : isOpen ? `Which way does the line between ${name(a)} and ${name(b)} lead?` : `Does ${name(a)} lead to ${name(b)}?`)}</b><small>${esc(`Line ${lines[0].link.line}: ${said.because || 'only inferred'}`)}</small></span></button>`
        + `<div class="rv-more">${places.length ? `<p>${places.map(esc).join('<br>')}</p>` : ''}<div class="cp-acts">${ways.map(([way, words]) => button('guess-answer', ` data-at="${said.start}" data-way="${way}"`, words)).join('')}${isOpen ? button('guess-answer', ` data-at="${said.start}" data-way="as-is"`, 'No direction') : ''}${button('guess-answer', ` data-at="${said.start}" data-way=""`, 'Not connected')}</div></div></li>`;
    });
    const same = twins.map((all, i) => `<li class="rv-item" data-row="twins ${esc(all[0].c.id)}"><button type="button" class="rv-row" data-act="twins-show" data-at="${i}"><span class="rv-basis" data-basis="Question">Question</span>`
      + `<span class="rv-text"><b>${esc(`Are these ${all.length} called “${all[0].c.name}” one component?`)}</b><small>${esc(all.map(({ c, element }) => scopeOf(c) || element.name).join(', '))}</small></span></button>`
      + `<div class="rv-more"><div class="cp-acts">${button('twins-answer', ` data-at="${i}" data-way="one"`, 'One component')}${button('twins-answer', ` data-at="${i}" data-way="several"`, `${all.length} components`)}</div></div></li>`);
    const rows = [...kinds, ...asked, ...same], reasons = new Map();
    for (const { said, lines } of guesses) if (lines.length && lines.every((g) => g.way !== 'open')) reasons.set(said.because, (reasons.get(said.because) || 0) + 1);
    const [many, times] = [...reasons].sort((x, y) => y[1] - x[1])[0] || ['', 0];
    const gone = guesses.filter((g) => !g.lines.length).map((g) => `Line ${g.said.line} is about a line that isn’t there any more, so it says nothing.`);
    // Whoever moves it has seen it, so this is only told while it is still where the file had it drawn.
    const elsewhere = version && origin ? origin.misplaced.map((m) => ({ ...m, element: version.elements.find((e) => e.name === m.shape) })).filter(({ element, drawn }) => element && groupsAround(element).join('\n') === drawn.join('\n')) : [];
    const moved = elsewhere.slice(0, MOST_GUESSES).map(({ element, says, drawn }) => `<li class="rv-item"><button type="button" class="rv-row" data-act="origin-shape" data-element="${esc(drawnBy(element))}"><span class="rv-basis" data-basis="Reading">Check</span>`
      + `<span class="rv-text"><b>${esc(`${partOf(element).name}${partOf(element).name === element.name ? '' : ` (${element.name})`} is drawn in ${drawn.join(' \u203a ')}`)}</b><small>${esc(`${origin.source.name} says ${says.join(' \u203a ')}. Rules and failures go by the drawing, so move it if the file is right.`)}</small></span></button></li>`);
    const notes = [
      elsewhere.length > MOST_GUESSES && `${elsewhere.length - MOST_GUESSES} more are drawn in another group than the file says.`,
      rows.length > MOST_GUESSES && `${rows.length - MOST_GUESSES} more questions come after these.`,
      rows.length && 'No rule counts as kept that hangs on one of these. Your answers go into the diagram.', ...gone, ...wrong
    ].filter(Boolean);
    return `<li class="rv-part">${from ? `From “${esc(from.name)}”` : 'Only inferred'}</li>${moved.join('')}${rows.slice(0, MOST_GUESSES).join('')}`
      + (from && search.is === 'gone' ? `<li class="rv-note">The file that this diagram was made from isn’t in this browser, so the places in it can’t be shown. <button type="button" class="rv-pattern" data-act="origin-find">Open it again…</button></li>` : '')
      + (times > 2 ? `<li class="rv-show">${button('guess-all', ` data-why="${esc(many)}"`, `All ${times} are right as drawn: ${many || 'without a reason'}`)}</li>` : '')
      + (origin && isFlow && !rows.length && !moved.length ? '<li class="rv-note">Nothing in it is open any more.</li>' : '')
      + (origin && !isFlow ? '<li class="rv-note">What is open can only be asked in flowcharts.</li>' : '')
      + notes.map((n) => `<li class="rv-note">${esc(n)}</li>`).join('') + (origin ? originDetails(version) : '');
  }
  function originDetails(version) {
    const { source, by, made, components, features, notes, unplaced, unmeasured, isKept } = origin;
    const toggle = `<li class="rv-show"><button type="button" class="rv-pattern" data-act="origin" aria-expanded="${isShowingOrigin}">${isShowingOrigin ? 'Hide what is known of it' : `Show what is known of “${esc(source.name)}”`}</button></li>`;
    if (!isShowingOrigin) return toggle;
    const items = (all, words) => `<ul>${all.slice(0, MOST_LISTED).map(words).join('')}</ul>${all.length > MOST_LISTED ? `<p>And ${all.length - MOST_LISTED} more.</p>` : ''}`;
    const count = (f) => ['kept', 'changed', 'lost'].filter((k) => f[k]).map((k) => `${f[k]} ${k}`).join(', ') || 'none';
    const part = (title, body) => `<li class="rv-item"><div class="rv-more"><p><b>${title}</b></p>${body}</div></li>`;
    return toggle + `<li class="rv-note">${esc(`${source.what || 'A file'}${source.lines ? `, ${source.lines} line${source.lines === 1 ? '' : 's'}` : ''}. ${by} read it${made ? ` on ${made}` : ''}.`)}${isKept ? '' : ' The browser’s storage takes nothing now, so this is only here until the tab is closed.'}</li>`
      + (features.length ? part('What the diagram kept of it', items(features, (f) => `<li>${esc(`${f.feature}: ${count(f)}`)}${f.items.length ? items(f.items, (i) => `<li>${esc(`${i.what}${i.said ? `: ${i.said}` : ''}${i.line ? ` (line ${i.line})` : ''}`)}</li>`) : ''}</li>`)) : unmeasured ? `<li class="rv-note">${esc(`What was lost on the way isn’t known: ${unmeasured}`)}</li>` : '')
      + part('Where each component is written', items(components, (c) => { const e = version && version.elements.find((one) => one.name === c.shape), isGone = version && !e; return `<li>${e ? `<button type="button" class="rv-pattern" data-act="origin-shape" data-element="${esc(drawnBy(e))}">${esc(c.name)}</button>` : esc(c.name)} <span>${esc(`${c.scope.length ? `in ${scopeOf(c)}, ` : ''}${inFile(c)}${isGone ? '. It isn’t in the diagram under its first name' : ''}`)}</span></li>`; }))
      + (unplaced.length ? part('Inferred, and not in the diagram as one line', items(unplaced, (u) => `<li>${esc(u)}</li>`)) : '')
      + (notes.length ? part('What was said while it was read', items(notes, (n) => `<li>${esc(n)}</li>`)) : '')
      + '<li class="rv-item"><div class="rv-more"><p>The whole file is kept in this browser as it was, apart from the diagram.</p><div class="cp-acts"><button type="button" class="btn btn-soft" data-act="origin-save">Save the interchange file</button><button type="button" class="btn btn-soft" data-act="origin-forget">Forget it</button></div></div></li>';
  }
  // A line that leads another way, as text. '' for an arrow that isn't known here.
  function arrowLeading(link, way) {
    const [, id = '', said] = /^([\w-]+@(?=\S))?([^]*)$/.exec(link), m = /^<?([^]*?)(-{2,}>|-{3,}|-?\.+->?|={2,}>|={3,})(\s*\|[^|]*\|)?$/.exec(said);
    if (!m || /^[ox](?=[-=.])/.test(said)) return '';
    const [, start, end, label = ''] = m;
    return `${id}${way === 'both' ? '<' : ''}${start}${end.endsWith('>') ? end : end.includes('.') ? `${end}>` : `${end.slice(0, -1)}>`}${label}`;
  }
  const commentCut = (src, at) => { const [start, end] = lineBounds(src, at); return end < src.length ? { start, end: end + 1, text: '' } : { start: Math.max(0, start - 1), end, text: '' }; };
  // Writes how it is, and takes out the comment. The text is read back first, so nothing else changes unseen.
  async function answerGuess({ said, lines }, way) {
    const src = code.value, [a, b] = said.ends, nodes = new Map(syntaxNodes(shown.parsed.ast).filter((n) => n.type === 'Edge').map((n) => [n.id, n]));
    const turned = new Map();
    let canWrite = true;
    if (way && way !== 'as-is') for (const g of lines) {
      const n = nodes.get(g.id), wants = way === 'both' ? 'both' : (n.from === a.name) === (way === 'on') ? 'on' : 'back';
      if (wants === g.way) continue;
      const link = g.way === 'back' ? '' : arrowLeading(src.slice(n.linkRange.start, n.linkRange.end).trim(), wants === 'both' ? 'both' : 'on');
      if (!link) canWrite = false;
      turned.set(g.id, wants === 'back' ? { from: n.to, to: n.from, link } : { from: n.from, to: n.to, link });
    }
    const changed = way && !turned.size ? [] : canWrite && withoutLinks(new Set(way ? [] : lines.map((g) => g.id)), turned);
    const edits = changed && inOrder([...changed, commentCut(src, said.start)], src);
    const isApart = edits && edits.every((e, i) => !i || e.start >= edits[i - 1].end), text = isApart ? withEdits(src, edits) : '';
    const read = text && await enqueue(() => { applyConfig(); return mermaid.prepare(text); }).catch(() => null);
    const next = read && versionOf(text, read.parse), left = next ? next.links.filter((l) => [l.from.name, l.to.name].every((n) => [a.name, b.name].includes(n)) && l.from.name !== l.to.name) : [];
    const isRight = next && next.links.length === versionShown().links.length - (way ? 0 : lines.length) && next.elements.length === versionShown().elements.length
      && (!way ? !left.length : way === 'as-is' || left.every((l) => (way === 'both' ? l.way === 'both' : l.way === 'on' && l.from.name === (way === 'on' ? a : b).name)));
    if (code.value !== src) { toast('The text has changed meanwhile. Try again in a moment.', 'info'); return; }
    if (!isRight) { toast(`This line can’t be changed from here. Correct line ${lines[0].link.line} yourself, and take line ${said.line} out.`, 'error'); return; }
    applyEdits(src, edits);
    toast(!changed.length ? 'Confirmed: it stays as it is' : way ? 'Said in the diagram' : 'Taken out of the diagram');
  }
  function answerTwins(all, way) {
    const src = code.value, at = src.trimEnd().length, indent = (/\n([ \t]+)\S/.exec(src) || ['', '  '])[1], called = slugOf(all[0].c.name, 'component'), taken = new Set();
    const own = ({ c, element }) => { let id = slugOf(`${all[0].c.name} ${c.scope.join(' ') || element.name}`, 'component'); for (let n = 2; taken.has(id); n++) id = `${id.replace(/-\d+$/, '')}-${n}`; taken.add(id); return id; };
    const words = way === 'one' ? [`${called} for ${all.map(({ element }) => inQuotes(calledSo(element))).join(', ')}`] : all.map((one) => `${own(one)} for ${inQuotes(calledSo(one.element))}`);
    applyEdits(src, [{ start: at, end: at, text: words.map((w) => `\n${indent}%% component: ${w}`).join('') }]);
    toast(way === 'one' ? 'Said in the diagram: they are one component' : 'Said in the diagram: each is a component of its own');
  }
  function originAct(b) {
    const { act } = b.dataset;
    if (act === 'origin') { isShowingOrigin = !isShowingOrigin; fillReview(); return; }
    if (act === 'origin-find') { findOriginFile(); return; }
    const record = origin && records.get(origin.key);
    if (act === 'origin-save') { if (record) download(new Blob([record.bytes], { type: 'application/json' }), record.name); return; }
    if (act === 'origin-forget') {
      if (!record) return;
      records.delete(record.key);
      inOriginStore('readwrite', (store) => store.delete(record.key)).then(() => toast(`${record.name} is forgotten here. Your own file stays.`), () => toast('The browser’s storage takes nothing now, so it wasn’t forgotten', 'error'));
      origin = null;
      search = { key: record.key, is: 'gone' };
      fillReview();
      return;
    }
    if (!shown || shown.src !== code.value) { toast('The text has changed meanwhile. Try again in a moment.', 'info'); return; }
    const version = versionShown();
    if (act === 'origin-shape') { const parts = drawnAs(b.dataset.element); if (parts.length) { showArea(parts, false, true); pick(b.dataset.element); } return; }
    if (act === 'guess-all') {
      const own = openGuesses(version).filter((g) => g.said.because === b.dataset.why && g.lines.length && g.lines.every((l) => l.way !== 'open'));
      if (own.length) { applyEdits(shown.src, inOrder(own.map((g) => commentCut(shown.src, g.said.start)), shown.src)); toast(`Confirmed: ${own.length} lines stay as they are`); }
      return;
    }
    if (act.startsWith('twins')) {
      const all = openTwins(version)[Number(b.dataset.at)];
      if (!all) return;
      if (act === 'twins-answer') answerTwins(all, b.dataset.way); else showArea(drawnFor({ elements: all.map((one) => one.element), links: [] }), false, true);
      return;
    }
    const guess = openGuesses(version).find((g) => g.said.start === Number(b.dataset.at));
    if (!guess || !guess.lines.length) return;
    if (act === 'guess-answer') { answerGuess(guess, b.dataset.way); return; }
    const mark = { elements: guess.said.ends, links: guess.lines.map((g) => g.link) };
    markFinding(mark);
    showArea(drawnFor(mark), false, true);
  }

  /* ---------- What is a queue or a store ---------- */
  // What each element counts as, and what that rests on. Where it isn't clear, that is asked here. The answer goes
  // into the diagram as a comment, so that everyone who opens it, and the command line, goes by the same.
  let isShowingKinds = false;
  let openKind = '';
  function kindsPart() {
    let all;
    try { all = readingsIn(versionShown()); } catch (err) { console.error(err); return ['', '', []]; }
    const name = namesIn(versionShown().elements);
    const row = (r) => {
      const key = drawnBy(r.element), isOpen = key === openKind, isAsked = r.could.length > 0, id = `kind-${all.indexOf(r)}`;
      const lines = r.element.confirmed.map((c) => c.line);
      const others = ANSWERS.filter((is) => isAsked || is !== r.is || r.from !== 'confirmed');
      return `<li class="rv-item" data-row="kind ${esc(key)}"><button type="button" class="rv-row" data-act="kind" aria-expanded="${isOpen}" aria-controls="${id}">`
        + `<span class="rv-basis"${isAsked ? ' data-basis="Question"' : ['name', 'arrows', 'shape'].includes(r.from) ? ' data-basis="Reading"' : ''}>${isAsked ? 'Question' : ORIGINS[r.from]}</span><span class="rv-text"><b>${esc(isAsked ? `Is ${name(r.element)} ${KIND_WORDS[r.from === 'inferred' ? r.is : r.could.includes('queue') ? 'queue' : r.could[0] || r.is]}?` : name(r.element))}</b><small>${esc(isAsked ? (r.from === 'inferred' ? 'It was only inferred' : 'It isn’t clear from the diagram') : `${KIND_WORDS[r.is][0].toUpperCase()}${KIND_WORDS[r.is].slice(1)}`)}</small></span></button>`
        + `<div class="rv-more" id="${id}"${isOpen ? '' : ' hidden'}>${!isOpen ? '' : `<p>${esc(`${r.how[0].toUpperCase()}${r.how.slice(1)}.`)}</p>`
        + (isAsked ? `<p>Until you say what it is, it counts as ${KIND_WORDS[r.is]}, and no rule that hangs on it counts as kept. Your answer goes into the diagram, as a comment.</p>` : '')
        + (lines.length ? `<div class="cp-acts">${r.element.confirmed.map((c, i) => `<button type="button" class="btn btn-soft" data-act="unconfirm" data-at="${i}">Take line ${c.line} out</button>`).join('')}</div>`
          : `<p><b>${isAsked ? 'What is it?' : r.isSaid ? 'It is said in the diagram or the ruleset. Is it something else?' : 'Say it for certain:'}</b></p><div class="cp-acts">${others.map((is) => `<button type="button" class="btn btn-soft" data-act="confirm" data-is="${is}">${is ? `It is ${KIND_WORDS[is]}` : 'Neither'}</button>`).join('')}</div>`)}</div></li>`;
    };
    const asked = all.filter((r) => r.could.length && r.from !== 'inferred'), inferred = all.filter((r) => r.could.length && r.from === 'inferred'), known = all.filter((r) => !r.could.length);
    const wrong = readConfirmed(shown.src, versionShown().elements).filter((c) => c.why).map((c) => `<li class="rv-note">Line ${c.line} confirms nothing: ${esc(c.why)}${c.why.endsWith('?') ? '' : '.'}</li>`).join('');
    const some = (is) => known.filter((r) => r.is === is).length, count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
    const button = !known.length ? '' : `<li class="rv-show"><button type="button" class="rv-pattern" data-act="kinds" aria-expanded="${isShowingKinds}">${isShowingKinds ? 'Hide what counts as a queue or a store' : `Show what counts as a queue or a store (${[count(some('queue'), 'queue'), count(some('store'), 'store')].join(', ')})`}</button></li>`;
    return [(asked.length || wrong ? '<li class="rv-part">Not clear</li>' : '') + asked.map(row).join('') + wrong, isShowingKinds && known.length ? `<li class="rv-part">What is a queue or a store</li>${known.map(row).join('')}<li class="rv-note">The rules, the review, the numbers, the failures and the project all go by this.</li>${button}` : button, inferred.map(row)];
  }
  function kindAct(b) {
    const { act } = b.dataset;
    if (act === 'kinds') { isShowingKinds = !isShowingKinds; fillReview(); return; }
    const key = b.closest('[data-row]').dataset.row.slice(5), element = versionShown().elements.find((e) => drawnBy(e) === key);
    if (!element) return;
    const [guess] = element.inferred;
    if (act === 'confirm' && guess && guess.targets.length === 1 && shown.src === code.value) {
      // The comment that infers it becomes the one that says it, with its reason if that is what it said.
      const end = lineBounds(shown.src, guess.start)[1];
      applyEdits(shown.src, [{ start: guess.start, end, text: `%% ${confirmWords(element, b.dataset.is)}${guess.is === b.dataset.is && guess.because ? ` because ${guess.because}` : ''}` }]);
      toast('Kept in the diagram, as a comment');
    } else if (act === 'confirm') addComment(confirmWords(element, b.dataset.is), 'Kept in the diagram, as a comment');
    else if (act === 'unconfirm') dropComment(element.confirmed[Number(b.dataset.at)].start);
    else {
      openKind = openKind === key ? '' : key;
      openFinding = openStandard = openMeasure = openQueue = openAsk = '';
      fillReview();
      if (openKind) showArea(drawnFor({ elements: [element], links: [] }), false, true);
    }
  }

  /* ---------- Queues in figures ---------- */
  // How fast a queue catches up after an outage, from its properties. Other figures can be tried here. They are only
  // written into the diagram when the user says so, and until then nothing else goes by them.
  let isFiguring = false;     // shows the queues without any figures as well
  let openQueue = '';
  const triedFigures = new Map();   // key of a row: { name of a value: its text }
  const FIGURE_FIELDS = [
    ['incoming', 'Messages come in', '200/s'], ['capacity', 'Can be processed', '500/s'], ['outage', 'Length of an outage', '10 min'],
    ['retention', 'Messages are kept for', '7 days'], ['catch-up', 'Goal: caught up within', '5 min'], ['recovery', 'Goal: all over within', '20 min']
  ];
  const FIGURE_CHIPS = { missed: ['Too late', 'broken'], slow: ['Too slow', 'broken'], lost: ['Loses some', 'broken'], met: ['In time', 'added'], done: ['Worked out', 'changed'], unclear: ['Unclear', 'likely'], unsaid: ['Not said', 'changed'] };
  const queueKey = ({ queue, taker }) => `queue ${drawnBy(queue)}${taker ? ` ${drawnBy(taker)}` : ''}`;
  const queueRows = () => queuesIn(versionShown());
  const quotedAll = (keys) => inWords(keys.map((key) => `“${key}”`), 6);
  function figuresShort(got) {
    const goal = got.goals.find((g) => !g.isMet) || got.goals[0];
    const took = goal && `${timeOut(goal.takes)} ${goal.key === 'recovery' ? 'until it is all over' : 'to catch up'}`;
    return {
      missed: () => `${took}, and ${timeOut(goal.allowed)} are allowed`, met: () => `${took}, within the ${timeOut(goal.allowed)} that are allowed`, done: () => `${timeOut(got.time)} to catch up after an outage of ${timeOut(got.read.outage.n)}`,
      slow: () => `${rateOut(got.read.incoming.n, got.per)} come in, and no more than ${rateOut(got.read.capacity.n, got.per, -1)} can be processed`, lost: () => `${numberOut(got.lost, 1)} messages are gone before anybody is back`,
      unclear: () => `“${got.unclear[0].key}: ${got.unclear[0].text}” can’t be read`, unsaid: () => (got.missing.length === 3 && !Object.keys(got.read).length ? 'No figures are given yet' : `${quotedAll(got.missing)} ${got.missing.length === 1 ? 'isn’t' : 'aren’t'} said`)
    }[got.state]();
  }
  // What follows from the values, as the content of the row.
  function figuresLook(got) {
    const cells = [
      got.backlog !== undefined && ['Waiting after the outage', `${numberOut(got.backlog, 1)} message${got.backlog === 1 ? '' : 's'}`],
      got.net !== undefined && !got.isSlow && ['Worked off at', rateOut(got.net, got.per, -1)], got.time !== undefined && ['Caught up after', timeOut(got.time)], got.total !== undefined && ['All over after', timeOut(got.total)],
      got.busy !== undefined && !got.isSlow && ['Busy at other times', `${numberOut(got.busy * 100)}%`]
    ].filter(Boolean);
    const says = [
      ...got.unclear.map(({ key, text, why }) => ['likely', `“${key}: ${text}”:`, `${why}.`]),
      got.missing.length && ['', 'Not said yet:', `${quotedAll(got.missing)}. Without ${got.missing.length === 1 ? 'it' : 'them'}, this can’t be worked out to the end.`],
      got.isSlow && ['broken', 'It never catches up.', slowWords(got)], got.lost && ['broken', 'Messages are lost.', `${lostWords(got)} The rest is worked out as if none were.`],
      ...got.goals.map((g) => [g.isMet ? 'met' : 'broken', `${g.key === 'recovery' ? 'All over' : 'Caught up'} within ${timeOut(g.allowed)}:`, g.isMet ? `yes.${g.longest ? ` With this capacity, that holds for an outage of up to ${timeOut(g.longest, -1)}.` : ''}` : `no. ${missedWords(g, got)}`])
    ].filter(Boolean);
    return `${cells.length ? `<table class="cp-table"><tbody>${cells.map(([what, value]) => `<tr><th scope="row">${what}</th><td>${esc(value)}</td></tr>`).join('')}</tbody></table>` : ''}${says.map(([tone, what, text]) => `<p${tone ? ` data-tone="${tone}"` : ''}><b>${esc(what)}</b> ${esc(text)}</p>`).join('')}`;
  }
  function queuesPart() {
    let rows;
    try { rows = queueRows(); } catch (err) { console.error(err); return ''; }
    if (!rows.length) return '';
    const name = namesIn(versionShown().elements), told = rows.filter((r) => Object.keys(r.values).length), some = isFiguring ? rows : told;
    if (openQueue && !some.some((r) => queueKey(r) === openQueue)) {
      // Whom a row is about can change with its figures, such as when the capacity is said by the one who works.
      const same = some.find((r) => drawnBy(r.queue) === openQueue.split(' ')[1]), key = same ? queueKey(same) : '';
      if (key && triedFigures.has(openQueue)) triedFigures.set(key, triedFigures.get(openQueue));
      triedFigures.delete(openQueue);
      openQueue = key;
    }
    const row = (r, i) => {
      const key = queueKey(r), isOpen = key === openQueue, got = workOut(textsIn(r.values)), [chip, tone] = FIGURE_CHIPS[got.state], id = `queue-${i}`;
      const field = ([word, label, like]) => `<label>${label}${word === 'capacity' && !r.taker && r.takers.length > 1 ? ', by all together' : ''}<input type="text" name="${word}" data-act="figure-${word}" placeholder="${like}" value="${esc(r.values[word] ? r.values[word].text : '')}" maxlength="60" autocomplete="off" spellcheck="false"></label>`;
      return `<li class="rv-item" data-row="${esc(key)}"><button type="button" class="rv-row" data-act="queue" aria-expanded="${isOpen}" aria-controls="${id}">`
        + `<span class="rv-basis cp-chip" data-tone="${tone}">${chip}</span><span class="rv-text"><b>${esc([r.queue, r.taker].filter(Boolean).map(name).join(' → '))}</b><small>${esc(figuresShort(got))}</small></span></button>`
        + `<div class="rv-more" id="${id}"${isOpen ? '' : ' hidden'}>${!isOpen ? '' : `<form class="fg-form" data-act="figures"><div class="fg-fields">${FIGURE_FIELDS.map(field).join('')}</div><div class="fg-out" role="status">${figuresLook(got)}</div>`
        + `<div class="cp-acts"><button type="submit" class="btn btn-soft" disabled>Write into the diagram</button><button type="button" class="btn btn-soft" data-act="figures-back" hidden>Back to the diagram’s figures</button></div></form>`}</div></li>`;
    };
    const hidden = rows.length - some.length;
    return (some.length ? `<li class="rv-part">Queues in figures</li>${some.map(row).join('')}<li class="rv-note">This takes for granted that messages keep coming in at that speed, that each is as much work as the others, and that processing is back at full speed at once. So take the figures of a busy hour, and measure what can really be processed.</li>` : '')
      + (hidden || (isFiguring && told.length < rows.length) ? `<li class="rv-show"><button type="button" class="rv-pattern" data-act="queues" aria-expanded="${isFiguring}">${isFiguring ? 'Hide the queues without figures' : told.length ? `Show ${hidden} more queue${hidden === 1 ? '' : 's'} without figures` : 'Work out how fast a queue catches up'}</button></li>` : '');
  }
  const queueForm = () => reviewList.querySelector('form[data-act="figures"]');
  const typedIn = (form) => Object.fromEntries(FIGURE_FIELDS.map(([word]) => [word, form.elements[word].value.trim()]));
  // Shows what is tried in place of what the diagram says, also after the list was made again.
  function showTried() {
    const form = queueForm(), r = form && queueRows().find((one) => queueKey(one) === openQueue);
    if (!r) return;
    const tried = triedFigures.get(openQueue);
    if (tried) for (const [word] of FIGURE_FIELDS) if (form.elements[word].value.trim() !== tried[word]) form.elements[word].value = tried[word];
    const now = typedIn(form), isOther = FIGURE_FIELDS.some(([word]) => now[word] !== (r.values[word] ? r.values[word].text : ''));
    if (!isOther) triedFigures.delete(openQueue);
    form.querySelector('.fg-out').innerHTML = figuresLook(workOut(now));
    form.querySelector('[type="submit"]').disabled = !isOther;
    form.querySelector('[data-act="figures-back"]').hidden = !isOther;
  }
  function queueAct(b) {
    const { act } = b.dataset;
    if (act === 'queues') { isFiguring = !isFiguring; fillReview(); return; }
    if (act === 'figures-back') { triedFigures.delete(openQueue); reviewLook = ''; fillReview(); reviewList.querySelector('[data-act="figure-incoming"]').focus({ preventScroll: true }); return; }
    const key = b.closest('[data-row]').dataset.row;
    openAtQueue(openQueue === key ? '' : key);
  }
  function openAtQueue(key) {
    openQueue = key;
    openFinding = openStandard = openMeasure = openKind = openAsk = '';
    fillReview();
    const r = key && queueRows().find((one) => queueKey(one) === key);
    if (r) showArea(drawnFor({ elements: [r.queue, r.taker].filter(Boolean), links: [] }), false, true);
  }
  // From the command palette, or from a queue whose messages pile up. With a shape, its own queue.
  async function openQueues(of = null) {
    if (modals.length) return;
    if (!(await isDrawnAsWritten())) { toast('Fix the error first: the queues are read from the diagram', 'error'); return; }
    if (!isFlowchart(shown.type)) { toast('Queues can only be worked out for flowcharts so far', 'info'); return; }
    const rows = queueRows(), id = of || picked || shapeAtCursor(), own = rows.find(({ queue, taker, takers }) => [queue, ...(taker ? [taker] : takers)].some((e) => drawnBy(e) === id));
    if (!rows.length) { toast('No shape here counts as a queue that somebody takes messages from. The review says what does.', 'info'); return; }
    if (!isReviewing) toggleReview();
    isFiguring = true;
    openAtQueue(queueKey(own || rows.find((r) => Object.keys(r.values).length) || rows[0]));
    const field = reviewList.querySelector('[data-act="figure-incoming"]');
    if (field) { field.closest('.rv-item').scrollIntoView({ block: 'nearest' }); field.focus({ preventScroll: true }); }
  }

  // Where a property is in the text: from its name to the end of its value.
  function propertyAt(src, at) {
    const form = /[\w-]+\s*:\s*(?:"(?:[^"\\]|\\.)*"|'[^']*'|\d{1,3}(?:,\d{3})+(?!\d)[^,\n}]*|[^,\n}]*)/y;
    form.lastIndex = at;
    const m = form.exec(src);
    return { start: at, end: at + m[0].trimEnd().length };
  }
  // The edits that give elements other properties: `wanted` has { element, key, text, at }, with an empty text for one
  // that goes. A property stays in the braces where it is, and a new one goes behind the last one of its element.
  function propertyEdits(src, wanted) {
    const said = ({ key, text }) => `${key}: ${/^[\w./%][\w ./%+-]*$/.test(text) ? text : `"${text.replace(/["\\]/g, '’')}"`}`;
    const edits = [], braces = new Map(), lines = [];
    const bracesOf = (at) => { const from = src.lastIndexOf('@{', at); if (!braces.has(from)) braces.set(from, { gone: [], come: [] }); return braces.get(from); };
    for (const element of new Set(wanted.map((w) => w.element))) {
      const own = wanted.filter((w) => w.element === element), come = own.filter((w) => w.at === undefined && w.text);
      for (const w of own) if (w.at !== undefined) { if (w.text) edits.push({ ...propertyAt(src, w.at), text: said(w) }); else bracesOf(w.at).gone.push(propertyAt(src, w.at)); }
      const last = Math.max(-1, ...element.propAt.values());
      if (come.length && last >= 0) bracesOf(last).come.push(...come); else if (come.length) lines.push(`${element.name}@{ ${come.map(said).join(', ')} }`);
    }
    for (const [from, { gone, come }] of braces) {
      const all = [];
      for (let at = from + 2; ;) { while (/[\s,]/.test(src[at])) at++; if (src[at] === '}' || !/[\w-]/.test(src[at] || '')) break; const one = propertyAt(src, at); if (one.end <= at) break; all.push(one); at = one.end; }
      const left = all.filter((one) => !gone.some((g) => g.start === one.start)), close = src.indexOf('}', all.length ? all[all.length - 1].end : from);
      if (!left.length && !come.length) {
        // Nothing is left in the braces. A line that was only there for them goes as well.
        const [start, end] = lineBounds(src, from), rest = src.slice(start, from) + src.slice(close + 1, end);
        edits.push(/^\s*[\w-]+\s*;?\s*$/.test(rest) ? { start: Math.max(0, start - 1), end, text: '' } : { start: from, end: close + 1, text: '' });
        continue;
      }
      // Those beside each other go at once, with the commas up to what stays.
      const isGone = (one) => one && !left.includes(one);
      all.forEach((one, i) => {
        if (!isGone(one) || isGone(all[i - 1])) return;
        let to = i;
        while (isGone(all[to + 1])) to++;
        edits.push(all[to + 1] ? { start: one.start, end: all[to + 1].start, text: '' } : { start: i ? all[i - 1].end : one.start, end: all[to].end, text: '' });
      });
      if (come.length) { const end = all[all.length - 1].end; edits.push({ start: end, end, text: `${left.length ? ', ' : ''}${come.map(said).join(', ')}` }); }
    }
    if (lines.length) { const end = src.trimEnd().length, indent = (/\n([ \t]+)\S/.exec(src) || ['', '  '])[1]; edits.push({ start: end, end, text: lines.map((line) => `\n${indent}${line}`).join('') }); }
    return edits.map((e, i) => ({ ...e, i })).sort((a, b) => a.start - b.start || a.i - b.i);
  }
  // Gives elements other properties, as `propertyEdits`, once the text was read back as it is meant. Says whether it did.
  async function writeProperties(src, wanted, done) {
    const edits = propertyEdits(src, wanted), text = withEdits(src, edits);
    const parsed = await enqueue(() => { applyConfig(); return mermaid.prepare(text); }).then(({ parse }) => parse, () => null);
    const version = parsed && versionOf(text, parsed);
    const isRight = version && wanted.every((w) => { const e = version.elements.find((one) => one.name === w.element.name); return e && (e.props.get(w.key) || '') === w.text.replace(/["\\]/g, '’'); });
    if (code.value !== src) { toast('The text has changed meanwhile. Try again in a moment.', 'info'); return false; }
    if (!isRight) { toast(`This can’t be written into the diagram as it is. Write it as in “${wanted[0].element.name}@{ ${wanted[0].key}: ${wanted[0].text || '…'} }”.`, 'error'); return false; }
    applyEdits(src, edits);
    toast(done);
    return true;
  }
  // Writes what was tried into the diagram.
  async function writeFigures() {
    const form = queueForm(), src = code.value;
    if (!form || !shown || shown.src !== src) { toast('The text has changed meanwhile. Try again in a moment.', 'info'); return; }
    const key = openQueue, r = queueRows().find((one) => queueKey(one) === key), now = typedIn(form);
    // The capacity is that of whoever works, and the rest is about the queue.
    const home = (word) => (word === 'capacity' ? r.taker || (r.takers.length === 1 ? r.takers[0] : r.queue) : r.taker && r.takers.length > 1 && !['incoming', 'retention'].includes(word) ? r.taker : r.queue);
    const wanted = FIGURE_FIELDS.map(([word]) => { const held = r.values[word]; return { key: word, text: now[word], element: held ? held.element : home(word), at: held ? held.at : undefined, was: held ? held.text : '' }; }).filter((w) => w.text !== w.was);
    if (!wanted.length) return;
    const tried = triedFigures.get(key);
    triedFigures.delete(key);
    if (!(await writeProperties(src, wanted, 'Written into the diagram, as properties'))) triedFigures.set(key, tried);
  }

  /* ---------- Questions about a queue ---------- */
  // Questions whose answers change the design. They only come when they are asked for. An answer goes into the diagram as
  // a property of the queue, and what the drawing lacks for it can be drawn, with a preview. What each answer brings
  // and costs is fixed: nothing is weighed or recommended.
  let isAsking = false;
  let askedAbout = '';    // the queue, by its shape
  let openAsk = '';       // the question that is open, as “queue question”
  const QUESTIONS_ASKED = {
    durable: {
      title: 'Must messages survive a restart?', why: 'A queue can keep its messages in memory only. Then a restart loses all that wait in it.',
      answers: {
        yes: ['Yes', 'What waits is still there after a restart. For that, the queue has to survive it, each message has to be stored, and the queue has to confirm to whoever sends that it has the message.', 'each message is written before it counts, so it is slower.'],
        no: ['No, they may be lost', 'It is faster and simpler. Fine for what is out of date at once, such as where a vehicle is now.', 'whatever waits is gone after a restart, and nobody hears of it.']
      },
      patterns: { 'guaranteed-delivery': 'each step keeps a message until the next one has it', outbox: 'nothing gets lost before it is sent' }
    },
    twice: {
      title: 'What is worse: a message twice, or one that is lost?', why: 'When a consumer stops in the middle of its work, the queue can’t know how far it came. It delivers the message again, or it doesn’t. No queue can promise by itself that each message has its effect just once.',
      answers: {
        'at least once': ['A lost one is worse', 'A message counts as done after the work on it, so none is lost.', 'some come twice, and each consumer has to notice that. This is also the way to an effect that happens only once.'],
        'at most once': ['A repeated one is worse', 'A message counts as done before the work on it begins, so none comes twice.', 'when a consumer stops in the middle of its work, that message is lost.']
      },
      patterns: { 'idempotent-receiver': 'a message that comes again has no further effect', 'transactional-client': 'receiving and sending count together, within one messaging system' }
    },
    order: {
      title: 'Does the order of messages matter?', why: 'Several consumers at the same time are faster, but then a later message can be done before an earlier one.',
      answers: {
        none: ['No', 'As many consumers as you like can work at the same time.', 'whoever reads the results may see them in another order.'],
        by: ['Only among those that belong together', 'Those about the same thing are done one after the other, and all others at the same time.', 'the queue has to keep them together, such as in one partition for each key, and one that takes long holds up those behind it.'],
        all: ['Yes, among all of them', 'Each message is done after the one before it.', 'only one consumer can work at a time, and that is all the capacity there is.']
      },
      patterns: { resequencer: 'puts them back into their order', 'competing-consumers': 'several share the work, and the order is lost' }
    },
    fails: {
      title: 'What happens to a message that fails again and again?', why: 'Some messages can never be processed, such as one with a value that nobody expected. Trying again doesn’t help them.',
      answers: {
        'set aside': ['It is set aside', 'The others go on, and somebody can look at it, repair it and send it again.', 'somebody has to look, and those behind it overtake it.'],
        drop: ['It is dropped', 'The others go on, and nobody has to do anything.', 'it is lost. At least count them, so that somebody notices when there are many.'],
        wait: ['The others wait for it', 'The order stays, and nothing is left out.', 'one bad message stops all of them until somebody steps in.']
      },
      patterns: { 'dead-letter-channel': 'where such messages go', 'invalid-message-channel': 'for those that a consumer can’t understand', retry: 'tries again after a pause that grows' }
    },
    still: { title: 'How long may processing stand still?', why: 'Messages pile up for as long as nobody processes them, and then it takes time to catch up. Give the length of an outage and your goal, and the figures tell you whether that works out.', answers: {}, patterns: { 'guaranteed-delivery': 'messages are kept meanwhile', 'competing-consumers': 'more of them catch up faster' } },
    caller: {
      title: 'What does the caller need to hear: accepted, or done?', why: 'With a queue in between, the answer comes before the work is done. All it can say is that the message was accepted.',
      answers: {
        accepted: ['That it was accepted', 'The caller goes on at once, also when the consumer is down.', 'it needs another way to hear how it went, such as a status to look up or a message later.'],
        completed: ['That it is done', 'The caller knows how it went.', 'somebody has to wait for that. Either an answer comes back by a queue of its own, or this is better a direct call, without a queue.']
      },
      patterns: { 'request-reply': 'a message there, and one back', 'correlation-identifier': 'the answer says which request it belongs to', 'return-address': 'the request says where the answer goes' }
    }
  };
  const ASK_CHIPS = { open: ['Open', 'changed'], unclear: ['Unclear', 'likely'], todo: ['To do', 'likely'], done: ['Answered', 'added'] };
  const askKey = (queue, id) => `ask ${drawnBy(queue)} ${id}`;
  function askShort({ id, state, answer, text, todo, figures }) {
    if (state === 'open') return 'Not said';
    if (state === 'unclear') return id === 'still' ? 'A figure can’t be read' : `“${text}” is none of the answers here`;
    const words = id === 'still' ? inWords(figures.filter(({ got }) => got.read.outage).map(({ got }) => figuresShort(got)), 2) : id === 'order' && answer === 'by' ? `Only ${text}` : QUESTIONS_ASKED[id].answers[answer][0];
    return state === 'todo' && id !== 'still' ? `${words}. ${todo.length === 1 ? 'Something is' : `${todo.length} things are`} still to do` : words;
  }
  function asksPart() {
    let all;
    try { all = askedIn(versionShown()); } catch (err) { console.error(err); return ''; }
    if (!all.length) return '';
    const button = `<li class="rv-show"><button type="button" class="rv-pattern" data-act="asks" aria-expanded="${isAsking}">${isAsking ? 'Hide the questions' : `Answer questions about ${all.length === 1 ? 'the queue' : 'the queues'}`}</button></li>`;
    if (!isAsking) { openAsk = ''; return button; }
    const name = namesIn(versionShown().elements);
    if (!all.some((one) => drawnBy(one.queue) === askedAbout)) askedAbout = drawnBy(all[0].queue);
    const chosen = all.find((one) => drawnBy(one.queue) === askedAbout), { queue, asked } = chosen;
    if (!asked.some((one) => askKey(queue, one.id) === openAsk)) openAsk = '';
    const doneIn = (list) => { const done = list.filter((one) => ['done', 'todo'].includes(one.state)).length, left = list.reduce((n, one) => n + one.todo.length, 0); return `${done} of ${list.length} answered${left ? `, ${left} to do` : ''}`; };
    const pattern = ([id, why]) => `<li><button type="button" class="rv-pattern" data-pattern="${id}">${esc(ITEMS.get('pattern/' + id).title)}</button> <span>${esc(why)}</span></li>`;
    const change = (what, element, words) => `<button type="button" class="btn btn-soft" data-act="ask-change" data-change="${what}"${element ? ` data-element="${esc(drawnBy(element))}"` : ''}>${words}</button>`;
    const doing = ({ what, element }) => ({
      repeats: () => `<form data-act="ask-repeats" data-element="${esc(drawnBy(element))}"><label>${esc(name(element))} notices it<input type="text" maxlength="120" autocomplete="off" placeholder="by the number of the message" required></label><button type="submit" class="btn btn-soft">Say so</button></form><div class="cp-acts">${change('record', element, 'Draw a record of what it has had…')}</div>`,
      dead: () => `<div class="cp-acts">${change('dead', null, 'Draw a dead letter queue…')}</div>`, reply: () => (chosen.senders.length ? `<div class="cp-acts">${change('reply', null, 'Draw a way back…')}</div>` : ''), figures: () => ''
    }[what] || (() => ''))();
    const row = (one, i) => {
      const { id, state, answer, text, todo, notes } = one, { title, why, answers, patterns } = QUESTIONS_ASKED[id], key = askKey(queue, id), isOpen = key === openAsk, [chip, tone] = ASK_CHIPS[state];
      const choice = ([value, [label, gives, costs]]) => `<li><button type="button" class="btn btn-soft" ${id === 'order' && value === 'by' ? 'data-act="ask-by"' : 'data-act="answer"'} data-value="${value}" aria-pressed="${answer === value}">${esc(label)}</button><p>${esc(gives)} <i>The cost:</i> ${esc(costs)}</p>`
        + (id === 'order' && value === 'by' ? `<form data-act="answer-by"${answer === 'by' ? '' : ' hidden'}><label>One after the other by<input type="text" maxlength="60" autocomplete="off" placeholder="customer" value="${esc(answer === 'by' ? text.replace(/^(?:by|per|within)\s+/i, '') : '')}" required></label><button type="submit" class="btn btn-soft">Say so</button></form>` : '') + '</li>';
      return `<li class="rv-item" data-row="${esc(key)}"><button type="button" class="rv-row" data-act="ask" aria-expanded="${isOpen}" aria-controls="ask-${i}"><span class="rv-basis cp-chip" data-tone="${tone}">${chip}</span><span class="rv-text"><b>${esc(title)}</b><small>${esc(askShort(one))}</small></span></button>`
        + `<div class="rv-more" id="ask-${i}"${isOpen ? '' : ' hidden'}>${!isOpen ? '' : `<p>${esc(why)}</p>${one.isExactly ? '<p>“Exactly once” is what many want. It takes both: that no message is lost, and that each consumer notices a repeated one. So choose the first answer.</p>' : ''}`
          + `${Object.keys(answers).length ? `<ul class="aq-answers">${Object.entries(answers).map(choice).join('')}</ul>` : ''}`
          + `${todo.length ? `<p><b>Still to do</b></p>${todo.map((t) => `<p class="ad-says" data-tone="likely">${esc(t.text)}</p>${doing(t)}`).join('')}` : ''}${notes.length ? `<p><b>Good to know</b></p>${notes.map((note) => `<p class="ad-says">${esc(note)}</p>`).join('')}` : ''}`
          + `${id === 'durable' && one.bare && one.bare.length ? `<div class="cp-acts">${one.bare.map((e) => change('outbox', e, `Put an outbox behind ${esc(name(e))}…`)).join('')}</div>` : ''}${id === 'still' ? '<div class="cp-acts"><button type="button" class="btn btn-soft" data-act="ask-figures">Work it out in figures</button></div>' : ''}`
          + `<p><b>Patterns for it</b></p><ul>${Object.entries(patterns).map(pattern).join('')}</ul>${one.isSaid && id !== 'still' ? '<div class="cp-acts"><button type="button" class="btn btn-soft" data-act="unanswer">Take the answer back</button></div>' : ''}`}</div></li>`;
    };
    const others = all.length < 2 ? '' : `<li class="ad-link"><label>Which queue<select data-act="ask-queue">${all.map((one) => `<option value="${esc(drawnBy(one.queue))}"${one === chosen ? ' selected' : ''}>${esc(name(one.queue))}: ${doneIn(one.asked)}</option>`).join('')}</select></label></li>`;
    return `<li class="rv-part">Questions about ${esc(name(queue))}</li>${others}<li class="rv-note">${doneIn(asked)}. An answer goes into the diagram, as a property of the queue.</li>${asked.map(row).join('')}`
      + `${asked.some((one) => one.answer) ? '<li class="cp-choices"><button type="button" class="btn btn-soft" data-act="ask-rules">Copy rules that hold these answers</button></li>' : ''}${button}`;
  }
  const askedNow = () => askedIn(versionShown()).find((one) => drawnBy(one.queue) === askedAbout);
  // The answer to the open question. An empty one takes it back.
  async function answerAsk(value) {
    const src = code.value, about = askedNow(), one = about && about.asked.find(({ id }) => askKey(about.queue, id) === openAsk);
    if (!one || !shown || shown.src !== src) { toast('The text has changed meanwhile. Try again in a moment.', 'info'); return; }
    if (value === one.text) return;
    await writeProperties(src, [{ element: about.queue, key: one.key, text: value, at: about.queue.propAt.get(one.key) }], value ? 'Answered, as a property of the queue' : 'The answer was taken back');
  }

  // What can be drawn for an answer, each as for `chooseChange`.
  const ASKED_CHANGES = {
    dead: ({ queue }, name) => ({
      title: 'Draw a dead letter queue', gives: `A message that ${name(queue)} can’t deliver goes there, and the others go on.`, costs: 'somebody has to look at it.',
      options: () => [['who', 'With somebody who looks at it']],
      plan(_, about, on) {
        const dead = nameFor('Dead letter queue'), who = nameFor('Support', [dead]);
        return { gone: [], make: [{ name: dead, label: 'Dead letter queue', data: 'h-cyl', near: queue }, ...(on.has('who') ? [{ name: who, label: 'Support', shape: ['(', ')'] }] : [])], add: [[queue.name, '-.->|"Failed delivery"|', dead], ...(on.has('who') ? [[dead, '-->|"Look at it"|', who]] : [])] };
      },
      changes: () => ['After the last try, a message goes there and doesn’t come back by itself.'], decide: () => ['How often is a message tried before that, and with which pauses?', 'Who looks at it, how soon, and who tells them?', 'How does a message get back once its cause is gone?']
    }),
    record: ({ element }, name) => ({
      title: `Draw a record of what ${name(element)} has had`, gives: 'It looks a message up before it works on it, and leaves out one that it knows.', costs: 'the record grows, and has to be written together with the result.',
      plan: () => { const store = nameFor('Processed messages'); return { gone: [], make: [{ name: store, label: 'Processed messages', near: element, shape: ['[(', ')]'] }], add: [[element.name, '-->|"Record"|', store]], say: [[element, 'idempotent', 'by a record of processed messages']] }; },
      changes: () => [`${name(element)} says from then on how it copes with a repeat, so a rule can ask for it.`], decide: () => ['Is the record written in the same transaction as the result? Otherwise a crash between the two still does it twice.', 'How long is it kept? A message can come back as long as the queue keeps it.', 'What happens outside, such as an email or a payment? That needs a check of its own.']
    }),
    reply: ({ takers, senders }, name) => ({
      title: 'Draw a way back', gives: `${name(takers[0])} says when it is done, by a queue of its own.`, costs: `${senders.length ? name(senders[0]) : 'whoever asks'} has to wait for it, or to find the request again when the answer comes.`,
      ask: 'Who gets the answer', choices: senders.map((e) => ({ value: drawnBy(e), label: name(e) })),
      plan({ value }) {
        const to = senders.find((e) => drawnBy(e) === value) || senders[0], replies = nameFor('Reply queue');
        return { gone: [], make: [{ name: replies, label: 'Reply queue', data: 'h-cyl' }], add: [[takers[0].name, '-->|"Publish result"|', replies], [replies, '-->|"Answer"|', to.name]] };
      },
      changes: () => ['The answer comes later, and by another way than the request.'], decide: () => ['How does an answer find its request? By a number that both carry.', 'How long does the caller wait, and what does it do when no answer comes?', 'Would a direct call be simpler? Then a failure reaches the caller as well.']
    }),
    outbox: ({ queue, element }, name) => ({
      title: `Put an outbox behind ${name(element)}`, gives: 'It saves its own change and the message together, and a relay sends the message afterwards.', costs: 'a relay to run and to watch, and a message that can come twice.',
      plan(_, { version }) {
        const gone = version.links.filter((l) => l.way === 'on' && l.from === element && l.to === queue), own = [...new Set(version.links.filter((l) => l.way === 'on' && l.from === element && isStore(l.to)).map((l) => l.to))];
        const make = [], add = [], isOwn = own.length === 1, store = isOwn ? own[0].name : nameFor(`${name(element)} outbox`);
        if (!isOwn) { make.push({ name: store, label: `${name(element)} data and outbox`, near: element, shape: ['[(', ')]'] }); add.push([element.name, '-->|"Persist"|', store]); }
        const relay = nameFor('Message relay', [store]);
        make.push({ name: relay, label: 'Message relay', near: element, shape: ['(', ')'] });
        add.push([store, '-->|"Read outbox"|', relay], [relay, arrowSaying(withWords('Publish', gone.length ? gone[0].says : '')), queue.name]);
        return { gone, make, add };
      },
      changes: () => ['Nothing is lost between saving and sending any more.', 'After a crash, the relay can send a message again.'], decide: () => ['How often does the relay look, and who notices when it stands still?', 'When is a message taken out of the outbox?']
    })
  };
  async function askChange(b) {
    if (modals.length || !(await isDrawnAsWritten())) return;
    const about = aboutVersion(), asked = askedNow(), element = b.dataset.element ? about.version.elements.find((e) => drawnBy(e) === b.dataset.element) : null;
    if (!asked) return;
    const one = ASKED_CHANGES[b.dataset.change]({ ...asked, element }, namesIn(about.version.elements));
    await chooseChange({ title: one.title, body: 'This changes the drawing. You see it first, with what it does and what it leaves for you to decide.', about, list: [{ ...one, choices: one.choices && one.choices.length ? one.choices : [{ value: '' }] }] });
  }
  function askAct(b) {
    const { act } = b.dataset;
    if (act === 'asks') { isAsking = !isAsking; fillReview(); if (isAsking) { const first = reviewList.querySelector('[data-act="ask"]'); if (first) { first.scrollIntoView({ block: 'nearest' }); first.focus({ preventScroll: true }); } } return; }
    if (act === 'ask') { const key = b.closest('[data-row]').dataset.row; openAsk = openAsk === key ? '' : key; openFinding = openStandard = openMeasure = openKind = openQueue = ''; fillReview(); return; }
    if (act === 'answer') answerAsk(b.dataset.value);
    else if (act === 'ask-by') { const form = b.parentNode.querySelector('form'); form.hidden = false; form.querySelector('input').focus(); }
    else if (act === 'unanswer') answerAsk('');
    else if (act === 'ask-change') askChange(b);
    else if (act === 'ask-figures') openQueues(askedAbout);
    else if (act === 'ask-rules') copyText(rulesFor(askedNow(), docLabel().replace(/[“”]/g, '')), 'Copied as a ruleset. Save it as a file, or add its rules to your own');
  }
  // From the command palette, for the queue that is picked, or the first one.
  async function openAsks() {
    if (modals.length) return;
    if (!(await isDrawnAsWritten())) { toast('Fix the error first: the queues are read from the diagram', 'error'); return; }
    const all = isFlowchart(shown.type) ? askedIn(versionShown()) : [], id = picked || shapeAtCursor();
    if (!all.length) { toast(isFlowchart(shown.type) ? 'There are only questions about queues so far, and no shape here counts as one that somebody takes messages from' : 'There are only questions for flowcharts so far', 'info'); return; }
    if (!isReviewing) toggleReview();
    const own = all.find(({ queue, takers, givers }) => [queue, ...takers, ...givers].some((e) => drawnBy(e) === id)) || all[0], next = own.asked.find((one) => one.state !== 'done');
    askedAbout = drawnBy(own.queue);
    isAsking = true;
    openFinding = openStandard = openMeasure = openKind = openQueue = '';
    openAsk = next ? askKey(own.queue, next.id) : '';
    fillReview();
    const row = [...reviewList.querySelectorAll('[data-act="ask"]')].find((one) => !openAsk || one.closest('[data-row]').dataset.row === openAsk);
    if (row) { row.scrollIntoView({ block: 'nearest' }); row.focus({ preventScroll: true }); }
  }

  /* ---------- The panel ---------- */
  const reviewEl = $('review');
  const reviewList = $('review-list');
  let isReviewing = false;
  let openFinding = '';     // the one that is open, by its key
  let reviewed = null;      // what the panel shows: { of, findings, … }
  let reviewLook = '';      // as it is on the page, so that nothing typed is lost while nothing changes
  let findingRows = [], findingGlows = [];
  function toggleReview() {
    isReviewing = !isReviewing;
    if (isReviewing) {
      if (state.outline) toggleOutline();
      if (isComparing) toggleCompare();
      closeFailure();
      closeDecisions();
      closeProject();
      if (state.layout === 'code') setLayout('split');
    } else { openFinding = openStandard = openQueue = openAsk = ''; triedFigures.clear(); }
    reviewEl.hidden = !isReviewing;
    $('btn-review').setAttribute('aria-pressed', String(isReviewing));
    reviewLook = '';
    fillReview();
    if (isReviewing) (reviewList.querySelector('button') || reviewEl).focus({ preventScroll: true });
  }

  function markFinding(finding) {
    for (const row of findingRows) row.classList.remove('in-finding');
    for (const g of findingGlows) g.cancel();
    findingRows = findingGlows = [];
    if (!finding || !shown || shown.src !== code.value) return;
    findingRows = [...new Set(finding.links.map((l) => edLines.children[l.line - 1]))].filter(Boolean);
    for (const row of findingRows) row.classList.add('in-finding');
    findingGlows = drawnFor(finding).map((el) => el.animate({ filter: [GLOW, GLOW] }, { duration: 0, fill: 'both' }));
  }
  const drawnFor = (finding) => [...finding.elements.map((e) => (e.isGroup ? 's:' : 'n:') + e.name), ...finding.links.map((l) => l.id)].flatMap(drawnAs);

  function fillReview() {
    if (!isReviewing) { markFinding(null); return; }
    let none = '';
    reviewed = null;
    if (!shown || errorLine || failed) none = 'The review comes back once the diagram can be drawn.';
    else if (shown.type !== 'flowchart-v2') none = 'The review is only for flowcharts so far.';
    else {
      try { reviewed = reviewOf(shown.src, shown.parsed, null, versionShown()); } catch (err) { console.error(err); none = 'Something went wrong in the editor, so nothing was looked at.'; }
    }
    if (reviewed && !reviewed.findings.some((f) => f.key === openFinding)) openFinding = '';
    if (!ruled || !ruled.results.some((r) => r.rule.id === openStandard)) openStandard = '';
    if (!reviewed || !isMeasuring) openMeasure = '';
    const { findings = [], circles = { more: 0, isAll: true }, loops = 0, left = [] } = reviewed || {};
    const accepted = findings.filter((f) => f.accepted);
    const [open, known] = [findings.filter((f) => !f.accepted && !isAside(f)), findings.filter((f) => !f.accepted && isAside(f))];
    const isPartial = !!reviewed && !!(shown.swallowed.length || shown.leftOut.length);
    const notes = [
      isPartial && 'A line is missing from the diagram, so more could stand out.',
      circles.more && `There ${circles.more === 1 && circles.isAll ? 'is one more way round' : `are ${circles.isAll ? '' : 'at least '}${circles.more} more ways round`} through elements that are listed here.`,
      !circles.isAll && 'There are more ways round than can be looked at, so more could stand out.',
      loops && `${loops === 1 ? 'A way round goes' : `${loops > 20 ? 'Over 20' : loops} ways round go`} through a decision, which reads as a loop of a process, so ${loops === 1 ? 'it isn’t' : 'they aren’t'} listed.`,
      ...left.map((a) => `Line ${a.line} accepts ${a.kind ? 'something that isn’t found any more' : 'nothing that is known: it can be a “cycle”, “shared”, “single point”, “distributed monolith”, “chatty” or “centre”'}.`)
    ].filter(Boolean);
    const row = (f) => {
      const { title, basis, means, fine, patterns } = FINDINGS[f.kind];
      const isOpen = f.key === openFinding;
      const id = `finding-${findings.indexOf(f)}`;
      return `<li class="rv-item${f.accepted ? ' is-accepted' : ''}" data-row="${esc(f.key)}"><button type="button" class="rv-row" aria-expanded="${isOpen}" aria-controls="${id}" data-finding="${findings.indexOf(f)}">`
        + `<span class="rv-basis" data-basis="${basis}">${basis}</span><span class="rv-text"><b>${title}</b><small>${esc(f.names.join(', '))}</small></span></button>`
        + `<div class="rv-more" id="${id}"${isOpen ? '' : ' hidden'}><p>${esc(f.about)}</p>`
        + `<p><b>${basis === 'Fact' ? 'It rests on the drawing:' : basis === 'Question' ? 'Only you can say:' : 'It rests on a reading:'}</b> ${esc(f.basis)}</p><p><b>What it can mean:</b> ${means}</p><p><b>Fine when</b> ${fine}</p>`
        + (isOpen && !f.accepted && hasChanges(f) ? '<button type="button" class="btn btn-soft" data-advice>Try a change…</button>' : '')
        + `<p><b>Patterns that change it</b></p><ul>${patterns.map(([p, why]) => `<li><button type="button" class="rv-pattern" data-pattern="${p}">${esc(ITEMS.get('pattern/' + p).title)}</button> <span>${why}</span></li>`).join('')}</ul>`
        + (ANTI_OF[f.kind] ? `<p><b>As an anti-pattern:</b> <button type="button" class="rv-pattern" data-anti="${ANTI_OF[f.kind]}">${esc(ITEMS.get('anti/' + ANTI_OF[f.kind]).title)}</button></p>` : '')
        + (f.accepted ? `<p><b>Accepted on line ${f.accepted.line}:</b> ${esc(f.accepted.because || 'without a reason')}</p><button type="button" class="btn btn-soft" data-again>Raise it again</button>`
          : '<form><label>Accept it, because<input type="text" maxlength="200" autocomplete="off" required></label><button type="submit" class="btn btn-soft">Accept</button></form>')
        + '</div></li>';
    };
    const [standardsPart, offer] = rulesetPart();
    const [kindsAsked, kindsKnown, kindsInferred] = none ? ['', '', []] : kindsPart();
    const look = (shown && !errorLine && !failed ? originPart(!none, kindsInferred) : '') + standardsPart + (none ? `<li class="rv-note">${none}</li>` : (open.length ? open.map(row).join('') : `<li class="rv-note">${!circles.isAll ? 'Nothing else was found.' : accepted.length ? 'Nothing else stands out.' : 'Nothing stands out.'} It looked for circular dependencies, shared stores, chatty calls and signs of a distributed monolith.</li>`)
      + (known.length ? `<li class="rv-part">Good to know</li>${known.map(row).join('')}` : '')
      + (accepted.length ? `<li class="rv-part">Accepted</li>${accepted.map(row).join('')}` : '') + notes.map((n) => `<li class="rv-note">${n}</li>`).join('') + kindsAsked + queuesPart() + asksPart() + kindsKnown + measuresPart())
      + '<li class="rv-note">This is about the diagram. What it leaves out may well be there.</li>' + offer;
    if (look !== reviewLook) { reviewLook = look; refill(reviewList, look, reviewEl); showTried(); }
    const queue = !none && (openQueue ? queueRows().find((r) => queueKey(r) === openQueue) : openAsk && askedNow());
    const standard = openStandard && ruled.results.find((r) => r.rule.id === openStandard);
    const kind = openKind && !none && versionShown().elements.find((e) => drawnBy(e) === openKind);
    markFinding(kind ? { elements: [kind], links: [] } : queue ? { elements: [queue.queue, queue.taker].filter(Boolean), links: [] } : standard ? standardMarks(standard) : openMeasure ? measuresOf(versionShown()).find((m) => m.id === openMeasure).mark : findings.find((f) => f.key === openFinding) || null);
  }

  // Accepting is an edit like any other: a comment at the end of the diagram, which one undo takes back.
  function acceptFinding({ kind, names, by }, reason) {
    addComment(`accepted: ${ACCEPTED_AS[kind]} ${names.map(inQuotes).join(', ')}${by ? ` by ${by.map(inQuotes).join(', ')}` : ''} because ${reason}`, 'Accepted, with your reason in the diagram');
  }
  function addComment(words, done) {
    const src = code.value;
    if (!shown || shown.src !== src) { toast('The text has changed meanwhile. Try again in a moment.', 'info'); return; }
    const at = src.trimEnd().length;
    const indent = (/\n([ \t]+)\S/.exec(src) || ['', '  '])[1];
    const text = `%% ${words.replace(/\s+/g, ' ').trim()}`;
    applyEdits(src, [{ start: at, end: at, text: `\n${indent}${text}` }], { start: at + 1 + indent.length, end: at + 1 + indent.length + text.length });
    toast(done);
  }
  // Takes out the line of a comment, by where it starts.
  function dropComment(at) {
    const src = code.value;
    if (!shown || shown.src !== src) { toast('The text has changed meanwhile. Try again in a moment.', 'info'); return; }
    const [start, end] = lineBounds(src, at);
    applyEdits(src, [end < src.length ? { start, end: end + 1, text: '' } : { start: Math.max(0, start - 1), end, text: '' }]);
  }
  const confirmWords = (element, is) => `confirmed: ${inQuotes(calledSo(element))} is ${is ? KIND_WORDS[is] : 'neither'}`;
  const findingOf = (el) => reviewed && reviewed.findings[Number(el.closest('.rv-item').querySelector('[data-finding]').dataset.finding)];
  reviewList.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button') : null;
    if (b && b.dataset.act === 'measures') { isMeasuring = !isMeasuring; fillReview(); return; }
    if (b && b.dataset.act === 'measure') {
      openMeasure = openMeasure === b.dataset.measure ? '' : b.dataset.measure;
      openFinding = openStandard = openKind = openQueue = openAsk = '';
      fillReview();
      if (openMeasure) showArea(drawnFor(measuresOf(versionShown()).find((m) => m.id === openMeasure).mark), false, true);
      return;
    }
    if (b && /^(?:guess|twins|origin)/.test(b.dataset.act || '')) { originAct(b); return; }
    if (b && /^(?:kinds?|confirm|unconfirm)$/.test(b.dataset.act || '')) { kindAct(b); return; }
    if (b && /^(?:queues?|figures-back)$/.test(b.dataset.act || '')) { queueAct(b); return; }
    if (b && /^(?:asks?|answer|unanswer|ask-.*)$/.test(b.dataset.act || '')) { askAct(b); return; }

    if (b && b.dataset.act) { rulesetAct(b); return; }
    if (!b || !reviewed) return;
    if (b.dataset.pattern) { openTemplates({ item: ITEMS.get('pattern/' + b.dataset.pattern) }); return; }
    if (b.dataset.anti) { openTemplates({ item: ITEMS.get('anti/' + b.dataset.anti) }); return; }
    if (b.hasAttribute('data-again')) { dropComment(findingOf(b).accepted.start); return; }
    if (b.hasAttribute('data-advice')) { offerChanges(findingOf(b)); return; }
    if (!b.dataset.finding) return;
    const finding = findingOf(b);
    openFinding = openFinding === finding.key ? '' : finding.key;
    openStandard = openMeasure = openKind = openQueue = openAsk = '';
    fillReview();
    if (openFinding) showArea(drawnFor(finding), false, true);
  });
  reviewList.addEventListener('change', (e) => { if (e.target.dataset.act === 'ask-queue') { askedAbout = e.target.value; openAsk = ''; fillReview(); } });
  reviewList.addEventListener('input', (e) => {
    if (e.target.form && e.target.form === queueForm()) { triedFigures.set(openQueue, typedIn(e.target.form)); showTried(); }
  });
  reviewList.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.dataset.act === 'approve') { approveCase(e.target); return; }
    if (e.target.dataset.act === 'figures') { writeFigures(); return; }
    if (e.target.dataset.act === 'answer-by') { const by = e.target.querySelector('input').value.trim().replace(/^(?:by|per|within)\s+/i, ''); if (by) answerAsk(`by ${by}`); return; }
    if (e.target.dataset.act === 'ask-repeats') {
      const src = code.value, how = e.target.querySelector('input').value.trim(), element = versionShown().elements.find((one) => drawnBy(one) === e.target.dataset.element);
      if (how && element) writeProperties(src, [{ element, key: 'idempotent', text: how, at: element.propAt.get('idempotent') }], 'Said in the diagram, as a property');
      return;
    }
    const reason = e.target.querySelector('input').value.trim();
    if (reason) acceptFinding(findingOf(e.target), reason);
  });
  $('btn-review').addEventListener('click', toggleReview);

  /* ---------- Trying a change ---------- */
  // The broker that is there already is used again, whichever way it says that it is one.
  const isDead = (e) => /dead.?letter/i.test(`${e.name} ${e.label}`);
  const isBroker = (e) => isQueue(e) && !isDead(e) && !e.isGroup && /broker|bus|kafka|rabbit/i.test(`${e.name} ${e.label}`);
  const canBeCalled = (e) => !(e.isGroup && /^subGraph\d+$/.test(e.name));   // Mermaid's own number is no name to write
  const ADVICE = {
    cycle: [{
      id: 'event', title: 'Let one of them announce it', gives: 'The one that announces doesn’t know who listens, so the circle is open.', costs: 'the answer comes later, and the whole flow can’t be read in one place any more.', ask: 'Which call becomes an event?',
      ways: ({ found }) => found.filter((l) => l.way === 'on' && canBeCalled(l.from) && canBeCalled(l.to)).map((l) => ({ value: l.key, label: linkWords(l), link: l })).reverse(),
      plan({ link }, { version }) {
        const others = version.elements.filter((e) => !e.isGroup && e !== link.from && e !== link.to), brokers = others.filter(isBroker);
        const old = others.find((e) => [e.name, e.label].some((name) => /^(?:events|event ?bus|message (?:bus|broker))$/i.test(name))) || (brokers.length === 1 ? brokers[0] : undefined);
        const bus = old ? old.name : nameFor('Event bus');
        const isThere = (from) => !!old && version.links.some((l) => l.from === from && l.to === old && l.way === 'on');
        const of = link.says ? `: ${link.says}` : '';
        return { gone: [link], make: old ? [] : [{ name: bus, label: 'Event bus', shape: ['([', '])'] }], add: [
          ...(isThere(link.from) ? [] : [[link.from.name, `-->|"${quote(`publishes${of}`)}"|`, bus]]), ...(isThere(link.to) ? [] : [[link.to.name, '-->|subscribes to|', bus]])
        ] };
      },
      note: 'The arrow of the one that listens points at the bus: it depends on it, and no longer on the one that announces.'
    }, {
      id: 'coordinator', title: 'Put a coordinator in front', gives: 'The steps are called from one place, and don’t call each other.', costs: 'the coordinator has to know every step, and nothing works without it.',
      ways: ({ finding, found }) => (finding.byGroup || found.length > 6 || found.some((l) => l.way !== 'on' || l.from.isGroup || l.to.isGroup) ? [] : [{ value: '' }]),
      plan(_, { version, found }) {
        const parts = new Set(found.map((l) => l.to));
        const callers = [...new Set(version.links.filter((l) => l.way === 'on' && parts.has(l.to) && !parts.has(l.from) && canBeCalled(l.from)).map((l) => l.from))].slice(0, 3);
        const name = nameFor('Coordinator');
        return { gone: found, make: [{ name, label: 'Coordinator', shape: ['[', ']'] }], add: [...callers.map((e) => [e.name, '-->', name]), ...found.map((l) => [name, l.says ? `-->|"${quote(l.says)}"|` : '-->', l.to.name])] };
      },
      note: 'What calls them today is led to the coordinator as well. Take out the direct ways that aren’t needed any more.'
    }],
    shared: [{
      id: 'own', title: 'A store for each', gives: 'Each can change its tables without asking the others.', costs: 'what one needs of the others’ data has to be asked for or sent, and reports over all of it get harder.', ask: 'Who keeps the store that is there?',
      ways: ({ users }) => users.filter(canBeCalled).map((e) => ({ value: standsFor(e), label: wordOf(e), user: e })),
      plan({ user }, { store, users, found, arrow }) {
        const [make, add, names] = [[], [], []];
        for (const e of users) {
          if (e === user) continue;
          const label = `${wordOf(e)} DB`;
          const name = nameFor(label, names);
          names.push(name);
          make.push({ name, label, shape: ['[(', ')]'], near: store });
          for (const l of found) if (l.from === e || (l.to === e && l.way !== 'on')) add.push(arrow(l, store, name));
        }
        return { gone: found.filter((l) => l.from !== user && !(l.to === user && l.way !== 'on')), make, add };
      }
    }, {
      id: 'owner', title: 'One owns it, and the others ask', gives: 'Only one has to know the tables.', costs: 'the others wait for it, and stand still when it does.', ask: 'Who owns the store?',
      ways: ({ users }) => users.filter(canBeCalled).map((e) => ({ value: standsFor(e), label: wordOf(e), user: e })),
      plan({ user }, { version, users, found }) {
        const asks = (e) => version.links.some((l) => (l.from === e && l.to === user && l.way !== 'open') || (l.way === 'both' && l.from === user && l.to === e));
        return { gone: found.filter((l) => l.from !== user && !(l.to === user && l.way !== 'on')), make: [], add: users.filter((e) => e !== user && canBeCalled(e) && !asks(e)).map((e) => [e.name, '-->|asks|', user.name]) };
      }
    }],
    point: [{
      id: 'copies', title: 'Say that it runs as several copies', gives: 'One can fail without the others. It stays one element, so your rules about it still hold.', costs: 'the copies may keep nothing that the others need, and something has to share out the work.',
      ways: () => [{ value: '' }],
      plan: (_, { point }) => ({ gone: [], make: [], add: [], stack: point }),
      note: 'It is drawn as a stack. That only says how it is meant: the copies have to be there as well.'
    }, {
      id: 'second', title: 'Draw a second one beside it', gives: 'There is another way when one of them fails.', costs: 'both have to be kept alike, and a rule that names the first one doesn’t know the second.',
      ways: ({ found }) => (found.length > 16 ? [] : [{ value: '' }]),
      plan(_, { point, found, arrow }) {
        const label = `${wordOf(point)} 2`, name = nameFor(label);
        return { gone: [], make: [{ name, label, shape: ['[', ']'], near: point }], add: found.map((l) => arrow(l, point, name)) };
      }
    }]
  };

  // What the plans need to know: the version as it is, and how its links are written.
  let latestVersion = { of: null, version: null };
  function versionShown() {
    if (latestVersion.of !== shown) latestVersion = { of: shown, version: versionOf(shown.src, shown.parsed) };
    return latestVersion.version;
  }
  function aboutVersion() {
    const { src, parsed } = shown;
    const pieces = new Map(syntaxNodes(parsed.ast).filter((n) => n.type === 'Edge').map((n) => [n.id, n]));
    return {
      finding: null, version: versionShown(),
      // The same link as it is written, with another element at the end where the one was.
      arrow(l, was, name) {
        const n = pieces.get(l.id);
        const how = src.slice(n.linkRange.start, n.linkRange.end).trim().replace(/^[\w-]+@(?=\S)/, '');
        const isFirst = n.from === was.name;
        return [isFirst ? name : n.from, how, isFirst ? n.to : name];
      }
    };
  }
  // For a finding, also its links, and who is meant.
  function aboutFinding(finding) {
    const about = aboutVersion();
    const { version } = about;
    const ids = new Set(finding.links.map((l) => l.id));
    const all = finding.elements.map((e) => version.elements.find((one) => standsFor(one) === standsFor(e)));
    return {
      ...about, finding, found: version.links.filter((l) => ids.has(l.id)),
      store: finding.kind === 'shared' ? all[0] : null, users: finding.kind === 'shared' ? all.slice(1) : [], point: finding.kind === 'point' ? all[0] : null
    };
  }
  const waysFor = (list, about) => list.map((one) => ({ ...one, choices: one.ways(about) })).filter((one) => one.choices.length);
  function hasChanges(finding) {
    if (!ADVICE[finding.kind]) return false;
    try { return waysFor(ADVICE[finding.kind], aboutFinding(finding)).length > 0; } catch (err) { console.error(err); return false; }
  }

  /* ---------- Refactoring an arrow ---------- */
  // The same for an arrow that is picked. Besides what it gains and costs, each says what `changes`, and what
  // it leaves open: `decide`. `options` are the parts that can be left out. `a` and `b` are what the arrow leads
  // from and to, in words.
  const PROTOCOL = /^(?:https?|rest|grpc|soap|graphql|rpc|tcp|udp|json|api|sync|calls?|asks?|uses?|requests?)(?:[\s/,+-]+(?:https?|rest|json|api|grpc|soap|xml|tls|sync|calls?|2|1\.1))*$/i;
  const withWords = (word, says) => (says && !PROTOCOL.test(says) ? `${word}: ${says}` : word);
  const arrowSaying = (text) => `-->|"${quote(text)}"|`;
  const otherCallers = (version, link) => version.links.filter((l) => l.way === 'on' && l.to === link.to && l.from !== link.from).length;
  const REFACTORINGS = [{
    id: 'broker', title: 'Send it through a message broker',
    gives: ({ a, b }) => `${a} no longer waits for ${b}, and goes on when ${b} is down, as long as the broker is there.`, costs: () => 'the answer comes later, and there is a broker to run.',
    options: ({ a, b }) => [['outbox', 'Save it with an outbox, so that a crash between saving and sending loses no message'], ['twice', `Let ${b} remember what it has had`], ['dead', 'Keep what can’t be delivered in a dead letter queue']],
    ways: ({ link }) => ([link.from, link.to].some((e) => isStore(e) || isQueue(e) || DECISIONS.has(e.shape)) ? [] : [{ value: '' }]),
    plan(_, { version, link, a, b }, on) {
      const { from, to, says } = link;
      const [make, add] = [[], []];
      const creates = (label, kind, near = null, called = label) => { const name = nameFor(called, make.map((one) => one.name)); make.push({ name, label, near, ...(kind === 'queue' ? { data: 'h-cyl' } : { shape: kind === 'store' ? ['[(', ')]'] : ['(', ')'] }) }); return name; };
      const there = version.elements.filter(isBroker);
      const broker = there.length === 1 ? there[0].name : creates('Message broker', 'queue');
      const leads = (x, y) => version.links.some((l) => l.way === 'on' && l.from.name === x && l.to.name === y);
      const publishes = (name) => { if (!leads(name, broker) || says) add.push([name, arrowSaying(withWords('Publish', says)), broker]); };
      if (on.has('outbox')) {
        const own = [...new Set(version.links.filter((l) => l.way === 'on' && l.from === from && isStore(l.to)).map((l) => l.to))];
        const store = own.length === 1 ? own[0].name : creates(`${a} data and outbox`, 'store', from, `${a} outbox`);
        if (own.length !== 1) add.push([from.name, arrowSaying('Persist'), store]);
        const relay = creates('Message relay', 'part', from);
        add.push([store, arrowSaying('Read outbox'), relay]);
        publishes(relay);
      } else publishes(from.name);
      if (!leads(broker, to.name)) add.push([broker, arrowSaying('Consume'), to.name]);
      if (on.has('twice')) add.push([to.name, arrowSaying('Record'), creates('Processed messages', 'store', to)]);
      if (on.has('dead') && !version.elements.some((e) => isDead(e) && leads(broker, e.name))) add.push([broker, `-.->|"${quote('Failed delivery')}"|`, creates('Dead letter queue', 'queue')]);
      return { gone: [link], make, add };
    },
    changes: ({ a, b }, on) => [
      `${a} gets no answer from ${b} in the same call any more.`, 'The two agree only after a while: that is eventual consistency.',
      on.has('outbox') ? `${a} saves its change and the message about it in one transaction. The relay sends it afterwards, and after a crash perhaps again.` : `If ${a} stops between saving and sending, the message is lost.`,
      on.has('twice') ? `A message can still arrive twice, and ${b} can notice it.` : 'A message can arrive twice.'
    ],
    // What it promises hangs on the parts that were ticked.
    holds: ({ a, b }, on) => PatternLibrary.asRows({
      delivery: `At least once, if ${b} confirms a message after its work. If it counts as done before that, a crash loses it.`,
      kept: `Has to be set up: a queue that survives a restart, messages that are stored, and a confirmation of the broker for ${on.has('outbox') ? 'the relay' : a}.`,
      order: `At most within one queue, with one consumer${on.has('outbox') ? ' and one relay' : ''}. A message that is delivered again can come after others.`,
      twice: on.has('twice') ? `${b} notices a repeat for as long as it keeps the record, if it saves that in the same transaction as its work.` : `Up to ${b}. Nothing here notices them yet.`,
      recovery: on.has('dead') ? 'What wasn’t confirmed is delivered again. After the last try it goes to the dead letter queue, and waits there for somebody.' : 'What wasn’t confirmed is delivered again. How often, and what happens after that, is a setting.',
      effect: on.has('twice') ? `Once for each message, for what ${b} saves itself. An email or a payment elsewhere needs a check of its own.` : `That ${b} does its work only once for each message, the broker doesn’t promise.`
    }),
    decide: ({ a, b }, on) => [
      `What does ${a} do until the answer is there?`, 'How long are messages kept, and how often is delivery tried again?',
      ...(on.has('twice') ? [] : [`What does ${b} do with a message that it has had already?`]), 'Which messages have to stay in order, such as those about one customer?', on.has('dead') ? 'Who looks at the dead letter queue, and when?' : 'What happens to a message that can’t be delivered?'
    ]
  }, {
    id: 'breaker', title: 'Add a circuit breaker',
    gives: ({ a, b }) => `When ${b} keeps failing, ${a} stops calling it for a while and doesn’t hang with it.`, costs: () => 'while it is open, calls are turned away that might have worked.',
    options: () => [['fallback', 'With another answer while it is open']],
    ways: ({ link }) => (isStore(link.from) || isQueue(link.from) || isQueue(link.to) || DECISIONS.has(link.from.shape) || DECISIONS.has(link.to.shape) || /circuit.?breaker/i.test(link.says) ? [] : [{ value: '' }]),
    plan(_, { link, a }, on) {
      const label = `${a} fallback`, name = nameFor(label);
      return { gone: [], relabel: { link, says: link.says ? `${link.says}, circuit breaker` : 'Circuit breaker' }, make: on.has('fallback') ? [{ name, label, shape: ['(', ')'], near: link.from }] : [], add: on.has('fallback') ? [[link.from.name, '-.->|"While it is open"|', name]] : [] };
    },
    holds: () => PatternLibrary.BY_ID.get('circuit-breaker').guarantees,
    changes: ({ a, b }) => [`After some failures, calls of ${a} fail at once, without reaching ${b}.`, `It is a part of ${a}, so it is written on the arrow and is no service of its own.`],
    decide: ({ a, b }, on) => [`After how many failures does it open, and when is ${b} tried again?`, on.has('fallback') ? 'Which other answer is good enough?' : `What does ${a} do while it is open?`, 'Who hears about it when it opens?']
  }, {
    id: 'layer', title: 'Put an anti-corruption layer in between',
    gives: ({ a, b }) => `${a} and ${b} each keep their own words, and only the layer knows both.`, costs: () => 'it has to follow the changes of the other side, and a call takes one step more.',
    ask: 'Whose side is it on?',
    ways: ({ link, a, b }) => ([link.from, link.to].some((e) => isStore(e) || isQueue(e) || DECISIONS.has(e.shape)) ? []
      : link.from.parent === link.to.parent ? [{ value: '', side: link.from }] : [{ value: 'from', label: a, side: link.from }, { value: 'to', label: b, side: link.to }]),
    plan({ side }, { link, arrow }) {
      const label = 'Anti-corruption layer', name = nameFor(label);
      return { gone: [link], make: [{ name, label, shape: ['[', ']'], near: side }], add: [[link.from.name, '-->', name], arrow(link, link.from, name)] };
    },
    changes: ({ a, b }) => [`${a} doesn’t know the model of ${b} any more.`, 'When one side changes its model, only the layer has to change.'],
    decide: ({ b, version, link }) => ['Is the layer a part of a service, or one of its own?', 'What happens to what can’t be translated?', ...(otherCallers(version, link) ? [`Do the others that use ${b} go through it as well?`] : [])]
  }, {
    id: 'cache', title: 'Put a cache in front',
    gives: ({ b }) => `Answers come faster, ${b} gets fewer calls, and some answers are there even when it is down.`, costs: () => 'an answer can be out of date.',
    ask: 'Who asks for what isn’t in the cache?',
    ways: ({ link, a }) => (isStore(link.from) || isQueue(link.from) || isQueue(link.to) || DECISIONS.has(link.from.shape) || DECISIONS.has(link.to.shape) || /\b(?:writes?|saves?|stores?|persists?|inserts?|updates?|deletes?|publish(?:es)?|sends?)\b/i.test(link.says) ? []
      : [{ value: 'aside', label: `${a} (cache-aside)` }, { value: 'through', label: 'The cache (read-through)' }]),
    plan({ value }, { link, b }) {
      const label = `${b} cache`, name = nameFor(label);
      const miss = link.says ? `${link.says}, on a miss` : 'On a miss';
      return value === 'aside' ? { gone: [], relabel: { link, says: miss }, make: [{ name, label, shape: ['[(', ')]'], near: link.from }], add: [[link.from.name, arrowSaying('Look up'), name]] }
        : { gone: [link], make: [{ name, label, shape: ['(', ')'], near: link.from }], add: [[link.from.name, '-->', name], [name, arrowSaying(miss), link.to.name]] };
    },
    changes: ({ a, b }, on, { value }) => [`${a} can get an answer that ${b} has changed since.`, value === 'aside' ? `${a} has to fill the cache itself.` : `${a} only knows the cache, and no longer calls ${b}.`],
    decide: ({ b }) => ['How old may an answer be?', `What takes an entry out when ${b} changes?`, 'What happens when the cache is empty and all ask at once?']
  }];
  // The link that is picked, or at the cursor, when it can be refactored: one arrow, between two that can be named.
  function arrowOf(id) {
    if (!id || !isLink(id) || !shown || !isFlowchart(shown.type)) return null;
    const edge = flowEdges().find((e) => e.ast === id);
    if (!edge || !['on', 'back'].includes(wayOf(id, edge))) return null;
    const about = aboutVersion();
    const link = about.version.links.find((l) => l.id === id);
    if (!link || link.from === link.to || !canBeCalled(link.from) || !canBeCalled(link.to)) return null;
    return { ...about, link, a: wordOf(link.from), b: wordOf(link.to) };
  }
  async function refactorArrow() {
    if (modals.length) return;
    if (!(await isDrawnAsWritten())) { toast('Fix the error first: a diagram is refactored through its text', 'error'); return; }
    if (!isFlowchart(shown.type)) { toast('Only flowcharts can be refactored so far', 'info'); return; }
    // With the cursor beside the only arrow of a line, that one is meant.
    let id = picked || shapeAtCursor();
    if (!isLink(id || '')) {
      const line = lineOf(shown.src, code.selectionStart);
      const beside = picked ? [] : syntaxNodes(shown.parsed.ast).filter((n) => n.type === 'Edge' && lineOf(shown.src, (n.linkRange || n.range).start) === line);
      id = beside.length === 1 ? beside[0].id : '';
    }
    const about = arrowOf(id);
    if (!about) { toast('Pick an arrow with one direction first, in the diagram or with the cursor in its text', 'info'); return; }
    const list = waysFor(REFACTORINGS, about);
    if (!list.length) { toast('For this arrow, there is no refactoring yet', 'info'); return; }
    await chooseChange({ title: `Refactor ${about.a} → ${about.b}`, body: 'This changes the drawing. You see it first, with what it does and what it leaves for you to decide.', list, about });
  }

  // Writes a plan into the text, and reads it back. Resolves to { text, svg, does, parts }, or to a reason why
  // it can't be done.
  async function draftChange(plan, about, comments = []) {
    if (plan.relabel) {
      // The words on an arrow are changed where they are. When several arrows share them, as in A & B --> C, the
      // one is written again instead.
      const { link, says } = plan.relabel;
      const inPlace = await writeChange(plan, about, comments);
      if (typeof inPlace !== 'string') return inPlace;
      const again = [link.from.name, `${{ dotted: '-.->', thick: '==>' }[link.stroke] || '-->'}|"${quote(says)}"|`, link.to.name];
      return writeChange({ ...plan, relabel: null, gone: [...plan.gone, link], add: [again, ...plan.add] }, about, comments);
    }
    return writeChange(plan, about, comments);
  }
  async function writeChange(plan, about, comments) {
    const { src } = shown;
    const { version, finding } = about;
    const read = (text) => enqueue(() => { applyConfig(); return mermaid.prepare(text); }).then(({ parse }) => parse, () => null);
    const taken = plan.gone.length ? withoutLinks(new Set(plan.gone.map((l) => l.id))) : [];
    if (!taken) return 'the links can’t be taken out of their lines';
    if (plan.relabel) {
      const { label, spots } = abilities(plan.relabel.link.id);
      const words = quote(plan.relabel.says);
      if (label && label.at) {
        const isQuoted = src[label.at.start - 1] === '"' && src[label.at.end] === '"';
        taken.push({ start: label.at.start, end: label.at.end, text: isQuoted ? words : `"${words}"` });
      } else if (spots.length) taken.push({ start: spots[0][0], end: spots[0][0], text: `|"${words}"|` });
      else return 'the arrow can’t have words here';
    }
    let text = withEdits(src, taken);
    const declare = ({ name, label, shape, data }) => (data ? `${name}@{ shape: ${data}, label: "${quote(label)}" }` : `${name}${shape[0]}"${quote(label)}"${shape[1]}`);
    // A new element goes into the group of the one it stands beside.
    const loose = [];
    for (const one of plan.make) {
      const group = one.near && one.near.parent;
      const parsed = group && await read(text);
      const place = parsed && syntaxNodes(parsed.ast).find((n) => n.type === 'Subgraph' && n.name === group.name);
      const [start, end] = place ? lineBounds(text, place.range.end - 1) : [0, 0];
      if (!place || text.slice(start, end).trim() !== 'end') { loose.push(one); continue; }
      text = `${text.slice(0, start)}${indentAt(text, start)}  ${declare(one)}\n${text.slice(start)}`;
    }
    const statements = statementsOf(shown.parsed.ast).filter((s) => s.parent.type === 'Document');
    const indent = statements.length ? indentAt(src, statements[statements.length - 1].start) : '  ';
    const lines = [...loose.map(declare), ...plan.add.map((words) => words.join(' ')), ...(plan.stack ? [`${plan.stack.name}@{ shape: procs }`] : []), ...(plan.say || []).map(([e, key, value]) => `${e.name}@{ ${key}: ${value} }`), ...comments.map((one) => `%% ${one}`)];
    const end = text.trimEnd().length;
    text = text.slice(0, end) + lines.map((line) => `\n${indent}${line}`).join('') + text.slice(end);

    const parsed = await read(text);
    if (!parsed) return 'Mermaid can’t read it';
    const now = versionOf(text, parsed);
    const reason = unlikePlan(plan, version, now);
    if (reason) return reason;
    const drawn = await tryDrawing(text);
    if (!drawn) return 'Mermaid can’t draw it';
    const was = { ...version, rules: checkRules(src, shown.parsed, 'flowchart-v2'), review: reviewOf(src, shown.parsed) };
    const changes = changesOf(was, now, new Set(), new Set());
    return { text, svg: drawn.svg, does: whatItDoes(finding, changes, reviewOf(text, parsed)), parts: changes.rows.added.flatMap((r) => r.parts) };
  }

  // Whether something came out in another way than planned: what, or an empty text.
  function unlikePlan(plan, was, now) {
    const { link: reworded = null, says = '' } = plan.relabel || {};
    const gone = new Set([...plan.gone, reworded]);
    const signs = (list, isWhole) => list.map((l) => JSON.stringify([l.way, ...(l.way === 'on' ? [l.from, l.to].map(standsFor) : [l.from, l.to].map(standsFor).sort()), ...(isWhole ? [l.says, l.stroke] : [])]));
    const rest = signs(now.links, true);
    for (const one of signs(was.links.filter((l) => !gone.has(l)), true)) {
      const i = rest.indexOf(one);
      if (i < 0) return 'another link would change';
      rest.splice(i, 1);
    }
    if (reworded) {
      const i = rest.indexOf(signs([{ ...reworded, says }], true)[0]);
      if (i < 0) return 'the words on the arrow would be read in another way';
      rest.splice(i, 1);
    }
    const pairs = rest.map((one) => JSON.parse(one).slice(1, 3).map((e) => e.slice(2)).sort().join('\n')).sort();
    if (JSON.stringify(pairs) !== JSON.stringify(plan.add.map(([a, , b]) => [a, b].sort().join('\n')).sort())) return 'the new links would be read in another way';
    const after = new Map(now.elements.map((e) => [standsFor(e), e]));
    for (const e of was.elements) {
      const one = after.get(standsFor(e));
      const isAsIt = one && one.label === e.label && (one.shape === e.shape || e === plan.stack) && (one.parent ? standsFor(one.parent) : '') === (e.parent ? standsFor(e.parent) : '');
      if (!isAsIt) return `${calledSo(e)} would change`;
      after.delete(standsFor(e));
    }
    if (plan.stack && !SEVERAL.has(now.elements.find((e) => standsFor(e) === standsFor(plan.stack)).shape)) return 'the shape would stay as it is';
    return [...after.keys()].sort().join() === plan.make.map((one) => `n:${one.name}`).sort().join() ? '' : 'other elements would come with it';
  }

  // What a change does, by the same review and rules as before: rows of { tone, text }.
  function whatItDoes(finding, { rules, findings, standards, decided }, after) {
    const rows = !finding ? [] : [[...after.findings, ...after.circles.all].some((f) => f.key === finding.key) ? { tone: 'likely', text: `It still stands out: ${FINDINGS[finding.kind].title.toLowerCase()} ${finding.names.join(', ')}.` }
      : { tone: 'added', text: `No longer stands out: ${FINDINGS[finding.kind].title.toLowerCase()} ${finding.names.join(', ')}.` }];
    for (const f of findings.fresh) if (!f.accepted) rows.push({ tone: 'likely', text: `New: ${FINDINGS[f.kind].title.toLowerCase()}. ${f.about}` });
    for (const f of findings.over) if (!finding || f.key !== finding.key) rows.push({ tone: 'added', text: `No longer stands out: ${FINDINGS[f.kind].title.toLowerCase()} ${f.names.join(', ')}.` });
    let isTouched = false;
    for (const { before, rule } of rules.all) {
      if (before.state === rule.state) continue;
      isTouched = true;
      if (rule.state === 'broken') rows.push({ tone: 'broken', text: `Breaks the rule “${before.said}”: ${aboutRoutes(rule)}` });
      else if (before.state === 'broken') rows.push({ tone: 'added', text: `Keeps the rule “${before.said}” again.` });
      else rows.push({ tone: 'likely', text: `The rule “${before.said}” ${rule.state === 'idle' ? 'has nothing to check any more' : 'holds'}.` });
    }
    for (const { rule, state: is, was, why, fresh, still, over } of standards ? standards.all : []) {
      if (fresh.length) rows.push({ tone: rule.severity === 'error' ? 'broken' : 'likely', text: `Breaks ${rule.id} of ${given.ruleset.name}: ${textsOf(fresh)}` });
      else if (is === 'unread') { if (was !== 'unread') rows.push({ tone: 'likely', text: `Whether it keeps ${rule.id} of ${given.ruleset.name} isn’t certain: ${why}.` }); }
      else if (over && !still.length) rows.push({ tone: 'added', text: `Keeps ${rule.id} of ${given.ruleset.name} again.` });
    }
    for (const d of decided ? decided.all : []) {
      if (d.news.length) rows.push({ tone: DECIDED[d.state][1] === 'broken' ? 'broken' : 'likely', text: `${d.id} ${d.state === 'reconsider' ? 'has to be reconsidered' : 'has to be looked at'}: ${d.news.map((s) => s.text).join(' ')}` });
      else if (d.prose) rows.push({ tone: 'likely', text: `${d.id} should be read again, as ${inWords(d.touched.map((t) => t.said))} ${d.touched.length === 1 ? 'changes' : 'change'}. ${d.prose}` });
    }
    if (rules.all.length && !isTouched) rows.push({ tone: 'changed', text: `Nothing changes for your ${rules.all.length === 1 ? 'rule' : `${rules.all.length} rules`}.` });
    return rows;
  }

  const adviceModal = $('modal-advice');
  async function offerChanges(finding) {
    if (modals.length || !finding || !(await isDrawnAsWritten())) return;
    const about = aboutFinding(finding);
    const list = waysFor(ADVICE[finding.kind], about);
    if (list.length) await chooseChange({ title: `${FINDINGS[finding.kind].title}: what could be drawn instead`, body: `${finding.about} Which of these fits, the drawing can’t tell.`, list, about });
  }

  // Lets the user choose one of the changes, shows it, and writes it into the text.
  async function chooseChange({ title, body, list, about }) {
    const src = code.value;
    const told = (words, ...rest) => (typeof words === 'function' ? words(about, ...rest) : words || []);
    $('advice-title').textContent = title;
    $('advice-body').textContent = body;
    $('advice-ways').innerHTML = list.map((one, i) => `<label class="advice-way"><input type="radio" name="advice" value="${i}"${i ? '' : ' checked'}><span><b>${one.title}</b><small>${esc(told(one.gives))} <i>The cost:</i> ${esc(told(one.costs))}</small></span></label>`).join('');
    $('advice-ways').classList.toggle('is-long', list.length > 2);   // then only the chosen one says all
    const okBtn = $('advice-ok'), picker = $('advice-pick'), choice = $('advice-choice'), preview = $('advice-preview'), does = $('advice-does');
    const options = $('advice-options'), more = $('advice-more'), keep = $('advice-keep');
    const chosen = () => list[Number($('advice-ways').querySelector('input:checked').value)];
    const rows = (texts) => texts.map((text) => Object.assign(document.createElement('li'), { textContent: text }));
    const say = (text) => { preview.replaceChildren(Object.assign(document.createElement('p'), { textContent: text })); does.replaceChildren(); };
    let result = null, turn = 0, close;
    keep.checked = false;
    const show = async () => {
      const own = ++turn;
      const one = chosen();
      const way = one.choices[Math.max(0, choice.selectedIndex)] || one.choices[0];
      const on = new Set([...options.querySelectorAll('input:checked')].map((box) => box.value));
      const open = told(one.decide, on, way);
      $('advice-changes').replaceChildren(...rows(told(one.changes, on, way)));
      $('advice-decide').replaceChildren(...rows(open));
      fillHolds('advice-holds', one.holds && told(one.holds, on, way));
      more.hidden = !one.decide;
      result = null;
      okBtn.disabled = true;
      say('Drawing it…');
      let next;
      try { next = await draftChange(one.plan(way, about, on), about, keep.checked ? open.map((text) => `to decide: ${text}`) : []); } catch (err) { console.error(err); next = 'something went wrong in the editor'; }
      if (own !== turn || adviceModal.hidden) return;
      if (code.value !== src) { close(false); toast('The text has changed meanwhile, so nothing was changed', 'info'); return; }
      if (typeof next === 'string') { say(`This can’t be done here: ${next}.`); return; }
      result = { ...next, title: one.title };
      showPreview(preview, next.svg);
      for (const id of next.parts) for (const el of preview.querySelectorAll(`[data-ast="${CSS.escape(id)}"]`)) el.animate({ filter: [GLOW, GLOW] }, { duration: 0, fill: 'both' });
      does.replaceChildren(...[...next.does, ...(one.note ? [{ tone: 'changed', text: one.note }] : [])].map(({ tone, text }) => Object.assign(document.createElement('li'), { textContent: text, className: `is-${tone}` })));
      okBtn.disabled = false;
    };
    const choose = () => {
      const one = chosen();
      picker.hidden = !one.ask || one.choices.length < 2;
      picker.querySelector('span').textContent = one.ask || '';
      choice.replaceChildren(...one.choices.map((c) => Object.assign(document.createElement('option'), { value: c.value, textContent: c.label || '' })));
      choice.selectedIndex = 0;
      const all = told(one.options);
      options.hidden = !all.length;
      options.replaceChildren(...all.map(([id, text]) => {
        const label = document.createElement('label');
        label.append(Object.assign(document.createElement('input'), { type: 'checkbox', value: id }), text);
        return label;
      }));
      return show();
    };
    $('advice-ways').onchange = choose;
    choice.onchange = options.onchange = keep.onchange = show;
    const ok = await new Promise((resolve) => {
      close = (value) => { turn++; $('advice-ways').onchange = choice.onchange = options.onchange = keep.onchange = okBtn.onclick = $('advice-cancel').onclick = null; closeModal(adviceModal); resolve(value); };
      okBtn.onclick = () => { if (result) close(true); };
      $('advice-cancel').onclick = () => close(false);
      openModal(adviceModal, $('advice-ways').querySelector('input:checked'), () => close(false));
      choose();
    });
    if (!ok) return;
    if (code.value !== src) { toast('The text has changed meanwhile, so nothing was changed', 'info'); return; }
    // As one edit, from the first difference to the last, so that one undo takes it back.
    const { text } = result;
    let start = 0, end = 0;
    while (start < src.length && start < text.length && src[start] === text[start]) start++;
    while (end < src.length - start && end < text.length - start && src[src.length - 1 - end] === text[text.length - 1 - end]) end++;
    unlinkRows();
    pick('');
    view.auto = true;   // so that all of it comes into view
    applyEdits(src, [{ start, end: src.length - end, text: text.slice(start, text.length - end) }], { start, end: start });
    toast(`${result.title}: done. One undo takes it back.`);
  }

  /* ============================================================
     COMPARING — what changed since another version
     ============================================================ */
  // The version before is a text: the diagram as it was last saved, a checkpoint, or another file. What is different is
  // worked out in checks.js.

  /* ---------- The panel ---------- */
  const compareEl = $('compare');
  const compareList = $('compare-list');
  let isComparing = false;
  let compared = null;          // the version before: { name, isSaved, text, … } as from `versionOf`, or with `problem`
  let differences = null;       // what the panel shows: { rows, … }, and `all` of its rows by key
  let openChange = '';          // the row that is open, by its key
  let apart = new Set();        // pairs that only look like one element renamed
  let without = new Set();      // the links that are left out to see how it would be, by their keys
  let compareLook = '';
  let changeRows = [], changeGlows = [];
  const glowIn = (colour) => `drop-shadow(0 0 2px var(--${colour})) drop-shadow(0 0 6px var(--${colour}))`;
  const lit = (glow) => ({ filter: [glow, glow] });
  const STILL = { duration: 0, fill: 'both' };
  function toggleCompare() {
    isComparing = !isComparing;
    if (isComparing) {
      if (state.outline) toggleOutline();
      if (isReviewing) toggleReview();
      closeFailure();
      closeDecisions();
      closeProject();
      if (state.layout === 'code') setLayout('split');
      if (!checkpoints) loadCheckpoints();
    } else { openChange = ''; without.clear(); }
    compareEl.hidden = !isComparing;
    $('btn-compare').setAttribute('aria-pressed', String(isComparing));
    compareLook = '';
    fillCompare();
    if (isComparing) (compareList.querySelector('button') || compareEl).focus({ preventScroll: true });
  }
  function forgetCompared() {
    compared = null;
    openChange = '';
    apart = new Set();
    without = new Set();
    isBeside = false;
    if (isComparing) toggleCompare();
  }

  // Takes a text as the version before. It is read once, and stays as it is while this one is edited.
  async function compareWith(text, name, isSaved = false) {
    const doc = docTurn;
    const src = text.replace(/\r\n?/g, '\n');
    const next = { name, isSaved, text: src };
    try {
      if (!src.trim()) throw new Error('it is empty');
      const { parse } = await enqueue(() => { applyConfig(); return mermaid.prepare(src); });
      if (!isFlowchart(mermaid.detectType(src))) next.problem = 'it isn’t a flowchart, and only these can be compared so far';
      else {
        Object.assign(next, versionOf(src, parse), { rules: checkRules(src, parse, 'flowchart-v2'), review: reviewOf(src, parse) });
        next.isPartial = (await findSwallowed(src, parse)).length > 0;
      }
    } catch (err) { next.problem = src.trim() ? `Mermaid can’t read it: ${describeError(err, src).summary}` : 'it is empty'; }
    if (doc !== docTurn) return;
    compared = next;
    openChange = '';
    apart = new Set();
    without = new Set();
    fillCompare();
    (compareList.querySelector('button') || compareEl).focus({ preventScroll: true });
  }
  const isFlowchart = (type) => /^flowchart/.test(type);
  const compareWithSaved = () => compareWith(state.savedText, docLabel(), true);
  async function compareWithFile() {
    let file;
    try {
      if (window.showOpenFilePicker) {
        const [handle] = await window.showOpenFilePicker({ types: [{ description: 'Mermaid or Markdown', accept: { 'text/plain': ['.mmd', '.mermaid', '.txt', '.md'] } }] });
        file = await handle.getFile();
      } else file = await new Promise((resolve) => { const input = Object.assign(document.createElement('input'), { type: 'file', accept: fileInput.accept }); input.onchange = () => resolve(input.files[0]); input.click(); });
    } catch (_) { return; }
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) { toast(`${file.name} is too large to open (2 MB max)`, 'error'); return; }
    let text;
    try { text = await file.text(); } catch (_) { toast(`Couldn’t read ${file.name}`, 'error'); return; }
    if (!isMarkdown(file.name)) { await compareWith(text, `“${file.name}”`); return; }
    const blocks = mermaidBlocks(text);
    if (!blocks.length) { toast(`No \`\`\`mermaid block found in ${file.name}`, 'error'); return; }
    const block = blocks.length === 1 ? blocks[0] : await chooseBlock(blocks, `“${file.name}” has ${blocks.length} Mermaid blocks. Which one do you want to compare with?`);
    if (block) await compareWith(block.source, `“${block.heading || `Diagram ${block.at + 1}`}” in “${file.name}”`);
  }

  // What the open row is about stands out, or else all that was added. Links that are left out are faint.
  function markChanges() {
    for (const row of changeRows) row.classList.remove('in-finding');
    for (const g of changeGlows) g.cancel();
    changeRows = changeGlows = [];
    if (!isComparing || !differences || !shown || shown.src !== code.value) return;
    const open = differences.all.get(openChange);
    const [lines, parts] = open ? [open.lines, open.parts] : [differences.rows.added.flatMap((r) => r.lines), differences.rows.added.flatMap((r) => r.parts)];
    changeRows = [...new Set(lines.map((n) => edLines.children[n - 1]))].filter(Boolean);
    for (const row of changeRows) row.classList.add('in-finding');
    const paint = (ids, frame) => changeGlows.push(...[...new Set(ids)].slice(0, 200).flatMap(drawnAs).map((el) => el.animate(frame, STILL)));
    // Beside the version before, what was changed stands out as well, in a colour of its own.
    const isBoth = !beforeEl.hidden;
    if (isBoth && !open) paint(differences.rows.changed.flatMap((r) => r.parts), lit(glowIn('info')));
    if (isBoth && open && open.fails) paintFall(parts, paint);
    else paint(parts, lit(isBoth && open ? glowsOf(open).now : GLOW));
    paint(differences.left, { opacity: [.2, .2] });
  }
  const linksLeftOut = () => new Set(versionShown().links.filter((l) => without.has(l.key)).map((l) => l.id));

  /* ---------- Both drawings ---------- */
  let isBeside = false;        // whether the user wants to see both
  let chosenBefore = '';       // the shape that was clicked in the version before, when it isn't in this one
  let beforeJob = null;        // what was drawn last, is being drawn, or can't be: { of, look, isFailed }
  let beforeSeq = 0;
  let beforeGlows = [];
  let headsLook = '';
  let likeness = { was: null };
  const drawnBefore = (id) => [...beforeOut.querySelectorAll(`[data-ast="${CSS.escape(id)}"]`)];
  // The elements and links that are in both versions: `twins` and `pairs` as above, and their ids in the drawings.
  function alike() {
    if (likeness.was !== compared || likeness.shown !== shown || likeness.apart !== apart || likeness.n !== apart.size) {
      const now = versionShown();
      const { twins } = twinsOf(compared, now, apart);
      const { pairs } = linkPairs(compared, now, twins);
      const nowOf = new Map([...[...twins].map(([a, b]) => [drawnBy(a), drawnBy(b)]), ...[...pairs].map(([l, m]) => [l.id, m.id])]);
      likeness = { was: compared, shown, apart, n: apart.size, twins, pairs, nowOf, wasOf: new Map([...nowOf].map(([a, b]) => [b, a])) };
    }
    return likeness;
  }
  // What a row is about in the version before.
  const partsBefore = (row) => row.was || row.parts.map((id) => alike().wasOf.get(id)).filter(Boolean);
  // The colours for what a row is about, in both drawings. What isn't there in one has only its ends in it.
  const paintFall = ([failed, ...affected], paint) => { paint(affected, lit(glowIn('warn'))); if (failed) paint([failed], lit(glowIn('danger'))); };
  function glowsOf(row) {
    const { added, removed, changed } = differences.rows;
    return added.includes(row) ? { now: GLOW, was: glowIn('fg-1') } : removed.includes(row) ? { now: glowIn('fg-1'), was: glowIn('danger') } : changed.includes(row) ? { now: glowIn('info'), was: glowIn('info') } : { now: GLOW, was: GLOW };
  }

  const canBeBeside = () => !!compared && !compared.problem;
  function toggleBeside() {
    isBeside = beforeEl.hidden;
    if (failing) { failing.isBoth = isBeside; fillFailure(); }
    else if (isBeside && !isComparing) toggleCompare();
    else fillCompare();
  }
  // Shows the version before for as long as the comparison is open, or a failure that is shown in both.
  function syncBeside() {
    const isOn = canBeBeside() && (failing ? failing.isBoth : isBeside && isComparing) && !!shown && isFlowchart(shown.type);
    if (!compared && beforeJob) { before = beforeJob = null; beforeOut.innerHTML = ''; }
    if (isOn === beforeEl.hidden) {
      beforeEl.hidden = $('now-head').hidden = !isOn;
      canvasesEl.parentNode.classList.toggle('is-both', isOn);
      stood = null;
      chosenBefore = '';
      // Two drawings need the room of the text. It comes back with the end of this, unless the user has chosen since.
      if (isOn && state.layout === 'split') { setLayout('preview'); state.layoutWas = 'split'; } else if (!isOn && state.layoutWas) setLayout(state.layoutWas);
      if (isOn && !picked) setGlow('');
      view.auto = true;
      arrangeBoth(true);
      fitView({ animate: false });
    }
    bothAt = null;
    if (isOn) {
      drawBefore();
      fillHeads();
    }
    markBefore();
  }
  // Side by side, or one above the other where that shows them clearly larger, as it does with wide ones. While the
  // text is edited, this stays as it is.
  function arrangeBoth(isNew) {
    const { clientWidth: w, clientHeight: h } = canvasesEl;
    if (!w || !hasBeside()) return;
    const zoomIn = (vw, vh) => Math.min(view.cap, zoomToFit(vw, vh, diagram, true), zoomToFit(vw, vh, before, true));
    canvasesEl.dataset.way = zoomIn(w, h / 2) > zoomIn(w / 2, h) * (!isNew && canvasesEl.dataset.way === 'down' ? .8 : 1.25) ? 'down' : 'across';
  }
  new ResizeObserver(() => arrangeBoth()).observe(canvasesEl);

  // Draws the version before with the settings of this one. What it sets itself, such as a theme, holds for it.
  async function drawBefore() {
    const of = compared, look = JSON.stringify(chosenConfig());
    if (beforeJob && beforeJob.of === of && beforeJob.look === look) return;
    const job = beforeJob = { of, look, isFailed: false };
    beforeEl.classList.add('is-busy');
    $('before-note').hidden = true;
    let drawn = null;
    try { drawn = await drawAside(`ms-before-${++beforeSeq}`, of.text, () => beforeJob === job); } catch (err) { if (beforeJob === job) console.error(err); }
    if (beforeJob !== job) return;
    beforeEl.classList.remove('is-busy');
    beforeOut.innerHTML = drawn ? holdBack(drawn.svg).svg : '';
    if (!drawn) {
      before = null;
      job.isFailed = true;
      $('before-note').hidden = false;
      if (view.auto) fitView({ animate: false });
      return;
    }
    if (typeof drawn.bindFunctions === 'function') drawn.bindFunctions(beforeOut);
    holdBackIn(beforeOut);
    const twins = new Map();
    for (const el of beforeOut.querySelectorAll('[data-ast][data-id]')) if (!twins.has(el.dataset.id)) twins.set(el.dataset.id, el.dataset.ast);
    const isAgain = !!before && before.of === of;   // in another theme, for example
    before = { of, twins, ...sizeDrawing(beforeOut.querySelector('svg')), at: isAgain ? before.at : [0, 0] };
    bothAt = null;
    if (!isAgain) stood = null;
    applyCanvasLook();
    arrangeBoth(!isAgain);
    if (view.auto) fitView({ animate: false }); else applyView();
    markBefore();
  }

  // Marks in the version before: what isn't there any more, or was different. With a row open, what that is about.
  // For a failure, what it reached.
  function markBefore() {
    for (const g of beforeGlows) g.cancel();
    beforeGlows = [];
    if (!hasBeside()) return;
    const paint = (ids, frame) => beforeGlows.push(...[...new Set(ids)].slice(0, 400).flatMap(drawnBefore).map((el) => el.animate(frame, STILL)));
    if (failing) { if (reached && reached.before) paintReach(reached.before, paint); }
    else if (differences) {
      const open = differences.all.get(openChange);
      if (open && open.fails) paintFall(open.was, paint);
      else if (open) paint(partsBefore(open), lit(glowsOf(open).was));
      else {
        paint(differences.rows.changed.flatMap(partsBefore), lit(glowIn('info')));
        paint(differences.rows.removed.flatMap(partsBefore), lit(glowIn('danger')));
      }
    }
    const chosen = chosenBefore || (picked && alike().wasOf.get(picked));
    if (chosen) paint([chosen], lit(GLOW));
  }

  // The words at the top of both: which version it is, and what the colours in it mean.
  function fillHeads() {
    const keys = (all) => all.filter(([n]) => n).map(([n, word, tone]) => `<span class="bs-key" data-tone="${tone}">${n} ${word}</span>`).join('');
    let was = '', now = '';
    if (failing) {
      const told = (f) => {
        if (!f) return '<span>What fails isn’t in it</span>';
        const all = Object.entries(REACHED).map(([kind, { chip, tone }]) => [[...f.states.values()].filter((s) => s.state === kind).length, chip.toLowerCase(), tone]);
        return keys(all) || '<span>Nothing else reached</span>';
      };
      if (reached) [was, now] = [told(reached.before), told(reached.failed.size || reached.cut.size ? reached : null)];
    } else if (differences) {
      const { added, removed, changed } = differences.rows;
      was = keys([[removed.length, 'removed', 'removed'], [changed.length, 'changed', 'waiting']]);
      now = keys([[added.length, 'added', 'added'], [changed.length, 'changed', 'waiting']]);
    }
    const look = [nameOfCompared(), was, now].join('\n');
    if (look === headsLook) return;
    headsLook = look;
    $('before-name').textContent = nameOfCompared();
    $('before-keys').innerHTML = was;
    $('now-keys').innerHTML = now;
  }
  $('before-close').addEventListener('click', () => { toggleBeside(); (isComparing ? compareEl : failing ? failureEl : viewportEl).focus({ preventScroll: true }); });

  // The shape at a point in the version before. A link is thin, so one close by counts, unless the point is in an element.
  function shapeBefore(x, y) {
    const at = (px, py) => {
      for (const top of document.elementsFromPoint(px, py)) {
        for (let el = top; el !== beforeOut && beforeOut.contains(el); el = el.parentElement) {
          const id = el.dataset.ast || before.twins.get(el.dataset.id);
          if (id) return id;
        }
      }
      return '';
    };
    const hit = at(x, y);
    if (hit && !hit.startsWith('s:')) return hit;
    for (const [dx, dy] of [[0, -4], [4, 0], [0, 4], [-4, 0], [3, -3], [3, 3], [-3, 3], [-3, -3]]) { const near = at(x + dx, y + dy); if (isLink(near)) return near; }
    return hit;
  }
  // A click there chooses the same shape in the drawing now, when it is there, and opens the row about it.
  function pickBefore(id) {
    const twin = id && alike().nowOf.get(id);
    if (twin) showSource(twin, false);
    else {
      unlinkRows();
      setGlow('');
      chosenBefore = id;
      markBefore();
    }
    if (id) openRowOf(id, true);
  }
  function openRowOf(id, isBefore) {
    if (!isComparing || !differences) return;
    const { added, removed, changed } = differences.rows;
    const row = isBefore ? [...removed, ...changed].find((r) => partsBefore(r).includes(id)) : [...added, ...changed].find((r) => r.parts.includes(id));
    if (!row || row.key === openChange) return;
    openChange = row.key;
    fillCompare();
    const own = [...compareList.querySelectorAll('[data-row]')].find((li) => li.dataset.row === row.key);
    if (own) own.scrollIntoView({ block: 'nearest' });
  }

  function fillCompare() {
    differences = null;
    if (!isComparing) { syncBeside(); markChanges(); return; }
    const canSaved = state.savedToDisk && !!state.savedText.trim();
    // The latest checkpoints of this diagram, without those that have just this text.
    const near = (checkpoints || []).filter((one) => isOfThis(one) && one.text !== code.value).slice(0, 3), all = (checkpoints || []).length;
    const choices = `<li class="rv-note">Compare this diagram with the version before, such as the one that was approved.</li>`
      + `<li class="cp-choices">${canSaved ? `<button type="button" class="btn btn-soft" data-act="saved">The saved version of ${esc(docLabel())}</button>` : ''}`
      + near.map((one) => `<button type="button" class="btn btn-soft" data-act="checkpoint" data-id="${esc(one.id)}"><span>“${esc(one.name)}”, <time>${stampOf(one.at)}</time></span></button>`).join('')
      + `<button type="button" class="btn btn-soft" data-act="checkpoints">${all > near.length ? `All ${all} checkpoints…` : 'Checkpoints…'}</button><button type="button" class="btn btn-soft" data-act="file">Another file…</button></li>`;
    let look = '';
    if (!compared) look = choices;
    else if (compared.problem) look = `<li class="rv-note">${esc(compared.name)} can’t be compared: ${esc(compared.problem)}</li>${choices}`;
    else if (!shown || errorLine || failed) look = '<li class="rv-note">The comparison comes back once the diagram can be drawn.</li>';
    else if (!isFlowchart(shown.type)) look = '<li class="rv-note">Only flowcharts can be compared so far.</li>';
    else {
      try { look = comparison(); } catch (err) { console.error(err); differences = null; look = '<li class="rv-note">Something went wrong in the editor, so nothing was compared.</li>'; }
    }
    if (look !== compareLook) { compareLook = look; refill(compareList, look, compareEl); }
    syncBeside();
    markChanges();
  }
  // Fills the list of a panel, and keeps the keyboard at the same button of the same row.
  function refill(list, look, panel) {
    const held = list.contains(document.activeElement) ? document.activeElement : null;
    const same = held && [held.closest('[data-row]') && held.closest('[data-row]').dataset.row, held.dataset.act || ''];
    list.innerHTML = look;
    if (!held) return;
    const row = same[0] && [...list.querySelectorAll('[data-row]')].find((one) => one.dataset.row === same[0]);
    ((row || list).querySelector(same[1] ? `[data-act="${same[1]}"]` : 'button') || (row && row.querySelector('button')) || panel).focus({ preventScroll: true });
  }

  const nameOfCompared = () => (!compared.isSaved ? compared.name : `${compared.text !== state.savedText ? 'an earlier version' : 'the saved version'} of ${compared.name}`);

  // Works out the differences, and gives them as the content of the panel.
  function comparison() {
    const now = versionShown();
    const left = new Set(now.links.filter((l) => without.has(l.key)).map((l) => l.id));
    without = new Set(now.links.filter((l) => left.has(l.id)).map((l) => l.key));   // some may be gone by now
    const others = otherDiagrams();
    differences = differencesOf(compared, now, { apart, left, others, isPartial: !!(compared.isPartial || shown.swallowed.length || shown.leftOut.length) });
    const { parts, numbers, ruleRows, isPartial, isAll, unread, rules: { all: ruleList }, counts } = differences;
    if (!differences.all.has(openChange)) openChange = '';
    const quiet = ruleList.length - ruleRows.length;
    const { rules } = compared;
    const rulesNote = !rules.length ? 'The version before has no rules to check.' : quiet ? `${quiet === 1 ? 'One rule' : `${quiet} rules`} of the version before ${quiet === 1 ? 'holds' : 'hold'}, as it was.` : '';
    const tried = now.links.filter((l) => left.has(l.id));
    const name = differences.name = nameOfCompared();
    let n = 0;
    const row = (r) => {
      const isOpen = r.key === openChange;
      const id = `change-${n++}`;
      const isOut = r.link && left.has(r.link.id);
      return `<li class="rv-item${isOut ? ' is-out' : ''}" data-row="${esc(r.key)}"><button type="button" class="rv-row" data-act="open" aria-expanded="${isOpen}" aria-controls="${id}">`
        + `<span class="rv-basis cp-chip" data-tone="${r.tone}">${r.chip}</span><span class="rv-text"><b>${esc(r.title)}</b><small>${esc(r.sub)}</small></span></button>`
        + `<div class="rv-more" id="${id}"${isOpen ? '' : ' hidden'}>${r.about ? `<p>${esc(r.about)}</p>` : ''}`
        + (r.there && r.there.line ? `<p><b>Before, line ${r.there.line}:</b> <code>${esc(r.there.text)}</code></p>` : '')
        + `<div class="cp-acts">${r.lines.slice(0, 4).map((line) => `<button type="button" class="btn btn-soft" data-act="line" data-line="${line}">Line ${line}</button>`).join('')}`
        + (r.link ? `<button type="button" class="btn btn-soft" data-act="without" aria-pressed="${isOut}">${isOut ? 'Put it back' : 'Try without it'}</button>${isOut ? '<button type="button" class="btn btn-soft" data-act="cut">Take it out of the text</button>' : ''}` : '')
        + (r.pair ? '<button type="button" class="btn btn-soft" data-act="apart">They are two different ones</button>' : '')
        + (r.fails ? '<button type="button" class="btn btn-soft" data-act="fail">Show it in both drawings</button>' : '') + '</div></div></li>';
    };
    return `<li class="rv-note">Compared with ${esc(name)}. <button type="button" class="rv-pattern" data-act="again">Change…</button></li>`
      + `<li class="cp-choices"><button type="button" class="btn btn-soft" data-act="beside" aria-pressed="${isBeside}">${isBeside ? 'Show only this version' : 'Show both drawings'}</button></li>`
      + (tried.length ? `<li class="rv-note cp-tried">As if ${esc(inWords(tried.map(linkWords)))} ${tried.length === 1 ? 'wasn’t' : 'weren’t'} there. Your text is as it was. <button type="button" class="rv-pattern" data-act="all">Put back</button></li>` : '')
      + `<li><table class="cp-table"><thead><tr><th scope="col"></th><th scope="col">Before</th><th scope="col">Now</th><th scope="col">Change</th></tr></thead><tbody>${counts.filter(([what, a, b]) => what !== 'Groups' || a || b).map(([what, a, b, isAll = true]) => `<tr${['Broken rules', 'Ruleset cases', 'Decisions to reconsider'].includes(what) && b > a ? ' class="is-worse"' : ''}><th scope="row">${what}${isAll ? '' : ', at least'}</th><td>${a}</td><td>${b}</td><td>${isAll ? change(a, b) : ''}</td></tr>`).join('')}</tbody></table></li>`
      + parts.map(([title, rows]) => `<li class="rv-part">${title}</li>${rows.map(row).join('')}`).join('')
      + (parts.length ? '' : '<li class="rv-note">Nothing is different, apart from styles and comments.</li>')
      + numbersPart(numbers)
      + (!others ? `<li class="rv-note">What this means for other diagrams shows once you <button type="button" class="rv-pattern" data-act="project">open their folder</button>.</li>`
        : parts.some(([title]) => title === ELSEWHERE) ? '' : `<li class="rv-note">As far as the names tell, this changes nothing that the ${others.length === 1 ? 'other diagram' : `${others.length} other diagrams`} in “${esc(project.name)}” ${others.length === 1 ? 'shows' : 'show'}.</li>`)
      + (rulesNote ? `<li class="rv-note">${rulesNote}</li>` : '')
      + (unread.standards.length ? `<li class="rv-note">${esc(notChecked(unread.standards, given.ruleset.name))}</li>` : '')
      + (isAll ? '' : '<li class="rv-note">There are more ways round than can be looked at, so there can be more differences.</li>')
      + (isPartial ? '<li class="rv-note">A line is missing from one of the drawings, so there can be more differences.</li>' : '')
      + '<li class="cp-choices"><button type="button" class="btn btn-soft" data-act="copy">Copy as Markdown</button><button type="button" class="btn btn-soft" data-act="download">Download</button><button type="button" class="btn btn-soft" data-act="checkpoints">Keep a checkpoint…</button></li>'
      + '<li class="rv-note">This is about the drawings. Whether a change is right, they can’t tell.</li>';
  }
  function numbersPart(numbers) {
    const own = numbers.filter((m) => !m.isSame);
    return '<li class="rv-part">In numbers</li>'
      + (own.length ? `<li><table class="cp-table cp-numbers"><thead><tr><th scope="col"></th><th scope="col">Before</th><th scope="col">Now</th><th scope="col">Change</th></tr></thead><tbody>${own.map((m) => `<tr><th scope="row">${m.title}<small>${esc(m.at)}</small></th><td>${m.was}</td><td>${m.now}</td><td>${m.change}</td></tr>`).join('')}</tbody></table></li>` : '')
      + `<li class="rv-note">${own.length === numbers.length ? '' : own.length ? `The other ${numbers.length - own.length} numbers are as they were. ` : `All ${numbers.length} numbers are as they were. `}What each one counts is in the review.</li>`;
  }

  compareList.addEventListener('click', async (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-act]') : null;
    if (!b) return;
    const own = b.closest('[data-row]');
    const row = own && differences ? differences.all.get(own.dataset.row) : null;
    const { act } = b.dataset;
    if (act === 'saved') await compareWithSaved();
    else if (act === 'checkpoints') openCheckpoints();
    else if (act === 'checkpoint') { const one = (checkpoints || []).find(({ id }) => id === b.dataset.id); if (one) await compareWithCheckpoint(one); }
    else if (act === 'file') await compareWithFile();
    else if (act === 'again') { compared = null; fillCompare(); }
    else if (act === 'project') openProjectFolder();
    else if (act === 'beside') toggleBeside();
    else if (act === 'all') { without.clear(); fillCompare(); }
    else if (act === 'copy' && differences) copyText(reportOf(differences, docLabel()), 'Copied the comparison as Markdown');
    else if (act === 'download' && differences) download(new Blob([reportOf(differences, docLabel())], { type: 'text/markdown;charset=utf-8' }), `${baseName(ownName())}-changes.md`);
    if (!row) return;
    if (act === 'open') {
      openChange = openChange === row.key ? '' : row.key;
      fillCompare();
      if (!openChange) return;
      // What isn't there any more: what is left of it now, so that both show the same.
      if (hasBeside()) showBoth(row.parts.length ? row.parts : partsBefore(row).map((id) => alike().nowOf.get(id)).filter(Boolean), partsBefore(row));
      else showArea(row.parts.flatMap(drawnAs), false, true);
      const line = row.lines.length && edLines.children[row.lines[0] - 1];
      if (line) line.scrollIntoView({ block: 'nearest' });
    } else if (act === 'line') { if (state.layout === 'preview') setLayout('split'); jumpToLine(Number(b.dataset.line)); }
    else if (act === 'without') { if (without.has(row.link.key)) without.delete(row.link.key); else without.add(row.link.key); fillCompare(); }
    else if (act === 'cut') await deleteShape(row.link.id);
    else if (act === 'apart') { apart.add(row.pair); openChange = ''; fillCompare(); }
    else if (act === 'fail') { isBeside = true; startFailure({ ...row.fails, isLink: false, isWide: false }); }
  });
  $('btn-compare').addEventListener('click', toggleCompare);

  /* ============================================================
     FAILING — what a failure can reach, and what would break it
     ============================================================ */

  const inMark = (name) => (/^for$/i.test(name) ? `"${name}"` : inQuotes(name));

  /* ---------- The panel ---------- */
  const failureEl = $('failure');
  const failureList = $('failure-list');
  const REACHED = {
    affected: { title: 'Can be affected', chip: 'Affected', tone: 'likely' },
    waiting: { title: 'Waiting', chip: 'Waiting', tone: 'waiting' },
    limited: { title: 'Go on, with limits', chip: 'Limited', tone: 'added' },
    idle: { title: 'Not reached any more', chip: 'Idle', tone: 'changed' }
  };
  const REACH_GLOWS = { affected: glowIn('warn'), waiting: glowIn('info'), limited: glowIn('accent') };
  // What fails: { key, was, isLink, isWide, isBoth, isFromCompare }. The key stands for it while the text is edited, and
  // `was` does in the version before. Either is empty when it isn't in that one. `isBoth` shows it in both versions.
  // With `isAsked`, it is the other question: this one stands, and the panel has what would break it.
  let failing = null;
  let reached = null;        // what the panel shows: { failed, cut, states, rows }, and `before` with the same for the version before
  let openReach = '';        // the row that is open, by its key
  let failureLook = '';
  let failureRows = [], failureGlows = [];

  // What fails when this shape does. Null for a line without an arrow, which leads nowhere.
  const failureFor = (id) => (id && shown && isFlowchart(shown.type) ? failureAt(versionShown(), id) : null);
  function failureAt({ elements, links }, id) {
    if (isLink(id)) {
      const link = links.find((l) => l.id === id);
      return link && link.way !== 'open' && link.from !== link.to ? { key: link.key, isLink: true, isWide: false } : null;
    }
    const e = elements.find((one) => drawnBy(one) === id);
    return e ? { key: standsFor(e), isLink: false, isWide: false } : null;
  }
  // The links between the two sides that a link joins: the outermost groups that only one end of it is in.
  function acrossOf({ links }, link) {
    const [a, b] = [link.from, link.to].map((e) => { const all = []; for (let g = e; g; g = g.parent) all.unshift(g); return all; });
    const i = a.findIndex((g, k) => g !== b[k]);
    if (i < 0 || !b[i]) return null;   // one is in the other
    const goes = (from, to) => isIn(from, a[i]) && isIn(to, b[i]);
    return { sides: [a[i], b[i]], links: links.filter((l) => l.way !== 'open' && (goes(l.from, l.to) || goes(l.to, l.from))) };
  }

  async function whatIfItFails() {
    if (modals.length) return;
    if (!(await isDrawnAsWritten())) { toast('Fix the error first: the arrows are read from the diagram', 'error'); return; }
    if (!isFlowchart(shown.type)) { toast('What a failure reaches can only be shown for flowcharts so far', 'info'); return; }
    const gone = hasBeside() ? chosenBefore : '';   // only in the version before
    const id = gone || picked || shapeAtCursor();
    const own = gone ? failureAt(compared, gone) : failureFor(id);
    const next = own && (gone ? { ...own, key: '', was: own.key } : own);
    if (failing && failing.isAsked && (!next || next.key === failing.key)) { startFailure({ key: failing.key, isLink: false, isWide: false }); return; }
    if (failing && (!next || (next.key ? next.key === failing.key : !failing.key && next.was === failing.was))) { endFailure(); return; }
    if (!next) { toast(id && isLink(id) ? 'A line without an arrow leads nowhere, so nothing depends on it' : 'Pick a shape or an arrow first, in the diagram or with the cursor in its text', 'info'); return; }
    startFailure(next);
  }
  async function whatBreaksIt() {
    if (modals.length) return;
    if (!(await isDrawnAsWritten())) { toast('Fix the error first: the arrows are read from the diagram', 'error'); return; }
    if (!isFlowchart(shown.type)) { toast('What breaks something can only be shown for flowcharts so far', 'info'); return; }
    if (hasBeside() && chosenBefore) { toast('This is for shapes of the version as it is now', 'info'); return; }
    const id = picked || shapeAtCursor();
    const next = id && !isLink(id) ? failureFor(id) : null;
    if (failing && failing.isAsked && (!next || next.key === failing.key)) { endFailure(); return; }
    // With the other question open, the same one is meant, unless another was picked.
    const same = !next && failing && !failing.isLink && failing.key ? { key: failing.key, isLink: false, isWide: false } : null;
    if (!next && !same) { toast(id ? 'Pick a shape or a group: an arrow breaks when what is at its end fails' : 'Pick a shape or a group first, in the diagram or with the cursor in its text', 'info'); return; }
    startFailure({ ...(next || same), isAsked: true });
  }
  function startFailure(next) {
    const isBoth = !next.isAsked && (failing ? failing.isBoth : isComparing && isBeside);
    const isFromCompare = isBoth && (isComparing || failing.isFromCompare);
    if (failing && failing.isFromCompare && !isFromCompare && !isComparing) { openChange = ''; without = new Set(); }
    const kept = [openChange, new Set(without)];
    failing = { was: '', ...next, isBoth, isFromCompare };   // before the other panel closes, so that both drawings stay
    if (state.outline) toggleOutline();
    if (isReviewing) toggleReview();
    if (isComparing) toggleCompare();
    if (isFromCompare) [openChange, without] = kept;
    closeDecisions();
    closeProject();
    if (focus) setFocus(null);
    if (state.layout === 'code') setLayout('split');
    openReach = failureLook = '';
    unlinkRows();
    pick('');
    setGlow('');
    $('failure-title').textContent = failing.isAsked ? 'What would break this?' : 'What if this fails?';
    failureEl.setAttribute('aria-label', failing.isAsked ? 'What would break it' : 'What a failure can reach');
    failureEl.hidden = false;
    fillFailure();
    const all = (one) => (one ? [...(one.target ? [one.target] : []), ...(one.enough || []), ...one.failed, ...one.states.keys()].map(drawnBy) : []);
    if (view.auto) fitView({ animate: false });   // the panel takes some of the width
    else if (reached && hasBeside()) showBoth(all(reached), all(reached.before));
    else if (reached) showArea(all(reached).flatMap(drawnAs), false, true);
    (failureList.querySelector('button, input') || failureEl).focus({ preventScroll: true });
  }
  // Ends it for the user. One that was started in the comparison leads back to that.
  function endFailure() {
    if (failing && failing.isFromCompare && compared) toggleCompare(); else closeFailure();
  }
  function closeFailure() {
    if (!failing) return;
    if (failureEl.contains(document.activeElement)) viewportEl.focus({ preventScroll: true });
    if (failing.isFromCompare && !isComparing) { openChange = ''; without = new Set(); }
    failing = null;
    openReach = '';
    failureEl.hidden = true;
    fillFailure();
  }

  // What fails is red, and what it reaches has the colour of its state. What isn't reached any more is faint.
  function markFailure() {
    for (const row of failureRows) row.classList.remove('in-finding');
    for (const g of failureGlows) g.cancel();
    failureRows = failureGlows = [];
    if (!reached || !shown || shown.src !== code.value) return;
    const { cut, rows } = reached;
    const open = rows.get(openReach);
    failureRows = [...new Set((open ? open.links : [...cut]).map((l) => edLines.children[l.line - 1]))].filter(Boolean);
    for (const row of failureRows) row.classList.add('in-finding');
    const paint = (ids, frame) => failureGlows.push(...[...new Set(ids)].slice(0, 400).flatMap(drawnAs).map((el) => el.animate(frame, STILL)));
    paintReach(reached, paint);
    if (reached.left) paint(reached.left, { opacity: [.2, .2] });
    // With no row open, the one that is asked about, and those of which each is enough alone.
    if (reached.target && !open) { paint(reached.enough.map(drawnBy), lit(glowIn('danger'))); paint([drawnBy(reached.target)], lit(GLOW)); }
  }
  function paintReach({ failed, cut, states }, paint) {
    for (const [kind, glow] of Object.entries(REACH_GLOWS)) paint([...states.values()].filter((s) => s.state === kind).map((s) => drawnBy(s.unit)), lit(glow));
    paint([...states.values()].filter((s) => s.state === 'affected').flatMap((s) => s.links).filter((l) => !cut.has(l)).map((l) => l.id), lit(glowIn('warn')));
    paint([...states.values()].filter((s) => s.state === 'idle').map((s) => drawnBy(s.unit)), { opacity: [.35, .35] });
    paint([...[...failed].map(drawnBy), ...[...cut].map((l) => l.id)], lit(glowIn('danger')));
  }

  function fillFailure() {
    reached = null;
    if (!failing) { syncBeside(); markFailure(); return; }
    let look = '';
    if (!shown || errorLine || failed) look = '<li class="rv-note">This comes back once the diagram can be drawn.</li>';
    else if (!isFlowchart(shown.type)) look = '<li class="rv-note">What a failure reaches can only be shown for flowcharts so far.</li>';
    else {
      try { look = failing.isAsked ? breaksNow() : failureNow(); } catch (err) { console.error(err); reached = null; look = '<li class="rv-note">Something went wrong in the editor, so nothing was worked out.</li>'; }
    }
    if (look !== failureLook) { failureLook = look; refill(failureList, look, failureEl); }
    syncBeside();
    markFailure();
  }

  // What fails in a version, by the key that stands for it, and what that reaches. Null when it isn't in it.
  function failureIn(version, key, { isLink, isWide }) {
    const { elements, links } = version;
    const link = isLink ? links.find((l) => l.key === key) : null;
    const element = isLink ? null : elements.find((e) => standsFor(e) === key);
    if (!link && !element) return null;
    const name = namesIn(elements), marks = readMarks(version);
    const across = link && acrossOf(version, link);
    const cut = new Set(!link ? [] : isWide && across ? across.links : [link]);
    const failed = new Set(element ? unitsIn(element) : []);
    return { version, link, element, name, marks, across, cut, failed, ...reachOf(version, failed, cut, marks, name) };
  }
  function failureHead({ link, element, name, failed }) {
    const what = element ? `<b>${esc(name(element))}</b>` : '';
    return link ? `As if nothing got from <b>${esc(name(link.from))}</b> to <b>${esc(name(link.to))}</b>: the line is cut${[link.from, link.to].some(isQueue) ? '' : ', or no answer comes in time'}.`
      : element.children.length ? `As if everything in ${what} failed at once: ${esc(inWords([...failed].map(wordOf)))}.` : `As if ${what} failed.${SEVERAL.has(element.shape) ? ' It is drawn as several copies, so this is when all of them fail at once.' : ''}`;
  }
  const wideChoice = ({ across, name }) => (across && across.links.length > 1 ? `<li class="rv-note"><label class="rc-wide"><input type="checkbox" data-act="wide"${failing.isWide ? ' checked' : ''}>All ${across.links.length} arrows between ${esc(name(across.sides[0]))} and ${esc(name(across.sides[1]))}</label></li>` : '');
  const rowAround = ({ key, chip, tone, title, sub }, n, more) => `<li class="rv-item" data-row="${esc(key)}"><button type="button" class="rv-row" data-act="open" aria-expanded="${key === openReach}" aria-controls="reach-${n}">`
    + `<span class="rv-basis cp-chip" data-tone="${tone}">${chip}</span><span class="rv-text"><b>${esc(title)}</b><small>${esc(sub)}</small></span></button>`
    + `<div class="rv-more" id="reach-${n}"${key === openReach ? '' : ' hidden'}>${more}</div></li>`;
  const lineButtons = (lines) => [...new Set(lines)].sort((a, b) => a - b).slice(0, 4).map((line) => `<button type="button" class="btn btn-soft" data-act="line" data-line="${line}">Line ${line}</button>`).join('');
  const substituteForm = ({ by, of }, name) => `<form data-act="substitute"><label>${esc(name(by))} can take over for ${esc(name(of))}, because<input type="text" maxlength="200" autocomplete="off" required></label><button type="submit" class="btn btn-soft">Say so</button><button type="button" class="btn btn-soft" data-act="no-substitute">It can’t</button></form>`;
  const markForm = ({ on, who }, name) => `<form><label>${esc(name(who))} goes on without ${esc(name(on))}, because<input type="text" maxlength="200" autocomplete="off" required></label><button type="submit" class="btn btn-soft">Mark</button></form>`;
  // A row about an element: `says` is in it when it is open, and `s` how the element is reached now, if it is.
  function reachRow({ key, chip, tone, title, sub, says, s, name }, n) {
    const isOpen = key === openReach;
    const need = s && s.need;
    const canChange = isOpen && need && need.kind === 'call' && !s.mark && !!arrowOf(need.link.id) && waysFor(REFACTORINGS, arrowOf(need.link.id)).length > 0;
    return rowAround({ key, chip, tone, title, sub }, n, `${says}<div class="cp-acts">${lineButtons(s ? s.links.map((l) => l.line) : [])}`
      + (canChange ? '<button type="button" class="btn btn-soft" data-act="refactor">Refactor this arrow…</button>' : '')
      + (s && s.mark ? '<button type="button" class="btn btn-soft" data-act="unmark">Take the mark out</button>' : '') + '</div>'
      + (isOpen && s && s.swap ? aboutSubstitute(s.swap).map((text) => `<p>${esc(text)}</p>`).join('') : '')
      + (s && s.swap && s.swap.isGuess ? substituteForm(s.swap, name) : '')
      + (s && s.state === 'affected' ? markForm(need, name) : ''));
  }
  // What a failure goes through depends on what is a queue or a store, so what isn't said for certain is told.
  function kindNotes(version) {
    const all = readingsIn(version).filter(({ element: e }) => e.in.length + e.out.length), name = namesIn(version.elements);
    const read = all.filter((r) => !r.could.length && ['name', 'arrows'].includes(r.from)), asked = all.filter((r) => r.could.length);
    return [
      read.length && `Going by what ${read.length === 1 ? 'it is' : 'they are'} called, ${inWords(read.map((r) => `${name(r.element)} is taken for ${KIND_WORDS[r.is]}`), 4)}.`,
      asked.length && `It isn’t clear what ${inWords(asked.map((r) => name(r.element)), 4)} ${asked.length === 1 ? 'is' : 'are'}, and a failure doesn’t go through a queue as it does through a service. The review asks about it.`
    ].filter(Boolean);
  }
  const NOT_SIMULATED = 'This follows the arrows and reads each as a call, except at queues and stores. It doesn’t run your system: how likely a failure is, how long it takes, and what the code does about it, a drawing can’t tell.';

  /* ---------- The same failure in both versions ---------- */
  // The key of what fails in the version before, or an empty text when it isn't there.
  function keyBefore() {
    const { twins, pairs } = alike();
    const pair = failing.isLink ? [...pairs].find(([, m]) => m.key === failing.key) : [...twins].find(([, b]) => standsFor(b) === failing.key);
    return !pair ? '' : failing.isLink ? pair[0].key : standsFor(pair[0]);
  }
  // Whom a failure reaches in each version. An element that is only in one of them is never counted as better or
  // worse off: that a drawing leaves something out says nothing about the system.
  function reachInBoth(was, now, version) {
    const own = new Map(version.elements.map((e) => [standsFor(e), e]));
    const { twins } = alike();
    const known = new Set([...twins.values()].map(standsFor));
    const isUnit = (e) => !e.children.length;
    const stateOf = (f, unit) => (!f ? '' : f.failed.has(unit) ? 'fails' : (f.states.get(unit) || { state: '' }).state);
    const nameWas = namesIn(compared.elements), nameNow = namesIn(version.elements);
    const all = [];
    for (const a of compared.elements.filter(isUnit)) {
      const twin = twins.get(a), b = twin && own.get(standsFor(twin));
      if (b ? isUnit(b) : !twin) all.push({ key: b ? drawnBy(b) : `gone ${drawnBy(a)}`, title: b ? nameNow(b) : nameWas(a), a, b: b || null, was: stateOf(was, a), is: b ? stateOf(now, b) : null });
    }
    for (const b of version.elements.filter(isUnit)) if (!known.has(standsFor(b))) all.push({ key: drawnBy(b), title: nameNow(b), a: null, b, was: null, is: stateOf(now, b) });
    return all.map((one) => ({ ...one, before: (was && one.a && was.states.get(one.a)) || null, s: (now && one.b && now.states.get(one.b)) || null }));
  }
  const BOTH_PARTS = [
    ['It reaches only now', (one) => one.was === '' && one.is], ['It no longer reaches', (one) => one.was && one.is === ''], ['It reaches in another way', (one) => one.was && one.is && one.was !== one.is],
    ['New elements it reaches', (one) => one.was === null && one.is], ['Elements it reached that are gone', (one) => one.is === null && one.was], ['It reaches as before', (one) => one.was === one.is]
  ].map(([title, fits]) => [title, (one) => (one.was || one.is) && ![one.was, one.is].every((state) => state === 'fails' || state === null) && fits(one)]);   // what fails isn't reached
  const wordFor = (state) => (state === 'fails' ? 'part of what fails' : state ? REACHED[state].chip.toLowerCase() : 'not reached');
  function failureInBoth() {
    const version = versionWithout(versionShown(), linksLeftOut());
    const now = failing.key ? failureIn(version, failing.key, failing) : null;
    if (now) failing.was = keyBefore();
    const was = failing.was ? failureIn(compared, failing.was, failing) : null;
    if (!now && !was) return null;
    const all = reachInBoth(was, now, version);
    const says = (one, state, s) => (state === null ? '' : state === 'fails' ? 'It is part of what fails.' : s ? s.text : 'It isn’t reached.');
    const parts = BOTH_PARTS.map(([title, fits]) => [title, all.filter(fits).map((one) => {
      const { is, s, before: b } = one;
      const wasSaid = `Was ${wordFor(one.was)}${b ? `: ${b.short}` : ''}`;
      return {
        ...one, chip: is === null ? 'Gone' : is === 'fails' ? 'Fails' : is ? REACHED[is].chip : 'Not reached', tone: is === 'fails' ? 'broken' : is ? REACHED[is].tone : 'changed',
        sub: !is ? wasSaid : one.was && one.was !== is ? `Was ${wordFor(one.was)}` : !s ? 'It is part of what fails' : b && b.short !== s.short ? `${s.short}. Before: ${b.short}` : s.short,
        told: [one.was !== null && ['Before', says(one, one.was, b)], is !== null && ['Now', says(one, is, s)]].filter(Boolean)
      };
    })]).filter(([, list]) => list.length);
    // Counted in each version by itself. Where what fails isn't in one, there is nothing to count.
    const count = (f, state) => (!f ? null : all.filter((one) => (f === was ? one.was : one.is) === state).length);
    const units = (v) => v.elements.filter((e) => !e.children.length).length;
    const counts = [
      ...Object.entries(REACHED).map(([kind, { chip }]) => [chip, count(was, kind), count(now, kind)]).filter(([, a, b], i) => !i || a || b),
      ['Not reached', count(was, ''), count(now, '')], ['Elements in all', units(compared), units(version)]
    ];
    const both = all.filter((one) => one.was !== null && one.is !== null && one.was !== 'fails' && one.is !== 'fails');
    const [come, gone, other] = [both.filter((one) => !one.was && one.is), both.filter((one) => one.was && !one.is), both.filter((one) => one.was && one.is && one.was !== one.is)].map((list) => list.length);

    const sum = !now ? 'It isn’t in this version, so this failure can’t happen here. What it did may be up to something else now.'
      : !was ? 'It wasn’t in the version before, so there is nothing to compare this failure with.'
      : !come && !gone && !other ? `For the ${both.length} other elements that are in both versions, it makes no difference.`
      : `Of the ${both.length} other elements in both versions, it ${[come && `reaches ${come} only now`, gone && `no longer reaches ${gone}`, other && `reaches ${other} in another way`].filter(Boolean).join(', ').replace(/, (?=[^,]*$)/, ' and ')}.`;
    const tried = versionShown().links.filter((l) => without.has(l.key));
    const notes = [
      tried.length && `As if ${inWords(tried.map(linkWords))} ${tried.length === 1 ? 'wasn’t' : 'weren’t'} there now, as in the comparison.`,
      ...[[was, 'Before'], [now, 'Now']].flatMap(([f, when]) => (f ? f.marks.filter((m) => m.why).map((m) => `${when}, line ${m.line} isn’t used: ${m.why}${m.why.endsWith('?') ? '' : '.'}`) : [])),
      (compared.isPartial || shown.swallowed.length || shown.leftOut.length) && 'A line is missing from one of the drawings, so it could reach more.',
      'Fewer that are reached can also mean that something isn’t drawn, so this doesn’t say which version is better.', NOT_SIMULATED
    ].filter(Boolean);
    return { was, now, version, parts, counts, sum, notes };
  }
  function bothFailures() {
    const both = failureInBoth();
    if (!both) return '<li class="rv-note">What fails here isn’t in either version any more. Pick another shape, or close this.</li>';
    const { was, now, version, parts, counts, sum, notes } = both;
    const rows = new Map(parts.flatMap(([, list]) => list).map((one) => [one.key, { ...(one.s || { links: [] }), unit: one.b, unitBefore: one.a, linksBefore: one.before ? one.before.links : [] }]));
    reached = { failed: now ? now.failed : new Set(), cut: now ? now.cut : new Set(), states: now ? now.states : new Map(), left: linksLeftOut(), rows, before: was, both };
    if (!rows.has(openReach)) openReach = '';
    const cell = (n) => (n === null ? '–' : n);
    let n = 0;
    const name = namesIn(version.elements);
    return `<li class="rv-note rc-head">${failureHead(now || was)} ${esc(sum)}</li>${wideChoice(now || was)}`
      + `<li><table class="cp-table"><thead><tr><th scope="col"></th><th scope="col">Before</th><th scope="col">Now</th><th scope="col">Change</th></tr></thead><tbody>${counts.map(([what, a, b]) => `<tr><th scope="row">${what}</th><td>${cell(a)}</td><td>${cell(b)}</td><td>${a === null || b === null ? '' : change(a, b)}</td></tr>`).join('')}</tbody></table></li>`
      + parts.map(([title, list]) => `<li class="rv-part">${title}</li>${list.map((one) => reachRow({ ...one, name, says: one.told.map(([when, text]) => `<p><b>${when}:</b> ${esc(text)}</p>`).join('') }, n++)).join('')}`).join('')
      + '<li class="cp-choices"><button type="button" class="btn btn-soft" data-act="copy">Copy as Markdown</button><button type="button" class="btn btn-soft" data-act="beside">Show only this version</button></li>'
      + notes.map((note) => `<li class="rv-note">${esc(note)}</li>`).join('');
  }
  // The same as a report, for a pull request or a review.
  function failureReport({ was, now, parts, counts, sum, notes }) {
    const plain = (text) => String(text).replace(/\s+/g, ' ').trim().replace(/[\\`*_[\]<>|#~]/g, '\\$&');
    const { link, element, name, failed } = now || was;
    const what = link ? `nothing gets from ${name(link.from)} to ${name(link.to)}` : element.children.length ? `everything in ${name(element)} fails: ${inWords([...failed].map(wordOf))}` : `${name(element)} fails`;
    const cell = (n) => (n === null ? '–' : n);
    return [
      `# If ${plain(what)}`, '', `${plain(docLabel())} compared with ${plain(nameOfCompared())}, on ${isoToday()}.`, '', plain(sum), '',
      '| | Before | Now | Change |', '| --- | ---: | ---: | ---: |', ...counts.map(([title, a, b]) => `| ${title} | ${cell(a)} | ${cell(b)} | ${a === null || b === null ? '' : change(a, b)} |`), '',
      ...parts.flatMap(([title, list]) => [`## ${title}`, '', ...list.map((one) => `- **${plain(one.title)}.** ${one.told.map(([when, text]) => `${when}: ${plain(text)}`).join(' ')}`), '']),
      ...notes.flatMap((note) => [plain(note), ''])
    ].join('\n');
  }

  // How much piles up in a queue whose messages aren't taken, and how long it takes afterwards, if the diagram says so.
  function pileLook(version, { unit, state }, name) {
    if (state !== 'waiting' || !isQueue(unit)) return '';
    const rows = queuesIn(version).filter((r) => r.queue === unit);
    const says = rows.map((r) => {
      const got = workOut(textsIn(r.values)), who = r.taker && rows.length > 1 ? ` for ${name(r.taker)}` : '';
      return got.backlog === undefined ? '' : `After an outage of ${timeOut(got.read.outage.n)}, ${numberOut(got.backlog, 1)} messages wait${who}. ${got.isSlow ? `Then it never catches up: ${slowWords(got)}` : got.time === undefined ? `How long it takes to catch up hangs on ${quotedAll(['capacity'])}.` : `They are worked off ${timeOut(got.time)} after processing is back.`}`;
    }).filter(Boolean);
    return `${says.map((text) => `<p>${esc(text)}</p>`).join('')}${rows.length ? '<div class="cp-acts"><button type="button" class="btn btn-soft" data-act="queue">Work it out in figures</button></div>' : ''}`;
  }

  // Works out what is reached, and gives it as the content of the panel.
  function failureNow() {
    if (failing.isBoth && canBeBeside()) return bothFailures();
    const version = versionShown();
    const { elements, links } = version;
    const units = elements.filter((e) => !e.children.length);
    const found = failing.key ? failureIn(version, failing.key, failing) : null;
    if (!found) return '<li class="rv-note">What fails here isn’t in the diagram any more. Pick another shape, or close this.</li>';
    const { name, marks, cut, failed, states, rest } = found;
    const rows = new Map([...states.values()].map((s) => [drawnBy(s.unit), s]));
    reached = { failed, cut, states, rows };
    if (!rows.has(openReach)) openReach = '';
    let n = 0;
    const row = ([key, s]) => reachRow({ key, ...REACHED[s.state], title: name(s.unit), sub: s.short, says: `<p>${esc(s.text)}</p>${pileLook(version, s, name)}`, s, name }, n++);
    const parts = Object.entries(REACHED).map(([kind, { title }]) => [title, [...rows].filter(([, s]) => s.state === kind)]).filter(([, all]) => all.length);
    const hasOpen = links.some((l) => l.way === 'open');
    const notes = [
      parts.length ? rest.length && `The arrows don’t carry it to ${inWords(rest.map(name), 8)}.` : 'Going by the arrows, it reaches nothing else.',
      hasOpen && 'Lines without an arrow aren’t followed, as they don’t say who depends on whom.',
      ...marks.filter((m) => m.why).map((m) => `Line ${m.line} isn’t used: ${m.why}${m.why.endsWith('?') ? '' : '.'}`),
      ...marks.filter((m) => !m.why && m.kind === 'no substitute' && [...failed].some((unit) => isIn(unit, m.whom))).map((m) => `Line ${m.line} says that ${name(m.what)} can’t take over for ${name(m.whom)}.`),
      (shown.swallowed.length || shown.leftOut.length) && 'A line is missing from the diagram, so it could reach more.',
      ...kindNotes(version), NOT_SIMULATED
    ].filter(Boolean);
    const more = [found.element && '<button type="button" class="btn btn-soft" data-act="breaks">What would break it?</button>', canBeBeside() && '<button type="button" class="btn btn-soft" data-act="beside">Compare with the version before</button>'].filter(Boolean);
    return `<li class="rv-note rc-head">${failureHead(found)}</li>${wideChoice(found)}`
      + parts.map(([title, all]) => `<li class="rv-part">${title}</li>${all.map(row).join('')}`).join('')
      + (more.length ? `<li class="cp-choices">${more.join('')}</li>` : '')
      + ruleOffer(found) + notes.map((note) => `<li class="rv-note">${esc(note)}</li>`).join('');
  }

  /* ---------- What would break it ---------- */
  // What was found for the element that is asked about, kept while neither the diagram nor the ruleset changes.
  let breaking = { version: null, ruleset: null, target: null, found: null };
  function breaksHere() {
    const version = versionShown(), target = version.elements.find((e) => standsFor(e) === failing.key);
    if (!target) return null;
    if (breaking.version !== version || breaking.ruleset !== given.ruleset || breaking.target !== target) breaking = { version, ruleset: given.ruleset, target, found: breaksOf(version, target) };
    return breaking.found;
  }
  const SEVERAL_AT_ONCE = { 2: 'Two at once', 3: 'Three at once' }, MOST_ROWS = 30;
  // Several failures in words: “EU and US”, or “everything in Region EU”.
  const failedWords = ({ failed, group }, name) => (group ? `everything in ${name(group)}` : inWords(failed.map(name)));
  const isEnough = (list, name) => {
    const [first] = [...list].sort((a, b) => (a.group ? 1 : a.failed.length) - (b.group ? 1 : b.failed.length));
    const words = first.group || first.failed.length === 1 ? `a failure of ${failedWords(first, name)} is enough` : `${failedWords(first, name)} at once are enough`;
    return list.length > 1 ? `${words}, and there ${list.length === 2 ? 'is one more' : `are ${list.length - 1} more`} such` : words;
  };
  // All that the panel says, as { target, sum, parts: [title, rows], notes }. A row is as for `rowAround`, with what
  // it is about: `failed`, `links`, the states it leads to as `look()`, and `told`, its texts.
  function breaksSaid() {
    const found = breaksHere();
    if (!found) return null;
    const { version, target, name, marks, alone, waits, rests, most, isShort } = found;
    const isGroup = target.children.length > 0, unitWords = (s) => (isGroup ? `${name(s.unit)}: ` : '');
    const start = (text) => text[0].toUpperCase() + text.slice(1);
    const about = ({ failed, group }) => ({ key: `${group ? 'all ' : ''}${(group ? [group] : failed).map(drawnBy).join(' ')}`, title: start(failedWords({ failed, group }, name)), failed, about: group || (failed.length === 1 ? failed[0] : null) });
    const stack = ({ failed, group }) => (!group && failed.some((e) => SEVERAL.has(e.shape)) ? ['It is drawn as several copies, so this is when all of them fail at once.'] : []);
    const byWay = (a, b) => a.s.links.length - b.s.links.length;
    const one = (list, chip, tone) => [...list].sort(byWay).map((f) => ({ ...about(f), chip, tone, sub: `${unitWords(f.s)}${f.s.short}`, links: f.s.links, told: [`${unitWords(f.s)}${f.s.text}`, ...stack(f)], look: () => found.reach(f.failed) }));
    // Why each of several is no harm alone: who goes on without it, and how.
    const survived = (part) => {
      const all = [...found.reach([part]).states.values()].filter((s) => s.state === 'limited' && s.need);
      const s = all.find(({ unit }) => isIn(unit, target)) || all[0];
      return s ? `If only ${name(part)} fails, ${name(s.unit)} goes on: ${s.text}` : `${name(part)} alone doesn’t break it.`;
    };
    // How several reach it is only worked out when it is asked for, as there can be many of them.
    const several = (size) => found.found.filter((f) => !f.group && f.failed.length === size).map((f) => {
      const way = () => f.s || (f.s = [...found.reach(f.failed).states.values()].filter((s) => s.state === 'affected' && isIn(s.unit, target)).sort((a, b) => a.links.length - b.links.length)[0]);
      return {
        ...about(f), chip: 'Breaks it', tone: 'broken', sub: size === 2 ? 'Neither does it alone' : 'No two of them do it', look: () => found.reach(f.failed),
        get links() { return way().links; }, get told() { return [`${unitWords(way())}${way().text}`, ...f.failed.map(survived), ...stack(f)]; }
      };
    });
    const resting = rests.map((r, i) => {
      const [first] = r.found.length ? r.found : r.less, then = r.found.length ? isEnough(r.found, name) : '', all = r.found.length > 1 ? [`It then breaks with each of these: ${r.found.slice(0, 12).map((f) => failedWords(f, name)).join('; ')}${r.found.length > 12 ? `; and ${r.found.length - 12} more` : ''}.`] : [];
      const base = { key: `rests ${i} ${r.is}`, failed: first.failed, links: [], look: () => r.reach(first.failed) };
      if (r.is === 'said') return {
        ...base, chip: 'Said', tone: 'changed', title: markWords(r.mark), sub: `Line ${r.mark.line} says so. If it isn’t true, ${then}.`, mark: r.mark, links: [{ line: r.mark.line, id: '' }],
        told: [r.mark.because ? `Its reason: ${r.mark.because.replace(/[.\s]+$/, '')}.` : 'No reason is given for it.', ...all, ...(r.mark.kind === 'substitute' ? aboutSubstitute({ by: r.mark.what, of: r.mark.whom, version }) : [])]
      };
      if (r.is === 'unclear') {
        const { how } = readingsIn(version).find((x) => x.element === r.element);
        const less = r.less.length ? `${isEnough(r.less, name).replace(/ (is|are) enough/, (_, be) => ` ${be}n’t enough any more`)}` : '';
        return { ...base, chip: 'Unclear', tone: 'likely', title: `What ${name(r.element)} is`, sub: `If it is ${KIND_WORDS[r.as]}, ${[r.found.length && then, less].filter(Boolean).join('. But ')}.`, element: r.element, told: [`It isn’t clear: ${how}.`, ...all] };
      }
      return r.isAlone
        ? { ...base, chip: 'Guess', tone: 'likely', title: `${name(r.of)} can do without ${name(r.by)}`, sub: `Only its name says so. If it can’t, ${then}.`, need: { on: r.by, who: r.of }, told: all }
        : { ...base, chip: 'Guess', tone: 'likely', title: `${name(r.by)} can take over for ${name(r.of)}`, sub: `Only their names say so. If it can’t, ${then}.`, swap: { by: r.by, of: r.of, version, isGuess: true }, told: [...all, ...aboutSubstitute({ by: r.by, of: r.of, version })] };
    });
    const parts = [
      ['One failure is enough', one(alone, 'Breaks it', 'broken')], [SEVERAL_AT_ONCE[2], several(2)], [SEVERAL_AT_ONCE[3], several(3)],
      ['It would wait', one(waits, 'Waiting', 'waiting')], ['What this rests on', resting]
    ].filter(([, list]) => list.length);
    const count = (list, what) => `${list.length} ${what}${list.length === 1 ? '' : 's'}`;
    const smallest = found.found.reduce((least, f) => Math.min(least, f.group ? 1 : f.failed.length), Infinity);
    const sum = smallest === 1 ? `One failure is enough to break it${alone.length > 1 ? `, and there are ${alone.length} such` : `: that of ${failedWords(alone[0], name)}`}.`
      : smallest < Infinity ? `No single failure breaks it. ${smallest === 2 ? 'Two' : 'Three'} at once can.` : 'Nothing that was tried breaks it.';
    const tried = !found.parts.length ? 'There is nothing else in the diagram that could fail.'
      : `Tried: ${found.parts.length === 1 ? 'the only other part' : `each of the ${count(found.parts, 'other part')}`}${found.groups.length ? ` and ${count(found.groups, 'group')}` : ''} alone${most > 1 ? `, and ${most > 2 ? 'two or three' : 'two'} at once where somebody goes on without one of them. Elsewhere, several do no more than each alone` : ''}.${most < 3 || isShort ? ` ${most < 2 ? 'Several' : most < 3 ? 'Three' : 'Without what this rests on, several'} at once are too many here, so that wasn’t tried.` : ''}`;
    const notes = [
      tried,
      `${isGroup ? 'What fails inside it isn’t counted. ' : ''}A line that is cut does no more than the failure of what is at its end, so lines aren’t listed.`,
      version.links.some((l) => l.way === 'open') && 'Lines without an arrow aren’t followed, as they don’t say who depends on whom.',
      ...marks.filter((m) => m.why).map((m) => `Line ${m.line} isn’t used: ${m.why}${m.why.endsWith('?') ? '' : '.'}`),
      (shown.swallowed.length || shown.leftOut.length) && 'A line is missing from the diagram, so there could be more.',
      ...kindNotes(version),
      'That nothing else was found doesn’t show that nothing else can break it. A drawing can’t tell whether one can carry the load of two, how old its data is, or what two have in common that isn’t drawn.', NOT_SIMULATED
    ].filter(Boolean);
    return { target, name, alone, parts, sum, notes };
  }
  function breaksNow() {
    const said = breaksSaid();
    if (!said) return '<li class="rv-note">What this is about isn’t in the diagram any more. Pick another shape, or close this.</li>';
    const { target, name, alone, parts, sum, notes } = said;
    const rows = new Map(parts.flatMap(([, list]) => list).map((r) => [r.key, r]));
    if (!rows.has(openReach)) openReach = '';
    const open = rows.get(openReach);
    reached = { failed: new Set(open ? open.failed : []), cut: new Set(), states: open ? open.look().states : new Map(), rows, target, enough: alone.flatMap((f) => (f.group ? [f.group] : f.failed)) };
    let n = 0;
    const row = (r) => rowAround(r, n++, r !== open ? '' : `${r.told.map((text) => `<p>${esc(text)}</p>`).join('')}<div class="cp-acts">${lineButtons(r.links.map((l) => l.line))}`
      + (r.about ? '<button type="button" class="btn btn-soft" data-act="reach">What else does it reach?</button>' : '')
      + (r.mark ? '<button type="button" class="btn btn-soft" data-act="unmark">Take the mark out</button>' : '')
      + (r.element ? ANSWERS.map((is) => `<button type="button" class="btn btn-soft" data-act="confirm" data-is="${is}">It is ${is ? KIND_WORDS[is] : 'neither'}</button>`).join('') : '') + '</div>'
      + (r.swap ? substituteForm(r.swap, name) : '') + (r.need ? markForm(r.need, name) : ''));
    return `<li class="rv-note rc-head">What would break <b class="ad-about">${esc(name(target))}</b>, so that it can’t do its work? ${esc(sum)}${alone.length ? ` ${alone.length === 1 ? 'It is' : 'Each of them is'} marked in the diagram.` : ''}</li>`
      + parts.map(([title, list]) => `<li class="rv-part">${title}</li>${(failing.isWhole ? list : list.slice(0, MOST_ROWS)).map(row).join('')}${!failing.isWhole && list.length > MOST_ROWS ? `<li class="cp-choices"><button type="button" class="btn btn-soft" data-act="whole">Show all ${list.length}</button></li>` : ''}`).join('')
      + `<li class="cp-choices"><button type="button" class="btn btn-soft" data-act="reach">What if it fails itself?</button><button type="button" class="btn btn-soft" data-act="copy">Copy as Markdown</button></li>`
      + notes.map((note) => `<li class="rv-note">${esc(note)}</li>`).join('');
  }
  // The same as a report, for a review or a pull request.
  function breaksReport({ target, name, parts, sum, notes }) {
    const plain = (text) => String(text).replace(/\s+/g, ' ').trim().replace(/[\\`*_[\]<>|#~]/g, '\\$&');
    return [
      `# What would break ${plain(name(target))}`, '', `${plain(docLabel())}, on ${isoToday()}.`, '', plain(sum), '',
      ...parts.flatMap(([title, list]) => [`## ${title}`, '', ...list.map((r) => `- **${plain(r.title)}.** ${[...(r.key.startsWith('rests ') ? [r.sub] : []), ...r.told].map(plain).join(' ')}`), '']),
      ...notes.flatMap((note) => [plain(note), ''])
    ].join('\n');
  }

  // What must never happen can be made a rule: the diagram is checked for it from then on, here and on the command line.
  const failingWords = ({ element, link, across }) => {
    if (element) return `of ${inQuotes(calledSo(element))}`;
    const [a, b] = failing.isWide && across ? across.sides : [link.from, link.to];
    return `between ${inQuotes(calledSo(a))} and ${inQuotes(calledSo(b))}`;
  };
  function ruleOffer(found) {
    const { element, link, name, failed, states, version } = found;
    const ends = element ? failed : new Set([link.from, link.to].flatMap(unitsIn));
    const isHit = (unit) => states.has(unit) && states.get(unit).state === 'affected';
    const others = version.elements.filter((e) => !e.children.length && !(element ? ends.has(e) : [link.from, link.to].includes(e)) && isLinked(e));
    const part = (title, list) => (list.length ? `<optgroup label="${title}">${list.map((e) => `<option value="${esc(drawnBy(e))}">${esc(name(e))}</option>`).join('')}</optgroup>` : '');
    if (!others.length) return '';
    return `<li class="fail-rule"><form data-act="rule"><label>Make it a rule: a failure ${element ? `of <b>${esc(name(element))}</b>` : 'here'} must not reach<select name="whom">${part('Not affected now', others.filter((e) => !isHit(e)))}${part('Affected now, so the rule is broken', others.filter(isHit))}</select></label><button type="submit" class="btn btn-soft">Add the rule</button></form></li>`;
  }

  const substituteWords = ({ swap: { by, of } }) => `substitute: ${inMark(calledSo(by))} for ${inMark(calledSo(of))}`;
  const reachAt = (el) => (reached && el.closest('[data-row]') ? reached.rows.get(el.closest('[data-row]').dataset.row) : null);
  failureList.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button[data-act]') : null;
    if (b && b.dataset.act === 'beside') { toggleBeside(); return; }
    if (b && b.dataset.act === 'breaks') { startFailure({ key: failing.key, isLink: false, isWide: false, isAsked: true }); return; }
    if (b && b.dataset.act === 'whole') { failing.isWhole = true; fillFailure(); return; }
    if (b && failing && failing.isAsked && ['copy', 'reach'].includes(b.dataset.act)) {
      const from = reachAt(b);
      if (b.dataset.act === 'copy') copyText(breaksReport(breaksSaid()), 'Copied as Markdown');
      else startFailure({ key: from ? standsFor(from.about) : failing.key, isLink: false, isWide: false });
      return;
    }
    if (b && b.dataset.act === 'copy' && reached && reached.both) { copyText(failureReport(reached.both), 'Copied both as Markdown'); return; }
    const row = b && reachAt(b);
    if (!row) return;
    const { act } = b.dataset;
    if (act === 'open') {
      const key = b.closest('[data-row]').dataset.row;
      openReach = openReach === key ? '' : key;
      fillFailure();
      if (!openReach) return;
      if (failing.isAsked) { showArea([...[...reached.failed, reached.target].map(drawnBy), ...row.links.map((l) => l.id).filter(Boolean)].flatMap(drawnAs), false, true); return; }
      const own = (unit, links) => [...(unit ? [drawnBy(unit)] : []), ...links.map((l) => l.id)];
      if (hasBeside()) showBoth(own(row.unit, row.links), own(row.unitBefore, row.linksBefore || [])); else showArea(own(row.unit, row.links).flatMap(drawnAs), false, true);
    } else if (act === 'line') { if (state.layout === 'preview') setLayout('split'); jumpToLine(Number(b.dataset.line)); }
    else if (act === 'unmark') dropComment(row.mark.start);
    else if (act === 'confirm') addComment(confirmWords(row.element, b.dataset.is), 'Kept in the diagram, as a comment');
    else if (act === 'no-substitute') addComment(`no ${substituteWords(row)}`, 'Kept in the diagram. Write “because …” behind it to say why');
    else if (act === 'refactor') { pick(row.need.link.id); refactorArrow(); }
    else if (act === 'queue') openQueues(drawnBy(row.unit));
  });
  failureList.addEventListener('change', (e) => {
    if (e.target.dataset.act === 'wide' && failing) { failing.isWide = e.target.checked; fillFailure(); }
  });
  failureList.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.dataset.act === 'rule') {
      const found = failing && failureIn(versionShown(), failing.key, failing), whom = found && found.version.elements.find((one) => drawnBy(one) === e.target.elements.whom.value);
      if (!whom) return;
      const words = `rule: a failure ${failingWords(found)} must not reach ${inQuotes(calledSo(whom))}`;
      if (code.value.includes(`%% ${words}`)) toast('This rule is in the diagram already', 'info'); else addComment(words, 'Added as a rule, in a comment. Write “because …” behind it to say why');
      return;
    }
    const row = reachAt(e.target);
    const reason = e.target.querySelector('input').value.trim();
    if (row && reason && e.target.dataset.act === 'substitute') addComment(`${substituteWords(row)} because ${reason}`, 'Kept in the diagram, with your reason. The rules count on it from now on');
    else if (row && reason) addComment(`not essential: ${inMark(calledSo(row.need.on))} for ${inMark(calledSo(row.need.who))} because ${reason}`, 'Marked, with your reason in the diagram');
  });
  $('failure-close').addEventListener('click', endFailure);

  /* ============================================================
     CHECKPOINTS — versions that are kept under a name
     ============================================================ */
  // A checkpoint is a text with a name, a time and a note. Its text never changes, and no draft goes on from it: what
  // is opened from one is a new diagram. They are in a database of their own, in this browser only. So they prove
  // nothing, such as an approval, and can be saved as files.
  //   { id, at, name, note, text, file, label, root }   `label` and `root` tell which diagram it was kept from
  const CHECKPOINTS_KEY = 'mermaid_studio_checkpoints';   // changes when they do, for the other tabs
  const checkpointsEl = $('modal-checkpoints');
  const checkpointList = $('checkpoints-list');
  let checkpoints = null;        // the newest one first; null until they were read
  let shownCheckpoint = '';       // the row that is open, and whether its name is being edited
  let isRenaming = false;
  let checkpointsLook = '';
  // A database that doesn't answer isn't waited for forever.
  const inCheckpoints = (mode, work) => Promise.race([inStore('mermaidac-checkpoints', 'checkpoints', mode, work), new Promise((_, reject) => setTimeout(reject, SWITCH_WAIT, new Error('The database doesn’t answer')))]);
  const tellCheckpoints = () => { try { localStorage.setItem(CHECKPOINTS_KEY, `${Date.now()} ${Math.random()}`); } catch (_) { /* they see it when they open the list */ } };
  // By the drafts of this diagram, or by the name of its file. Every new diagram has the same name at first.
  const isOfThis = (one) => one.root === me.root || (one.label === docLabel() && state.fileName !== 'diagram.mmd');
  const stampOf = (at) => { const d = new Date(at); return `${isoDay(d)} ${[d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':')}`; };

  function sayCheckpoint(text) { $('checkpoints-note').textContent = text; $('checkpoints-note').hidden = !text; }
  async function loadCheckpoints() {
    try {
      const all = await inCheckpoints('readonly', (store) => store.getAll());
      checkpoints = all.filter((one) => one && typeof one.text === 'string' && typeof one.name === 'string').sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1));
    } catch (_) {
      checkpoints = checkpoints || [];
      if (isModalOpen(checkpointsEl)) sayCheckpoint('The checkpoints can’t be read now, as the browser doesn’t let the page use its storage. You can still save this version as a file, with Save a copy.');
    }
    fillCheckpoints();
    if (isComparing) fillCompare();
  }
  window.addEventListener('storage', (e) => { if (e.key === CHECKPOINTS_KEY && checkpoints) loadCheckpoints(); });

  function openCheckpoints() {
    if (modals.length) return;
    $('checkpoint-form').reset();
    sayCheckpoint('');
    shownCheckpoint = checkpointsLook = '';
    isRenaming = false;
    openModal(checkpointsEl, $('checkpoint-name'), closeCheckpoints);
    fillCheckpoints();
    loadCheckpoints();
  }
  const closeCheckpoints = () => closeModal(checkpointsEl);

  function fillCheckpoints() {
    if (!isModalOpen(checkpointsEl)) return;
    const isEmpty = !code.value.trim();
    $('checkpoint-keep').disabled = isEmpty;
    const canCompare = !!shown && isFlowchart(shown.type);
    let n = 0;
    const row = (one) => {
      const isOpen = one.id === shownCheckpoint;
      const id = `checkpoint-${n++}`;
      const lines = one.text.split('\n').length;
      return `<li class="rv-item" data-row="${esc(one.id)}"><button type="button" class="rv-row" data-act="open" aria-expanded="${isOpen}" aria-controls="${id}">`
        + `<span class="rv-text"><b>${esc(one.name)}</b><small>${stampOf(one.at)}${one.note ? ` · ${esc(one.note)}` : ''}</small></span>${one.text === code.value ? '<span class="rv-basis cp-chip" data-tone="changed">As now</span>' : ''}</button>`
        + `<div class="rv-more" id="${id}"${isOpen ? '' : ' hidden'}>${!isOpen ? '' : isRenaming
          ? `<form data-act="rename"><label>Name<input name="name" type="text" autocomplete="off" value="${esc(one.name)}" required></label><label>Note<input name="note" type="text" autocomplete="off" value="${esc(one.note)}"></label><button type="submit" class="btn btn-soft">Save</button></form>`
          : `<p>${lines} line${lines === 1 ? '' : 's'}, kept from ${esc(one.label)}.${canCompare ? '' : ' Only flowcharts can be compared so far.'}</p><div class="cp-acts">${canCompare ? '<button type="button" class="btn btn-soft" data-act="compare">Compare with it</button>' : ''}`
            + '<button type="button" class="btn btn-soft" data-act="draft">Open as a new diagram</button><button type="button" class="btn btn-soft" data-act="file">Save as a file…</button><button type="button" class="btn btn-soft" data-act="edit">Edit name and note</button><button type="button" class="btn btn-soft" data-act="remove">Remove…</button></div>'}</div></li>`;
    };
    const part = (title, list) => (list.length ? `<li class="rv-part">${esc(title)}</li>${list.map(row).join('')}` : '');
    const look = !checkpoints ? '<li class="rv-note">Reading them…</li>' : !checkpoints.length ? '<li class="rv-note">There are none yet.</li>'
      : part(`Of ${docLabel()}`, checkpoints.filter(isOfThis)) + part('Of other diagrams', checkpoints.filter((one) => !isOfThis(one)));
    if (look === checkpointsLook) return;
    checkpointsLook = look;
    // What was typed stays, when another tab changes the list meanwhile.
    const typed = [...checkpointList.querySelectorAll('form input')].map((input) => [input.name, input.value]);
    refill(checkpointList, look, checkpointsEl);
    for (const [name, value] of typed) { const input = checkpointList.querySelector(`form input[name="${name}"]`); if (input) input.value = value; }
  }

  // It only counts as kept once it was read again, and has the text.
  $('checkpoint-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const [name, note] = ['checkpoint-name', 'checkpoint-note'].map((id) => $(id).value.trim());
    const text = code.value;
    if (!name || !text.trim() || $('checkpoint-keep').disabled) { $('checkpoint-name').focus(); return; }
    const one = { id: newId(), at: Date.now(), name, note, text, file: ownName(), label: docLabel(), root: me.root };
    $('checkpoint-keep').disabled = true;
    try {
      await inCheckpoints('readwrite', (store) => store.put(one, one.id));
      const there = await inCheckpoints('readonly', (store) => store.get(one.id));
      if (!there || there.text !== text) throw new Error('It isn’t there');
    } catch (_) {
      sayCheckpoint(`“${name}” couldn’t be kept: the browser’s storage takes nothing now. Save this version as a file instead, with Save a copy.`);
      $('checkpoint-keep').disabled = false;
      return;
    }
    tellCheckpoints();
    $('checkpoint-form').reset();
    sayCheckpoint('');
    shownCheckpoint = one.id;
    isRenaming = false;
    await loadCheckpoints();
    toast(`Kept as “${name}”`);
  });

  async function compareWithCheckpoint(one) {
    closeCheckpoints();
    if (!isComparing) toggleCompare();
    await compareWith(one.text, `the checkpoint “${one.name}” of ${stampOf(one.at)}`);
  }
  // The name of a file for it, which says what it is and from when.
  const checkpointFile = (one) => `${unmarked(baseName(one.file))}-${slugOf(one.name, 'checkpoint')}-${isoDay(new Date(one.at))}.mmd`;
  checkpointList.addEventListener('click', async (e) => {
    const b = e.target instanceof Element ? e.target.closest('button[data-act]') : null;
    const own = b && b.closest('[data-row]');
    const one = own && checkpoints.find(({ id }) => id === own.dataset.row);
    if (!one) return;
    const { act } = b.dataset;
    if (act === 'open') { shownCheckpoint = shownCheckpoint === one.id ? '' : one.id; isRenaming = false; fillCheckpoints(); }
    else if (act === 'compare') await compareWithCheckpoint(one);
    else if (act === 'draft') { closeCheckpoints(); await openAsNew(one.text, checkpointFile(one), one.name); }
    else if (act === 'edit') { isRenaming = true; fillCheckpoints(); const input = checkpointList.querySelector('form input'); if (input) input.select(); }
    else if (act === 'file') {
      const to = await saveAsNew(one.text, checkpointFile(one), { title: 'Save the checkpoint as a file', body: 'A new file with exactly this text. Its name says what it is and from when. The note isn’t in it, and the checkpoint stays here.' });
      if (!to) return;
      if (to.download) download(new Blob([one.text], { type: 'text/plain;charset=utf-8' }), to.download);
      else toast(`Saved as ${to.file.name} in “${to.folder}”${to.why}`);
    } else if (act === 'remove') {
      if (!(await confirmDialog({ title: `Remove the checkpoint “${one.name}”?`, body: `It is from ${stampOf(one.at)}, and only in this browser. It can’t be brought back. Your diagram stays as it is.`, ok: 'Remove it' }))) return;
      try { await inCheckpoints('readwrite', (store) => store.delete(one.id)); } catch (_) { sayCheckpoint(`“${one.name}” can’t be removed now.`); return; }
      tellCheckpoints();
      if (shownCheckpoint === one.id) shownCheckpoint = '';
      await loadCheckpoints();
      toast(`Removed “${one.name}”`);
      if (isModalOpen(checkpointsEl)) $('checkpoint-name').focus();
    }
  });
  checkpointList.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = e.target.closest('[data-row]').dataset.row;
    const [name, note] = ['name', 'note'].map((one) => e.target.elements[one].value.trim());
    if (!name) { e.target.elements.name.focus(); return; }
    // Only its name and note: the text is what the database has.
    let was;
    try {
      was = await inCheckpoints('readwrite', (store) => {
        const asked = store.get(id);
        asked.onsuccess = () => { if (asked.result) store.put({ ...asked.result, name, note }, id); };
        return asked;
      });
    } catch (_) { sayCheckpoint('The name can’t be changed now.'); return; }
    if (!was) sayCheckpoint('This checkpoint is gone: it was removed in another tab.');
    isRenaming = false;
    tellCheckpoints();
    await loadCheckpoints();
  });
  $('checkpoints-close').addEventListener('click', closeCheckpoints);

  /* ============================================================
     WORKSPACE LAYOUT & RESIZER
     ============================================================ */
  const workspaceEl = $('workspace');
  const resizerEl = $('resizer');
  const stacked = window.matchMedia('(max-width: 760px)');

  function setSplit(pct, save) {
    const size = stacked.matches ? workspaceEl.clientHeight : workspaceEl.clientWidth;
    const min = size ? clamp((stacked.matches ? 140 : 260) / size * 100, 12, 45) : 20;
    state.split = clamp(pct, min, 100 - min);
    workspaceEl.style.setProperty('--split', state.split.toFixed(2));
    if (save) persist();
  }

  function setLayout(mode) {
    state.layoutWas = '';
    state.layout = mode;
    workspaceEl.dataset.layout = mode;
    syncSegs();
    persist();
    revealLinked();   // a shape may have been clicked while the editor was hidden
  }

  let resizing = false;
  resizerEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    resizing = true;
    resizerEl.classList.add('dragging');
    resizerEl.setPointerCapture(e.pointerId);
  });
  resizerEl.addEventListener('pointermove', (e) => {
    if (!resizing) return;
    const r = workspaceEl.getBoundingClientRect();
    const cs = getComputedStyle(workspaceEl);
    if (stacked.matches) setSplit(((e.clientY - r.top) / r.height) * 100, false);
    else {
      const padL = parseFloat(cs.paddingLeft) || 0;
      const inner = r.width - padL - (parseFloat(cs.paddingRight) || 0);
      setSplit(((e.clientX - r.left - padL) / inner) * 100, false);
    }
  });
  const endResize = (e) => {
    if (!resizing) return;
    resizing = false;
    resizerEl.classList.remove('dragging');
    try { resizerEl.releasePointerCapture(e.pointerId); } catch (_) { /* already released */ }
    persist();
  };
  resizerEl.addEventListener('pointerup', endResize);
  resizerEl.addEventListener('pointercancel', endResize);
  resizerEl.addEventListener('dblclick', () => setSplit(DEFAULT_SPLIT, true));
  resizerEl.addEventListener('keydown', (e) => {
    const back = e.key === 'ArrowLeft' || e.key === 'ArrowUp';
    const fwd = e.key === 'ArrowRight' || e.key === 'ArrowDown';
    if (back || fwd) { e.preventDefault(); setSplit(state.split + (fwd ? 2 : -2), true); }
    else if (e.key === 'Enter') { e.preventDefault(); setSplit(DEFAULT_SPLIT, true); }
  });
  window.addEventListener('resize', () => setSplit(state.split, false));

  /* ============================================================
     DOCUMENT — open, save, rename
     ============================================================ */
  const docBtn = $('doc-btn');
  const docInput = $('doc-input');
  const fileInput = $('file-input');
  const MAX_FILE_BYTES = 2 * 1024 * 1024;

  const isMarkdown = (name) => /\.(?:md|markdown)$/i.test(name);
  // A diagram in a Markdown file has the file's name, and is told from the others there by its heading.
  const blockTitle = () => state.block.heading || `Diagram ${state.block.at + 1}`;
  const docLabel = () => (state.block ? `“${blockTitle()}” in “${state.fileName}”` : `“${state.fileName}”`);
  // The name for what holds this diagram alone: an image of it, or a copy.
  const ownName = () => (state.block ? `${baseName(state.fileName)}-${state.block.at + 1}.mmd` : state.fileName);

  function updateDocMeta() {
    const dirty = isDirty();
    $('doc-name').textContent = state.fileName;
    $('block-btn').hidden = !state.block;
    $('block-name').textContent = state.block ? blockTitle() : '';
    $('doc-state').hidden = !dirty;
    document.title = `${dirty ? '• ' : ''}${state.block ? `${blockTitle()} · ` : ''}${state.fileName} — MermaiDaC`;
    const st = $('st-doc');
    const behind = state.replacedElsewhere;
    st.hidden = !dirty && !behind && !state.savedToDisk;
    st.className = 'st-save ' + (dirty || behind ? 'dirty' : 'saved');
    const unsure = !dirty && isDownloadUnsure();
    st.dataset.tip = behind ? `${behind === 'tab' ? 'Another tab has saved something else to this file' : 'Something else has changed this file'}${dirty ? ', and your latest edits are not in it' : ''}. Save shows you both`
      : dirty ? 'Your latest edits are not in a file yet'
      : unsure ? 'The browser doesn’t say whether a download arrived' : 'The file has your latest edits';
    if (state.fileHandle && !behind && !dirty && writesAlone) st.dataset.tip += '. Tabs take turns writing to it';
    if (dirty && state.recovered) st.dataset.tip += '. Save writes to the file; the browser may ask you first';
    st.lastElementChild.textContent = behind ? (behind === 'tab' ? 'Changed in another tab' : 'Changed on disk') : dirty ? 'Unsaved changes' : unsure ? 'Sent to downloads' : 'Saved to file';
    // Nothing keeps others from writing at the same moment: that is for the user to know before it matters.
    const turns = $('st-turns');
    turns.hidden = !state.fileHandle || writesAlone;
    turns.dataset.tip = hasLocks ? 'Tabs of this page take turns writing to the file, but this browser can’t keep out another copy of the editor, such as one you have downloaded. Two saves at the same moment can still replace each other, so Save suggests a copy first. To write to the file itself, edit it in one place only' : `This browser doesn’t let tabs take turns writing to a file. ${channel ? 'So this tab asks the others before it saves, and looks at the file again afterwards.' : 'So this tab looks at the file again after each save.'} Two saves at the same moment can still replace each other, so Save suggests a copy first. To write to the file itself, edit it in one tab only`;
    showDraftState();
    showLinkNotice();
  }

  /* ---------- The link to the file on disk ---------- */
  // The draft is in local storage, which holds only text. The browser's link to the file goes in
  // IndexedDB, under an id that the draft names; other tabs keep theirs beside it.
  const LINKS_KEPT = 10;
  const LINK_WAIT = 2000;
  const linksDb = () => new Promise((resolve, reject) => {
    const request = indexedDB.open('mermaidac', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  async function withLinks(mode, work) {
    const db = await linksDb();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction('files', mode);
        const request = work(transaction.objectStore('files'));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onerror = transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      db.close();
    }
  }
  async function keepLink(id, handle) {
    try {
      await withLinks('readwrite', (files) => files.put({ id, handle }));
      // Ids start with the time, so the first ones are the oldest.
      const old = (await withLinks('readonly', (files) => files.getAllKeys())).slice(0, -LINKS_KEPT);
      if (old.length) await withLinks('readwrite', (files) => files.delete(IDBKeyRange.upperBound(old[old.length - 1])));
    } catch (_) { /* the next visit finds no link, and says so */ }
  }

  let linkTurn = 0;                     // changes with the document, so a late answer is ignored
  let docTurn = 0;                      // changes with the document as well, but not when it gets another file
  let linkReady = Promise.resolve();    // settled once a recovered draft's link has been checked
  // `id` is where the link to this file is kept already.
  function linkFile(handle, id = '') {
    linkTurn++;
    state.fileHandle = handle || null;
    state.fileId = handle ? id || `${Date.now()}-${Math.random().toString(36).slice(2)}` : '';
    state.recovered = false;
    state.linkLost = '';
    state.replacedElsewhere = '';
    if (handle) keepLink(state.fileId, handle);
  }

  // Finds the recovered draft's file again. Browsers can hand back a link that never answers, so
  // it only counts once it has said something about its permission.
  function recoverLink() {
    if (!state.fromFile) return;
    const turn = linkTurn;
    const find = async () => {
      const kept = state.fileId && await withLinks('readonly', (files) => files.get(state.fileId));
      if (!kept) return null;
      await kept.handle.queryPermission({ mode: 'readwrite' });
      return kept.handle;
    };
    const giveUp = new Promise((resolve) => setTimeout(resolve, LINK_WAIT, null));
    linkReady = Promise.race([find().catch(() => null), giveUp]).then((handle) => {
      if (turn !== linkTurn) return;
      state.fileHandle = handle;
      state.recovered = !!handle;
      state.linkLost = handle ? '' : 'unavailable';
      updateDocMeta();
      describeDraft();
    });
  }

  // Before the first save to a recovered file: may we write to it, and is it still there?
  async function reconnectFile() {
    const handle = state.fileHandle;
    const access = { mode: 'readwrite' };
    // An answer can come once another document is open, or this one is no longer linked to the file, as when
    // it was renamed. Then it is about neither: only whether this document can go on being saved counts.
    const doc = docTurn, turn = linkTurn;
    try {
      const isAllowed = await handle.queryPermission(access) === 'granted' || await handle.requestPermission(access) === 'granted';
      if (turn !== linkTurn) return doc === docTurn;
      if (!isAllowed) {
        state.linkLost = 'denied';
        updateDocMeta();
        return false;
      }
      await handle.getFile();   // there is still a file
      if (turn !== linkTurn) return doc === docTurn;
    } catch (err) {
      if (turn !== linkTurn) return doc === docTurn;
      const missing = !!err && err.name === 'NotFoundError';
      if (missing) { linkFile(null); state.savedToDisk = false; }
      state.linkLost = missing ? 'missing' : 'denied';
      updateDocMeta();
      persist();
      return false;
    }
    state.recovered = false;
    state.linkLost = '';
    return true;
  }

  function showLinkNotice() {
    const notice = $('link-notice');
    notice.hidden = !state.linkLost;
    if (!state.linkLost) return;
    const canPick = !!window.showDirectoryPicker;
    const title = state.linkLost !== 'unavailable' ? `“${state.fileName}” was not saved` : state.block || canPick ? `“${state.fileName}” has to be found again` : `“${state.fileName}” needs a new place to save`;
    // The way back to a file is to open it. Picked as the place to save to, it would be emptied.
    const text = state.block ? {
      unavailable: 'Your draft is back, but its link to the Markdown file is not. Choose the file again, and Save puts the diagram back into it.',
      denied: 'The browser didn’t allow writing to the file. Save again to be asked again, or save the diagram as a file of its own.',
      missing: 'The file is no longer where it was. Choose it in its new place, and Save puts the diagram back into it.',
      failed: 'The browser couldn’t write to the file. Save again, or save the diagram as a file of its own.'
    }[state.linkLost] : {
      unavailable: canPick
        ? 'Your draft is back, but its link to the file on disk is not. Choose the file again, and Save goes there. If it has changed since, you are asked first.'
        : 'Your draft is back, but this browser can’t write to the file it came from. Save downloads a new copy.',
      denied: 'The browser didn’t allow writing to the file. Save again to be asked again, or save the diagram as a new file.',
      missing: 'The file is no longer where it was. Save the diagram as a new file, or choose the file in its new place.'
    }[state.linkLost];
    // Written only when it changes, so that screen readers announce it once.
    if ($('link-notice-title').textContent !== title) $('link-notice-title').textContent = title;
    if ($('link-notice-text').textContent !== text) $('link-notice-text').textContent = text;
    $('link-save').textContent = isToFind() ? 'Choose the file…' : canPick ? 'Save as…' : 'Download';
    // For a file of its own, the other way as well.
    $('link-other').hidden = !!state.block || !!state.fileHandle || !canPick;
    $('link-other').textContent = isToFind() ? 'Save as…' : 'Choose the file…';
  }
  const isToFind = () => !state.fileHandle && !!window.showOpenFilePicker && (!!state.block || state.linkLost === 'unavailable');
  $('link-save').addEventListener('click', () => (isToFind() ? saveInTurn() : saveAsInTurn()));
  $('link-other').addEventListener('click', () => (isToFind() ? saveAsInTurn() : findInTurn()));
  $('link-dismiss').addEventListener('click', () => {
    // The document goes on as one that was never saved to a file.
    if (!state.fileHandle) {
      state.fromFile = false;
      state.fileName = ownName();
      state.block = null;
    }
    state.linkLost = '';
    updateDocMeta();
    persist();
  });

  // Replace the whole document. This intentionally resets undo history: undoing across
  // documents would put one file's text under another file's name.
  // `block` says which diagram of a Markdown file it is.
  function loadDocument(text, name, handle, savedToDisk, { block = null, id = '', isNew = false } = {}) {
    code.value = text.replace(/\r\n?/g, '\n');
    state.fileName = name;
    state.block = block;
    linkFile(handle, id);
    state.fromFile = !!savedToDisk;
    state.savedText = code.value;
    state.ignoredNames = [];
    state.savedToDisk = !!savedToDisk;
    state.isUnwritten = isNew;
    state.downloadedText = null;
    state.savedUnsure = '';
    // Another diagram from here on. The one before goes, as the user has agreed, but not where another
    // tab still has it open.
    me.root = newId();
    me.from = me.from.filter((one) => !openIds.has(one.id));
    leaveDocument();
    renderEditor();
    updateDocMeta();
    persist();
    renderDiagram();
  }
  // Forgets what was about the document before.
  function leaveDocument() {
    docTurn++;
    // A new text alone leaves the browser's steps to redo, with the words of the document before. Taken
    // out of the page for a moment, the text box forgets them all.
    const hadFocus = document.activeElement === code;
    code.parentNode.insertBefore(code, code.nextSibling);
    if (hadFocus) code.focus({ preventScroll: true });
    unlinkRows();
    setGlow('');
    if (focus) setFocus(null);
    forgetCompared();
    closeFailure();
    closeDecisions();
    if (projectAbout && projectAbout.id) projectAbout = null;   // the panel stays: what it shows is about all of them
    hasDiagram = false;
    view.auto = true;
    view.cap = 1;
    code.setSelectionRange(0, 0);
    edScroll.scrollTop = 0;
    edScroll.scrollLeft = 0;
  }

  /* ---------- Mermaid blocks in Markdown ---------- */

  // The Markdown text with `source` in the place of a block's diagram. All else stays as it is, to the byte:
  // the text around it, the ends of the lines, and those lines of the diagram that are the same. Null when
  // that can't be, as with a line in it that would end the block.
  function withDiagram(whole, block, source) {
    const pieces = whole.split(/(\r\n|\r|\n)/);   // the lines, and between them what ends each
    const before = block.source ? block.source.split('\n') : [];
    const after = source.trim() ? source.trimEnd().split('\n') : [];
    let start = 0, end = 0;
    while (start < before.length && start < after.length && before[start] === after[start]) start++;
    while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
    const first = 2 * block.line;   // the fence is on line `block.line`, and the diagram begins after it
    const lineEnd = pieces[first - 1];
    const text = [
      ...pieces.slice(0, first + 2 * start),
      ...after.slice(start, after.length - end).map((line) => (line ? block.indent + line : '') + lineEnd),
      ...pieces.slice(first + 2 * (before.length - end))
    ].join('');
    const was = blocksIn(whole), is = blocksIn(text);
    return is.length === was.length && is.every((one, i) => one.source === (i === block.at ? after.join('\n') : was[i].source)) ? text : null;
  }

  /* ---------- Finding a diagram in its Markdown file again ---------- */
  // The file can have changed since it was read: other text, other diagrams, more or fewer of them. So a
  // diagram is known by what it was when last read or saved, and by those around it: `marks` has a short
  // number for the text of each, in their order. `under` is how many there are under its heading.
  // Diagrams can be the same to the letter. For these there are such numbers for the headings above each, in
  // `paths`, and for the words around it, in `nears`, and there are the names some have, in `ids`. Drafts of
  // version 2.9.0 are without them.
  function markOf(text) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
      a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
      b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }
  const under = (blocks, heading) => blocks.filter((one) => one.heading === heading);
  const pathOf = (block) => markOf(block.path.join('\n'));
  const nearOf = (block) => (block.before || block.after ? markOf(`${block.before}\n\u0000${block.after}`) : '');
  const spotOf = (blocks, block) => ({
    at: block.at, heading: block.heading, under: under(blocks, block.heading).length,
    marks: blocks.map((one) => markOf(one.source)), paths: blocks.map(pathOf), nears: blocks.map(nearOf), ids: blocks.map((one) => one.id)
  });
  // Whether a block has the name that another diagram had. When two have it now, it doesn't say which one that is.
  const isAnothers = (one, blocks, { at, ids }) => !!ids && !!one.id && one.id !== ids[at] && ids.includes(one.id) && blocks.filter(({ id }) => id === one.id).length === 1;
  // The block that is this diagram now, or null when that isn't certain. Its text and its place don't count against
  // a name: with another one, or none any more, it can be another diagram that has the same text. So can one with
  // a new name that is also in another place.
  function findBlock(blocks, spot) {
    const { at, paths, ids } = spot;
    const found = likelyBlock(blocks, spot);
    if (!found || !ids || found.id === ids[at]) return found;
    return ids[at] || ids.includes(found.id) || pathOf(found) !== paths[at] ? null : found;
  }
  function likelyBlock(blocks, spot) {
    const { at, heading, under: asMany, marks, paths, nears, ids } = spot;
    const own = marks[at];
    const now = blocks.map((one) => markOf(one.source));
    const only = (list) => (list.length === 1 ? list[0] : null);
    const isOnce = (list, value) => list.indexOf(value) === list.lastIndexOf(value);
    if (ids && ids[at] && isOnce(ids, ids[at])) {
      const named = blocks.filter((one) => one.id === ids[at]);
      if (named.length) return only(named);
    }
    const same = blocks.filter((one, i) => now[i] === own && !isAnothers(one, blocks, spot));
    const isNew = (one) => !marks.includes(now[one.at]);
    const here = paths ? blocks.filter((one) => pathOf(one) === paths[at]) : under(blocks, heading);
    // As it was, wherever it is now. But if there is a new text in its section, and this is in another one, it
    // can also be that it was changed, and that somebody kept the old text.
    if (same.length === 1 && isOnce(marks, own)) return here.includes(same[0]) || !here.some(isNew) ? same[0] : null;
    // All others are as they were, and where they were: then so is this one.
    if (paths && blocks.length === marks.length && blocks.every((one, i) => pathOf(one) === paths[i] && (i === at || (now[i] === marks[i] && nearOf(one) === nears[i])))) return blocks[at];
    // It was the only one in its section, and a changed one is the only one there now.
    const changed = (paths ? isOnce(paths, paths[at]) : asMany === 1) && here.length === 1 && isNew(here[0]) ? here[0] : null;
    if (same.length || !isOnce(marks, own)) {
      // There are, or were, others with the same text. How many of them come before it says nothing, as
      // sections are moved. So it is the one under its headings, or with its words around it, as long as
      // only that one was. When the two disagree, it isn't certain.
      if (!paths) return asMany === 1 && here.length === 1 && same.includes(here[0]) ? here[0] : null;
      const alike = marks.map((_, i) => i).filter((i) => marks[i] === own);
      const byPath = isOnce(alike.map((i) => paths[i]), paths[at]) ? same.filter((one) => here.includes(one)) : [];
      const byNear = nears[at] && isOnce(alike.map((i) => nears[i]), nears[at]) ? same.filter((one) => nearOf(one) === nears[at]) : [];
      if (byPath.length === 1) return !byNear.length || byNear.includes(byPath[0]) ? byPath[0] : null;
      if (byNear.length !== 1) return byPath.length || byNear.length ? null : changed;
      const isOthers = !here.includes(byNear[0]) && alike.some((i) => i !== at && paths[i] === pathOf(byNear[0]));
      return isOthers || (byPath.length && !byPath.includes(byNear[0])) ? null : byNear[0];
    }
    if (changed) return changed;
    // Something has changed it, so it is one that isn't known. Then it is the only such one between the two
    // that it was between, there or under its heading. Or, with as many under its heading as before, it is
    // the only such one there, or where it was. What is found so is never written without a question.
    const unknown = here.some(isNew) ? here.filter(isNew) : blocks.filter(isNew);
    const whereIs = (mark) => (now.indexOf(mark) === now.lastIndexOf(mark) ? now.indexOf(mark) : -1);
    const left = at === 0 ? -1 : whereIs(marks[at - 1]);
    const right = at === marks.length - 1 ? blocks.length : whereIs(marks[at + 1]);
    if ((at === 0 || left >= 0) && right > left) {
      const between = unknown.filter((one) => one.at > left && one.at < right);
      return only(between) || only(under(between, heading));
    }
    if (under(blocks, heading).length !== asMany) return null;
    const near = under(unknown, heading);
    return only(near) || (blocks.length === marks.length && near.find((one) => one.at === at)) || null;
  }
  // When it isn't certain: the blocks that could be this diagram. Those that are another one of the file are not.
  function couldBe(blocks, spot) {
    const { at, marks, ids } = spot;
    return blocks.filter((one) => {
      if (isAnothers(one, blocks, spot)) return false;
      if (ids && ids[at] && one.id === ids[at]) return true;
      const mark = markOf(one.source);
      return mark === marks[at] || !marks.includes(mark);
    });
  }

  // Asks which of several blocks to use; resolves null when the user cancels. `current` is the one that is open.
  // With `spot`, the question is which of them is the open diagram. Then 'copy' is an answer as well.
  const blocksModal = $('modal-blocks');
  const blocksList = $('blocks-list');
  function chooseBlock(blocks, intro, current = null, spot = null) {
    return new Promise((resolve) => {
      $('blocks-title').textContent = spot ? `Where does “${blockTitle()}” go?` : 'Choose a diagram';
      $('blocks-intro').textContent = intro;
      $('blocks-copy').hidden = !spot;
      blocksList.innerHTML = blocks.map((b, i) => {
        let type = 'Diagram';
        try { type = diagramLabel(mermaid.detectType(b.source)); } catch (_) { /* not started yet, or not a known type */ }
        const count = b.source.split('\n').length;
        const isOpen = b === current;
        const isAlike = b.path.length > 1 && blocks.some((one) => one !== b && one.heading === b.heading);
        const title = spot || isAlike ? b.path.join(' › ') : b.heading;
        const isNamed = !!spot && !!spot.ids && !!spot.ids[spot.at];
        const more = isOpen ? ' · open now' : !spot ? '' : `${b.id ? ` · named #${esc(b.id)}` : isNamed ? ' · without a name' : ''} · ${markOf(b.source) === spot.marks[spot.at] ? 'as you last saved it' : 'another text than you last saved'}`;
        return `<button class="start-opt" type="button" data-block="${i}"${isOpen ? ' aria-current="true"' : ''}><svg class="ic" aria-hidden="true"><use href="#i-${isOpen ? 'check' : 'code'}"/></svg>`
          + `<span><b>${esc(title || `Diagram ${b.at + 1}`)}</b><small>${esc(type)} · ${count} line${count === 1 ? '' : 's'} · starts on line ${b.line}${more}</small></span></button>`;
      }).join('');
      const done = (block) => {
        blocksList.onclick = $('blocks-cancel').onclick = $('blocks-copy').onclick = null;
        closeModal(blocksModal);
        resolve(block);
      };
      $('blocks-copy').onclick = () => done('copy');
      blocksList.onclick = (e) => {
        const opt = e.target instanceof Element ? e.target.closest('[data-block]') : null;
        if (opt) done(blocks[Number(opt.dataset.block)]);
      };
      $('blocks-cancel').onclick = () => done(null);
      blocksList.scrollTop = 0;
      openModal(blocksModal, spot ? $('blocks-cancel') : blocksList.querySelector('[aria-current]') || blocksList.firstElementChild, () => done(null));
    });
  }
  blocksList.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    const opts = [...blocksList.children];
    const at = opts.indexOf(document.activeElement);
    if (!step || at === -1) return;
    e.preventDefault();
    opts[clamp(at + step, 0, opts.length - 1)].focus();
  });

  // Pasting Markdown pastes the diagram in it. Anything else is left to the browser.
  code.addEventListener('paste', async (e) => {
    const blocks = mermaidBlocks((e.clipboardData && e.clipboardData.getData('text/plain')) || '');
    if (!blocks.length) return;
    e.preventDefault();
    const { selectionStart, selectionEnd } = code;
    const block = blocks.length === 1 ? blocks[0] : await chooseBlock(blocks, `The text you pasted has ${blocks.length} Mermaid blocks. Which one do you want?`);
    if (!block) return;
    edit(selectionStart, selectionEnd, block.source);
    toast('Pasted the diagram without its Markdown fences');
  });

  // Reading a file can take its time. If the text is no longer `agreed`, the one that the user was ready
  // to lose, they are asked again.
  // With `find`, the diagram in a Markdown file is known already.
  async function readFileInto(file, handle, agreed = code.value, find = null) {
    const isStillAgreed = async () => code.value === agreed || confirmDiscard(`Opening ${file.name}`);
    if (await isInterchangeFile(file)) { await openInterchange(file, isStillAgreed); return; }
    if (isRulesetFile(file.name)) { await takeRuleset(file); return; }
    if (file.size > MAX_FILE_BYTES) { toast(`${file.name} is too large to open (2 MB max)`, 'error'); return; }
    let text;
    try { text = await file.text(); } catch (_) { toast(`Couldn’t read ${file.name}`, 'error'); return; }
    if (text.includes('\u0000')) { toast(`${file.name} doesn’t look like a text file`, 'error'); return; }

    if (isMarkdown(file.name)) {
      const all = blocksIn(text), blocks = mermaidBlocks(text);
      if (!blocks.length) { toast(`No \`\`\`mermaid block found in ${file.name}`, 'error'); return; }
      const block = blocks.length === 1 ? blocks[0] : (find && find(blocks)) || await chooseBlock(blocks, `“${file.name}” has ${blocks.length} Mermaid blocks. Which one do you want to open?`);
      if (!block) return;
      // Save can put the diagram back only into a file that the browser lets us write to, and whose text we
      // can write exactly as it was. Else it goes on as a file of its own, and never touches the Markdown.
      const isExact = await readMarkdown(file).then(() => true, () => false);
      if (!(await isStillAgreed())) return;
      if (handle && typeof handle.createWritable === 'function' && isExact) {
        loadDocument(block.source, file.name, handle, true, { block: spotOf(all, block) });
        toast(`Opened ${docLabel()}. Save puts it back there.`);
        return;
      }
      loadDocument(block.source, baseName(file.name) + '.mmd', null, false);
      toast(`Opened the Mermaid block from ${file.name} as a file of its own${handle && !isExact ? ', because the Markdown file isn’t in UTF-8' : ''}`);
      return;
    }
    if (!(await isStillAgreed())) return;
    loadDocument(text, file.name, handle, true);
    toast(`Opened ${file.name}`);
  }

  async function openFile() {
    if (!(await confirmDiscard('Opening another file'))) return;
    const agreed = code.value;
    if (window.showOpenFilePicker) {
      try {
        const [handle] = await window.showOpenFilePicker({
          types: [{ description: 'Mermaid, Markdown, or an interchange file', accept: { 'text/plain': ['.mmd', '.mermaid', '.txt', '.md'], 'application/json': ['.json'] } }]
        });
        await readFileInto(await handle.getFile(), handle, agreed);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    fileInput.value = '';
    fileInput.click();
  }
  fileInput.addEventListener('change', () => { if (fileInput.files[0]) readFileInto(fileInput.files[0], null); });

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  // The text of a Markdown file, with all that is in it, so that it can be written as it was. Fails when it
  // isn't in UTF-8.
  const readMarkdown = async (file) => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
  // What the open document's file holds now. For a diagram in a Markdown file, `text` is that diagram,
  // `whole` all of the file and `block` the diagram's place in it, or null when it isn't found.
  async function readDisk(handle) {
    const spot = state.block;
    const file = await handle.getFile();
    if (!spot) { const raw = await file.text(); return { raw, text: raw.replace(/\r\n?/g, '\n') }; }
    const whole = await readMarkdown(file);
    const blocks = blocksIn(whole);
    const block = findBlock(blocks, spot);
    if (!block) return { whole, blocks, block, text: null };
    // Spaces and empty lines at its end aren't written there, and make no difference.
    const text = [state.savedText, code.value].find((one) => one.trimEnd() === block.source);
    return { whole, blocks, block, text: text === undefined ? block.source : text };
  }

  // Checks a file right before or after it is written. A file that can't be read isn't one that has changed:
  // something may hold it or replace it for a moment, so it is read again a few times. Then this fails, and
  // the user is asked.
  const READ_AGAIN = [100, 300];
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function checkFile(handle, isRight) {
    for (let n = 0; ; n++) {
      try { return await isRight(await handle.getFile()); } catch (err) {
        if (err && err.name === 'TypeError') return false;   // no UTF-8 any more: that is a change
        if (n === READ_AGAIN.length || (err && err.name === 'NotAllowedError')) throw err;
      }
      await sleep(READ_AGAIN[n]);
    }
  }
  // Whether the file still has what `readDisk` found `there`.
  const isStill = (handle, there) => checkFile(handle, async (file) => (there.whole === undefined ? await file.text() === there.raw : await readMarkdown(file) === there.whole));
  // Whether the file has exactly what was written to it.
  const isAsWritten = (handle, text) => checkFile(handle, async (file) => await readMarkdown(file) === new TextDecoder('utf-8', { ignoreBOM: true }).decode(new TextEncoder().encode(text)));
  // Something else in this browser is writing to the file. A file that may only be read gives the same error.
  const isTaken = (err) => !!err && err.name === 'NoModificationAllowedError' && !/read-only/i.test(err.message);

  // Writes a file. Where the browser can, it lets nothing else in it write there until this has ended, not
  // even another copy of the editor. `isReady` is asked once that is so: if it says no, nothing is written.
  // Resolves to null then, or else to whether the browser kept others away. When it doesn't, and `mayShare` is
  // false, nothing is written either, and it resolves to { isShared: true }.
  async function writeToHandle(handle, text, isReady = null, mayShare = true) {
    let writable;
    for (const end = Date.now() + BUSY_WAIT; !writable;) {
      try { writable = await handle.createWritable({ mode: 'exclusive' }); } catch (err) {
        if (!isTaken(err) || Date.now() >= end) throw err;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    const isAlone = writable.mode === 'exclusive';
    if (!isAlone) writesAlone = false;
    // Left open, it would keep everything else from writing. Until it is closed, the file is as it was.
    const drop = async () => { try { await writable.abort(); } catch (_) { /* it has ended already */ } };
    if (!isAlone && !mayShare) { await drop(); updateDocMeta(); return { isShared: true }; }
    try {
      if (isReady && !(await isReady())) { await drop(); return null; }
      await writable.write(text);
      await writable.close();
    } catch (err) { await drop(); throw err; }
    if (channel) channel.postMessage({ saved: nameKey(handle) });
    return { isAlone };
  }

  // Tabs take turns with a file: reading it, comparing and writing are one step, that no other tab of this
  // editor can come between. Handles can't be compared across tabs, so files of the same name wait for each
  // other as well. Nothing is asked during that step: a question can stay open for long.
  // This only puts them in order, and keeps no other copy of the editor away. It fails when another tab holds the
  // file for too long.
  const TURN_WAIT = 10000;
  const nameKey = (handle) => String(handle.name || '').normalize().toLowerCase();
  async function aloneWithFile(handle, work) {
    let isMine = false;
    if (navigator.locks) {
      try {
        return await navigator.locks.request('mermaidac-file:' + nameKey(handle), { signal: AbortSignal.timeout(TURN_WAIT) }, () => { isMine = true; return work(); });
      } catch (err) {
        if (isMine || (err && err.name === 'TimeoutError')) throw err;
        setLocks(false);
      }
    }
    return askOthers(nameKey(handle), work);
  }

  // Another tab has saved to a file of this name. When it is the one open here, what counts as saved is
  // looked at again.
  function fileSavedElsewhere(key) {
    if (state.fileHandle && nameKey(state.fileHandle) === key) lookAtFile('tab');
  }
  // Nothing may have kept another tab from writing what it began to write before the last save here, and it
  // may have no way to tell. So the file is looked at again for a while, and when the user is back in this tab.
  const LOOK_AGAIN = [1000, 3000, 10000];
  let looks = [];
  function watchFile() {
    looks.forEach(clearTimeout);
    looks = writesAlone ? [] : LOOK_AGAIN.map((ms) => setTimeout(lookAtFile, ms, 'disk'));
  }
  const lookOnReturn = () => { if (!document.hidden && !state.recovered && !(writesAlone && channel)) lookAtFile('disk'); };
  window.addEventListener('focus', lookOnReturn);
  document.addEventListener('visibilitychange', lookOnReturn);

  // Looks at what the open file has now, after a save that is still going on. `by` is what may have changed it.
  function lookAtFile(by) {
    saving = saving.then(async () => {
      const handle = state.fileHandle, turn = linkTurn;
      if (!handle) return;
      const there = await readDisk(handle);
      if (turn !== linkTurn) return;
      const isAsSaved = there.text === state.savedText || (there.text !== null && there.text === code.value);
      if (there.block && isAsSaved) state.block = spotOf(there.blocks, there.block);
      if (there.text === code.value) { markSaved(there.text); return; }
      state.replacedElsewhere = isAsSaved ? '' : by === 'tab' ? by : state.replacedElsewhere || by;
      updateDocMeta();
    }).catch(() => { /* it can't be read now: the next save says so */ });
  }

  // `unsureName` is the name of the download, when that is all there is.
  function markSaved(text, unsureName = '') {
    state.savedText = text;
    state.replacedElsewhere = '';
    state.savedUnsure = unsureName;
    state.savedToDisk = true;
    updateDocMeta();
    persist();
    findOpenDiagram();   // the project may have this file
  }

  const sourceName = (name = ownName()) => (/\.(?:mmd|mermaid|txt)$/i.test(name) ? name : baseName(name) + '.mmd');

  // Downloads the source. Nothing tells us how that ends, so it counts as saved only once the user says so.
  function downloadSource(text, name) {
    download(new Blob([text], { type: 'text/plain;charset=utf-8' }), name);
    if (!isSafeElsewhere()) { state.downloadedText = text; state.downloadedName = name; }
    updateDocMeta();
    persist();
    toast(`Downloading ${name}`, 'info');
  }

  // The user has seen the file with the text as it is now.
  function confirmDownload() {
    state.copiedText = code.value;
    if (code.value === state.savedText) state.savedUnsure = '';
    updateDocMeta();
    persist();
  }

  // Making a new file and replacing one that is there are two different things here, each with a way of its own.
  // The browser's save dialog is for both, and empties the file that is picked in it before the page hears of
  // it, with all that something else may just have written there. So it is never used.

  // Puts the text in a new file. Resolves to the `file`, to the name to `download` it under when the browser
  // can't do that or the user prefers it, to { isOther: true } for the answer that `other` names, or to null when
  // the user cancels. The user gives the name here and picks only the folder. Picking a folder changes nothing in
  // it, and the editor can look what is there before it makes the file. So no file that exists is ever written
  // to: not the one this is a copy of, whether or not it can be read, nor any other.
  const cleanName = (name) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim();
  // Where the browser doesn't let one write at a time, two copies of the editor can both make a file of the same
  // name at the same moment, find it empty, and write to it. Locks don't help: they only hold among the tabs of one
  // page. And no check can rule it out, as the other one can write right after it. So the name of a new
  // file ends with a mark there, a few letters and digits that no other save has.
  const MARK = /-(?:[a-z][2-9]){4}(?=(?:\.\w+)?$)/;
  const newMark = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (n, i) => (i % 2 ? '23456789'[n % 8] : 'abcdefghjkmnpqrstuvwxyz'[n % 23])).join('');
  const unmarked = (name) => name.replace(MARK, '');
  const withMark = (name, mark) => unmarked(name).replace(/(?=(?:\.\w+)?$)/, `-${mark}`);
  async function saveAsNew(text, name, { title, body, other = '', startIn = state.fileHandle }) {
    if (!window.showDirectoryPicker) return { download: name };
    const doc = docTurn;   // once another document is open, nothing more is asked about this one
    let mark = newMark();
    let next = null;   // the name that is offered after one that didn't work, and how it was numbered
    for (let note = ''; ;) {
      const isMarked = !writesAlone;
      if (isMarked) name = withMark(name, mark);
      const answer = await askNewPlace({ title, body: isMarked ? `${body} The letters at the end of the name keep the file apart from what another tab or another copy of the editor saves at the same moment.` : body, other, name, note });
      if (!answer || answer.isOther) return answer;
      name = answer.name;
      if (answer.isDownload) return { download: name };
      note = '';
      let folder;
      // Without a file to start at, the browser starts at the folder of the last time.
      try { folder = await window.showDirectoryPicker({ mode: 'readwrite', ...(startIn ? { startIn } : { id: 'diagrams' }) }); } catch (err) {
        const isCancel = !!err && err.name === 'AbortError';
        if (doc !== docTurn) return isCancel ? null : { download: name };
        if (isCancel) {   // back to the name. The browser may have refused a folder, which it doesn't tell the page
          note = 'No folder was chosen. The browser doesn’t open Desktop, Documents or Downloads themselves, only folders in them. You can also download the file.';
          continue;
        }
        startIn = null;   // the file may be gone, and its folder with it
        note = 'The browser didn’t open a folder. Try again, or download the file instead.';
        continue;
      }
      const from = next && next.name === name ? next : { base: name, n: 1 };
      try {
        const { file, left } = await newFileIn(folder, from, text, mark);
        // The mark may only have turned out to be needed as the file was made, or been taken out of the name.
        const isPutIn = file.name.includes(mark) && !name.includes(mark);
        return { file, folder: folder.name, why: `${isPutIn ? '. The letters at the end of its name keep it apart from what other tabs and other copies of the editor save' : ''}${left.length ? `. ${mayBeEmpty(left)}` : ''}` };
      } catch (err) {
        if (doc !== docTurn) return { download: name };
        note = err && err.name === 'TypeError' ? `A file can’t have the name “${name}”.` : `The file couldn’t be written in “${folder.name}”. Choose another folder, or download it instead.`;
        if (!err || !err.made) continue;
        note = `${err.isUnsure ? `“${err.made}” was written in “${folder.name}”, but ${err.isOther ? 'it doesn’t have your text' : 'it can’t be read to check it'}.` : `Your text couldn’t be written to “${err.made}” in “${folder.name}”.`}${err.left.length ? ` ${mayBeEmpty(err.left)}.` : ''} Choose a folder to try again under another name, or download it instead.`;
        mark = newMark();
        if (writesAlone) { next = { base: from.base, n: err.n + 1 }; name = next.name = withNumber(next.base, next.n); }
      }
    }
  }
  const withNumber = (name, n) => (n === 1 ? name : name.replace(/(?=\.\w+$)/, `-${n}`));
  const mayBeEmpty = (names) => `${names.map((name) => `“${name}”`).join(' and ')} may still be there, empty`;
  // Makes a file in the folder. A name that is taken gets a number. Looking whether it is free, making the file
  // and writing it are one step, that nothing else in this browser can come between. Where the browser doesn't
  // make sure of that, no file is made without a mark in its name, and it only counts once it was read again and
  // has the text.
  // When the text can't be written, the file that was made for it stays, though it may be empty. Nothing can look
  // at a file and delete it in one step: another program may have written to it in between, and that would be
  // gone. So the editor never deletes a file. `left` has the names of those that may be empty.
  async function newFileIn(folder, { base, n: first }, text, mark) {
    const left = [];
    let isMarked = !writesAlone;
    for (let n = first, lost = 0; n < 1000 && lost < 3; n++) {
      const own = isMarked ? withMark(base, n === first ? mark : newMark()) : withNumber(base, n);
      const make = async () => {
        if (!writesAlone && !isMarked) return 'shared';
        const isThere = await folder.getFileHandle(own).then(() => true, (err) => {
          if (err && err.name === 'NotFoundError') return false;
          if (err && err.name === 'TypeMismatchError') return true;   // a folder
          throw err;
        });
        if (isThere) return 'taken';
        const file = await folder.getFileHandle(own, { create: true });
        const isEmpty = async () => !(await file.getFile()).size;
        let wrote;
        try { wrote = await writeToHandle(file, text, isEmpty, isMarked); } catch (err) {
          if (isTaken(err)) throw err;   // another tab has made it as well, and is writing to it
          throw Object.assign(new Error('The new file could not be written'), { made: own, n, left: [...left, own] });
        }
        if (!wrote) return 'lost';
        if (wrote.isShared) { left.push(own); return 'shared'; }   // the browser said that it keeps others away, and doesn't
        if (wrote.isAlone) return file;
        const isRight = await isAsWritten(file, text).catch(() => null);
        if (isRight) return file;
        throw Object.assign(new Error('The new file could not be checked'), { made: own, n, left, isUnsure: true, isOther: isRight === false });
      };
      let made;
      try { made = isMarked ? await make() : await aloneWithFile({ name: own }, make); } catch (err) {
        if (!isTaken(err) && !(err && err.name === 'TimeoutError')) throw err;
        made = 'lost';
      }
      if (typeof made !== 'string') return { file: made, left };
      if (made === 'shared') { isMarked = true; n = first - 1; }
      // Something else has made one of the same name at that moment. It isn't empty then, and stays as it is.
      // When that goes on, it is the folder, and no more files are made in it.
      if (made === 'lost') lost++;
    }
    throw new Error('No name is free, or no new file is empty');
  }
  // Asks for the name of a new file, and whether it goes to a folder or to the downloads. Resolves to
  // { name, isDownload } or null, or to { isOther: true } for the button with the words of `other`. `note` says
  // why it is asked again.
  function askNewPlace({ title, body, other, name, note }) {
    const modal = $('modal-copy'), input = $('copy-name');
    $('copy-title').textContent = title;
    $('copy-body').textContent = body;
    $('copy-note').textContent = note;
    $('copy-note').hidden = !note;
    $('copy-other').textContent = other;
    $('copy-other').hidden = !other;
    input.value = name;
    return new Promise((resolve) => {
      const done = (answer) => {
        for (const id of ['copy-cancel', 'copy-other', 'copy-download', 'copy-folder']) $(id).onclick = null;
        input.onkeydown = null;
        closeModal(modal);
        resolve(answer);
      };
      const goOn = (isDownload) => {
        const typed = cleanName(input.value);
        const hasName = /[^.]/.test(typed.replace(/\.\w*$/, ''));   // more than dots and an ending
        const isDocument = isMarkdown(name);   // an ADR, or a file with diagrams in it
        done({ name: !hasName ? name : !isDocument ? sourceName(typed) : isMarkdown(typed) ? typed : `${typed.replace(/\.+$/, '')}.md`, isDownload });
      };
      $('copy-cancel').onclick = () => done(null);
      $('copy-other').onclick = () => done({ isOther: true });
      $('copy-download').onclick = () => goOn(true);
      $('copy-folder').onclick = () => goOn(false);
      input.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); goOn(false); } };
      openModal(modal, input, () => done(null));
      input.setSelectionRange(0, unmarked(name).lastIndexOf('.'));   // a new name keeps the mark
    });
  }

  // Puts the source in another file. The document stays linked to its own file, if it has one.
  async function saveCopy() {
    const text = code.value;
    const doc = docTurn;
    const to = await saveAsNew(text, unmarked(baseName(sourceName())) + '-copy.mmd', {
      title: 'Save a copy',
      body: `It goes to a folder you choose, or to your downloads. ${state.fromFile ? `“${state.fileName}” is not touched` : 'Your diagram stays open here'}, and no other file is replaced.`
    });
    if (!to) return;
    const isOpenStill = doc === docTurn;   // a copy of a document that is no longer open says nothing about this one
    if (to.file) {
      if (isOpenStill) { state.copiedText = text; updateDocMeta(); }
      toast(`Saved a copy as ${to.file.name} in “${to.folder}”${to.why}`);
    } else if (isOpenStill) downloadSource(text, to.download);
    else download(new Blob([text], { type: 'text/plain;charset=utf-8' }), to.download);
  }
  $('draft-copy').addEventListener('click', () => copyInTurn());
  $('draft-got').addEventListener('click', () => {
    confirmDownload();
    code.focus({ preventScroll: true });   // the button is gone
  });
  $('draft-retry').addEventListener('click', async () => {
    saveStateSoon.flush();
    await lastSave;
    if (draftFailing()) toast('The draft still can’t be saved', 'error');
    else toast('Draft saved locally');
  });

  // Replaces a file that is there. It is chosen in the dialog for opening one, which leaves it as it is, and the
  // user can see what it has before that goes. Only what was seen is ever replaced: when the file has something
  // else by the time it is written, nothing is, and the question is asked about that. Resolves as `saveAsNew` does.
  async function replaceFile(text) {
    const doc = docTurn;
    let file;
    try { [file] = await window.showOpenFilePicker({ types: [{ description: 'Mermaid diagram', accept: { 'text/plain': ['.mmd', '.mermaid', '.txt'] } }] }); } catch (_) { return null; }
    const { name } = file;
    if (isMarkdown(name)) { toast(`${name} is a Markdown file, and all else in it would be gone. Open it instead, to edit the diagrams in it.`, 'error'); return null; }
    let seen = null, mayShare = false, overs = 0;
    let was = '';   // what became of it before the file had something else
    const isToRetry = async (question) => {
      const choice = await question;
      if (choice === 'copy' && doc === docTurn) await saveCopy();
      return choice === 'retry';
    };
    while (doc === docTurn) {
      let there;
      try { there = await (await file.getFile()).text(); } catch (err) {
        if (await isToRetry(askUnreadable(name, err))) continue;
        return null;
      }
      if (there === text) return { file };
      if (there !== seen && there.trim() && !(await askReplace(name, there, text, was))) return null;
      seen = there;
      was = 'Something else has written to it since you looked, so it was not replaced. ';
      const step = await aloneWithFile(file, async () => {
        let unread = null;
        const isSeen = () => checkFile(file, async (one) => await one.text() === seen).catch((err) => { unread = { is: 'unread', err, at: 'before' }; return false; });
        let wrote;
        try { wrote = mayShare || writesAlone ? await writeToHandle(file, text, isSeen, mayShare) : { isShared: true }; } catch (err) { return { is: isTaken(err) ? 'busy' : 'failed', err }; }
        if (!wrote) return unread || { is: 'again' };
        if (wrote.isShared) return { is: 'shared' };
        if (wrote.isAlone) return { is: 'written' };
        was = 'It was replaced, but something else has written to it right after. ';
        return isAsWritten(file, text).then((isRight) => ({ is: isRight ? 'written' : 'again' }), (err) => ({ is: 'unread', err, at: 'after' }));
      }).catch(() => ({ is: 'busy' }));
      if (step.is === 'written') return { file };
      if (step.is === 'failed') {
        if (!step.err || step.err.name !== 'AbortError') toast(`“${name}” was not replaced: ${step.err && step.err.name === 'NotAllowedError' ? 'the browser didn’t allow writing to it' : 'the browser couldn’t write to it'}.`, 'error');
        return null;
      }
      if (step.is === 'shared') {
        const to = await askApart(text, name);
        if (!to || !to.isOther) return to;
        mayShare = true;
      } else if (step.is === 'again') {
        if (overs < START_OVER.length) await sleep(START_OVER[overs++]);
        else if (await isToRetry(askRestless(name, null, false))) overs = 0;
        else return null;
      } else if (!(await isToRetry(step.is === 'busy' ? askBusy(name, null) : askUnreadable(name, step.err, step.at)))) return null;
    }
    return null;
  }
  // `was` says why it is asked again, when the file had something else before.
  async function askReplace(name, there, text, was) {
    const lines = there.trimEnd().split('\n').length;
    $('conflict-title').textContent = was ? `“${name}” has changed meanwhile` : `Replace “${name}”?`;
    $('conflict-body').textContent = `${was}It has ${lines === 1 ? 'one line' : `${lines} lines`} now. These will be gone, with your diagram in their place, and you go on in this file. To keep them, save your diagram as a new file instead.`;
    const review = $('conflict-review'), diff = $('conflict-diff');
    review.onclick = () => {
      if (diff.hidden) diff.replaceChildren(...changesAt('What changes in the file', there.replace(/\r\n?/g, '\n'), text));
      diff.hidden = !diff.hidden;
      review.setAttribute('aria-expanded', String(!diff.hidden));
    };
    return await askAboutFile(['review', 'replace']) === 'replace';
  }

  // Where nothing keeps others from writing to a file at the same moment, a check before or after it can come too
  // late. So the text goes to a new file unless the user says otherwise: nothing else can have that one open.
  // `sharedTurn` is the link for which this was settled, by the user or as the file was made here.
  let sharedTurn = -1;
  const askApart = (text, name) => saveAsNew(text, `${unmarked(baseName(isMarkdown(name) ? ownName() : name))}-copy.mmd`, {
    title: 'Save a copy',
    body: `This browser can’t keep two tabs or two copies of the editor from writing to a file at the same moment, and one could replace what the other has just saved. That is why your text goes to a new file, and you go on in that one. “${name}” is not touched. If nothing else has it open, you can also write to the file itself.`,
    other: 'Write to the file itself'
  });

  // `refused` is the text that the file didn't take. What was typed since then stays unsaved.
  async function saveFileAs(refused = null) {
    const text = refused === null ? code.value : refused;
    const turn = linkTurn;
    const markdown = state.block ? state.fileName : '';   // that file keeps its diagram as it is
    let to = await saveAsNew(text, sourceName(), { other: window.showOpenFilePicker ? 'Replace a file…' : '', ...(markdown ? {
      title: 'Save as a file of its own',
      body: `The diagram goes to a folder you choose, or to your downloads. “${markdown}” is not touched, and no other file is replaced.`
    } : refused !== null ? {
      title: `“${state.fileName}” could not be saved`,
      body: 'The browser couldn’t write to the file. Your text can go to a new one instead, in a folder you choose or in your downloads. No other file is replaced.'
    } : state.fromFile ? {
      title: 'Save as a new file',
      body: 'The diagram goes to a folder you choose, or to your downloads, and you go on in the new file. No file that is there already is replaced.'
    } : {
      title: 'Save the diagram',
      body: 'It goes to a new file, in a folder you choose or in your downloads. No file that is there already is replaced.'
    }) });
    if (to && to.isOther) to = await replaceFile(text);
    if (!to) return;
    // The file is still the one to save to, so a download of what it didn't take is only a copy.
    if (refused !== null && !to.file && turn === linkTurn) { downloadSource(text, to.download); return; }
    goOnIn(to, text, turn);
  }
  async function saveOver() {
    const text = code.value, turn = linkTurn;
    const to = await replaceFile(text);
    if (to) goOnIn(to, text, turn);
  }
  // The document goes on in the file that has its text now, or as the download.
  function goOnIn({ file: handle, download: name, why = '' }, text, turn) {
    const markdown = state.block ? state.fileName : '';
    if (turn !== linkTurn) {   // another document is open by now, which has nothing to do with this file
      if (handle) toast(`Saved ${handle.name}${why}`); else download(new Blob([text], { type: 'text/plain;charset=utf-8' }), name);
      return;
    }
    if (handle) {
      linkFile(handle);
      sharedTurn = linkTurn;
      state.block = null;
      state.fromFile = true;
      state.fileName = handle.name;
      state.downloadedText = null;
      markSaved(text);
      watchFile();
      toast(markdown ? `Saved ${handle.name}${why}. The diagram in ${markdown} stays as it was.` : `Saved ${handle.name}${why}`);
      return;
    }
    if (markdown || state.fileHandle) { linkFile(null); state.block = null; state.fromFile = false; }
    const isUnsure = !isSafeElsewhere();
    downloadSource(text, name);
    state.fileName = name;
    if (state.linkLost) { state.linkLost = ''; state.fromFile = false; }
    markSaved(text, isUnsure ? name : '');
  }

  // Saves go one at a time, whichever way they are asked for. Two writes to one file can end in either order,
  // and the older text could be what is left in it, and what counts as saved. Each save is for the document
  // that was open when it was asked for: once another one is open, it is dropped. It looks at the file, and
  // takes the text, when its turn comes, so what is typed after that stays unsaved. A save that is still
  // waiting covers another Save of the same document.
  let saving = Promise.resolve();
  let waiting = null;   // a Save that hasn't begun: { turn, run }
  function inTurn(work, isSave = false) {
    return () => {
      const turn = docTurn;
      if (isSave && waiting && waiting.turn === turn) return waiting.run;
      const entry = { turn };
      entry.run = saving.then(() => {
        if (waiting === entry) waiting = null;
        if (turn === docTurn) return work();
      });
      if (isSave) waiting = entry;
      saving = entry.run.catch(() => {});
      return entry.run;
    };
  }
  // A new diagram that is still empty isn't saved: the user may take the grey example for its text.
  const ifAny = (work) => async () => {
    if (code.value.trim() || !beganEmpty()) await work();
    else toast('Nothing to save yet: the diagram is empty', 'info');
  };
  const saveInTurn = inTurn(ifAny(() => saveFile()), true);
  const saveAsInTurn = inTurn(ifAny(() => saveFileAs()));
  const saveOverInTurn = inTurn(ifAny(() => saveOver()));
  const copyInTurn = inTurn(ifAny(() => saveCopy()));
  const findInTurn = inTurn(async () => { if (await findAgain()) await saveFile(); }, true);

  const START_OVER = [0, 200, 600];
  async function saveFile() {
    endRename(true);
    const doc = docTurn;
    await linkReady;
    if (doc !== docTurn) return;
    if (state.recovered && !(await reconnectFile())) return;
    if (doc !== docTurn) return;
    if (isToFind() && !(await findAgain())) return;
    if (doc !== docTurn) return;
    let unwritten = null;   // the text that the file didn't take
    if (state.fileHandle) {
      const turn = linkTurn;
      const name = state.fileName;
      const handle = state.fileHandle;
      // What is on disk now has to be what was last saved there, or the text that is about to be. When it
      // isn't, the question is asked, and the file is read again after the answer: it may have changed once
      // more while the question was open. Then the question is asked again, about what is there now.
      // A file that can't be read isn't written either: what it holds is unknown.
      // Nor is one that something else is writing to. The text stays in the editor then, as unsaved.
      // It starts over by itself when the file has just changed, but only a few times, and more slowly each
      // time: what is in the way can go on. Then it asks as well.
      let asked = null;   // the answer, and what the file was when it was given
      let overs = 0;      // how often it has started over since the last question
      let sent = null;    // the text that was written, when the file couldn't be checked after it, or was different
      const isToRetry = async (question) => {
        const choice = await question;
        if (turn !== linkTurn) return false;
        if (choice === 'copy') await saveCopy();
        return choice === 'retry';
      };
      const keep = { text: null };   // the text that Reload has kept as another draft already
      // Asking about a document that is no longer open would be about the one that is, so its text is kept instead.
      const isLeft = async ({ was }) => { if (doc === docTurn) return false; if (was) await keepUnsaved(name, was); return true; };
      for (;;) {
        let step;
        try {
          step = await aloneWithFile(handle, async () => {
            if (turn !== linkTurn) return { is: 'late' };
            let there;
            try { there = await readDisk(handle); } catch (err) { return { is: 'unread', err }; }
            if (turn !== linkTurn) return { is: 'late' };
            const onDisk = there.text;
            if (onDisk === null) return { is: 'lost', there };
            const { block } = there;
            // It is there after all, so it isn't written again. The rest of the file may be different.
            if (sent !== null && (onDisk === sent || (block && block.source === sent.trimEnd()))) return { is: 'written', text: sent, spot: block && spotOf(there.blocks, block) };
            const isTheirs = onDisk !== state.savedText && onDisk !== code.value;
            const isReplace = !!asked && asked.choice === 'replace';
            // As it was when the answer was given, or back as it was saved, or as the editor has it.
            if (asked && onDisk === asked.onDisk ? !isReplace : isTheirs || (asked && !isReplace)) return { is: 'other', there, onDisk, isTheirs };
            const text = code.value;
            const whole = block ? withDiagram(there.whole, block, text) : text;
            if (whole === null) return { is: 'unfit', fence: block.fence };
            const was = { draft: draftNow(), root: me.root, at: Date.now() };
            let wrote, unread = null;
            const isReady = () => isStill(handle, there).catch((err) => { unread = { is: 'unread', isLate: true, err, was }; return false; });
            const mayShare = sharedTurn === turn;
            try { wrote = mayShare || writesAlone ? await writeToHandle(handle, whole, isReady, mayShare) : { isShared: true }; } catch (err) { return { is: 'failed', err, text, was }; }
            if (!wrote) return unread || { is: 'again', was };   // it can't be read any more, or has just changed
            // Nothing keeps others away. What the file has already isn't written, so there is nothing to ask then.
            if (wrote.isShared) return onDisk === text ? { is: 'written', text, spot: block && spotOf(there.blocks, block) } : { is: 'shared', was };
            // Nothing kept others from writing as well. Then only what the file has now counts.
            if (!wrote.isAlone) {
              sent = text;
              try { if (!(await isAsWritten(handle, whole))) return { is: 'again', was }; } catch (err) { return { is: 'unread', err, was }; }
            }
            const blocks = block && blocksIn(whole);
            return { is: 'written', text, spot: block && spotOf(blocks, blocks[block.at]) };
          });
        } catch (_) { step = { is: 'busy' }; }
        const { err, text, there, onDisk, isTheirs } = step;
        if (step.is === 'written') {
          if (turn !== linkTurn) { toast(`Saved ${name}`); return; }   // another document is open by now
          state.downloadedText = null;
          state.linkLost = '';
          if (step.spot) state.block = step.spot;
          markSaved(text);
          watchFile();
          toast(`Saved ${state.fileName}`);
          return;
        }
        if (step.was && await isLeft(step)) return;
        if (step.is === 'shared') {
          const mine = code.value;
          const to = await askApart(mine, name);
          if (!to || (to.isOther && turn !== linkTurn)) return;
          if (to.isOther) { sharedTurn = turn; overs = 0; continue; }
          // A download is only a copy: the document still has its file.
          if (to.file || turn !== linkTurn) goOnIn(to, mine, turn); else downloadSource(mine, to.download);
          return;
        }
        if (step.is === 'busy' || (step.is === 'failed' && isTaken(err))) {
          if (turn === linkTurn && await isToRetry(askBusy(name, handle))) continue;
          return;
        }
        if (step.is === 'failed') {
          if (err && err.name === 'AbortError') return;
          if (state.block) {
            // Only the Markdown file itself can take it, so there is no other place to ask for.
            if (err && err.name === 'NotFoundError') { await reconnectFile(); return; }
            state.linkLost = err && err.name === 'NotAllowedError' ? 'denied' : 'failed';
            updateDocMeta();
            return;
          }
          // Permission was declined or the file moved: ask where to save instead.
          unwritten = text;
          break;
        }
        if (step.is === 'unfit') {
          toast(`“${name}” was not saved: a line that begins with ${step.fence} would end the diagram there. Take it out, or save the diagram as a file of its own.`, 'error');
          return;
        }
        if (step.is === 'late' || turn !== linkTurn) return;
        const isGone = step.is === 'unread' && !!err && err.name === 'NotFoundError';
        if (isGone && !(await reconnectFile())) { await isLeft(step); return; }   // it says so
        if (step.is === 'again' || isGone) {   // or it was only gone while something replaced it
          if (overs < START_OVER.length) await sleep(START_OVER[overs++]);
          else if (await isToRetry(askRestless(name, handle, sent !== null))) overs = 0;
          else return;
          if (await isLeft(step)) return;
          continue;
        }
        if (step.is === 'lost') {
          const { blocks } = there, choices = couldBe(blocks, state.block);
          if (!choices.length) {
            if (await isToRetry(askLost(name))) continue;
            return;
          }
          const chosen = await askWhich(name, choices);
          if (turn !== linkTurn || !chosen) return;
          if (chosen === 'copy') { await saveCopy(); return; }
          // It is that one from here on. What it has now is looked at again, and asked about if it is another text.
          state.block = spotOf(blocks, chosen);
          asked = sent = null;
          overs = 0;
          updateDocMeta();
          persist();
          continue;
        }
        if (step.is === 'unread') {
          if (!(await isToRetry(askUnreadable(name, err, sent !== null ? 'after' : step.isLate ? 'before' : '')))) return;
          overs = 0;
          if (err && err.name === 'NotAllowedError') {
            try { await handle.requestPermission({ mode: 'readwrite' }); } catch (_) { /* then it is asked again */ }
          }
          continue;
        }
        if (asked && onDisk === asked.onDisk) {
          // Keeping the text as another draft can take a while, and the file can change meanwhile: then
          // it is read and asked about again.
          if (await reloadFromDisk(there, handle, keep) !== 'stale') return;
          continue;
        }
        if (asked && !isTheirs) {
          // What made the question is gone: the file is back as it was saved, or as the editor has it.
          if (onDisk === code.value) { await reloadFromDisk(there, handle, keep); return; }
          toast(`“${name}” changed back meanwhile, so nothing was reloaded`, 'info');
          return;
        }
        const choice = await askAboutDisk(name, onDisk, !!asked, there.block);
        if (turn !== linkTurn) return;
        if (choice === 'copy') { await saveCopy(); return; }
        if (choice !== 'reload' && choice !== 'replace') return;
        asked = { choice, onDisk };
        overs = 0;
        sent = null;   // it has been replaced
      }
    }
    await saveFileAs(unwritten);
  }
  // A save that failed once another document was open: the text is no longer in the editor. It becomes another
  // draft, unless one has it or a later version already, or a download when the browser can't keep it.
  async function keepUnsaved(name, { draft, root, at }) {
    const failed = `“${name}” could not be saved`;
    const isThere = others.some((one) => one.root === root && !openIds.has(one.id) && (one.at > at || isSameText(parseDraft(one.text), draft)));
    const id = newId();
    const one = { id, at, from: [], root, text: JSON.stringify({ id, from: [], root, savedAt: at, ...draft }) };
    if (!isThere && !(await isStored(one, `copy:${id}`))) {
      download(new Blob([draft.code], { type: 'text/plain;charset=utf-8' }), sourceName(name));
      toast(`${failed}, so its text was downloaded`, 'error');
      return;
    }
    if (!isThere) { others = latestOf([...others, one]); keptHere.set(id, one); stored.local = stored.database = ''; }
    showAside();
    toast(`${failed}. Its text is kept as another draft.`, 'error');
  }

  /* ---------- A file that something else has changed ---------- */
  // Another editor, another tab or Git may have written to the file since it was opened or saved here.
  // Resolves to 'review' never: that is shown in the dialog itself. Else 'copy', 'reload', 'replace' or null.
  const conflictModal = $('modal-conflict');
  function askAboutDisk(name, onDisk, isAgain, block = null) {
    const isMoved = !!block && block.heading !== state.block.heading;   // or its heading was changed
    $('conflict-title').textContent = isAgain ? `“${name}” has changed on disk again` : `“${name}” has changed on disk`;
    $('conflict-body').textContent = state.block
      ? `${isAgain ? 'The diagram changed once more while the question was open, so nothing was done.' : `Since it was last opened or saved here, something else has changed the diagram “${blockTitle()}”: another editor or tab, or Git.`}${isMoved ? ` It is ${block.heading ? `under “${block.heading}”` : 'under no heading'} now.` : ''} Saving now would replace those changes with the text in the editor. The rest of the file stays as it is.`
      : isAgain
      ? 'It changed once more while the question was open, so nothing was done. Here is the file as it is now. Saving now would replace its changes with the text in the editor.'
      : 'Since it was last opened or saved here, something else has changed the file: another editor or tab, or Git. Saving now would replace those changes with the text in the editor.';
    offerReview('Changed on disk', onDisk);
    return askAboutFile(['review', 'copy', 'reload', 'replace']);
  }
  // The button that shows what has changed on disk and here since the last save. For the text on disk,
  // `onDisk` can be a function that reads it, as when it can still change while the question is open.
  function offerReview(heading, onDisk) {
    const mine = code.value, before = state.savedText;
    const review = $('conflict-review'), diff = $('conflict-diff');
    const show = (text) => {
      const there = text === null ? [Object.assign(document.createElement('p'), { textContent: 'The file can’t be read now.' })] : changesAt(heading, before, text);
      diff.replaceChildren(...there, ...changesAt('Changed here', before, mine));
    };
    review.onclick = () => {
      if (diff.hidden) { if (typeof onDisk === 'function') onDisk().then(show); else show(onDisk); }
      diff.hidden = !diff.hidden;
      review.setAttribute('aria-expanded', String(!diff.hidden));
    };
  }
  // Something else is writing to the file, and hasn't ended after a while. Resolves to 'retry', 'copy' or null.
  function askBusy(name, handle) {   // without `handle`, there are no changes to show
    $('conflict-title').textContent = `“${name}” is being saved in another tab`;
    $('conflict-body').textContent = 'Another tab or window of this browser is writing to the file, so nothing was written from here. Your text is still in the editor. Try again in a moment, or save a copy.';
    if (handle) offerReview('Changed on disk so far', () => readDisk(handle).then((there) => there.text, () => null));
    return askAboutFile([...(handle ? ['review'] : []), 'copy', 'retry']);
  }
  // Something has changed the file each time, right before it was written or, for `isWritten`, right after.
  // Resolves to 'retry', 'copy' or null.
  function askRestless(name, handle, isWritten) {
    $('conflict-title').textContent = `“${name}” keeps changing`;
    $('conflict-body').textContent = isWritten
      ? 'Your text was written, but the file was different right after, also when that was tried again. So your text doesn’t count as saved, and it is still in the editor. Try again once nothing else changes the file, or save a copy.'
      : 'Something else changed the file each time the editor was about to write, so nothing was written. Your text is still in the editor. Try again once nothing else changes the file, or save a copy.';
    if (handle) offerReview('Changed on disk so far', () => readDisk(handle).then((there) => there.text, () => null));
    return askAboutFile([...(handle ? ['review'] : []), 'copy', 'retry']);
  }
  // The file couldn't be read: the browser lost access, or something else holds it. `at` says when, if it could
  // be read at first: 'before' it was written, or 'after'. Resolves to 'retry', 'copy' or null.
  function askUnreadable(name, err, at = '') {
    const why = !err || !['NotAllowedError', 'TypeError'].includes(err.name) ? 'The browser reports an error.' : err.name === 'TypeError' ? 'It isn’t text in UTF-8 any more.' : 'The browser doesn’t allow it now.';
    $('conflict-title').textContent = at === 'after' ? `“${name}” can’t be checked` : `“${name}” can’t be read`;
    $('conflict-body').textContent = at === 'after' ? `Your text was written, but the file can’t be read now. ${why} So the editor can’t tell whether something else has written to it as well, and your text doesn’t count as saved yet. Try again, or save a copy.`
      : at ? `It could be read at first, but not again right before writing. ${why} So the editor can’t tell whether something else has changed it meanwhile, and wrote nothing. Your text is still in the editor. Try again, or save a copy.`
      : `${why} So the editor can’t tell what the file holds, and doesn’t write to it: that could replace changes made somewhere else. Try again, or save a copy.`;
    return askAboutFile(['copy', 'retry']);
  }
  // The Markdown file no longer has the diagram. Resolves to 'retry', 'copy' or null.
  function askLost(name) {
    $('conflict-title').textContent = `The diagram isn’t found in “${name}”`;
    $('conflict-body').textContent = `“${blockTitle()}” was taken out of the file, so nothing was written. Save a copy, and open the file again to go on in it.`;
    return askAboutFile(['copy', 'retry']);
  }
  // It has some that could be it. Resolves to the block that the user chooses, to 'copy' or to null.
  function askWhich(name, choices) {
    const { at, marks, ids } = state.block;
    const isAlike = choices.every((one) => markOf(one.source) === marks[at]);
    const isNameGone = !!ids && !!ids[at] && !choices.some((one) => one.id === ids[at]);
    const why = isNameGone ? `, and no diagram in it is named #${ids[at]} any more. So the editor can’t tell for certain which one you are editing`
      : `, and the editor can’t tell for certain which diagram is the one you are editing${choices.length > 1 && isAlike ? ': these are the same to the letter' : ''}`;
    return chooseBlock(choices, `“${name}” has changed${why}. Nothing was written yet. Choose where to save it, or save a copy.`, null, state.block);
  }
  // Shows the question with these answers, besides Cancel.
  const FILE_ANSWERS = ['review', 'copy', 'reload', 'replace', 'retry'];
  function askAboutFile(answers) {
    const review = $('conflict-review'), diff = $('conflict-diff');
    diff.hidden = true;
    review.setAttribute('aria-expanded', 'false');
    for (const id of FILE_ANSWERS) $('conflict-' + id).hidden = !answers.includes(id);
    return new Promise((resolve) => {
      const done = (choice) => {
        for (const id of ['cancel', ...FILE_ANSWERS]) $('conflict-' + id).onclick = null;
        closeModal(conflictModal);
        resolve(choice);
      };
      $('conflict-cancel').onclick = () => done(null);
      for (const id of ['copy', 'reload', 'replace', 'retry']) $('conflict-' + id).onclick = () => done(id);
      openModal(conflictModal, $('conflict-cancel'), () => done(null));
    });
  }
  // What changed from one text to the other, by lines, with a line around each change.
  function changesAt(heading, from, to) {
    const head = document.createElement('h3');
    head.textContent = heading;
    const list = document.createElement('pre');
    const a = from.split('\n'), b = to.split('\n');
    let start = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    let endA = a.length, endB = b.length;
    while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
    const x = a.slice(start, endA), y = b.slice(start, endB);
    // The longest common part of what is left, line by line. A very large change is shown as a whole.
    const steps = [];
    if (x.length * y.length <= 4e6) {
      const longest = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1));
      for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) longest[i][j] = x[i] === y[j] ? longest[i + 1][j + 1] + 1 : Math.max(longest[i + 1][j], longest[i][j + 1]);
      let i = 0, j = 0;
      while (i < x.length || j < y.length) {
        if (i < x.length && j < y.length && x[i] === y[j]) { steps.push([' ', x[i++]]); j++; }
        else if (j < y.length && (i === x.length || longest[i][j + 1] >= longest[i + 1][j])) steps.push(['+', y[j++]]);
        else steps.push(['−', x[i++]]);
      }
    } else steps.push(...x.map((line) => ['−', line]), ...y.map((line) => ['+', line]));
    const all = [...a.slice(Math.max(0, start - 1), start).map((line) => [' ', line]), ...steps, ...a.slice(endA, endA + 1).map((line) => [' ', line])];
    const shown = all.filter((step, k) => step[0] !== ' ' || [k - 1, k + 1].some((n) => all[n] && all[n][0] !== ' '));
    if (!shown.some((step) => step[0] !== ' ')) list.textContent = 'Nothing';
    for (const [mark, line] of shown.slice(0, 400)) {
      const row = document.createElement('span');
      row.className = mark === '+' ? 'add' : mark === '−' ? 'del' : '';
      row.textContent = `${mark} ${line}\n`;
      list.append(row);
    }
    if (shown.length > 400) list.append(Object.assign(document.createElement('span'), { className: 'gap', textContent: `… and ${shown.length - 400} more lines` }));
    return [head, list];
  }
  // Opens the file as it is on disk. The text that was in the editor stays, as another draft: only once
  // the browser has kept it. When it can't, the text stays in the editor, and so does the warning about it.
  // Resolves to 'stale' when the file changed while the text was being kept, and nothing was reloaded.
  // `keep.text` is the text kept already, which isn't kept a second time.
  async function reloadFromDisk(there, handle, keep = { text: null }) {
    const { text } = there;
    const mine = code.value;
    const turn = linkTurn;
    if (mine.trim() && mine !== text && keep.text !== mine) {
      const kept = await keepAsAnother();
      if (kept === 'failed') { toast('Nothing was reloaded: the browser’s storage takes nothing now, so your text couldn’t be kept as another draft. Save a copy first, or try again later.', 'error'); return 'stopped'; }
      keep.text = mine;
      if (code.value !== mine || turn !== linkTurn) { toast('The text has changed meanwhile, so nothing was reloaded', 'info'); return 'stopped'; }
      let now = null;
      try { now = await readDisk(handle); } catch (_) { /* asked about when read again */ }
      if (turn !== linkTurn) return 'stopped';
      if (!now || now.text !== text) return 'stale';
      if (code.value !== mine) { toast('The text has changed meanwhile, so nothing was reloaded', 'info'); return 'stopped'; }
      there = now;
    }
    loadDocument(text, state.fileName, handle, true, there.block ? { block: spotOf(there.blocks, there.block), id: state.fileId } : {});
    toast(mine !== text ? `Reloaded ${state.fileName}. Your text is kept as another draft.` : `Reloaded ${state.fileName}`, 'info');
    return 'done';
  }

  /* ---------- The other diagrams of a Markdown file ---------- */
  // The file has to be found again: the draft is back without its link, or the file was moved. It is opened
  // for that. Picked as the place to save to, the browser would empty it. Resolves to whether it was found.
  // What it has now is for the save to look at, which asks when that isn't what was last saved here.
  async function findAgain() {
    const turn = linkTurn;
    let handle, blocks = null;
    try {
      [handle] = await window.showOpenFilePicker({ types: [state.block ? { description: 'Markdown', accept: { 'text/markdown': ['.md', '.markdown'] } }
        : { description: 'Mermaid diagram', accept: { 'text/plain': ['.mmd', '.mermaid', '.txt'] } }] });
      if (state.block) blocks = blocksIn(await readMarkdown(await handle.getFile()));
    } catch (_) {
      if (handle) toast(`Couldn’t read ${handle.name}`, 'error');
      return false;
    }
    if (turn !== linkTurn) return false;
    // When it isn't certain which one it is, the save asks. But one has to have its text, or its heading.
    const { block } = state;
    const isThere = () => !!findBlock(blocks, block) || couldBe(blocks, block).some((one) => markOf(one.source) === block.marks[block.at] || (block.heading && one.heading === block.heading));
    if (blocks ? !isThere() : isMarkdown(handle.name)) {
      toast(blocks ? `“${blockTitle()}” isn’t found in ${handle.name}, so nothing was written. Choose another file, or save the diagram as a file of its own.`
        : `${handle.name} is a Markdown file, and this diagram isn’t from one. Choose another file, or save the diagram as a new one.`, 'error');
      return false;
    }
    linkFile(handle);
    state.fromFile = state.savedToDisk = true;
    state.fileName = handle.name;
    updateDocMeta();
    persist();
    return true;
  }

  // Opens another diagram of the same file. `pick` gets all that aren't empty, and the one that is open or
  // null, and says which. The file is read again after each question, as it may have changed meanwhile.
  let isGoing = false;
  async function goToDiagram(pick) {
    if (!state.block || isGoing) return;
    isGoing = true;
    try {
      endRename(true);
      await linkReady;
      await saving;   // a save that is under way may leave nothing to ask about
      const doc = docTurn;
      if (!state.block || (state.recovered && !(await reconnectFile()))) return;
      if (doc !== docTurn || (isToFind() && !(await findAgain()))) return;
      const look = async () => {
        const handle = state.fileHandle;
        try { return await readDisk(handle); } catch (err) {
          if (doc !== docTurn) return null;
          if (err && err.name === 'NotFoundError') await reconnectFile();   // says so
          else toast(`Couldn’t read ${state.fileName}`, 'error');
          return null;
        }
      };
      let there = await look();
      if (!there || doc !== docTurn) return;
      const target = await pick(there.blocks.filter((one) => one.source), there.block);
      if (!target || target === there.block || doc !== docTurn) return;
      const spot = spotOf(there.blocks, target);
      const title = target.heading || `Diagram ${target.at + 1}`;
      if (isDirty() || state.replacedElsewhere) {
        const answer = await confirmDialog({
          title: `Save “${blockTitle()}” first?`,
          body: `It has edits that are not in “${state.fileName}”. Opening “${title}” will replace them here.`,
          ok: 'Save and go on',
          alt: 'Don’t save',
          isSafe: true
        });
        if (!answer || doc !== docTurn) return;
        if (answer === true) {
          await saveInTurn();
          if (doc !== docTurn || !state.block || isDirty() || state.replacedElsewhere) return;   // the save has said why, or it went to a file of its own
        }
      }
      const agreed = code.value;
      there = await look();
      if (!there || doc !== docTurn) return;
      const block = findBlock(there.blocks, spot);
      if (!block) { toast(`${state.fileName} has changed meanwhile. Choose the diagram again.`, 'info'); return; }
      await seeOpenIds();   // for `loadDocument`
      if (doc !== docTurn) return;
      if (code.value !== agreed) { toast('The text has changed meanwhile, so no other diagram was opened', 'info'); return; }
      loadDocument(block.source, state.fileName, state.fileHandle, true, { block: spotOf(there.blocks, block), id: state.fileId });
      $('block-says').textContent = `${docLabel()} is open`;
    } finally { isGoing = false; }
  }
  const chooseDiagram = () => goToDiagram((blocks, current) => chooseBlock(blocks, `“${state.fileName}” has ${blocks.length} diagram${blocks.length === 1 ? '' : 's'}. Save puts each one back in its place.`, current));
  const stepDiagram = (step) => goToDiagram((blocks, current) => {
    const at = current ? current.at : state.block.at;
    const next = step > 0 ? blocks.find((one) => one.at > at) : blocks.filter((one) => one.at < at).pop();
    if (!next) toast(`This is the ${step > 0 ? 'last' : 'first'} diagram in ${state.fileName}`, 'info');
    return next;
  });
  $('block-btn').addEventListener('click', chooseDiagram);

  async function newFile() {
    if (!(await confirmDiscard('Starting a new diagram'))) return;
    loadDocument('', 'diagram.mmd', null, false, { isNew: true });
    if (state.layout === 'preview') setLayout('split');   // there is nothing to see, only something to write
    code.focus({ preventScroll: true });
  }

  async function revertFile() {
    if (!isDirty()) { toast('Nothing to revert', 'info'); return; }
    const ok = await confirmDialog({
      title: 'Revert to the saved version?',
      body: `This restores ${docLabel()} to how it was last saved. ${fmtKeys('Mod+Z')} brings your edits back.`,
      ok: 'Revert'
    });
    if (!ok) return;
    edit(0, code.value.length, state.savedText, 0);
    toast('Reverted to the saved version', 'info');
  }

  function startRename() {
    closePopover();
    docBtn.hidden = true;
    docInput.hidden = false;
    const name = ownName();   // renamed, a diagram in a Markdown file becomes a file of its own
    docInput.value = name;
    docInput.focus();
    const dot = name.lastIndexOf('.');
    docInput.setSelectionRange(0, dot > 0 ? dot : name.length);
  }

  function endRename(commit) {
    if (docInput.hidden) return;
    docInput.hidden = true;
    docBtn.hidden = false;
    if (!commit) return;
    let next = cleanName(docInput.value);
    if (!next || next === ownName()) return;
    if (!/\.[a-z0-9]+$/i.test(next)) next += '.mmd';
    if (state.block) {
      next = sourceName(next);
      toast(`${next} is a diagram of its own now. The one in ${state.fileName} stays as it was.`, 'info');
      state.block = null;
    }
    state.fileName = next;
    // The renamed document is not the file on disk any more; the next save asks where to put it.
    linkFile(null);
    state.fromFile = false;
    state.savedToDisk = false;
    updateDocMeta();
    persist();
  }

  docInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); endRename(true); code.focus({ preventScroll: true }); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endRename(false); docBtn.focus(); }
  });
  docInput.addEventListener('blur', () => endRename(true));

  // Dropping a file anywhere on the window opens it.
  const dropEl = $('drop');
  let dragDepth = 0;
  const carriesFiles = (e) => !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  window.addEventListener('dragenter', (e) => {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    dropEl.hidden = false;
  });
  window.addEventListener('dragover', (e) => {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('dragleave', (e) => {
    if (!carriesFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) dropEl.hidden = true;
  });
  window.addEventListener('drop', async (e) => {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    dropEl.hidden = true;
    const file = e.dataTransfer.files[0];
    if (onlyStartOpen()) closeStart();   // the start screen invites a drop
    if (!file || modals.length) return;
    if (/\.json$/i.test(file.name) && await bringsBack(file)) return;
    if (isRulesetFile(file.name) && !(await isInterchangeFile(file))) { await takeRuleset(file); return; }
    // The handle (when the browser offers one) lets Save write straight back to the dropped file.
    const item = e.dataTransfer.items && e.dataTransfer.items[0];
    const pendingHandle = item && typeof item.getAsFileSystemHandle === 'function'
      ? item.getAsFileSystemHandle().catch(() => null)
      : Promise.resolve(null);
    if (!(await confirmDiscard(`Opening ${file.name}`))) return;
    const agreed = code.value;
    const handle = await pendingHandle;
    await readFileInto(file, handle && handle.kind === 'file' ? handle : null, agreed);
  });

  /* ============================================================
     EXPORT
     ============================================================ */
  const EXPORT_BG = { dark: '#0a0d11', light: '#ffffff' };
  const PNG_PADDING = 24;
  const CANVAS_MAX_SIDE = 16384;
  const CANVAS_MAX_AREA = 268435456;

  function serializeSvg(svg, w, h, background) {
    const clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', SVG_NS);
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    clone.setAttribute('width', w);
    clone.setAttribute('height', h);
    clone.style.removeProperty('max-width');
    clone.style.removeProperty('width');
    clone.style.removeProperty('height');
    if (!clone.getAttribute('style')) clone.removeAttribute('style');
    if (background) {
      const vb = svg.viewBox && svg.viewBox.baseVal;
      const hasBox = vb && vb.width > 0 && vb.height > 0;
      const rect = document.createElementNS(SVG_NS, 'rect');
      rect.setAttribute('x', hasBox ? vb.x : 0);
      rect.setAttribute('y', hasBox ? vb.y : 0);
      rect.setAttribute('width', hasBox ? vb.width : w);
      rect.setAttribute('height', hasBox ? vb.height : h);
      rect.setAttribute('fill', background);
      clone.insertBefore(rect, clone.firstChild);
    }
    return new XMLSerializer().serializeToString(clone);
  }

  // The background goes with the diagram on the canvas, even when the source has moved on.
  function exportBackground() {
    if (state.exportBg !== 'solid') return null;
    const theme = shown ? sourceTheme(shown.src) || shown.config.theme : effectiveTheme();
    return EXPORT_BG[THEME_BY_ID.get(theme).dark ? 'dark' : 'light'];
  }

  // What the source has and a drawing of it lacks, as far as it is known, as a list to read.
  function missingParts({ swallowed: lines = [], leftOut = [] }, hasLines) {
    const short = (text) => (text.length > 110 ? text.slice(0, 110) + '…' : text);
    const parts = [...lines.map((s) => (hasLines ? `Line ${s.line}: ` : '') + short(s.text)), ...leftOut];
    return parts.slice(0, 4).map((part) => `• ${part}`).join('\n') + (parts.length > 4 ? `\n• and ${parts.length - 4} more` : '');
  }
  // Two exports can be started before the first one asks. Their questions wait for each other.
  let lastQuestion = Promise.resolve();
  const askExport = (question) => (lastQuestion = lastQuestion.then(() => confirmDialog(question)));
  const askIncomplete = (verb, what, name, missing) => askExport({
    title: `${verb} an incomplete diagram?`,
    body: `Mermaid left out a part of “${name}”, so the ${what} won’t have it:\n\n${missing}\n\nThe editor says why, and what to write instead.`,
    ok: `${verb} anyway`
  });

  // Every image export goes through here. It waits for a render that is still due, and asks before
  // exporting a diagram that doesn't match the source and settings as they are now, or lacks a part of them.
  async function readyToExport(verb) {
    for (let i = 0; i < 5 && hasMermaid && !isCurrentInput(shown) && !isCurrentInput(failed); i++) {
      if (!code.value.trim() && !diagram.w) break;
      await renderDiagram();
    }
    // With nothing on the canvas, the export itself says so.
    if (!diagram.w) return true;
    if (isCurrentInput(shown)) {
      const missing = missingParts(shown, true);
      return !missing || askIncomplete(verb, 'image', ownName(), missing);
    }
    const missing = shown ? missingParts(shown, false) : '';
    return askExport({
      title: `${verb} the previous version?`,
      body: `The current source of ${docLabel()} ${errorLine ? `has an error on line ${errorLine}` : 'can’t be drawn'}, so the canvas still shows the last version that worked. Your latest changes won’t be in the image.`
        + (missing ? `\n\nThat version isn’t complete either. Mermaid left this out:\n\n${missing}` : ''),
      ok: `${verb} anyway`
    });
  }

  // Output size for the chosen scale, reduced if it would exceed what a canvas can hold.
  function pngPlan(w, h) {
    const pad = state.exportBg === 'solid' ? PNG_PADDING : 0;
    const bw = w + pad * 2;
    const bh = h + pad * 2;
    const scale = Math.min(state.pngScale, CANVAS_MAX_SIDE / bw, CANVAS_MAX_SIDE / bh, Math.sqrt(CANVAS_MAX_AREA / (bw * bh)));
    return { pad, scale, width: Math.max(1, Math.floor(bw * scale)), height: Math.max(1, Math.floor(bh * scale)), reduced: scale < state.pngScale };
  }

  function updateExportMeta() {
    const meta = $('ex-png-meta');
    if (!diagram.w) { meta.textContent = ''; return; }
    const plan = pngPlan(diagram.w, diagram.h);
    meta.textContent = `${plan.width} × ${plan.height}`;
  }

  function rasterize(markup, w, h, plan, background) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const cv = document.createElement('canvas');
          cv.width = plan.width;
          cv.height = plan.height;
          const ctx = cv.getContext('2d');
          if (background) {
            ctx.fillStyle = background;
            ctx.fillRect(0, 0, cv.width, cv.height);
          }
          ctx.drawImage(img, plan.pad * plan.scale, plan.pad * plan.scale, w * plan.scale, h * plan.scale);
          cv.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The image is too large to encode'))), 'image/png');
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('The browser could not rasterise this diagram'));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup);
    });
  }

  async function makePng() {
    const svg = outEl.querySelector('svg');
    if (!svg || !diagram.w) throw new Error('Nothing to export yet');
    const background = exportBackground();
    try {
      return await rasterize(serializeSvg(svg, diagram.w, diagram.h, null), diagram.w, diagram.h, pngPlan(diagram.w, diagram.h), background);
    } catch (_) {
      // Some browsers refuse to draw SVG that embeds HTML labels. Re-render with plain SVG text.
      const { src, config } = shown;
      const markup = await enqueue(async () => {
        const id = 'ms-png-' + Date.now();
        applyConfig({ ...config, htmlLabels: false });
        try { return (await mermaid.render(id, src)).svg; }
        finally { cleanupRenderNodes(id); }
      });
      const holder = document.createElement('div');
      holder.innerHTML = holdBack(markup).svg;
      const plain = holder.querySelector('svg');
      const vb = plain.viewBox && plain.viewBox.baseVal;
      const w = vb && vb.width > 0 ? Math.ceil(vb.width) : diagram.w;
      const h = vb && vb.height > 0 ? Math.ceil(vb.height) : diagram.h;
      return rasterize(serializeSvg(plain, w, h, null), w, h, pngPlan(w, h), background);
    }
  }

  async function exportSvg() {
    if (!(await readyToExport('Export'))) return;
    const svg = outEl.querySelector('svg');
    if (!svg || !diagram.w) { toast('Nothing to export yet', 'error'); return; }
    const name = baseName(ownName()) + '.svg';
    download(new Blob([serializeSvg(svg, diagram.w, diagram.h, exportBackground())], { type: 'image/svg+xml;charset=utf-8' }), name);
    toast(`Exported ${name}`);
  }

  async function exportPng() {
    if (!(await readyToExport('Export'))) return;
    try {
      const plan = pngPlan(diagram.w || 1, diagram.h || 1);
      const blob = await makePng();
      const scale = Number(plan.scale.toFixed(2));
      const name = `${baseName(ownName())}${scale === 1 ? '' : '@' + scale + 'x'}.png`;
      download(blob, name);
      toast(plan.reduced ? `Exported ${name} — reduced to ${scale}× to fit the browser’s image limit` : `Exported ${name}`);
    } catch (err) {
      toast((err && err.message) || 'PNG export failed', 'error');
    }
  }

  async function copyPng() {
    if (!(await readyToExport('Copy'))) return;
    if (!diagram.w) { toast('Nothing to copy yet', 'error'); return; }
    if (!navigator.clipboard || !window.ClipboardItem) { toast('This browser can’t copy images to the clipboard', 'error'); return; }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': makePng() })]);
      toast('Image copied');
    } catch (err) {
      toast(err && err.name === 'NotAllowedError' ? 'Clipboard access was blocked' : (err && err.message) || 'Couldn’t copy the image', 'error');
    }
  }

  const copySource = () => { if (code.value.trim()) copyText(code.value, 'Source copied'); else toast('Nothing to copy yet: the diagram is empty', 'info'); };
  async function copyText(text, okMessage) {
    try {
      await navigator.clipboard.writeText(text);
      toast(okMessage);
    } catch (_) {
      toast('Clipboard access was blocked', 'error');
    }
  }

  async function copySvg() {
    if (!(await readyToExport('Copy'))) return;
    const svg = outEl.querySelector('svg');
    if (!svg || !diagram.w) { toast('Nothing to copy yet', 'error'); return; }
    copyText(serializeSvg(svg, diagram.w, diagram.h, exportBackground()), 'SVG markup copied');
  }

  /* ---------- As text ---------- */
  // Mermaid 13 also draws diagrams as text: box-drawing characters, or plain ASCII, for code
  // comments, terminals and chat. Layouts, looks and styling that text can't show are left out.
  // The head of a flowchart says which way it runs, or nothing, and then it runs down.
  const FLOW_HEAD = /^([ \t]*(?:flowchart|graph)(?:-elk)?)(?:[ \t]+(LR|RL|TB|TD|BT))?(?=[ \t]*(?:;|%%|\n|$))/m;
  const headingOf = (src) => { const m = FLOW_HEAD.exec(src); return !m ? '' : /^(?:LR|RL)$/.test(m[2] || '') ? 'across' : 'down'; };
  // Without the margin on its left and the empty lines around it: { lines, margin }.
  function trimText(text) {
    const lines = text.split('\n').map((line) => line.trimEnd());
    while (lines.length && !lines[0]) lines.shift();
    while (lines.length && !lines[lines.length - 1]) lines.pop();
    const margin = lines.length ? Math.min(...lines.filter(Boolean).map((line) => line.length - line.trimStart().length)) : 0;
    return { lines: lines.map((line) => line.slice(margin)), margin };
  }
  // What the text shows differently from the picture, as Mermaid tells it, and what stands in the way of its lines.
  const TWO_WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|\p{Extended_Pictographic}/u;
  function textNotes(warnings, text, charset) {
    const leftOut = leftOutOf(warnings), others = charset === 'ascii' ? [...new Set(text.match(/[^\x00-\x7f]/gu) || [])] : [], wide = TWO_WIDE.exec(text);
    return [
      ...new Set((warnings || []).filter((w) => w && /^ASCII_/.test(w.code || '')).map((w) => String(w.message || '').trim()).filter((message) => message && !leftOut.includes(message))),
      others.length && `Your labels have characters that aren’t ASCII. They stay as they are: ${others.slice(0, 12).join(' ')}${others.length > 12 ? ' …' : ''}`,
      wide && `Some characters are two columns wide, such as ${wide[0]}. In a font that draws them narrower, the lines after them don’t meet.`
    ].filter(Boolean);
  }
  // Draws a source as text: { lines, columns, flow, notes, missing }. With a `flow`, a flowchart runs that way, and the
  // source stays as it is. `missing` has what Mermaid left out, as for the images.
  async function drawAsText(src, flow = '') {
    if (!hasMermaid) throw new Error('Mermaid is not loaded yet');
    if (!src.trim()) throw new Error('Nothing to export yet');
    const { charset } = state, own = headingOf(src);
    const turned = flow && own && flow !== own ? src.replace(FLOW_HEAD, `$1 ${flow === 'across' ? 'LR' : 'TD'}`) : src;
    const { text, columns, warnings, diagramType } = await enqueue(async () => {
      const id = 'ms-txt-' + Date.now();
      applyConfig({ ascii: { charset } });
      try {
        return await mermaid.render(id, turned, { format: 'ascii' });
      } catch (err) {
        if (err && err.name === 'UnsupportedFormatError') throw new Error('This kind of diagram can’t be drawn as text');
        throw new Error(describeError(err, src).summary);
      } finally {
        cleanupRenderNodes(id);
      }
    });
    const parsed = DIRECTION_WORDS.test(src) ? (await enqueue(() => mermaid.prepare(src))).parse : null;
    const missing = missingParts({ swallowed: await findSwallowed(src, parsed), leftOut: leftOutOf(warnings) }, true);
    const { lines, margin } = trimText(text);
    if (!lines.length) throw new Error('There is nothing in it to draw as text yet');
    return { lines, columns: columns - margin, flow: isFlowchart(diagramType || '') && own ? flow || own : '', notes: textNotes(warnings, lines.join('\n'), charset), missing };
  }
  // For the commands without the dialog. It is the source as it was at the click, whatever is typed meanwhile. Asks when
  // a part of it is missing, and then fails with CANCELLED if the user doesn't want it like that.
  async function renderText(verb) {
    const name = ownName();
    const { lines, missing } = await drawAsText(code.value);
    if (missing && !(await askIncomplete(verb, 'text', name, missing))) throw CANCELLED;
    return lines.join('\n');
  }

  async function copyAsText() {
    if (!navigator.clipboard || !window.ClipboardItem) {
      try { copyText(await renderText('Copy'), 'Diagram copied as text'); } catch (err) { if (err !== CANCELLED) toast(err.message, 'error'); }
      return;
    }
    // Handing the clipboard a promise keeps the click's permission while the text is drawn.
    const text = renderText('Copy');
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then((t) => new Blob([t], { type: 'text/plain' })) })]);
      toast('Diagram copied as text');
    } catch (err) {
      const reason = await text.then(() => null, (e) => e);
      if (reason === CANCELLED) return;
      toast(reason ? reason.message : err && err.name === 'NotAllowedError' ? 'Clipboard access was blocked' : 'Couldn’t copy the text', 'error');
    }
  }

  async function exportText() {
    try {
      const text = await renderText('Export');
      saveText(text, ownName());
    } catch (err) {
      if (err !== CANCELLED) toast(err.message, 'error');
    }
  }
  function saveText(text, of) {
    const name = baseName(of) + '.txt';
    download(new Blob([`${text}\n`], { type: 'text/plain;charset=utf-8' }), name);
    toast(`Exported ${name}`);
  }

  // The dialog shows the text before it is used: how wide it is, what it can't show, and what is missing from it.
  const textEl = $('modal-text');
  const texted = { src: '', name: '', flow: '', lines: [] };   // what it shows, of the diagram as it was when it was opened
  let textTurn = 0;   // a drawing that a later one overtook isn't shown
  // Draws it as it is chosen now. Says whether there is something to show.
  async function fillText(flow = texted.flow) {
    const turn = ++textTurn;
    let made;
    try { made = await drawAsText(texted.src, flow); } catch (err) {
      if (turn === textTurn) { syncSegs(); toast(err.message, 'error'); }
      return false;
    }
    if (turn !== textTurn) return false;
    Object.assign(texted, { flow: made.flow, lines: made.lines });
    $('text-out').textContent = made.lines.join('\n');
    $('text-out').scrollTop = $('text-out').scrollLeft = 0;
    $('text-size').textContent = `${made.columns} column${made.columns === 1 ? '' : 's'} × ${made.lines.length} line${made.lines.length === 1 ? '' : 's'}`;
    $('text-flow').hidden = !made.flow;
    const missing = made.missing ? made.missing.split('\n').map((part) => `Missing, as Mermaid left it out: ${part.replace(/^• /, '')}`) : [];
    $('text-notes').innerHTML = [...missing.map((note) => `<li class="is-missing">${esc(note)}</li>`), ...made.notes.map((note) => `<li>${esc(note)}</li>`)].join('');
    $('text-notes').hidden = !missing.length && !made.notes.length;
    syncSegs();
    return true;
  }
  async function openText() {
    if (modals.length) return;
    Object.assign(texted, { src: code.value, name: ownName(), flow: '', lines: [] });
    if (await fillText('') && !modals.length) openModal(textEl, $('text-copy'), closeText);
  }
  function closeText() { textTurn++; closeModal(textEl); }
  $('text-close').addEventListener('click', closeText);
  $('text-copy').addEventListener('click', () => copyText(texted.lines.join('\n'), 'Diagram copied as text'));
  $('text-save').addEventListener('click', () => saveText(texted.lines.join('\n'), texted.name));

  /* ============================================================
     APPEARANCE & PREFERENCES
     ============================================================ */
  const themeGrid = $('theme-grid');

  function paintSwatch(el, theme) {
    const sw = theme.swatch || {};
    el.style.setProperty('--sw-bg', theme.dark ? '#0a0d11' : '#ffffff');
    el.style.setProperty('--sw-fill', sw.fill || (theme.dark ? '#1f2630' : '#eceff4'));
    el.style.setProperty('--sw-stroke', sw.stroke || (theme.dark ? '#8a94a2' : '#8f96a3'));
    el.style.setProperty('--sw-edge', sw.edge || sw.stroke || (theme.dark ? '#8a94a2' : '#8f96a3'));
  }

  function paintThemeSwatches() {
    for (const btn of themeGrid.children) paintSwatch(btn.firstElementChild, THEME_BY_ID.get(btn.dataset.theme));
    paintSwatch($('style-swatch'), THEME_BY_ID.get(state.theme));
  }

  // Sample each theme's real node and edge colours from a tiny render, once. Samples are
  // queued one at a time so a diagram render requested meanwhile never waits behind them all.
  let swatchesRequested = false;
  async function sampleSwatches() {
    if (swatchesRequested || !hasMermaid) return;
    swatchesRequested = true;
    const usable = (c) => (typeof c === 'string' && /^(?:rgb|#|hsl|color)/.test(c) && !/^rgba\(0, 0, 0, 0\)$/.test(c) ? c : null);
    const current = THEME_BY_ID.get(state.theme);
    for (const theme of [current, ...THEMES.filter((t) => t !== current)]) {
      try {
        await enqueue(async () => {
          const id = 'ms-sw-' + theme.id;
          const src = 'flowchart LR\n  A[A] --> B[B]';
          applyConfig({ theme: theme.id, look: 'classic', layout: DEFAULT_LAYOUT, htmlLabels: false });
          let markup;
          try { markup = (await mermaid.render(id, src)).svg; }
          finally { cleanupRenderNodes(id); }
          const host = document.createElement('div');
          host.style.cssText = 'position:fixed;left:-9999px;top:0;visibility:hidden;pointer-events:none';
          host.innerHTML = markup;
          document.body.appendChild(host);
          const shape = host.querySelector('.node rect, .node polygon, .node path');
          const edge = host.querySelector('.flowchart-link, .edgePaths path');
          const shapeStyle = shape ? getComputedStyle(shape) : null;
          const edgeStyle = edge ? getComputedStyle(edge) : null;
          theme.swatch = {
            fill: shapeStyle && usable(shapeStyle.fill),
            stroke: shapeStyle && usable(shapeStyle.stroke),
            edge: edgeStyle && usable(edgeStyle.stroke)
          };
          host.remove();
        });
        paintThemeSwatches();
      } catch (_) { /* keep the neutral fallback swatch */ }
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
  }

  function syncControls() {
    syncSegs();
    const theme = THEME_BY_ID.get(state.theme);
    $('style-name').textContent = theme.label;
    paintSwatch($('style-swatch'), theme);
    for (const btn of themeGrid.children) {
      btn.hidden = !!THEME_BY_ID.get(btn.dataset.theme).dark !== (state.uiTheme === 'dark');
      btn.setAttribute('aria-checked', String(btn.dataset.theme === state.theme));
    }
    $('theme-label').textContent = state.uiTheme === 'dark' ? 'Dark themes' : 'Light themes';
    $('sw-html').setAttribute('aria-checked', String(state.htmlLabels));
    $('sw-names').setAttribute('aria-checked', String(state.nameCheck));
    $('font-label').textContent = String(state.fontSize);
    $('sw-wrap').setAttribute('aria-checked', String(state.wrap));
    $('theme-icon').setAttribute('href', state.uiTheme === 'dark' ? '#i-sun' : '#i-moon');
  }

  function restyleDiagram() {
    syncControls();
    persist();
    renderDiagram();
  }
  // Only themes for the current mode are offered; each mode remembers its own choice.
  function setTheme(id) {
    if (!!THEME_BY_ID.get(id).dark !== (state.uiTheme === 'dark')) return;
    state.themes[state.uiTheme] = id;
    state.theme = id;
    restyleDiagram();
  }
  function setLook(v) { state.look = v; restyleDiagram(); }
  function setEngine(v) { state.engine = v; restyleDiagram(); }
  function toggleHtmlLabels() { state.htmlLabels = !state.htmlLabels; restyleDiagram(); }
  function toggleNameCheck() { state.nameCheck = !state.nameCheck; restyleDiagram(); }
  function setCharset(v) { state.charset = v; syncControls(); persist(); if (isModalOpen(textEl)) fillText(); }
  function setGrid(v) { state.grid = v; applyCanvasLook(); syncControls(); persist(); }
  function setPngScale(v) { state.pngScale = v; updateExportMeta(); syncControls(); persist(); }
  function setExportBg(v) { state.exportBg = v; updateExportMeta(); syncControls(); persist(); }

  function toggleUiTheme() {
    state.uiTheme = state.uiTheme === 'dark' ? 'light' : 'dark';
    showMode();
    state.theme = state.themes[state.uiTheme];
    syncControls();
    applyCanvasLook();
    persist();
    renderDiagram();
  }

  function setFontSize(size) {
    state.fontSize = clamp(Math.round(size * 2) / 2, 10, 24);
    applyTypography();
    syncControls();
    persist();
  }

  function toggleWrap() {
    state.wrap = !state.wrap;
    applyTypography();
    syncControls();
    persist();
  }

  /* ============================================================
     TEMPLATES & PATTERNS
     ============================================================ */
  // The window has two pages: the library, with its catalogues at the side and their cards under pills,
  // and the details of one card.
  const tplModal = $('modal-templates');
  const tplGrid = $('tpl-grid');
  const tplSearch = $('tpl-search');
  const tplForm = $('tpl-params');
  const thumbCache = new Map();   // mode and item -> svg markup (null when it failed)
  let thumbGen = 0;
  let detail = null;              // the card whose details are shown: { item, raw, reuse, frame, built, isBusy }
  const typed = new Map();        // what was typed for the parameters of a pattern, until the page is closed

  // The kinds of diagram that patterns write, and Mermaid's types that each can go into.
  const KINDS = {
    flow: { label: 'Flowchart', name: 'a flowchart', types: FLOWS },
    class: { label: 'Class', name: 'a class diagram', types: ['classDiagram'] },
    sequence: { label: 'Sequence', name: 'a sequence diagram', types: ['sequence'] },
    state: { label: 'State', name: 'a state diagram', types: ['stateDiagram'] },
    c4: { label: 'C4', name: 'a C4 diagram', types: ['c4'] }
  };

  // A template under the name of its type: what this is for, and the template itself as its `example`. `words` are
  // what else it can be found by.
  const typeItem = (t) => {
    const type = DiagramTypes.TYPES[t.id];
    if (!type) return { ...t, key: t.id };
    const keyword = DiagramTypes.keywordOf(type);
    return { key: t.id, id: t.id, code: t.code, title: type.title, desc: type.purpose, tag: type.tag || '', type, keyword, example: t, words: [keyword, t.tag, t.title, t.desc].join(' ') };
  };

  // Items: { key, id, title, desc, tag, code }, with `pattern` when it has parameters, or `type` and `example`.
  const LIBRARY = [
    { id: 'templates', label: 'Diagram types', scope: 'All that Mermaid draws', noun: 'diagram types', source: '',
      about: 'Every type of diagram that Mermaid draws: what it is for, how it is written, and an example to start from.',
      groups: GROUPED_TEMPLATES.map((g) => ({ label: g.label, items: g.templates.map(typeItem) })) },
    { ...QuestionLibrary.QUESTIONS, noun: 'questions',
      groups: QuestionLibrary.QUESTIONS.groups.map((g) => ({
        label: g.label,
        items: g.questions.map((q) => ({
          key: 'question/' + q.id, id: q.id, title: q.title, desc: q.desc, tag: '', question: q, words: q.words,
          kinds: q.views.map((view) => DiagramTypes.TYPES[view.type].title.replace(/ diagram$/, '')).join(' · '),
          get code() { return QuestionLibrary.buildView(q, q.views[0]).text; }
        }))
      })) },
    ...PatternLibrary.COLLECTIONS.map((c) => ({
      ...c, noun: 'patterns',
      groups: c.groups.map((g) => ({
        label: g.label,
        items: g.patterns.map((p) => ({
          key: 'pattern/' + p.id, id: p.id, title: p.title, desc: p.desc, pattern: p,
          get tag() { return KINDS[PatternLibrary.build(p).kind].label; },
          get code() { return PatternLibrary.build(p).text; }
        }))
      }))
    })),
    { ...PatternLibrary.ANTI_PATTERNS, noun: 'anti-patterns',
      groups: PatternLibrary.ANTI_PATTERNS.groups.map((g) => ({
        label: g.label,
        items: g.patterns.map((p) => ({
          key: 'anti/' + p.id, id: p.id, title: p.title, desc: p.desc, pattern: p, isAnti: true,
          get tag() { return KINDS[PatternLibrary.build(p).kind].label; },
          get code() { return PatternLibrary.build(p).text; }
        }))
      }))
    }
  ];
  const homeOf = (item) => LIBRARY.find((tab) => tab.groups.some((g) => g.items.includes(item)));
  const ITEMS = new Map(LIBRARY.flatMap((tab) => tab.groups.flatMap((g) => g.items.map((item) => [item.key, item]))));
  const QUESTION_ITEMS = [...ITEMS.values()].filter((item) => item.question);
  let tplTab = LIBRARY[0];
  let tplFamily = 'all';

  /* ---------- Previews ---------- */
  // Previews are there to compare diagrams, so they don't follow the theme, look and layout chosen for
  // the diagram that is open: they always have the design that is the clearest when it is small.
  // For a question, a Gantt chart has few bars and needn't be as wide as the window, and a timeline has no empty margin.
  const previewConfig = (item) => ({ theme: state.uiTheme === 'dark' ? 'dark' : 'default', look: 'classic', layout: DEFAULT_LAYOUT, htmlLabels: false, ...(item.question ? { gantt: { useWidth: 640 }, timeline: { leftMargin: 20 } } : {}) });
  const drawPreview = (id, text, item, isWanted) => enqueue(async () => {
    if (!isWanted()) throw CANCELLED;
    applyConfig(previewConfig(item));
    try { return (await mermaid.render(id, text)).svg; } finally { cleanupRenderNodes(id); }
  });

  function showPreview(box, markup) {
    box.classList.remove('is-loading');
    if (!markup) { box.innerHTML = icon('image'); return; }
    box.innerHTML = markup;
    const svg = box.querySelector('svg');
    // Only the size goes: Mermaid 13 keeps the theme's colours in the same style attribute.
    for (const prop of ['max-width', 'width', 'height']) svg.style.removeProperty(prop);
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.setAttribute('aria-hidden', 'true');
    // As large as it fits, but a small diagram isn't blown up.
    const size = svg.viewBox.baseVal;
    if (size && size.width) { svg.style.maxWidth = `min(100%, ${size.width * 1.4}px)`; svg.style.maxHeight = `min(100%, ${size.height * 1.4}px)`; }
    // With a question, there is a table below, and the drawing gets the height at which it can be read.
    if (box === $('tpl-stage') && size) { box.style.setProperty('--w', size.width || 1); box.style.setProperty('--h', size.height || 1); }
  }
  const thumbKey = (key) => state.uiTheme + ':' + key;
  function paintThumb(key) {
    const box = thumbCache.has(thumbKey(key)) && tplGrid.querySelector(`[data-tpl="${key}"] .tpl-thumb`);
    if (box) showPreview(box, thumbCache.get(thumbKey(key)));
  }

  // Draws the previews of the cards one at a time, those in view first. A newer call takes over, and
  // closing the window ends it.
  async function loadThumbs() {
    if (!hasMermaid) return;
    const gen = ++thumbGen;
    const isWanted = () => gen === thumbGen;
    for (;;) {
      const left = [...tplGrid.querySelectorAll('.tpl')].filter((c) => !thumbCache.has(thumbKey(c.dataset.tpl)));
      if (!left.length) return;
      const box = tplGrid.getBoundingClientRect();
      const isInView = (c) => { const r = c.getBoundingClientRect(); return r.bottom > box.top && r.top < box.bottom; };
      const item = ITEMS.get((left.find(isInView) || left[0]).dataset.tpl);
      const key = thumbKey(item.key);
      let markup = null;
      try { markup = await drawPreview(`ms-thumb-${gen}-${item.id}`, item.code, item, isWanted); } catch (err) { if (err === CANCELLED) return; }
      thumbCache.set(key, markup);
      if (!isWanted()) return;
      paintThumb(item.key);
    }
  }

  /* ---------- The library ---------- */
  // The families of a catalogue with the items that match the filter. The name of a family or a
  // catalogue matches all of it, from the start of a word: "charts" finds Charts and not Flowcharts.
  function literalGroups(tab, family) {
    const q = tplSearch.value.trim().toLowerCase();
    return tab.groups
      .filter((g) => family === 'all' || g.label === family)
      .map((g) => {
        const isFamily = ` ${g.label} ${tab.label} ${tab.short || ''}`.toLowerCase().includes(` ${q}`);
        return { label: g.label, items: g.items.filter((t) => !q || isFamily || `${t.title} ${t.tag} ${t.desc} ${t.words || ''} ${t.kinds || ''}`.toLowerCase().includes(q)) };
      })
      .filter((g) => g.items.length);
  }

  // What nothing has as it was typed is taken for a task, such as "who is responsible for each step": the words
  // that say something are looked for one by one, also in what each is for.
  const COMMON_WORDS = new Set(('about after all also and another any are because been before being but can could did does done draw drawing diagram diagrams each for from get give had has have here how into its just know let like make many may more most much must need needs not now our out over please see should show shows shown some such than that the their them then there these they this those through too use used using very want wants was were what when where whether which while who whom whose why will with without would you your').split(' '));
  const wordsIn = (text) => [...new Set((text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').match(/[\p{L}\p{N}]+/gu) || []).filter((w) => w.length > 2 && !COMMON_WORDS.has(w)))];
  // The same word in another form: fail and fails, responsible and responsibility, pay and payment.
  function isSameWord(a, b) {
    const least = Math.min(a.length, b.length);
    let same = 0;
    while (same < least && a[same] === b[same]) same++;
    return same === least ? least > 2 && (least > 3 || Math.max(a.length, b.length) < 9) : same >= Math.max(4, Math.ceil(least * .8));
  }
  const taskWords = new Map();
  function aboutTask(item) {
    if (!taskWords.has(item)) {
      const { type, pattern, question } = item;
      taskWords.set(item, wordsIn([item.title, item.desc, item.words, ...(type ? [...type.use, type.also] : []), ...(pattern ? [pattern.when, pattern.gains] : []), ...(question ? question.rows.filter(([, has]) => Object.values(has).some((one) => one !== 'no')).map(([what]) => what) : [])].filter(Boolean).join(' ')));
    }
    return taskWords.get(item);
  }
  const hasWord = (item, word) => aboutTask(item).some((has) => isSameWord(word, has));
  // What a word says: much when few have it, little when many do, and nothing when none does, as with the
  // things that someone's own task is about.
  const weights = new Map();
  function weightOf(word) {
    if (!weights.has(word)) {
      const all = [...ITEMS.values()], n = all.filter((item) => hasWord(item, word)).length;
      weights.set(word, n ? Math.log(1 + all.length / n) : 0);
    }
    return weights.get(word);
  }
  const FITS = .6;   // of what the words say, from which on something is shown. When nothing gets there, the closest is.
  const NEARLY = .35;
  const fitOf = (item, asked) => asked.reduce((sum, w) => sum + (hasWord(item, w) ? weightOf(w) : 0), 0) / asked.reduce((sum, w) => sum + weightOf(w), 0);
  // The words of a task, or none when the filter is to be taken as it is.
  function taskAsked() {
    const asked = wordsIn(tplSearch.value);
    return asked.length > 1 || (asked.length && !LIBRARY.some((tab) => literalGroups(tab, 'all').length)) ? asked.filter(weightOf) : [];
  }
  let least = { of: '', fit: FITS };
  function leastFit(asked) {
    const of = asked.join(' ');
    if (least.of !== of) { const best = Math.max(...[...ITEMS.values()].map((item) => fitOf(item, asked))); least = { of, fit: best >= FITS ? FITS : Math.max(NEARLY, best * .9) }; }
    return least.fit;
  }
  const fittingQuestion = (asked) => (asked.length ? QUESTION_ITEMS : []).map((item) => [item, fitOf(item, asked)]).filter(([, fit]) => fit >= FITS).sort((a, b) => b[1] - a[1]).map(([item]) => item)[0];
  function matchingGroups(tab = tplTab, family = tplFamily) {
    const literal = literalGroups(tab, family);
    const asked = literal.length ? [] : taskAsked();
    if (!asked.length) return literal;
    // The types that a question compares fit nearly as well as the question does.
    const question = tab.id === 'templates' && fittingQuestion(asked);
    const compared = question ? question.question.views.map((view) => view.type) : [];
    const through = (item) => (compared.includes(item.key) ? fitOf(question, asked) - (compared.indexOf(item.key) + 1) / 100 : 0);
    const items = tab.groups.filter((g) => family === 'all' || g.label === family).flatMap((g) => g.items)
      .map((item) => [item, Math.max(fitOf(item, asked), through(item))])
      .filter(([item, fit]) => compared.includes(item.key) || fit >= leastFit(asked)).sort((a, b) => b[1] - a[1]).map(([item]) => item);
    return items.length ? [{ label: `What may fit “${tplSearch.value.trim()}”`, items }] : [];
  }
  const countIn = (groups) => groups.reduce((n, g) => n + g.items.length, 0);

  // The catalogues count what matches the filter, so a search also shows where else there is something.
  const tplTabs = $('tpl-tabs');
  const tplPills = $('tpl-pills');
  function renderTemplateTabs() {
    tplTabs.innerHTML = LIBRARY.map((tab) => {
      const n = countIn(matchingGroups(tab, 'all'));
      const name = `${esc(tab.label)}${tab.short ? ` <small>${tab.short}</small>` : ''}`;
      return `<button type="button" role="radio" aria-checked="${tab === tplTab}" data-tab="${tab.id}"${n ? '' : ' class="is-none"'}><span><b>${name}</b><i>${esc(tab.scope)}</i></span><span class="tpl-count">${n}</span></button>`;
    }).join('');
  }
  // What the catalogue is about, and its families as pills: All, then each one, with its count.
  function renderTemplatePills() {
    $('tpl-about').textContent = tplTab.about;
    $('tpl-source').textContent = tplTab.source;
    tplPills.hidden = tplTab.groups.length < 2;
    const pills = [{ value: 'all', label: 'All', count: countIn(tplTab.groups) }, ...tplTab.groups.map((g) => ({ value: g.label, label: g.label, count: g.items.length }))];
    tplPills.innerHTML = pills.map((p) =>
      `<button type="button" class="tpl-pill" role="radio" aria-checked="${p.value === tplFamily}" data-family="${esc(p.value)}">${esc(p.label)}<span>${p.count}</span></button>`
    ).join('');
  }

  function renderTemplateGrid() {
    const groups = matchingGroups();
    if (groups.length) {
      tplGrid.innerHTML = groups.map((g) =>
        `<h3 class="tpl-group">${esc(g.label)}<span>${g.items.length}</span></h3>`
        + g.items.map((t) =>
          `<button type="button" class="tpl" data-tpl="${t.key}">`
          + '<span class="tpl-thumb is-loading"></span>'
          + `<span class="tpl-meta"><span class="tpl-top"><span class="tpl-title">${esc(t.title)}</span>${t.tag ? `<span class="tpl-tag">${esc(t.tag)}</span>` : ''}</span>`
          + `<span class="tpl-desc">${esc(t.desc)}</span>${t.kinds ? `<span class="tpl-kinds">${esc(t.kinds)}</span>` : ''}</span></button>`
        ).join('')
      ).join('');
      for (const g of groups) for (const t of g.items) paintThumb(t.key);
    } else {
      const where = tplFamily !== 'all' ? tplFamily : tplTab.label;
      const others = LIBRARY.map((tab) => [tab, countIn(matchingGroups(tab, 'all'))]).filter(([, n]) => n);
      tplGrid.innerHTML = `<div class="tpl-none">No ${tplTab.noun} in ${esc(where)} match “${esc(tplSearch.value.trim())}”`
        + (others.length ? `<span>${others.map(([tab, n]) => `<button type="button" class="btn btn-soft" data-tab="${tab.id}">${n} in ${esc(tab.label)}</button>`).join('')}</span>` : '') + '</div>';
    }
    loadThumbs();
  }

  function chooseTab(id) {
    tplTab = LIBRARY.find((tab) => tab.id === id);
    tplFamily = 'all';
    renderTemplateTabs();
    renderTemplatePills();
    renderTemplateGrid();
    tplGrid.scrollTop = 0;
  }
  tplTabs.addEventListener('click', (e) => {
    const tab = e.target instanceof Element ? e.target.closest('button') : null;
    if (!tab || tab.dataset.tab === tplTab.id) return;
    chooseTab(tab.dataset.tab);
    tplTabs.querySelector('[aria-checked="true"]').focus({ preventScroll: true });
  });
  tplPills.addEventListener('click', (e) => {
    const pill = e.target instanceof Element ? e.target.closest('.tpl-pill') : null;
    if (!pill || pill.dataset.family === tplFamily) return;
    tplFamily = pill.dataset.family;
    for (const p of tplPills.children) p.setAttribute('aria-checked', String(p === pill));
    renderTemplateGrid();
    tplGrid.scrollTop = 0;
  });
  tplSearch.addEventListener('input', () => { renderTemplateTabs(); renderTemplateGrid(); });
  tplSearch.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown') return;
    const card = tplGrid.querySelector('.tpl');
    if (!card) return;
    e.preventDefault();
    if (e.key === 'Enter') showDetail(ITEMS.get(card.dataset.tpl));
    else card.focus();
  });
  tplGrid.addEventListener('click', (e) => {
    const hit = e.target instanceof Element ? e.target.closest('.tpl, [data-tab]') : null;
    if (!hit) return;
    if (hit.dataset.tab) { chooseTab(hit.dataset.tab); tplSearch.focus(); } else showDetail(ITEMS.get(hit.dataset.tpl));
  });

  /* ---------- The details of one ---------- */
  function showPage(page) {
    for (const el of tplModal.querySelectorAll('[data-page]')) el.hidden = el.dataset.page !== page;
  }

  const trail = [];   // the ones before this, when one led to the other

  // The questions that one type is used for: a few, and the others behind a click.
  const FEW = 3;
  function casesWith(type) {
    const items = QUESTION_ITEMS.filter((item) => item.question.views.some((view) => DiagramTypes.TYPES[view.type] === type));
    const buttons = (some) => `<div class="tpl-others">${some.map((item) => `<button type="button" data-see="${item.key}"><b>${esc(item.title)}</b><span>${esc(item.desc)}</span></button>`).join('')}</div>`;
    const more = items.slice(FEW);
    return items.length ? buttons(items.slice(0, FEW)) + (more.length ? `<details><summary>${more.length} more</summary>${buttons(more)}</details>` : '') : '';
  }
  // What is known about a type, at the side where a pattern has its parameters.
  const typeInfo = ({ type, keyword, example }) => {
    const cases = casesWith(type);
    const part = (title, content) => `<section><h3>${title}</h3>${content}</section>`;
    return part('When to use it', `<ul>${type.use.map((one) => `<li>${esc(one)}</li>`).join('')}</ul>`)
      + part('How it is written', `<dl>${[type.first, ...type.how].map(([text, says]) => `<div><dt><code>${esc(text)}</code></dt><dd>${esc(says)}</dd></div>`).join('')}</dl>`
        + (type.beta ? `<p>${esc(keyword)}-beta means the same. Older versions of Mermaid only know that word.</p>` : ''))
      + part('Good to know', `<p>${esc(type.note)}</p>`)
      + part('Compare with', `<div class="tpl-others">${type.see.map(([id, why]) => {
        const other = ITEMS.get(id);
        return `<button type="button" data-see="${id}"><b>${esc(other.title)}</b>${other.tag ? `<i>${esc(other.tag)}</i>` : ''}<span>${esc(why)}</span></button>`;
      }).join('')}</div>`)
      + (cases ? part('Questions it answers', cases) : '')
      + part('The example', `<p><b>${esc(example.title)}.</b> ${esc(example.desc)}</p><details><summary>Show its text</summary><pre>${esc(example.code)}</pre></details>`);
  };

  /* ---------- One case in several types ---------- */
  const viewed = new Map();   // the view of a question that was looked at last
  const viewName = (view) => DiagramTypes.TYPES[view.type].title;
  // What is drawn, and opened. It says what it leaves out, as the text goes on without this page.
  function viewText({ question }, at, raw) {
    const view = question.views[at], { text, twin, lacks } = QuestionLibrary.buildView(question, view, raw);
    // "%%" in a word would begin something of its own in the comment.
    const says = [`One view of this question: ${question.title}`, `It leaves out: ${view.omits(QuestionLibrary.wordsOf(question, raw)).replace(/%(?=%)/g, '% ')}`].map((one) => `  %% ${one}`);
    const [own, other] = [text, twin.text].map((one) => { const [head, ...body] = one.split('\n'); return [head, ...says, ...body].join('\n'); });
    return { text: own, twin: { text: other }, lacks };
  }
  function renderViews() {
    const { item: { question }, view } = detail;
    $('tpl-views').innerHTML = question.views.map((one, i) => `<button type="button" role="radio" aria-checked="${i === view}" tabindex="${i === view ? 0 : -1}" data-view="${i}">${esc(viewName(one))}</button>`).join('');
  }
  // What the chosen view shows and leaves out at the side, and all of them compared below.
  function renderAboutView() {
    const { item: { question }, view: at, raw } = detail;
    const view = question.views[at], words = QuestionLibrary.wordsOf(question, raw);
    const part = (title, text) => `<section><h3>${title}</h3><p>${esc(text)}</p></section>`;
    [$('tpl-kind').textContent] = QuestionLibrary.buildView(question, view, raw).text.split(/\s/);   // its first word, such as C4Container
    $('tpl-type').innerHTML = part('The answer here', view.answer(words)) + part('What it shows', view.shows(words)) + part('What it leaves out', view.omits(words)) + part('Choose it when', view.pick(words))
      + `<section><h3>About the type</h3><div class="tpl-others"><button type="button" data-see="${view.type}"><b>${esc(viewName(view))}</b><span>how it is written, and what else to compare it with</span></button></div></section>`;
    const mark = (i) => (i === at ? ' class="is-on"' : '');
    $('tpl-compare').innerHTML = `<table><caption>These are ${question.views.length} views of one case. None can be turned into another without losing something.</caption>`
      + `<thead><tr><td></td>${question.views.map((one, i) => `<th scope="col"${mark(i)}>${esc(viewName(one))}</th>`).join('')}</tr></thead>`
      + `<tbody>${question.rows.map(([what, has]) => `<tr><th scope="row">${esc(what)}</th>${question.views.map((one, i) => `<td${mark(i)} data-has="${has[one.type]}">${{ yes: 'Yes', 'in part': 'In part', no: 'No' }[has[one.type]]}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  function chooseView(at) {
    if (at === detail.view) return;
    detail.view = at;
    viewed.set(detail.item.key, at);
    for (const [i, button] of [...$('tpl-views').children].entries()) {
      button.setAttribute('aria-checked', String(i === at));
      button.tabIndex = i === at ? 0 : -1;
      if (i === at) button.focus({ preventScroll: true });
    }
    renderAboutView();
    syncDetail();
    drawDetail();
  }
  $('tpl-views').addEventListener('click', (e) => {
    const button = e.target instanceof Element ? e.target.closest('[data-view]') : null;
    if (button) chooseView(Number(button.dataset.view));
  });
  $('tpl-views').addEventListener('keydown', (e) => {
    const n = $('tpl-views').children.length;
    const to = { ArrowRight: detail.view + 1, ArrowDown: detail.view + 1, ArrowLeft: detail.view - 1, ArrowUp: detail.view - 1, Home: 0, End: n - 1 }[e.key];
    if (to === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    chooseView((to + n) % n);
  });

  // Guarantees and assumptions, as rows of [title, text]. Without any, there is no such part.
  function fillHolds(id, rows) {
    $(id).hidden = !rows;
    $(`${id}-list`).innerHTML = (rows || []).map(([title, text]) => `<div><dt>${title}</dt><dd>${esc(text)}</dd></div>`).join('');
  }
  function showDetail(item) {
    const { pattern, type = null, question = null } = item;
    const home = homeOf(item);
    if (home !== tplTab) { tplTab = home; tplFamily = 'all'; }
    const hasWords = !!(pattern || question);
    detail = { item, raw: (hasWords && typed.get(item.key)) || {}, reuse: true, frame: true, view: viewed.get(item.key) || 0 };
    if (hasWords) typed.set(item.key, detail.raw);
    showPage('detail');
    for (const id of ['views', 'compare', 'words']) $('tpl-' + id).hidden = !question;
    tplModal.classList.toggle('is-question', !!question);
    $('tpl-views').parentElement.scrollTop = 0;
    tplForm.classList.toggle('is-words', !!question);
    $('tpl-heading').textContent = item.title;
    $('tpl-intro').textContent = item.desc;
    $('tpl-kind').textContent = type ? item.keyword : item.tag;
    $('tpl-type').hidden = !type && !question;
    $('tpl-type').innerHTML = type ? typeInfo(item) : '';
    if (question) { renderViews(); renderAboutView(); }
    $('tpl-from').textContent = [home, home.groups.find((g) => g.items.includes(item))].map((x) => x.label).join(' · ');
    $('tpl-notes').hidden = $('tpl-see').hidden = !pattern;
    fillHolds('tpl-holds', pattern && pattern.guarantees);
    // An anti-pattern has the same places, but other questions.
    const { isAnti = false } = item;
    tplModal.classList.toggle('is-anti', isAnti);
    $('tpl-fine').parentElement.hidden = $('tpl-look').hidden = !isAnti;
    for (const [id, text] of [['when', isAnti ? 'How to recognise it' : 'When to use it'], ['gains', isAnti ? 'Why it happens' : 'What you gain'], ['costs', 'What it costs']]) $('tpl-' + id).previousElementSibling.textContent = text;
    $('tpl-see').querySelector('h3').textContent = isAnti ? 'Ways out' : 'Compare with';
    $('tpl-see').setAttribute('aria-label', isAnti ? 'Ways out' : 'Compare with');
    if (pattern) {
      $('tpl-when').textContent = pattern.when;
      $('tpl-fine').textContent = pattern.fine || '';
      $('tpl-gains').textContent = pattern.gains;
      $('tpl-costs').textContent = pattern.costs;
      $('tpl-see-list').innerHTML = pattern.see.map(([id, why]) => {
        const other = ITEMS.get('pattern/' + id);
        const from = homeOf(other);
        return `<button type="button" data-see="${other.key}"><b>${esc(other.title)}</b>${from === home ? '' : `<i>${esc(from.short || from.label)}</i>`}<span>${esc(why)}</span></button>`;
      }).join('');
    }
    $('tpl-notes').parentElement.scrollTop = 0;
    $('tpl-new').textContent = question ? 'Open as a new diagram' : pattern ? 'New diagram' : 'Use this example';
    $('tpl-reuse').checked = $('tpl-frame').checked = true;
    renderParams();
    $('tpl-stage').innerHTML = '';
    $('tpl-stage').classList.add('is-loading');
    syncDetail();
    drawDetail();
    tplForm.parentElement.scrollTop = 0;
    primaryAction().focus({ preventScroll: true });
    // The text may have changed just before, and its drawing decides whether this can go into it.
    const asked = detail;
    if (pattern && code.value.trim()) isDrawnAsWritten().then(() => { if (detail === asked && !asked.isBusy) syncDetail(); });
  }

  function showLibrary() {
    const from = detail && detail.item.key;
    detail = null;
    showPage('library');
    $('tpl-heading').textContent = 'Templates and patterns';
    $('tpl-intro').textContent = 'The previews have a theme of their own. Your diagram keeps the one you chose.';
    renderTemplateTabs();
    renderTemplatePills();
    renderTemplateGrid();
    const card = from && tplGrid.querySelector(`[data-tpl="${from}"]`);
    if (card) { card.scrollIntoView({ block: 'nearest' }); card.focus({ preventScroll: true }); } else tplSearch.focus({ preventScroll: true });
  }
  // To the one that led here, or else to the library.
  function goBack() {
    if (trail.length) showDetail(trail.pop());
    else showLibrary();
  }
  for (const id of ['tpl-see-list', 'tpl-type']) $(id).addEventListener('click', (e) => {
    const other = e.target instanceof Element ? e.target.closest('[data-see]') : null;
    if (!other) return;
    trail.push(detail.item);
    showDetail(ITEMS.get(other.dataset.see));
  });

  const DIRECTION = { key: 'direction', label: 'Direction', type: 'choice', options: [['LR', 'Left to right'], ['TB', 'Top to bottom']] };
  const PARAM_HINTS = { list: 'Separate them with commas', sets: 'One per line, such as “Sales: CRM, Web shop”' };
  function renderParams() {
    const { item: { pattern, question }, raw } = detail;
    tplForm.innerHTML = (pattern ? [...pattern.params, DIRECTION] : question ? question.params : []).map((p) => {
      const value = raw[p.key] === undefined ? p.value : raw[p.key];
      const hint = p.type === 'number' ? `<small>From ${p.least} to ${p.most}</small>` : PARAM_HINTS[p.type] ? `<small>${PARAM_HINTS[p.type]}</small>` : '';
      if (p.type === 'flag') return `<label class="tpl-check" data-param="${p.key}"><input type="checkbox" data-field="${p.key}"${value ? ' checked' : ''}>${esc(p.label)}</label>`;
      const field = p.type === 'choice' ? `<select data-field="${p.key}">${p.options.map(([v, label]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select>`
        : p.type === 'sets' ? `<textarea data-field="${p.key}" rows="5" spellcheck="false">${esc(value)}</textarea>`
          : `<input type="text" data-field="${p.key}" value="${esc(value)}" autocomplete="off" spellcheck="false">`;
      return `<label class="tpl-param" data-param="${p.key}"><span>${esc(p.label)}</span>${field}${hint}<small class="tpl-remark" role="status"></small></label>`;
    }).join('');
  }
  // Beside each field, what of it isn't drawn as it was typed.
  function syncRemarks({ item: { pattern, question }, raw, built, found }) {
    const unseen = found && found.text === built.text ? found.unseen : [];
    const shared = pattern ? built.shared.filter(({ key }) => raw[key] !== undefined) : [];
    for (const p of (pattern || question || { params: [] }).params) {
      const remark = tplForm.querySelector(`[data-param="${p.key}"] .tpl-remark`);
      const twice = shared.filter(({ key }) => key === p.key).map(({ name }) => `“${name}”`);
      const says = remark ? [...PatternLibrary.remarksOn(p, raw[p.key]), ...(twice.length ? [`${inWords(twice)} ${twice.length === 1 ? 'has' : 'have'} the name of another element here, and ${twice.length === 1 ? 'is' : 'are'} drawn as one with it. To keep them apart, change one of the names.`] : []), ...(unseen.includes(p.key) ? ['Mermaid has no room for all of it in this drawing. The text of the diagram has it.'] : [])].join(' ') : '';
      if (remark && remark.textContent !== says) remark.textContent = says;
    }
  }
  // The words of a question that its drawing doesn't show, as when an area of a treemap is too small for them.
  function unseenWords({ item: { question }, view, raw }) {
    if (!question) return [];
    const bare = (text) => text.replace(/\s+/g, '');
    const seen = bare([...$('tpl-stage').querySelectorAll('text, foreignObject')].map((one) => one.textContent).join(' '));
    const words = QuestionLibrary.wordsOf(question, raw);
    return [...QuestionLibrary.buildView(question, question.views[view], raw).needs].filter((key) => !seen.includes(bare(words[key])));
  }

  // What a pattern has to fit in with: the elements of the diagram, by name and by label.
  function surroundings() {
    const known = new Map();
    const { symbols = [] } = shown.parsed;
    if (detail.reuse && diagramLinks()) {
      const labels = new Map();
      for (const [id, places] of links.places) {
        const [own] = isLink(id) ? [] : usesOf(id);
        if (!own) continue;
        known.set(own.name, own.name);
        for (const p of places) {
          const at = p.node && labelIn(p.node, shown.src);
          if (at) labels.set(shown.src.slice(at.start, at.end).replace(/#(quot|35|59);/g, (_, c) => ({ quot: '"', 35: '#', 59: ';' })[c]), own.name);
        }
      }
      for (const [label, name] of labels) if (!known.has(label)) known.set(label, name);
    }
    return { known, taken: symbols.map((s) => s.name), frame: detail.frame };
  }

  // Shows what matters for the parameters as they are now, and whether the pattern fits into the diagram.
  function syncDetail() {
    const { item, raw } = detail;
    const { pattern, question = null, isAnti = false } = item;
    const built = detail.built = pattern ? PatternLibrary.build(pattern, raw) : question ? viewText(item, detail.view, raw) : { text: item.code };
    let note = question && isWorthKeeping() ? `${docLabel()} stays as it is, and you can go back to it.` : '';
    let canInsert = false;
    if (pattern) {
      for (const row of tplForm.children) row.hidden = row.dataset.param === 'direction' ? !built.dir : !built.needs.has(row.dataset.param);
      if (built.dir) tplForm.querySelector('[data-field="direction"]').value = built.dir;
      $('tpl-kind').textContent = KINDS[built.kind].label;
      if (!isAnti && code.value.trim()) {
        if (!isCurrentInput(shown)) note = isCurrentInput(failed) ? 'Your diagram has an error. Once it is fixed, this can be inserted into it.' : '';
        else if (!KINDS[built.kind].types.includes(shown.type)) note = `This is ${KINDS[built.kind].name}, and yours is of another type, so it can only start a new diagram.`;
        else {
          canInsert = true;
          const { used } = PatternLibrary.build(pattern, raw, surroundings());
          if (used.length) note = `Links to ${new Intl.ListFormat('en', { type: 'conjunction' }).format(used)} in your diagram.`;
        }
      }
    }
    syncRemarks(detail);
    $('tpl-reset').hidden = !Object.keys(raw).length;
    $('tpl-into').hidden = !canInsert;
    $('tpl-frame').parentElement.hidden = built.kind !== 'flow';
    $('tpl-insert').hidden = !canInsert;
    $('tpl-new').className = canInsert || isAnti ? 'btn btn-soft' : 'btn btn-primary';
    $('tpl-note').textContent = note;
    $('tpl-note').classList.remove('is-error');
    sayWrong();
  }
  const primaryAction = () => (detail && detail.item.question ? $('tpl-views').children[detail.view] : $('tpl-look').hidden ? ($('tpl-insert').hidden ? $('tpl-new') : $('tpl-insert')) : $('tpl-look'));
  // From an anti-pattern to the review of the diagram that is open, at that finding if there is one.
  $('tpl-look').addEventListener('click', async () => {
    const { id, title } = detail.item;
    closeTemplates();
    if (!code.value.trim() || !(await isDrawnAsWritten())) { toast('There is no diagram to look at yet', 'info'); return; }
    if (!isFlowchart(shown.type)) { toast('The review is only for flowcharts so far', 'info'); return; }
    if (!isReviewing) toggleReview();
    const own = reviewed && reviewed.findings.find((f) => ANTI_OF[f.kind] === id);
    if (!own) { toast(`No ${title.toLowerCase()} can be seen in this diagram`, 'info'); return; }
    openFinding = own.key;
    openStandard = openMeasure = '';
    fillReview();   // which looks at all of it again
    const row = reviewList.querySelector(`[data-finding="${reviewed.findings.findIndex((f) => f.key === own.key)}"]`);
    row.scrollIntoView({ block: 'nearest' });
    row.focus({ preventScroll: true });
    showArea(drawnFor(own), false, true);
  });

  // Whether Mermaid reads a diagram of the gallery as it is meant, whatever words are in it: '' or what is wrong.
  // Its twin has harmless words, so both have to consist of the same parts. And no line may be taken for a
  // setting, except those that were in the diagram before, when it goes into one.
  function partsRead(ast) {
    const kinds = [], seen = new Set();
    const look = (node) => {
      if (!node || typeof node !== 'object' || seen.has(node)) return;
      seen.add(node);
      if (typeof node.type === 'string') kinds.push(node.type);
      for (const part of Object.values(node)) look(part);
    };
    look(ast);
    return kinds.join();
  }
  async function misread({ text, twin, lacks = [] }, before = 0) {
    if (!twin) return '';
    if (lacks.length) return `This diagram would lack ${inWords(lacks.map((name) => `“${name}”`))}. Try other names.`;
    const read = async (one) => (await enqueue(() => { applyConfig(); return mermaid.prepare(one); })).parse;
    try {
      const own = await read(text), meant = await read(twin.text);
      const isSame = partsRead(own.ast) === partsRead(meant.ast) && leftOutOf(own.warnings).length <= leftOutOf(meant.warnings).length;
      return isSame && (await findSwallowed(text, own)).length <= before ? '' : 'Mermaid would leave out a part of this diagram, because of the words in it. Try other words.';
    } catch (err) { return `Mermaid can’t read this: ${String(err && err.message || err).split('\n')[0]}`; }
  }

  let detailGen = 0;
  let detailTimer = 0;
  async function drawDetail() {
    clearTimeout(detailTimer);
    if (!hasMermaid) { showPreview($('tpl-stage'), null); return; }
    const gen = ++detailGen;
    const isWanted = () => gen === detailGen && !!detail;
    const { built } = detail;
    let markup = null, reason = '';
    try { markup = await drawPreview(`ms-detail-${gen}`, built.text, detail.item, isWanted); } catch (err) { if (err === CANCELLED) return; reason = String(err && err.message || err).split('\n')[0]; }
    if (!isWanted()) return;
    showPreview($('tpl-stage'), markup);
    const wrong = markup ? await misread(built) : `Mermaid can’t draw this: ${reason}`;
    if (!isWanted() || detail.built.text !== built.text) return;
    detail.found = { text: built.text, wrong, unseen: markup ? unseenWords(detail) : [] };
    syncRemarks(detail);
    sayWrong();
  }
  // What was found out about the text as it is now. The page can prepare the same text again, and then it still holds.
  function sayWrong() {
    const { found, built } = detail;
    if (!found || found.text !== built.text || !found.wrong) return;
    $('tpl-note').textContent = found.wrong;
    $('tpl-note').classList.add('is-error');
  }

  tplForm.addEventListener('submit', (e) => e.preventDefault());
  tplForm.addEventListener('input', (e) => {
    detail.raw[e.target.dataset.field] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (detail.item.question) renderAboutView();
    syncDetail();
    clearTimeout(detailTimer);
    detailTimer = setTimeout(() => { if (detail) drawDetail(); }, 120);
  });
  $('tpl-reset').addEventListener('click', () => {
    for (const key of Object.keys(detail.raw)) delete detail.raw[key];
    if (detail.item.question) renderAboutView();
    renderParams();
    syncDetail();
    drawDetail();
    primaryAction().focus({ preventScroll: true });
  });
  for (const option of ['reuse', 'frame']) $('tpl-' + option).addEventListener('change', (e) => { detail[option] = e.target.checked; syncDetail(); });

  async function useTemplate(item, text = item.code) {
    const { title } = item.example || item;
    if (!(await confirmDiscard(`Starting with “${title}”`))) return;
    closeTemplates();
    loadDocument(text, item.id + '.mmd', null, false);
    code.focus({ preventScroll: true });
    toast(`Loaded “${title}”`, 'info');
  }

  // Adds a pattern at the end of the text. Like the edits on the canvas, it is tried on a copy first,
  // and only done when everything that was there stays as it was.
  async function insertPattern() {
    const job = detail;
    if (!job || job.isBusy) return;
    job.isBusy = true;
    const refuse = (message) => {
      job.isBusy = false;
      if (detail !== job) return;
      $('tpl-note').textContent = message;
      $('tpl-note').classList.add('is-error');
    };
    if (!(await isDrawnAsWritten())) { refuse('Your diagram has an error. Fix it first.'); return; }
    if (detail !== job) return;
    const { src } = shown;
    const { title, pattern } = job.item;
    const { lines, used, isNew, twin, lacks } = PatternLibrary.build(pattern, job.raw, surroundings());
    if (!isNew) { refuse('All its elements are in your diagram already. To add them again, don’t link to elements of the same name.'); return; }
    const statements = statementsOf(shown.parsed.ast);
    const last = statements[statements.length - 1];
    const indent = last && last.parent.type === 'Document' ? indentAt(src, last.start) : '  ';
    const end = src.trimEnd().length;
    const text = lines.map((l) => indent + l).join('\n');
    const edits = [{ start: end, end, text: '\n\n' + text }];
    const change = await tryDrawing(withEdits(src, edits));
    const wrong = change ? await misread({ text: withEdits(src, edits), lacks, twin: { text: withEdits(src, [{ start: end, end, text: '\n\n' + twin.lines.map((l) => indent + l).join('\n') }]) } }, (shown.swallowed || []).length) : '';
    if (detail !== job) return;
    if (code.value !== src) { refuse('The text has changed. Try again.'); return; }
    if (wrong) { refuse(wrong); return; }
    if (!change || change.lost.length || !change.gained.length) { refuse('This can’t be inserted without changing what is there. Try other names.'); return; }
    closeTemplates();
    unlinkRows();
    if (state.layout === 'preview') setLayout('split');
    view.auto = true;   // so that all of it comes into view
    applyEdits(src, edits, { start: end + 2, end: end + 2 + text.length });
    code.focus({ preventScroll: true });
    toast(`Inserted “${title}”${used.length ? ', linked to what was there' : ''}`);
  }
  // Opens a text beside what is there, which becomes another draft, with the place in it. So nothing has to be
  // asked. Only when no storage takes that draft, it is asked about as anywhere else.
  const isWorthKeeping = () => !!code.value.trim() && (isTouched() || !!loaded);   // not the example that nobody has touched
  async function openAsNew(text, name, title) {
    const had = { label: docLabel(), code: code.value, start: code.selectionStart, end: code.selectionEnd, way: code.selectionDirection, top: edScroll.scrollTop, left: edScroll.scrollLeft };
    const isWorthIt = isWorthKeeping();
    await seeOpenIds();   // for `loadDocument`
    const kept = isWorthIt ? await keepAsAnother() : '';
    if (kept === 'late') return;
    if (kept === 'failed' && !(await confirmDiscard(`Opening “${title}”`))) return;
    closeTemplates();
    comeBack = kept === 'kept' ? had : null;
    loadDocument(text, name, null, false);
    showAside();
    code.focus({ preventScroll: true });
    toast(comeBack ? `Opened as a new diagram. ${had.label} is kept.` : 'Opened as a new diagram', 'info');
  }
  $('tpl-new').addEventListener('click', async () => {
    const job = detail, { item, built, view } = job;
    if (job.isBusy) return;
    job.isBusy = true;
    const wrong = await misread(built);
    job.isBusy = false;
    if (detail !== job || job.built.text !== built.text) return;
    if (wrong) { $('tpl-note').textContent = wrong; $('tpl-note').classList.add('is-error'); return; }
    if (item.question) openAsNew(built.text, `${item.id}-${item.question.views[view].type}.mmd`, item.title);
    else useTemplate(item, built.text);
  });
  $('tpl-insert').addEventListener('click', insertPattern);
  $('tpl-back').addEventListener('click', goBack);

  function closeTemplates() {
    thumbGen++;
    detailGen++;
    detail = null;
    closeModal(tplModal);
  }
  // Opens the library, at a catalogue or with the details of one item. Without either, where it was.
  function openTemplates({ tab, item } = {}) {
    if (modals.length) return;
    tplSearch.value = '';
    tplFamily = 'all';
    trail.length = 0;
    if (item) tplTab = homeOf(item);
    else if (tab) tplTab = LIBRARY.find((l) => l.id === tab);
    openModal(tplModal, null, () => (detail ? goBack() : closeTemplates()));
    showLibrary();
    tplGrid.scrollTop = 0;
    if (item) showDetail(item);
    else tplSearch.focus({ preventScroll: true });
  }
  $('tpl-close').addEventListener('click', closeTemplates);

  /* ============================================================
     START SCREEN — a template, a file, a new diagram, or the draft
     ============================================================ */
  const startModal = $('modal-start');
  const closeStart = () => closeModal(startModal);
  const onlyStartOpen = () => modals.length === 1 && isModalOpen(startModal);
  function describeDraft() {
    const lines = code.value.split('\n').length;
    const unsaved = isDownloadUnsure() ? ', and its download may not have arrived' : state.fromFile ? ', with changes that are not in its file' : ', not saved to a file';
    const link = state.recovered ? '. Save still goes to the file.' : state.linkLost ? '. It is no longer linked to the file.' : '';
    $('start-continue').textContent = state.returning ? `Continue with ${docLabel()}` : 'Explore the example';
    $('start-continue-sub').textContent = state.returning && !code.value.trim() ? 'It is still empty'
      : state.returning ? `Your draft in this browser: ${lines} line${lines === 1 ? '' : 's'}${isDirty() || isDownloadUnsure() ? unsaved : ''}${link}`
      : 'A flowchart of an API gateway, ready to edit';
  }
  function openStart() {
    if (modals.length) return;
    describeDraft();
    $('start-show').checked = state.showStart;
    openModal(startModal, startModal.querySelector('.start-opt'), closeStart);
  }
  startModal.addEventListener('click', (e) => {
    const opt = e.target instanceof Element ? e.target.closest('[data-start]') : null;
    if (!opt) return;
    closeStart();
    // Each of these asks before it replaces unsaved changes.
    if (opt.dataset.start === 'template') openTemplates({ tab: 'templates' });
    else if (opt.dataset.start === 'open') openFile();
    else if (opt.dataset.start === 'new') newFile();
  });
  $('start-show').addEventListener('change', (e) => { state.showStart = e.target.checked; persist(); });

  /* ============================================================
     ABOUT
     ============================================================ */
  const aboutModal = $('modal-about');
  $('about-version').textContent = 'Version ' + VERSION;
  const closeAbout = () => closeModal(aboutModal);
  function openAbout() {
    if (modals.length) return;
    openModal(aboutModal, $('about-close'), closeAbout);
  }
  // The build puts the licence texts in the page; the sources keep them in files.
  function showLicenses() {
    const own = $('license');
    const others = $('third-party-notices');
    if (!own || !others) { toast('See LICENSE and app/third-party in the project folder', 'info'); return; }
    const text = `MermaiDaC\n\n${own.textContent.trim()}\n\n\n${others.textContent.trim()}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  $('about-btn').addEventListener('click', openAbout);
  $('about-close').addEventListener('click', closeAbout);
  $('about-licenses').addEventListener('click', showLicenses);

  /* ============================================================
     OFFLINE CHECK
     ============================================================ */
  // What the editor needs to work without a connection, and what this diagram does. Everything here is
  // looked up or tried out as the window opens.
  const readyModal = $('modal-ready');
  let readyText = '';

  // Whether the computer has a font: text in it is as wide as in the font to fall back on when not.
  function hasFont(name) {
    const pen = hasFont.pen = hasFont.pen || document.createElement('canvas').getContext('2d');
    const width = (font) => { pen.font = `72px ${font}`; return pen.measureText('mmmwwwlliI10Qg').width; };
    return ['monospace', 'serif'].some((other) => width(`"${name}", ${other}`) !== width(other));
  }
  // Whether the browser enforces the policy at the top of the page. It forbids running text as code as well,
  // which can be tried out without asking for any address.
  function isShielded() {
    try { new Function('')(); return false; } catch (_) { return true; }
  }
  // Addresses outside the page that the browser was asked for since it opened, without those it refused.
  function requests() {
    const refused = new Set(blocked.map((one) => one.address));
    return [...new Set(performance.getEntriesByType('resource').map((entry) => entry.name))]
      .filter((name) => !/^(?:data|blob):/.test(name) && !refused.has(name));
  }

  function checkReadiness() {
    const rows = [];
    const add = (status, title, text) => rows.push({ status, title, text });
    const isBuilt = !!$('mermaid-modules');
    const isFile = location.protocol === 'file:';
    const version = /mermaid-max\/([\d.]+)\//.exec(ENGINE_SRC)[1];
    const shield = isShielded();
    const went = requests();
    const held = outside.filter((one) => one.isHeld);
    const loaded = outside.filter((one) => !one.isHeld);
    const links = [...outEl.querySelectorAll('a')].filter((a) => /^(?:https?:)?\/\//i.test(a.getAttribute('href') || a.getAttribute('xlink:href') || '')).length;

    add(isBuilt && hasMermaid ? 'ok' : 'warn', `Renderer: Mermaid ${version}`, !hasMermaid ? 'It did not start, so nothing can be drawn.'
      : isBuilt ? `Inside this file, with its ${LAYOUT_ENGINES.length} layout engines, the hand-drawn look, formulas (MathJax), ${TEMPLATES.length} templates and all patterns.`
        : 'Loaded from the project folder: this is the development version, not the single file.');
    add(isBuilt ? 'ok' : 'warn', 'Icons: Font Awesome 7 and Material Design', isBuilt ? 'Inside this file. Icons of other packs aren’t fetched; Mermaid draws a question mark for them.' : 'Loaded from the project folder.');
    const fonts = ['Inter', 'Segoe UI'];
    const found = fonts.filter(hasFont);
    add('ok', 'Fonts: none included, none fetched', `Diagrams use the fonts of this computer: ${found.length ? `${found[0]} is here` : 'its standard font'}. `
      + 'On another one, text can look a little different, also in an exported SVG; a PNG always looks the same. Formulas and icons are drawn as shapes.');
    add(shield ? 'ok' : 'warn', shield ? 'Connections: refused by the browser' : 'Connections: not refused', (shield
      ? 'Its policy for this page is in force, and lets in nothing from elsewhere. '
      : 'This browser ignores the policy of this page. Placeholders still take the place of images, but take the computer off the network to be sure. ')
      + (went.length ? `Since this page was opened, it has asked for ${went.slice(0, 5).join(', ')}${went.length > 5 ? ` and ${went.length - 5} more` : ''}.` : 'Since this page was opened, it has asked for nothing.')
      + (allowedPlaces.length ? ` You have let in images from ${allowedPlaces.map(placeName).join(', ')}.` : ''));
    if (!isFile) add('warn', 'This page came from the web', `Once open, it works without a connection, but opening it again takes one. Download MermaiDaC.html and open it from disk instead.`);
    const where = (one) => { const line = lineOfAddress(one.address); return `${line ? `line ${line}: ` : ''}${one.address.length > 90 ? one.address.slice(0, 90) + '…' : one.address}`; };
    const list = (images) => images.slice(0, 8).map(where).join('; ') + (images.length > 8 ? `; and ${images.length - 8} more` : '');
    if (!outside.length) add('ok', 'This diagram: nothing from elsewhere', hasDiagram ? 'All of it is in its text.' : 'There is no drawing at the moment.');
    if (held.length) add('warn', `This diagram: ${count(held.length, 'image')} not loaded`, `${list(held)}. A placeholder takes the place, on the canvas and in exports.`);
    if (loaded.length) add('warn', `This diagram: ${count(loaded.length, 'image')} from elsewhere`, `${list(loaded)}. You have let ${loaded.length === 1 ? 'it' : 'them'} in. An exported SVG asks for ${loaded.length === 1 ? 'it' : 'them'} again wherever it is opened.`);
    if (links) add('note', `Links: ${links}`, 'They open only when someone clicks them, and load nothing before.');

    const isReady = isBuilt && hasMermaid && shield;
    const title = !isReady ? 'Not ready for work without a connection' : !isFile && !loaded.length ? 'Works offline until you close it' : !outside.length ? 'Ready to work offline' : held.length === outside.length ? `Ready to work offline, without ${count(held.length, 'image')}` : 'This diagram needs a connection';
    const sum = !isReady ? 'See what is marked below.' : !isFile && !loaded.length ? 'To open it without a connection as well, download it.' : loaded.length ? 'The editor doesn’t, but images in the diagram come from elsewhere.' : 'The editor needs no connection, and makes none by itself.';
    return { title, sum, rows };
  }

  async function openReady() {
    if (modals.length === 1 && modals[0].el === aboutModal) closeAbout();
    if (modals.length) return;
    $('ready-title').textContent = 'Checking…';
    $('ready-sum').textContent = '';
    $('ready-list').replaceChildren();
    $('ready-block').hidden = !allowedPlaces.length;
    openModal(readyModal, $('ready-close'), closeReady);
    await isDrawnAsWritten();
    await letEditsIn();   // in a step of its own: what developer tools run directly is spared the policy
    const { title, sum, rows } = checkReadiness();
    $('ready-title').textContent = title;
    $('ready-sum').textContent = sum;
    $('ready-list').replaceChildren(...rows.map(({ status, title: head, text }) => {
      const item = document.createElement('li');
      item.dataset.state = status;
      item.innerHTML = icon({ ok: 'check', warn: 'alert', note: 'info' }[status]) + '<div><b></b><span></span></div>';
      item.querySelector('b').textContent = head;
      item.querySelector('span').textContent = text;
      return item;
    }));
    const mark = { ok: 'OK  ', warn: '!   ', note: '    ' };
    readyText = [`${title}. ${sum}`, `MermaiDaC ${VERSION}, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, navigator.userAgent, '',
      ...rows.map((r) => `${mark[r.status]}${r.title}\n    ${r.text}`)].join('\n') + '\n';
  }
  const closeReady = () => closeModal(readyModal);
  $('about-ready').addEventListener('click', openReady);
  $('ready-close').addEventListener('click', closeReady);
  $('ready-copy').addEventListener('click', () => { if (readyText) copyText(readyText, 'Report copied'); });
  $('ready-block').addEventListener('click', () => reloadWith([]));

  /* ============================================================
     COMMANDS & PALETTE
     ============================================================ */
  const COMMANDS = [
    { id: 'file.new', group: 'File', title: 'New diagram', keys: 'Alt+N', run: newFile },
    { id: 'file.open', group: 'File', title: 'Open file…', sub: '.mmd, .mermaid, .txt, .md', keys: 'Mod+O', run: openFile },
    { id: 'file.templates', group: 'File', title: 'Browse templates…', sub: 'For every diagram type', run: () => openTemplates({ tab: 'templates' }) },
    { id: 'file.patterns', group: 'File', title: 'Browse patterns…', sub: 'Styles, DDD, microservices, EIP, GoF and more', run: () => openTemplates({ tab: tplTab.id === 'templates' ? 'styles' : '' }) },
    { id: 'file.start', group: 'File', title: 'Start screen…', sub: 'A template, a file or a new diagram', run: openStart },
    { id: 'file.save', group: 'File', title: 'Save', keys: 'Mod+S', run: saveInTurn },
    { id: 'file.saveAs', group: 'File', title: 'Save as…', keys: 'Mod+Shift+S', run: saveAsInTurn },
    { id: 'file.saveCopy', group: 'File', title: 'Save a copy', run: copyInTurn },
    { id: 'file.checkpoints', group: 'File', title: 'Checkpoints…', sub: 'Keep this version under a name, compare with it, or open it again', keys: 'Alt+K', run: openCheckpoints },
    { id: 'file.replace', group: 'File', title: 'Replace a file…', sub: 'With this diagram, after you have seen what is in it', run: saveOverInTurn, when: () => !!window.showOpenFilePicker },
    { id: 'file.rename', group: 'File', title: 'Rename', keys: 'F2', run: startRename },
    { id: 'file.revert', group: 'File', title: 'Revert to saved', run: revertFile },
    { id: 'file.diagrams', group: 'File', title: 'Other diagrams in this file…', sub: 'In a Markdown file', run: chooseDiagram, when: () => !!state.block },
    { id: 'file.nextDiagram', group: 'File', title: 'Next diagram in this file', keys: 'Alt+PgDn', run: () => stepDiagram(1), when: () => !!state.block },
    { id: 'file.previousDiagram', group: 'File', title: 'Previous diagram in this file', keys: 'Alt+PgUp', run: () => stepDiagram(-1), when: () => !!state.block },

    { id: 'export.svg', group: 'Export', title: 'Download SVG', run: exportSvg },
    { id: 'export.png', group: 'Export', title: 'Download PNG', run: exportPng },
    { id: 'export.copyPng', group: 'Export', title: 'Copy diagram as image', run: copyPng },
    { id: 'export.copySvg', group: 'Export', title: 'Copy SVG markup', run: copySvg },
    { id: 'export.asText', group: 'Export', title: 'Diagram as text…', sub: 'Drawn in box-drawing characters or ASCII, to see before you use it', run: openText },
    { id: 'export.copyText', group: 'Export', title: 'Copy diagram as text', sub: 'With the characters chosen in “Diagram as text”', run: copyAsText },
    { id: 'export.text', group: 'Export', title: 'Download diagram as text', sub: '.txt', run: exportText },
    { id: 'export.copySource', group: 'Export', title: 'Copy Mermaid source', run: copySource },

    ...LAYOUTS.map((l) => ({
      id: 'view.' + l.value, group: 'View', title: 'Layout: ' + l.label, keys: l.keys,
      run: () => setLayout(l.value), active: () => state.layout === l.value
    })),
    { id: 'view.fit', group: 'View', title: 'Zoom to fit', keys: 'Alt+0', run: () => fitView({ cap: 4 }) },
    { id: 'view.reveal', group: 'View', title: 'Go to the shape in the diagram', sub: 'Then on with the arrow keys', keys: 'Alt+Enter', run: showInDiagram },
    { id: 'view.outline', group: 'View', title: 'Outline', sub: 'Find anything in the diagram', keys: 'Alt+O', run: toggleOutline, active: () => state.outline },
    { id: 'view.review', group: 'View', title: 'Review the architecture', sub: 'What stands out in a flowchart', keys: 'Alt+V', run: toggleReview, active: () => isReviewing },
    { id: 'view.ruleset', group: 'View', title: 'Open a ruleset…', sub: 'The standards of your company, checked in every flowchart', run: openRuleset },
    { id: 'view.noRuleset', group: 'View', title: 'Remove the ruleset', run: dropRuleset, when: () => !!given.ruleset },
    { id: 'view.compare', group: 'View', title: 'Compare with another version', sub: 'What changed in a flowchart, and which rules it breaks', keys: 'Alt+G', run: toggleCompare, active: () => isComparing },
    { id: 'view.beside', group: 'View', title: 'Show both versions', sub: 'The version before beside this one, moving together', run: toggleBeside, active: () => !beforeEl.hidden },
    { id: 'view.failure', group: 'View', title: 'What if this fails?', sub: 'What the failure of a shape or an arrow can reach', keys: 'Alt+W', run: whatIfItFails, active: () => !!failing && !failing.isAsked },
    { id: 'view.breaks', group: 'View', title: 'What would break this?', sub: 'The smallest failures that affect a shape or a group', keys: 'Alt+B', run: whatBreaksIt, active: () => !!failing && !!failing.isAsked },
    { id: 'view.asks', group: 'View', title: 'Questions about a queue', sub: 'What its answers change: restarts, repeats, order, failures, outages and what the caller hears', run: openAsks },
    { id: 'view.queues', group: 'View', title: 'How fast does a queue catch up?', sub: 'What piles up in an outage, how long it takes to work off, and the capacity that needs', run: () => openQueues() },
    { id: 'view.decisions', group: 'View', title: 'Decisions', sub: 'Why it is built so, from your ADRs, and whether that still holds', keys: 'Alt+A', run: () => openDecisions(), active: () => isDeciding },
    { id: 'view.weigh', group: 'View', title: 'Weigh alternatives', sub: 'Criteria, weights and what is mandatory, for a decision that is still open', run: () => openWeighing() },
    { id: 'view.project', group: 'View', title: 'Project', sub: 'A component in all diagrams of a folder, and what depends on it', keys: 'Alt+P', run: () => openProject(), active: () => isInProject },
    { id: 'view.focus', group: 'View', title: 'Focus on an element', sub: 'What it leads to, and what leads to it', keys: 'Alt+I', run: () => toggleFocus(), active: () => !!focus },
    { id: 'view.actual', group: 'View', title: 'Zoom to 100%', run: zoomActual },
    { id: 'view.zoomIn', group: 'View', title: 'Zoom in', run: () => zoomBy(1.25) },
    { id: 'view.zoomOut', group: 'View', title: 'Zoom out', run: () => zoomBy(0.8) },
    { id: 'view.uiTheme', group: 'View', title: 'Toggle light / dark interface', run: toggleUiTheme },
    { id: 'view.wrap', group: 'View', title: 'Toggle word wrap', keys: 'Alt+Z', run: toggleWrap, active: () => state.wrap },
    { id: 'view.fontUp', group: 'View', title: 'Increase editor font size', run: () => setFontSize(state.fontSize + 1) },
    { id: 'view.fontDown', group: 'View', title: 'Decrease editor font size', run: () => setFontSize(state.fontSize - 1) },

    { id: 'edit.rename', group: 'Edit', title: 'Rename element', sub: 'Everywhere in the diagram', keys: 'Alt+R', run: () => editShape('name') },
    { id: 'edit.label', group: 'Edit', title: 'Edit label', sub: 'Of the shape at the cursor', keys: 'Alt+L', run: () => editShape('label') },
    { id: 'edit.connect', group: 'Edit', title: 'Connect to another element', sub: 'A new one, or one by its name', keys: 'Alt+C', run: () => editShape('connect') },
    { id: 'edit.refactor', group: 'Edit', title: 'Refactor an arrow…', sub: 'Message broker, circuit breaker, cache and more', keys: 'Alt+T', run: refactorArrow },
    { id: 'edit.delete', group: 'Edit', title: 'Delete shape', sub: 'With its links', keys: 'Alt+Delete', run: () => deleteShape() },
    { id: 'edit.uses', group: 'Edit', title: 'Go to the next use', sub: 'Of the element at the cursor', keys: 'Alt+U', run: nextUse },
    { id: 'edit.nextProblem', group: 'Edit', title: 'Go to the next problem', sub: 'An error or a warning', keys: 'F8', run: () => stepProblem(1), when: () => !problemEl.hidden },
    { id: 'edit.previousProblem', group: 'Edit', title: 'Go to the previous problem', keys: 'Shift+F8', run: () => stepProblem(-1), when: () => !problemEl.hidden },
    { id: 'edit.problems', group: 'Edit', title: 'List of problems', sub: 'The arrow keys go through it, Enter goes to the text', run: openProblems, when: () => !problemEl.hidden },
    { id: 'edit.comment', group: 'Edit', title: 'Toggle comment', keys: 'Mod+/', run: editorActions.toggleComment },
    { id: 'edit.moveUp', group: 'Edit', title: 'Move line up', keys: 'Alt+Up', run: () => editorActions.moveLines(-1) },
    { id: 'edit.moveDown', group: 'Edit', title: 'Move line down', keys: 'Alt+Down', run: () => editorActions.moveLines(1) },
    { id: 'edit.duplicate', group: 'Edit', title: 'Duplicate line', keys: 'Shift+Alt+Down', run: () => editorActions.duplicateLines(1) },

    ...THEMES.map((t) => ({
      id: 'theme.' + t.id, group: 'Diagram', title: 'Theme: ' + t.label,
      run: () => setTheme(t.id), active: () => state.theme === t.id, when: () => !!t.dark === (state.uiTheme === 'dark')
    })),
    ...LOOKS.map((o) => ({ id: 'look.' + o.value, group: 'Diagram', title: 'Look: ' + o.label, run: () => setLook(o.value), active: () => state.look === o.value })),
    ...LAYOUT_ENGINES.map((o) => ({
      id: 'engine.' + o.value, group: 'Diagram', title: 'Layout engine: ' + o.label, sub: o.tip,
      run: () => setEngine(o.value), active: () => state.engine === o.value
    })),
    { id: 'diagram.htmlLabels', group: 'Diagram', title: 'Toggle HTML labels', run: toggleHtmlLabels, active: () => state.htmlLabels },
    { id: 'diagram.nameCheck', group: 'Diagram', title: 'Toggle typo check for names', sub: 'Points out names that look alike', run: toggleNameCheck, active: () => state.nameCheck },
    ...GRIDS.map((o) => ({ id: 'grid.' + o.value, group: 'Canvas', title: 'Grid: ' + o.label, run: () => setGrid(o.value), active: () => state.grid === o.value })),

    ...TEMPLATES.map((t) => ({ id: 'template.' + t.id, group: 'Templates', title: 'Template: ' + t.title, sub: t.tag, run: () => useTemplate(t) })),
    ...LIBRARY[0].groups.flatMap((g) => g.items.map((item) => ({ id: 'type.' + item.id, group: 'Diagram types', title: `About: ${item.title}${item.tag ? ` (${item.tag})` : ''}`, sub: 'What it is for, and how it is written', run: () => openTemplates({ item }) }))),
    ...QUESTION_ITEMS.map((item) => ({ id: item.key, group: 'Diagram types', title: `Which diagram: ${item.title}`, sub: 'One case in several types, compared', run: () => openTemplates({ item }) })),
    ...LIBRARY.slice(1).filter((tab) => tab.id !== 'questions').flatMap((tab) => tab.groups.flatMap((g) => g.items.map((item) =>
      ({ id: item.key, group: 'Patterns', title: (item.isAnti ? 'Anti-pattern: ' : 'Pattern: ') + item.title, sub: tab.label, run: () => openTemplates({ item }) })))),

    { id: 'help.offline', group: 'Help', title: 'Offline check', sub: 'What is included, and what needs a connection', run: openReady },
    { id: 'help.about', group: 'Help', title: 'About MermaiDaC', sub: 'Licence and source code', run: openAbout }
  ];
  const COMMAND_BY_ID = new Map(COMMANDS.map((c) => [c.id, c]));

  function runCommand(id) {
    const c = COMMAND_BY_ID.get(id);
    if (c) c.run();
  }

  // Substring matches rank first; otherwise fall back to an in-order character match.
  const WORD_START = /[\s:/(-]/;
  function fuzzy(query, text) {
    const q = query.toLowerCase();
    const t = text.toLowerCase();
    const at = t.indexOf(q);
    if (at !== -1) {
      const idx = [];
      for (let i = 0; i < q.length; i++) idx.push(at + i);
      return { score: 1000 + (at === 0 || WORD_START.test(t[at - 1]) ? 100 : 0) - at - t.length * 0.2, idx };
    }
    const compact = q.replace(/\s+/g, '');
    if (!compact) return null;
    const idx = [];
    let score = 0;
    let qi = 0;
    let last = -2;
    for (let i = 0; i < t.length && qi < compact.length; i++) {
      if (t[i] !== compact[qi]) continue;
      score += (i === last + 1 ? 12 : 3) + (i === 0 || WORD_START.test(t[i - 1]) ? 9 : 0);
      idx.push(i);
      last = i;
      qi++;
    }
    return qi === compact.length && score >= compact.length * 5 ? { score: score - t.length * 0.2, idx } : null;
  }

  function markMatches(text, idx) {
    if (!idx || !idx.length) return esc(text);
    const hits = new Set(idx);
    let out = '';
    for (let i = 0; i < text.length; i++) out += hits.has(i) ? `<mark>${esc(text[i])}</mark>` : esc(text[i]);
    return out;
  }

  const cmdModal = $('modal-cmd');
  const cmdInput = $('cmd-input');
  const cmdList = $('cmd-list');
  let cmdResults = [];
  let cmdIndex = 0;

  function renderPalette() {
    const q = cmdInput.value.trim();
    const available = COMMANDS.filter((c) => !c.when || c.when());
    if (!q) {
      cmdResults = available.map((c) => ({ c, idx: null }));
    } else {
      const scored = [];
      for (const c of available) {
        const m = fuzzy(q, c.title);
        if (m) { scored.push({ c, idx: m.idx, score: m.score }); continue; }
        const alt = fuzzy(q, `${c.group} ${c.sub || ''}`);
        if (alt) scored.push({ c, idx: null, score: alt.score - 600 });
      }
      scored.sort((a, b) => b.score - a.score);
      cmdResults = scored.slice(0, 50);
    }
    cmdIndex = 0;
    if (!cmdResults.length) {
      cmdList.innerHTML = `<div class="cmd-empty">No commands match “${esc(q)}”</div>`;
      cmdInput.removeAttribute('aria-activedescendant');
      return;
    }
    let html = '';
    let group = null;
    cmdResults.forEach(({ c, idx }, i) => {
      if (!q && c.group !== group) {
        group = c.group;
        html += `<div class="cmd-group" role="presentation">${esc(group)}</div>`;
      }
      const sub = c.sub || (q ? c.group : '');
      html += `<button type="button" class="cmd" role="option" id="cmd-opt-${i}" data-i="${i}" tabindex="-1" aria-selected="${i === 0}">`
        + `<span class="cmd-title">${markMatches(c.title, idx)}</span>`
        + (sub ? `<span class="cmd-sub">${esc(sub)}</span>` : '')
        + '<span class="cmd-r">'
        + (c.active && c.active() ? icon('check', 'ic-sm') : '')
        + (c.keys ? `<kbd>${esc(fmtKeys(c.keys))}</kbd>` : '')
        + '</span></button>';
    });
    cmdList.innerHTML = html;
    cmdList.scrollTop = 0;
    cmdInput.setAttribute('aria-activedescendant', 'cmd-opt-0');
  }

  function selectCommand(i, scroll) {
    if (!cmdResults.length) return;
    const prev = $('cmd-opt-' + cmdIndex);
    if (prev) prev.setAttribute('aria-selected', 'false');
    cmdIndex = (i + cmdResults.length) % cmdResults.length;
    const next = $('cmd-opt-' + cmdIndex);
    if (!next) return;
    next.setAttribute('aria-selected', 'true');
    cmdInput.setAttribute('aria-activedescendant', next.id);
    if (scroll) {
      if (cmdIndex === 0) cmdList.scrollTop = 0;
      else next.scrollIntoView({ block: 'nearest' });
    }
  }

  function closePalette() { closeModal(cmdModal); }

  function openPalette() {
    if (modals.length) return;
    cmdInput.value = '';
    renderPalette();
    openModal(cmdModal, cmdInput, closePalette);
  }

  function runSelectedCommand() {
    const hit = cmdResults[cmdIndex];
    if (!hit) return;
    closePalette();
    hit.c.run();
  }

  cmdInput.addEventListener('input', renderPalette);
  cmdInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); selectCommand(cmdIndex + 1, true); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); selectCommand(cmdIndex - 1, true); }
    else if (e.key === 'Home' && !cmdInput.value) { e.preventDefault(); selectCommand(0, true); }
    else if (e.key === 'End' && !cmdInput.value) { e.preventDefault(); selectCommand(cmdResults.length - 1, true); }
    else if (e.key === 'Enter') { e.preventDefault(); runSelectedCommand(); }
  });
  cmdList.addEventListener('pointermove', (e) => {
    const row = e.target instanceof Element ? e.target.closest('.cmd') : null;
    if (row && Number(row.dataset.i) !== cmdIndex) selectCommand(Number(row.dataset.i), false);
  });
  cmdList.addEventListener('click', (e) => {
    const row = e.target instanceof Element ? e.target.closest('.cmd') : null;
    if (!row) return;
    cmdIndex = Number(row.dataset.i);
    runSelectedCommand();
  });

  /* ============================================================
     WIRING
     ============================================================ */
  bindPopover($('doc-btn'), $('menu-file'), { beforeOpen: () => { $('mi-revert').disabled = !isDirty(); $('mi-diagrams').hidden = !state.block; $('mi-replace').hidden = !window.showOpenFilePicker; } });
  bindPopover($('btn-export'), $('pop-export'), { align: 'end', beforeOpen: updateExportMeta });
  bindPopover($('btn-text'), $('pop-text'), { align: 'end' });
  bindPopover($('btn-style'), $('pop-style'), {
    align: 'end',
    beforeOpen: () => {
      sampleSwatches();
      const fromSource = sourceTheme(code.value);
      const note = $('theme-note');
      note.hidden = !fromSource;
      if (fromSource) note.textContent = `This diagram sets its own theme (“${fromSource}”) in its source, which overrides the choice here.`;
    }
  });

  // Menu rows run a command and close the menu.
  for (const el of document.querySelectorAll('.pop')) {
    el.addEventListener('click', (e) => {
      const item = e.target instanceof Element ? e.target.closest('[data-cmd]') : null;
      if (!item || item.disabled) return;
      closePopover();
      runCommand(item.dataset.cmd);
    });
  }

  themeGrid.innerHTML = THEMES.map((t) =>
    `<button type="button" class="theme-opt" role="radio" data-theme="${t.id}"><span class="swatch"></span><span>${esc(t.label)}</span></button>`
  ).join('');
  themeGrid.addEventListener('click', (e) => {
    const btn = e.target instanceof Element ? e.target.closest('.theme-opt') : null;
    if (btn && btn.dataset.theme !== state.theme) setTheme(btn.dataset.theme);
  });

  buildSeg($('seg-layout'), LAYOUTS, () => state.layout, setLayout);
  buildSeg($('seg-focus'), [{ value: 'up', label: 'Upstream', tip: 'What leads to it' }, { value: 'both', label: 'Both' }, { value: 'down', label: 'Downstream', tip: 'What it leads to' }],
    () => (focus ? focus.dir : 'both'), (dir) => setFocus({ ...focus, dir }));
  buildSeg($('seg-look'), LOOKS, () => state.look, setLook);
  buildSeg($('seg-engine'), LAYOUT_ENGINES, () => state.engine, setEngine);
  buildSeg($('seg-grid'), GRIDS, () => state.grid, setGrid);
  buildSeg($('seg-scale'), [1, 2, 3, 4].map((n) => ({ value: n, label: n + '×' })), () => state.pngScale, setPngScale);
  buildSeg($('seg-bg'), [{ value: 'solid', label: 'Canvas' }, { value: 'transparent', label: 'Transparent' }], () => state.exportBg, setExportBg);
  buildSeg($('seg-charset'), CHARSETS, () => state.charset, setCharset);
  buildSeg($('seg-flow'), TEXT_FLOWS, () => texted.flow, (way) => fillText(way));

  $('cmd-btn').addEventListener('click', openPalette);
  $('btn-templates').addEventListener('click', () => openTemplates());
  $('empty-templates').addEventListener('click', () => openTemplates({ tab: 'templates' }));
  $('btn-save').addEventListener('click', () => saveInTurn());
  $('btn-theme').addEventListener('click', toggleUiTheme);
  $('btn-copy-source').addEventListener('click', copySource);
  $('font-dec').addEventListener('click', () => setFontSize(state.fontSize - 1));
  $('font-inc').addEventListener('click', () => setFontSize(state.fontSize + 1));
  $('sw-wrap').addEventListener('click', toggleWrap);
  $('sw-html').addEventListener('click', toggleHtmlLabels);
  $('sw-names').addEventListener('click', toggleNameCheck);

  for (const k of document.querySelectorAll('kbd[data-keys]')) k.textContent = fmtKeys(k.dataset.keys);

  /* ---------- Global shortcuts ---------- */
  // Alt shortcuts match on the physical key: on macOS, Option changes the character produced.
  const ALT_SHORTCUTS = {
    Digit1: () => setLayout('split'),
    Digit2: () => setLayout('code'),
    Digit3: () => setLayout('preview'),
    Digit0: () => fitView({ cap: 4 }),
    Enter: showInDiagram,
    KeyR: () => editShape('name'),
    KeyL: () => editShape('label'),
    KeyU: nextUse,
    KeyO: toggleOutline,
    KeyV: toggleReview,
    KeyG: toggleCompare,
    KeyW: whatIfItFails,
    KeyB: whatBreaksIt,
    KeyA: () => openDecisions(),
    KeyP: () => openProject(),
    KeyI: () => toggleFocus(),
    KeyC: () => editShape('connect'),
    KeyT: refactorArrow,
    KeyK: openCheckpoints,
    Delete: () => deleteShape(),
    PageDown: () => stepDiagram(1),
    PageUp: () => stepDiagram(-1),
    KeyN: newFile,
    KeyZ: toggleWrap
  };

  window.addEventListener('keydown', (e) => {
    const mod = isMac ? e.metaKey : e.ctrlKey;
    const key = e.key.toLowerCase();

    if (e.key === 'Escape') {
      if (pop) { closePopover(true); return; }
      const top = modals[modals.length - 1];
      if (top && top.dismiss) top.dismiss();
      else if (!top && !picked && focus) setFocus(null);
      else if (!top && !picked && chosenBefore) pickBefore('');
      else if (!top && !picked && failing) endFailure();
      else if (!top && !picked && isDeciding) closeDecisions();
      else if (!top && !picked && isInProject) closeProject();
      else if (!top) unlinkRows();
      return;
    }

    if (mod && !e.altKey && !e.shiftKey && key === 'k') {
      e.preventDefault();
      if (isModalOpen(cmdModal)) closePalette();
      else openPalette();
      return;
    }

    // Never let the browser's own save / open dialogs take over.
    const fileKey = mod && !e.altKey && (key === 's' || (key === 'o' && !e.shiftKey));
    if (fileKey) e.preventDefault();
    // Ctrl+O still opens a file from the start screen, as it says.
    if (fileKey && key === 'o' && onlyStartOpen()) { closeStart(); openFile(); return; }
    if (modals.length) return;

    if (fileKey) {
      closePopover();
      if (key === 'o') openFile();
      else if (e.shiftKey) saveAsInTurn();
      else saveInTurn();
      return;
    }
    if (e.key === 'F2') { e.preventDefault(); startRename(); return; }
    if (e.key === 'F8' && !mod && !e.altKey) { e.preventDefault(); closePopover(); stepProblem(e.shiftKey ? -1 : 1); return; }
    if (e.altKey && !mod && !e.shiftKey && ALT_SHORTCUTS[e.code]) {
      e.preventDefault();
      closePopover();
      ALT_SHORTCUTS[e.code]();
    }
  });

  /* ============================================================
     BOOT
     ============================================================ */
  // The mode is kept on its own as well: the page needs it before anything is painted, long before it reads the draft.
  function showMode() {
    if (document.documentElement.getAttribute('data-ui-theme') === state.uiTheme) return;
    document.documentElement.setAttribute('data-ui-theme', state.uiTheme);
    try { localStorage.setItem(MODE_KEY, state.uiTheme); } catch (_) { /* the next start finds it in the draft */ }
  }

  function showSettings() {
    showMode();
    workspaceEl.dataset.layout = state.layout;
    applyTypography();
    setSplit(state.split, false);
    applyCanvasLook();
    syncControls();
    renderEditor();
    updateDocMeta();
    applyView();
    syncOutline();
  }

  async function boot() {
    // Whatever keeps Mermaid, the text can be edited without it. A message on the loading screen stays.
    setTimeout(() => { if (!document.querySelector('.splash.is-stuck')) endSplash(); }, SPLASH_LIMIT);
    await recoverDraft();
    code.readOnly = false;   // what was typed before would be lost
    showLoaded(.75);
    showSettings();
    saveState();   // shows straight away whether this browser can keep the draft
    recoverLink();
    showAside();

    code.setSelectionRange(0, 0);

    startMermaid();

    code.focus({ preventScroll: true });
    const isReloading = !!(history.state && history.state.isReloading);
    if (isReloading) history.replaceState({ ...history.state, isReloading: false }, '');
    if (state.showStart && !isReloading) openStart();
  }
  boot().catch(reportError);   // the loading screen shows it
})();
