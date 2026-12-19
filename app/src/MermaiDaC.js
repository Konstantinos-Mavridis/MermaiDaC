/*! MermaiDaC - Copyright (C) 2026 Konstantinos Mavridis - SPDX-License-Identifier: AGPL-3.0-only */
(() => {
  'use strict';

  const VERSION = '2.3.0';   // a release's tag must match it: v2.3.0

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
    const wrapped = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
    wrapped.flush = (...args) => { clearTimeout(t); fn(...args); };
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

  const BLANK_DOC = `flowchart TD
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
      code: `railroad-ebnf-beta
title "Signed number"
number = sign? digit+ ("." digit+)? ;
sign = "+" | "-" ;
digit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" ;`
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
      id: 'layout-tidy', tag: 'Tidy tree', title: 'Product Plan as a Tidy Tree',
      desc: 'A mindmap laid out as a compact tree.',
      code: `---
config:
  layout: tidy-tree
---
mindmap
  root((Product))
    Discover
      Interviews
      Analytics
    Build
      Design
      Code
      Test
    Launch
      Docs
      Marketing`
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
  // family lists still appears, under "More".
  const TEMPLATE_GROUPS = [
    { label: 'Flowcharts', ids: ['flowchart', 'icons-math', 'layout-elk', 'layout-grid', 'sketch', 'swimlane'] },
    { label: 'Behaviour & interaction', ids: ['sequence', 'zenuml', 'state', 'journey', 'usecase', 'agentflow'] },
    { label: 'Structure & data', ids: ['class', 'er', 'requirement', 'c4', 'architecture', 'block', 'packet', 'json', 'yaml'] },
    { label: 'Hierarchies', ids: ['mindmap', 'layout-tidy', 'tree', 'treemap'] },
    { label: 'Time & change', ids: ['gantt', 'timeline', 'kanban', 'gitgraph', 'eventmodeling'] },
    { label: 'Charts', ids: ['pie', 'xychart', 'quadrant', 'sankey', 'radar', 'venn'] },
    { label: 'Strategy & specialist', ids: ['wardley', 'cynefin', 'ishikawa', 'railroad'] }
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
    { value: 'tidy-tree', label: 'Tidy tree', tip: 'Compact trees, for mindmaps and the like' }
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
    { value: 'unicode', label: 'Unicode', tip: 'Box-drawing characters' },
    { value: 'ascii', label: 'ASCII', tip: 'Plain + - | characters' }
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
  const DEFAULT_SPLIT = 42;
  const state = {
    fileName: 'diagram.mmd',
    fileHandle: null,
    fileId: '',                 // where the link to that file is kept for the next visit
    fromFile: false,            // the document is a file on disk, whether or not it can be written to
    recovered: false,           // the link is from an earlier visit and hasn't been used since
    linkLost: '',               // why the file can't be saved to: 'unavailable', 'denied' or 'missing'
    savedText: DEFAULT_DOC,     // what the file on disk (or the pristine template) contains
    savedToDisk: false,
    copiedText: null,           // what is known to be in a copy: written to a file, or downloaded and seen by the user
    downloadedText: null,       // what was last handed to the browser to download, which may not have arrived
    downloadedName: '',
    uiTheme: document.documentElement.getAttribute('data-ui-theme') === 'light' ? 'light' : 'dark',
    // The diagram theme chosen for each mode, and the one in use: themes[uiTheme].
    themes: { light: 'redux-color', dark: 'redux-dark-color' },
    theme: 'redux-dark-color',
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

  const appEl = $('app');
  const code = $('code');
  const oneOf = (list, value, fallback) => (list.some((o) => o.value === value) ? value : fallback);

  function loadState() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (_) { /* storage unavailable */ }
    if (!s || typeof s !== 'object') { code.value = DEFAULT_DOC; return; }
    state.returning = typeof s.code === 'string';
    code.value = typeof s.code === 'string' ? s.code : DEFAULT_DOC;
    state.savedText = typeof s.lastSavedContent === 'string' ? s.lastSavedContent : code.value;
    if (typeof s.fileName === 'string' && s.fileName.trim()) state.fileName = s.fileName;
    if (typeof s.fileId === 'string') state.fileId = s.fileId;
    state.fromFile = s.fromFile === true;
    state.savedToDisk = s.savedToDisk === true;
    // Whether it arrived is as open after a restart as before.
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

  // Where the draft stands: 'pending' (about to be saved), 'saved', 'failed' (no room for it)
  // or 'unavailable' (this browser gives the page no storage).
  let draft = 'pending';
  const draftFailing = () => draft === 'failed' || draft === 'unavailable';

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        code: code.value,
        lastSavedContent: state.savedText,
        fileName: state.fileName,
        fileId: state.fileId,
        fromFile: state.fromFile,
        savedToDisk: state.savedToDisk,
        unsureDownload: isDownloadUnsure() ? state.downloadedName : '',
        uiTheme: state.uiTheme,
        mermaidTheme: state.theme,
        mermaidThemes: state.themes,
        look: state.look,
        layoutEngine: state.engine,
        htmlLabels: state.htmlLabels,
        nameCheck: state.nameCheck,
        ignoredNames: state.ignoredNames,
        textCharset: state.charset,
        pattern: state.grid,
        layoutMode: state.layout,
        splitPercent: state.split,
        fontSize: state.fontSize,
        wordWrap: state.wrap,
        pngScale: state.pngScale,
        exportBg: state.exportBg,
        outline: state.outline,
        showStart: state.showStart
      }));
      draft = 'saved';
    } catch (err) {
      draft = storageIsFull(err) ? 'failed' : 'unavailable';
    }
    showDraftState();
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
    saveStateSoon();
  }
  window.addEventListener('pagehide', () => saveStateSoon.flush());
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveStateSoon.flush(); });
  // There may be room again after a visit to another tab or to the browser's settings.
  window.addEventListener('focus', () => { if (draftFailing()) saveStateSoon.flush(); });
  window.addEventListener('beforeunload', (e) => {
    saveStateSoon.flush();
    if (draftFailing() && (isDirty() || isDownloadUnsure()) && !isSafeElsewhere() && code.value.trim()) { e.preventDefault(); e.returnValue = ''; }
  });

  const isDirty = () => code.value !== state.savedText;
  // The browser doesn't tell a page whether a download was blocked, cancelled or finished.
  const isDownloadUnsure = () => code.value === state.downloadedText && code.value !== state.copiedText;
  // The text in the editor is certainly in a file or a copy as well.
  const isSafeElsewhere = () => code.value === state.copiedText || (state.savedToDisk && !isDirty() && !isDownloadUnsure());

  const DRAFT_STATES = {
    pending: { label: 'Saving draft…', tip: 'Your work is kept in this browser automatically' },
    saved: { label: 'Draft saved locally', tip: 'Your work is kept in this browser automatically' },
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
    const el = $('st-save');
    el.className = 'st-save ' + draft;
    el.dataset.tip = s.tip;
    el.lastElementChild.textContent = s.label;
    const notice = $('draft-notice');
    const show = draftFailing() && !isSafeElsewhere();
    const unsure = isDownloadUnsure();
    const title = unsure ? 'Check your download' : s.title;
    const text = unsure
      ? `Is “${state.downloadedName}” in your downloads? The browser doesn’t say whether a download was blocked or cancelled, and this draft is not saved anywhere else.`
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
  function confirmDialog({ title, body, ok = 'Discard' }) {
    return new Promise((resolve) => {
      const okBtn = $('confirm-ok');
      const cancelBtn = $('confirm-cancel');
      $('confirm-title').textContent = title;
      $('confirm-body').textContent = body;
      okBtn.textContent = ok;
      const done = (value) => {
        okBtn.onclick = cancelBtn.onclick = null;
        closeModal(confirmEl);
        resolve(value);
      };
      okBtn.onclick = () => done(true);
      cancelBtn.onclick = () => done(false);
      openModal(confirmEl, cancelBtn, () => done(false));
    });
  }

  // Resolves true when it is safe to replace the editor content: without a question only when a copy
  // is known to be in a file. The draft in this browser doesn't count, as it is replaced too.
  async function confirmDiscard(action) {
    if (!code.value.trim()) return true;
    if (isDownloadUnsure()) {
      const isThere = await confirmDialog({
        title: `Is “${state.downloadedName}” in your downloads?`,
        body: `The browser doesn’t say whether a download was blocked or cancelled. ${action} will replace this diagram, and this may be the only copy.`,
        ok: 'It’s there, go on'
      });
      if (isThere) confirmDownload();
      return isThere;
    }
    const isGone = state.linkLost === 'missing' && !isSafeElsewhere();
    if (!isDirty() && !isGone) return true;
    return confirmDialog({
      title: isGone ? 'Discard this diagram?' : 'Discard unsaved changes?',
      body: isGone
        ? `The file of “${state.fileName}” is no longer where it was. ${action} will replace this diagram, and this may be the only copy.`
        : `“${state.fileName}” has edits that are not saved to a file. ${action} will replace them.`,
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
    markErrorRow();
    updateCursor();
  }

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
    canvasEl.dataset.grid = state.grid;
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
    shown = null;
    hasDiagram = false;
    diagram.w = diagram.h = 0;
    errorLine = null;
    markErrorRow();
    setBusy(false);
    canvasEl.classList.remove('is-stale');
    emptyMsg.hidden = false;
    errorMsg.hidden = true;
    staleEl.hidden = true;
    problemEl.hidden = true;
    typeChip.textContent = 'Empty';
    setLive('idle', 'Waiting for input');
    $('st-dims').textContent = '';
    $('st-time').textContent = '';
    updateExportMeta();
  }

  function showDiagram(result, elapsed, lookalikes) {
    outEl.innerHTML = result.svg;
    if (typeof result.bindFunctions === 'function') result.bindFunctions(outEl);
    const svg = outEl.querySelector('svg');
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
    diagram.w = w;
    diagram.h = h;
    hasDiagram = true;
    errorLine = null;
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
  }

  // Mermaid renders anyway when it ignores or replaces part of a diagram, and says so in
  // `warnings`. List them in the problem panel, in amber, so a dropped setting isn't silent.
  // Mermaid 13.0.0 repeats ICON_NOT_RENDERED under its old code, as a note for developers.
  const DUPLICATE_WARNINGS = new Set(['ICON_UNAVAILABLE']);
  const MAX_PAIRS = 5;
  let warned = [];        // Mermaid's warnings about the diagram on the canvas
  let pairs = [];         // look-alike names in it, without those the user ignores
  let nextPair = 0;
  const pairKey = (p) => [p.suspect.name, p.other.name].sort().join('\n');

  function showWarnings(warnings, lookalikes) {
    warned = [...new Set((warnings || [])
      .filter((w) => !(w && DUPLICATE_WARNINGS.has(w.code)))
      .map((w) => String((w && w.message) || w)))];
    // Null when the names weren't compared: what was said about those still there stands.
    pairs = (lookalikes || pairs.filter((p) => [p.suspect, p.other].every((n) => shown.src.includes(n.name))))
      .filter((p) => !state.ignoredNames.includes(pairKey(p)));
    nextPair = 0;
    const msgs = [...warned, ...pairs.slice(0, MAX_PAIRS).map((p) =>
      `“${p.suspect.name}” (line ${p.suspect.line}) looks like “${p.other.name}” (line ${p.other.line}), but they are separate ${p.noun}. Is one a typo?`)];
    if (pairs.length > MAX_PAIRS) msgs.push(`${pairs.length - MAX_PAIRS} more names look alike`);
    const count = warned.length + pairs.length;
    $('problem-ignore').hidden = !pairs.length;
    if (!count) {
      problemEl.hidden = true;
      setLive('ok', 'Live');
      return;
    }
    const title = [
      warned.length && `Mermaid: ${warned.length} warning${warned.length === 1 ? '' : 's'}`,
      pairs.length && `${pairs.length} possible typo${pairs.length === 1 ? '' : 's'}`
    ].filter(Boolean).join(' · ');
    const body = msgs.map((m) => '• ' + m).join('\n');
    problemEl.classList.add('is-warn');
    // Only touch the text when it changes: the panel is a live region.
    if ($('problem-title').textContent !== title) $('problem-title').textContent = title;
    if ($('problem-body').textContent !== body) $('problem-body').textContent = body;
    $('problem-line').hidden = !pairs.length;
    if (pairs.length) $('problem-line').textContent = `Line ${pairs[0].suspect.line}`;
    problemEl.hidden = false;
    setLive('ok', `Live · ${count} warning${count === 1 ? '' : 's'}`);
  }

  // Selects the doubtful name, then offers the next one.
  function showPair() {
    const p = pairs[nextPair];
    if (!p) return;
    if (state.layout === 'preview') setLayout('split');
    jumpToLine(p.suspect.line);
    const { start, end } = p.suspect;
    if (code.value.slice(start, end).includes(p.suspect.name)) code.setSelectionRange(start, end);
    nextPair = (nextPair + 1) % pairs.length;
    $('problem-line').textContent = `Line ${pairs[nextPair].suspect.line}`;
  }

  function ignorePairs() {
    const ignored = pairs.slice(0, MAX_PAIRS).map(pairKey);
    state.ignoredNames = [...new Set([...state.ignoredNames, ...ignored])];
    persist();
    showWarnings(warned, pairs);
    toast('These names won’t be pointed out again in this diagram', 'info');
  }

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
  const MAX_NAMES = 1000;

  // Is one word the other with a single slip: two letters swapped, or one wrong, missing or extra?
  // The first and last letters must agree unless they were swapped, because pairs such as
  // Order/Orders, Create/Created and Sender/Render are usually meant.
  function isOneSlip(a, b) {
    if (a.length > b.length) [a, b] = [b, a];
    if (a.length < 4 || b.length - a.length > 1) return false;
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    if (a.length === b.length) {
      if (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)) return true;
      return a.length >= 5 && i > 0 && i < a.length - 1 && a.slice(i + 1) === b.slice(i + 1);
    }
    return a.length >= 5 && i > 0 && i < a.length && a.slice(i) === b.slice(i + 1);
  }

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

  // `symbols` are the names Mermaid found in `src`, and where.
  function findLookalikes(src, type, symbols) {
    const known = NAMED_NODES[type];
    if (!known) return [];
    const [kinds, noun] = known;
    const names = new Map();
    for (const { name, kind, range } of symbols) {
      if (!kinds.includes(kind) || !name || !range) continue;
      let n = names.get(name);
      if (!n) {
        if (names.size >= MAX_NAMES) break;
        names.set(name, n = { name, start: range.start, end: range.end, uses: 0, declared: false });
      }
      n.uses++;
      n.declared = n.declared || kind === 'subgraph' || isDeclared(src, range.start, range.end, type);
    }

    const found = new Map();
    const compare = (groups, alike) => {
      for (const group of groups.values()) {
        for (let i = 0; i < group.length; i++) {
          for (let j = i + 1; j < group.length; j++) {
            const [a, b] = [group[i], group[j]];
            if ((a.n.declared && b.n.declared) || !alike(a, b)) continue;
            // The doubtful one is the one never declared, or used less, or that comes later.
            const doubt = (a.n.declared - b.n.declared) || (a.n.uses - b.n.uses) || (b.n.start - a.n.start);
            const [suspect, other] = doubt < 0 ? [a.n, b.n] : [b.n, a.n];
            const pair = { suspect, other, noun };
            found.set(pairKey(pair), pair);
          }
        }
      }
    };
    const put = (groups, key, item) => { if (groups.has(key)) groups.get(key).push(item); else groups.set(key, [item]); };
    const folded = new Map();
    const butOneWord = new Map();   // names that agree in every word except the one left out
    for (const n of names.values()) {
      const fold = foldName(n.name);
      if (fold.length >= 4) put(folded, fold, { n });
      const words = nameWords(n.name);
      words.forEach((word, i) => {
        if (word.length >= 4 && /\p{L}/u.test(word)) put(butOneWord, words.map((w, k) => (k === i ? '\n' : w)).join('\t'), { n, word });
      });
    }
    compare(folded, () => true);
    compare(butOneWord, (a, b) => isOneSlip(a.word, b.word));

    const lineAt = (at) => src.slice(0, at).split('\n').length;
    for (const p of found.values()) for (const n of [p.suspect, p.other]) n.line = n.line || lineAt(n.start);
    return [...found.values()].sort((p, q) => p.suspect.start - q.suspect.start);
  }

  function showRenderError(err, src) {
    const info = describeError(err, src);
    errorLine = info.line;
    errorRange = info.range;
    markErrorRow();
    problemEl.classList.remove('is-warn');
    $('problem-ignore').hidden = true;

    $('problem-title').textContent = info.title;
    $('problem-body').textContent = info.detail;
    const lineBtn = $('problem-line');
    lineBtn.hidden = !info.line;
    lineBtn.textContent = `Line ${info.line}`;
    problemEl.hidden = false;

    setLive('error', info.line ? `Error on line ${info.line}` : 'Error');
    emptyMsg.hidden = true;
    $('st-time').textContent = '';
    if (hasDiagram) {
      // Keep the last good render visible so the canvas doesn't flash while typing.
      canvasEl.classList.add('is-stale');
      errorMsg.hidden = true;
      staleEl.hidden = false;
      $('stale-text').textContent = info.title + (info.line ? ` on line ${info.line}` : '') + ' — showing the last valid render';
    } else {
      outEl.innerHTML = '';
      shown = null;
      diagram.w = diagram.h = 0;
      canvasEl.classList.remove('is-stale');
      staleEl.hidden = true;
      errorMsg.hidden = false;
      $('canvas-error-title').textContent = info.title;
      $('canvas-error-text').textContent = info.summary;
      const btn = $('canvas-error-btn');
      btn.hidden = !info.line;
      btn.textContent = `Go to line ${info.line}`;
      $('st-dims').textContent = '';
      updateExportMeta();
    }
    try { typeChip.textContent = diagramLabel(mermaid.detectType(src)); } catch (_) { typeChip.textContent = 'Unknown'; }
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
    const compareNames = (type) => findLookalikes(src, type, parsed.symbols || []);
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
    shown = { ...input, parsed, type: result.diagramType };
    showDiagram(result, elapsed, lookalikes);
  }

  // On the page, the wait grows with how long the diagram takes, so that slow ones don't follow each
  // other. In a worker they hold up nothing and can be stopped, so it is only for a pause in typing.
  function scheduleRender() {
    clearTimeout(renderTimer);
    const wait = isForDrawer(code.value, chosenConfig()) ? clamp(lastDrawerMs * 0.2, 120, 400) : clamp(lastRenderMs * 0.6, 120, 500);
    renderTimer = setTimeout(renderDiagram, wait);
  }

  /* ============================================================
     DRAWING IN A WORKER — so that it can be stopped
     ============================================================ */
  // On the page, a drawing that has begun holds up everything else until it is done, which can take
  // seconds. A worker draws beside the page, and can be ended at any time. It gives the same drawing,
  // character for character. Small diagrams are drawn faster than it is worth the trip.
  const DRAWER_FROM = 2000;   // characters, or any with ELK
  const PATIENCE = 200;       // milliseconds that a drawing goes on when no other follows in a worker
  const COLD_START = 1500;    // milliseconds that a new worker is behind one that has drawn before
  const SPARE_FOR = 60000;    // milliseconds that a spare worker is kept
  let engineSources = null;   // address: text, of Mermaid's modules in a built page, until they are linked
  let spare = null;           // a second one, like `drawer`, while drawings take long
  let spareTimer = 0;
  let lastDrawerMs = 0;       // what the last drawing in a worker took
  let drawerSetup = null;     // what a worker needs to start
  let drawer = null;          // the one that is open: { worker, ready, busy: { id, job, since, over, finish } }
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
          warnings: (warnings || []).map((w) => ({ code: w && w.code, message: String((w && w.message) || w) })),
          parsed: { ast, symbols, model: { edges: model && model.edges } }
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

  // The open one, or else the spare, or a new one.
  function openDrawer() {
    if (!drawer) { drawer = spare || makeDrawer(); spare = null; }
    return drawer;
  }

  function giveTo(own, id, src, config, job) {
    let finish;
    const over = new Promise((done) => { finish = done; });
    own.busy = { id, job, since: performance.now(), over, finish };
    own.worker.postMessage({ id, src, config });
    return own.busy;
  }

  function makeDrawer() {
    const own = { worker: null, ready: null, busy: null };
    own.ready = (async () => {
      drawerSetup = drawerSetup || (engineSources ? cutModules() : Promise.resolve({ entry: new URL(ENGINE_SRC, location.href).href, recipe: [] }));
      const setup = { ...await drawerSetup, packs: ICON_PACKS };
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
            if (data.svg && data.id !== 'ms-warm') lastDrawerMs = data.ms;
            const { job, finish } = own.busy;
            finish();
            own.busy = null;
            if (drawing && drawing === job) drawing.resolve(data.svg ? data : null);
          }
        };
        worker.onerror = (e) => {
          e.preventDefault();
          reject(new Error(e.message));
          if (drawer === own) drawer = null;
          if (spare === own) spare = null;
          if (!own.busy) return;
          const { job, finish } = own.busy;
          finish();
          own.busy = null;
          if (drawing && drawing === job) drawing.resolve(null);
        };
        worker.postMessage({ setup });
      });
      URL.revokeObjectURL(url);
    })();
    own.ready.catch(() => { drawerFails = true; if (drawer === own) drawer = null; if (spare === own) spare = null; });
    return own;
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
          const own = openDrawer();
          await own.ready;
          if (drawing !== job || drawer !== own) continue;
          if (own.busy) {
            // An outdated drawing is in the way. With little left to do, it is done before another
            // worker would have caught up. With more, it is stopped as soon as another one is warm.
            if (timeLeft(own.busy) <= COLD_START) {
              await Promise.race([own.busy.over, new Promise((resolve) => setTimeout(resolve, 100))]);
              continue;
            }
            const next = prepareSpare(src, config);
            await Promise.race([own.busy.over, next.isWarm]);
            if (drawing === job && drawer === own && own.busy && spare === next) { closeDrawer(own); openDrawer(); }
            continue;
          }
          const given = giveTo(own, id, src, config, job);
          setTimeout(() => { if (own.busy === given) prepareSpare(src, config); }, COLD_START);
          return;
        }
      };
      send().catch(() => job.resolve(null));
    });
  }

  // As long as the last drawing took is the best guess. One that has taken longer may take as long again.
  function timeLeft(job) {
    const spent = performance.now() - job.since;
    return spent < lastDrawerMs ? lastDrawerMs - spent : spent;
  }

  // Ends a worker, also in the middle of a drawing.
  function closeDrawer(own) {
    if (own.worker) own.worker.terminate();
    if (drawer === own) drawer = null;
    if (spare === own) spare = null;
    const job = own.busy;
    own.busy = null;
    if (job) job.finish();
  }

  // Gives up the drawing that nobody waits for any more. When no other one follows in a worker, it is
  // ended after a moment.
  function stopDrawing() {
    if (!drawing) return;
    const stopped = drawing;
    drawing = null;
    const own = drawer;
    const job = own && own.busy;
    if (job) setTimeout(() => { if (own.busy === job && !drawing) closeDrawer(own); }, PATIENCE);
    stopped.reject(CANCELLED);
  }

  // A new worker takes most of a second to start and to load ELK, and is slow at first. While drawings
  // take really long, a second one is kept that has that behind it.
  function prepareSpare(src, config) {
    clearTimeout(spareTimer);
    spareTimer = setTimeout(() => { if (spare) closeDrawer(spare); }, SPARE_FOR);
    if (spare) return spare;
    const own = spare = makeDrawer();
    // Enough of a layout for the browser to have compiled what matters.
    const practice = 'flowchart LR\n' + Array.from({ length: 60 }, (_, i) => `  n${i} --> n${(i * 7 + 1) % 60} & n${(i * 7 + 14) % 60}`).join('\n');
    own.isWarm = own.ready.then(() => giveTo(own, 'ms-warm', practice, usesElk(src, config) ? { ...config, layout: 'elk' } : config).over);
    own.isWarm.catch(() => {});
    return own;
  }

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
    }
    const api = (await import(entry)).default;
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
    errorLine = null;
    markErrorRow();
    setBusy(false);
    canvasEl.classList.remove('is-stale');
    emptyMsg.hidden = true;
    staleEl.hidden = true;
    problemEl.hidden = true;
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
      renderDiagram();
      readEngineVersion();
      setTimeout(sampleSwatches, 1500);
    }, (err) => {
      mermaid = null;
      hasMermaid = false;
      showEngineMissing(err);
    });
  }
  // Shows the error's line, and selects exactly the text it is about when Mermaid said which.
  function showError() {
    if (!errorLine) return;
    if (state.layout === 'preview') setLayout('split');
    jumpToLine(errorLine);
    if (errorRange && errorRange.end <= code.value.length) code.setSelectionRange(errorRange.start, errorRange.end);
  }
  $('problem-line').addEventListener('click', () => (errorLine ? showError() : showPair()));
  $('problem-ignore').addEventListener('click', ignorePairs);
  $('canvas-error-btn').addEventListener('click', showError);
  staleEl.addEventListener('click', showError);
  liveEl.addEventListener('click', () => { if (liveEl.dataset.state === 'error') showError(); });
  $('problem-copy').addEventListener('click', () => copyText($('problem-body').textContent, problemEl.classList.contains('is-warn') ? 'Warnings copied' : 'Error copied'));

  function onInput() {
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

  function applyView() {
    stageEl.style.transform = `translate(${Math.round(view.x)}px, ${Math.round(view.y)}px) scale(${view.z})`;
    zoomLabel.textContent = Math.round(view.z * 100) + '%';
    let gs = 22 * view.z;
    while (gs < 14) gs *= 2;
    while (gs > 44) gs /= 2;
    canvasEl.style.setProperty('--gs', gs.toFixed(2) + 'px');
    canvasEl.style.setProperty('--gx', (((view.x % gs) + gs) % gs).toFixed(2) + 'px');
    canvasEl.style.setProperty('--gy', (((view.y % gs) + gs) % gs).toFixed(2) + 'px');
    placeTools();
  }

  function setView(x, y, z, animate) {
    cancelAnimationFrame(viewAnim);
    if (!animate || reducedMotion.matches) {
      view.x = x; view.y = y; view.z = z;
      applyView();
      return;
    }
    const from = { x: view.x, y: view.y, z: view.z };
    const t0 = performance.now();
    const step = (now) => {
      const p = clamp((now - t0) / 220, 0, 1);
      const k = 1 - Math.pow(1 - p, 3);
      view.x = from.x + (x - from.x) * k;
      view.y = from.y + (y - from.y) * k;
      view.z = from.z * Math.pow(z / from.z, k);
      applyView();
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
    const margin = Math.min(40, vw * 0.08, vh * 0.08);
    const z = clamp(Math.min((vw - margin * 2) / diagram.w, (vh - margin * 2) / diagram.h, view.cap), ZOOM_MIN, ZOOM_MAX);
    setView((vw - diagram.w * z) / 2, (vh - diagram.h * z) / 2, z, animate);
  }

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
    setView((viewportEl.clientWidth - diagram.w) / 2, (viewportEl.clientHeight - diagram.h) / 2, 1, true);
  }
  function panBy(dx, dy) {
    view.auto = false;
    setView(view.x + dx, view.y + dy, view.z, false);
  }

  viewportEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = viewportEl.getBoundingClientRect();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    zoomTo(view.z * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top, false);
  }, { passive: false });

  const pointers = new Map();
  let drag = null;   // single-pointer pan
  let pinch = null;  // two-pointer zoom

  function pinchState() {
    const [a, b] = [...pointers.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }

  viewportEl.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    if (e.button === 1) e.preventDefault();
    cancelAnimationFrame(viewAnim);
    viewportEl.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      drag = { px: e.clientX, py: e.clientY, x: view.x, y: view.y, moved: false };
    } else if (pointers.size === 2) {
      drag = null;
      pinch = pinchState();
    }
  });

  viewportEl.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pinch && pointers.size === 2) {
      const next = pinchState();
      const r = viewportEl.getBoundingClientRect();
      view.x += next.mx - pinch.mx;
      view.y += next.my - pinch.my;
      zoomTo(view.z * (next.d / pinch.d), next.mx - r.left, next.my - r.top, false);
      pinch = next;
    } else if (drag) {
      const dx = e.clientX - drag.px;
      const dy = e.clientY - drag.py;
      if (!drag.moved && Math.hypot(dx, dy) < 3) return;
      drag.moved = true;
      viewportEl.classList.add('panning');
      view.auto = false;
      view.x = drag.x + dx;
      view.y = drag.y + dy;
      applyView();
    }
  });

  function endPointer(e) {
    if (!pointers.delete(e.pointerId)) return;
    pinch = null;
    if (pointers.size === 1) {
      const [p] = [...pointers.values()];
      drag = { px: p.x, py: p.y, x: view.x, y: view.y, moved: true };
    } else {
      drag = null;
      viewportEl.classList.remove('panning');
    }
  }
  viewportEl.addEventListener('pointerup', (e) => {
    const isClick = drag && !drag.moved && pointers.size === 1 && e.button === 0;
    endPointer(e);
    // On a touch screen, focus would bring up the keyboard.
    if (isClick) showSource(shapeNear(e.clientX, e.clientY), e.pointerType !== 'touch');
  });
  viewportEl.addEventListener('pointercancel', endPointer);
  viewportEl.addEventListener('dblclick', (e) => {
    const id = shapeNear(e.clientX, e.clientY);
    if (id) editShape('', id);
    else fitView({ cap: 4 });
  });

  viewportEl.addEventListener('keydown', (e) => {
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
  });

  $('zoom-in').addEventListener('click', () => zoomBy(1.25));
  $('zoom-out').addEventListener('click', () => zoomBy(0.8));
  $('zoom-fit').addEventListener('click', () => fitView({ cap: 4 }));
  zoomLabel.addEventListener('click', zoomActual);

  new ResizeObserver(() => { if (view.auto) fitView({ animate: false }); }).observe(viewportEl);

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
  function sourceMapper() {
    const was = shown.src;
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

  // Links are thin, so one close to the pointer counts, on empty canvas or in the group it belongs to.
  const isLink = (id) => /^\w+:.+>/.test(id);   // such as e:A>B
  function shapeNear(x, y) {
    if (!diagramLinks()) return '';
    const hit = shapeAt(x, y);
    if (isLink(hit)) return hit;
    const around = hit && declarationOf(hit);
    for (const [dx, dy] of [[0, -4], [4, 0], [0, 4], [-4, 0], [3, -3], [3, 3], [-3, 3], [-3, -3]]) {
      const near = shapeAt(x + dx, y + dy);
      if (!near || near === hit || (hit && !isLink(near))) continue;
      if (!hit) return near;
      const p = declarationOf(near);
      if (p.start >= around.start && p.end <= around.end && p.end - p.start < around.end - around.start) return near;
    }
    return hit;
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

  // Names that are part of the language: the start and end of states, and Cynefin's five domains.
  const isFixedName = (s) => s.name === '[*]' || s.kind === 'domain';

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

  // Draws a changed copy of the source, and tells which shapes went and which came. Null if it can't.
  async function tryDrawing(text) {
    const id = 'ms-try';
    const src = code.value;
    let svg;
    try {
      let drawn = null;
      while (isForDrawer(text, chosenConfig())) {
        // The preview goes first. When it overtakes this one, this one is drawn again after it.
        while (drawing) await drawing.over;
        try { drawn = await drawInDrawer(id, text, fullConfig()); break; }
        catch (e) { if (e !== CANCELLED || code.value !== src) throw e; }
      }
      svg = drawn ? drawn.svg : await enqueue(async () => {
        applyConfig();
        try { return (await mermaid.render(id, text)).svg; } finally { cleanupRenderNodes(id); }
      });
    } catch (_) { return null; }
    const copy = document.createElement('template');
    copy.innerHTML = svg;
    const key = (s) => [plainId(s.id), s.text, s.look].join('\n');
    const left = new Map();
    for (const s of drawnShapes(copy.content)) left.set(key(s), [...(left.get(key(s)) || []), s]);
    const lost = drawnShapes(outEl).filter((s) => { const same = left.get(key(s)); return !(same && same.pop()); });
    return { lost, gained: [...left.values()].flat() };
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

  // A chain such as A --> B & C --> D, written again without some of its elements or links.
  function chainWithout(statement, statements, names, goneLinks) {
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
      const link = src.slice(n.linkRange.start, n.linkRange.end).trim();
      if (last !== n.from || !lines.length) lines.push({ at: places.get(n.from), text: say(n.from) });
      lines[lines.length - 1].text += ` ${link} ${say(n.to)}`;
      last = n.to;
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
    const numbers = new Map();
    flowEdges().forEach((e, i) => { if (!goneLinks.has(e.ast)) numbers.set(i, numbers.size); });
    const styles = goneLinks.size ? linkStyleEdits(statements, (n) => numbers.get(n) ?? -1) : [];
    const inOrder = (list) => {
      const sorted = [...list, ...styles].map((e) => ({ ...e })).sort((a, b) => a.start - b.start);
      // Without a line end of its own, the last line takes the one before it, which can be gone already.
      const [prev, last] = sorted.slice(-2);
      if (last && !prev.text && !last.text && last.start === prev.end - 1 && last.end === src.length) {
        last.start = prev.end;
        prev.start = Math.max(0, prev.start - 1);
        const earlier = sorted[sorted.length - 3];
        if (earlier && earlier.end > prev.start) prev.start = earlier.end;
      }
      return sorted;
    };
    const ways = [inOrder(edits)];
    if (isFlow && short.length) ways.unshift(inOrder([...edits.filter((e) => !statements.some((s) => s.node.type === 'Chain' && e.start <= s.start && e.end >= s.end)), ...short]));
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
  function nameFor(label) {
    const { symbols = [] } = shown.parsed;
    const taken = new Set(symbols.map((s) => s.name));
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

  // The elements of a diagram, what contains them, and the links between them.
  function diagramGraph() {
    if (!diagramLinks()) return null;
    if (graph && graph.shown === shown) return graph;
    const { src, parsed, type } = shown;
    const named = new Set((parsed.symbols || []).map((s) => s.name));
    const lastPart = (id) => id.slice(id.lastIndexOf('/') + 1).replace(/^\w+:/, '');
    const nodes = new Map();
    const byName = new Map();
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
      if (!from || !to) continue;
      from.out.push({ id, to });
      to.in.push({ id, to: from });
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
    const isLinked = (n) => n.out.length || n.in.length || (n.parent && isLinked(n.parent));
    return (graph = {
      shown, nodes, listed,
      loose: hasLinks ? listed.filter((n) => n.isNamed && !n.box && !isLinked(n)) : [],
      cyclic: ACYCLIC.includes(type) ? cyclesOf(all) : []
    });
  }

  // The elements that lead back to themselves through others, one cycle after the other (Tarjan's
  // algorithm, without recursion: a chain can be thousands long).
  function cyclesOf(nodes) {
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
        if (group.length > 1) found.push(...group);
      }
    }
    return found;
  }

  const inside = (n) => [n, ...n.children.flatMap(inside)];

  // What an element leads to and what leads to it: { nodes, links }, as ids.
  function reach(id, dir, direct) {
    const start = inside(graph.nodes.get(id));
    const found = { nodes: new Set(start.map((n) => n.id)), links: new Set() };
    for (const way of dir === 'both' ? ['in', 'out'] : [dir === 'up' ? 'in' : 'out']) {
      const visited = new Set(start);
      let edge = start;
      while (edge.length) {
        const next = [];
        for (const n of edge) {
          for (const link of n[way]) {
            found.links.add(link.id);
            if (visited.has(link.to)) continue;
            visited.add(link.to);
            next.push(link.to);
            for (const m of inside(link.to)) found.nodes.add(m.id);
          }
        }
        edge = direct ? [] : next;
      }
    }
    return found;
  }
  const canFocus = (id) => { const g = diagramGraph(); const n = g && g.nodes.get(id); return !!n && inside(n).some((m) => m.out.length || m.in.length); };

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

  function updateDocMeta() {
    const dirty = isDirty();
    $('doc-name').textContent = state.fileName;
    $('doc-state').hidden = !dirty;
    document.title = `${dirty ? '• ' : ''}${state.fileName} — MermaiDaC`;
    const st = $('st-doc');
    st.hidden = !dirty && !state.savedToDisk;
    st.className = 'st-save ' + (dirty ? 'dirty' : 'saved');
    const unsure = !dirty && isDownloadUnsure();
    st.dataset.tip = dirty ? 'Your latest edits are not in a file yet'
      : unsure ? 'The browser doesn’t say whether a download arrived' : 'The file has your latest edits';
    if (dirty && state.recovered) st.dataset.tip += '. Save writes to the file; the browser may ask you first';
    st.lastElementChild.textContent = dirty ? 'Unsaved changes' : unsure ? 'Sent to downloads' : 'Saved to file';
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
  let linkReady = Promise.resolve();    // settled once a recovered draft's link has been checked
  function linkFile(handle) {
    linkTurn++;
    state.fileHandle = handle || null;
    state.fileId = handle ? `${Date.now()}-${Math.random().toString(36).slice(2)}` : '';
    state.recovered = false;
    state.linkLost = '';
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

  // Before the first save to a recovered file: may we write to it, and is it still the file we knew?
  async function reconnectFile() {
    const handle = state.fileHandle;
    const access = { mode: 'readwrite' };
    try {
      if (await handle.queryPermission(access) !== 'granted' && await handle.requestPermission(access) !== 'granted') {
        state.linkLost = 'denied';
        updateDocMeta();
        return false;
      }
      const onDisk = (await (await handle.getFile()).text()).replace(/\r\n?/g, '\n');
      if (onDisk !== state.savedText && onDisk !== code.value && !(await confirmDialog({
        title: 'Replace the changed file?',
        body: `“${state.fileName}” has changed on disk since this draft was last saved to it. Saving replaces those changes with the version in the editor.`,
        ok: 'Replace the file'
      }))) return false;
    } catch (err) {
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
    const canPick = !!window.showSaveFilePicker;
    const title = state.linkLost === 'unavailable' ? `“${state.fileName}” needs a new place to save` : `“${state.fileName}” was not saved`;
    const text = {
      unavailable: canPick
        ? 'Your draft is back, but its link to the file on disk is not. Save asks where to put it; choose the original file to link it again.'
        : 'Your draft is back, but this browser can’t write to the file it came from. Save downloads a new copy.',
      denied: 'The browser didn’t allow writing to the file. Save again to be asked again, or choose another place.',
      missing: 'The file is no longer where it was. Choose where to save it.'
    }[state.linkLost];
    // Written only when it changes, so that screen readers announce it once.
    if ($('link-notice-title').textContent !== title) $('link-notice-title').textContent = title;
    if ($('link-notice-text').textContent !== text) $('link-notice-text').textContent = text;
    $('link-save').textContent = canPick ? 'Save as…' : 'Download';
  }
  $('link-save').addEventListener('click', () => saveFileAs());
  $('link-dismiss').addEventListener('click', () => {
    // The document goes on as one that was never saved to a file.
    if (state.linkLost !== 'denied') state.fromFile = false;
    state.linkLost = '';
    updateDocMeta();
    persist();
  });

  // Replace the whole document. This intentionally resets undo history: undoing across
  // documents would put one file's text under another file's name.
  function loadDocument(text, name, handle, savedToDisk) {
    code.value = text.replace(/\r\n?/g, '\n');
    state.fileName = name;
    linkFile(handle);
    state.fromFile = !!savedToDisk;
    state.savedText = code.value;
    state.ignoredNames = [];
    state.savedToDisk = !!savedToDisk;
    state.downloadedText = null;
    unlinkRows();
    setGlow('');
    if (focus) setFocus(null);
    hasDiagram = false;
    view.auto = true;
    view.cap = 1;
    code.setSelectionRange(0, 0);
    edScroll.scrollTop = 0;
    edScroll.scrollLeft = 0;
    renderEditor();
    updateDocMeta();
    persist();
    renderDiagram();
  }

  /* ---------- Mermaid blocks in Markdown ---------- */
  const FENCE_OPEN = /^([ \t]*)(`{3,}|~{3,})[ \t]*(?:mermaid(?![\w-])|\{[ \t]*\.?mermaid(?![\w-])[^}`]*\})[^`]*$/i;
  const FENCE_ANY = /^[ \t]*(`{3,}|~{3,})([^`]*)$/;
  const closesFence = (line, fence) => {
    const m = FENCE_ANY.exec(line);
    return !!m && m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim();
  };

  // The complete ```mermaid (or ~~~mermaid) blocks in a text, each with the heading above it.
  // A block inside another code block counts too: that is how Markdown shows an example of one.
  function mermaidBlocks(text) {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let heading = '';
    let around = null;   // the fence of another code block we are in, where # starts no heading
    for (let i = 0; i < lines.length; i++) {
      const open = FENCE_OPEN.exec(lines[i]);
      if (open) {
        const end = lines.findIndex((line, k) => k > i && closesFence(line, open[2]));
        if (end === -1) break;
        // A block in a list is indented as a whole; the diagram is not.
        const indent = new RegExp(`^[ \\t]{0,${open[1].length}}`);
        const source = lines.slice(i + 1, end).map((line) => line.replace(indent, '')).join('\n').trimEnd();
        if (source.trim()) blocks.push({ source, heading, line: i + 1 });
        i = end;
        continue;
      }
      const fence = FENCE_ANY.exec(lines[i]);
      if (around) { if (closesFence(lines[i], around)) around = null; }
      else if (fence) around = fence[1];
      else {
        const title = /^ {0,3}#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/.exec(lines[i]);
        if (title) heading = title[1].replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*`]/g, '');
      }
    }
    return blocks;
  }

  // Asks which of several blocks to use; resolves null when the user cancels.
  const blocksModal = $('modal-blocks');
  const blocksList = $('blocks-list');
  function chooseBlock(blocks, intro) {
    return new Promise((resolve) => {
      $('blocks-intro').textContent = intro;
      blocksList.innerHTML = blocks.map((b, i) => {
        let type = 'Diagram';
        try { type = diagramLabel(mermaid.detectType(b.source)); } catch (_) { /* not started yet, or not a known type */ }
        const count = b.source.split('\n').length;
        return `<button class="start-opt" type="button" data-block="${i}"><svg class="ic" aria-hidden="true"><use href="#i-code"/></svg>`
          + `<span><b>${esc(b.heading || `Diagram ${i + 1}`)}</b><small>${esc(type)} · ${count} line${count === 1 ? '' : 's'} · starts on line ${b.line}</small></span></button>`;
      }).join('');
      const done = (block) => {
        blocksList.onclick = $('blocks-cancel').onclick = null;
        closeModal(blocksModal);
        resolve(block);
      };
      blocksList.onclick = (e) => {
        const opt = e.target instanceof Element ? e.target.closest('[data-block]') : null;
        if (opt) done(blocks[Number(opt.dataset.block)]);
      };
      $('blocks-cancel').onclick = () => done(null);
      blocksList.scrollTop = 0;
      openModal(blocksModal, blocksList.firstElementChild, () => done(null));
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

  async function readFileInto(file, handle) {
    if (file.size > MAX_FILE_BYTES) { toast(`${file.name} is too large to open (2 MB max)`, 'error'); return; }
    let text;
    try { text = await file.text(); } catch (_) { toast(`Couldn’t read ${file.name}`, 'error'); return; }
    if (text.includes('\u0000')) { toast(`${file.name} doesn’t look like a text file`, 'error'); return; }

    if (/\.(?:md|markdown)$/i.test(file.name)) {
      const blocks = mermaidBlocks(text);
      if (!blocks.length) { toast(`No \`\`\`mermaid block found in ${file.name}`, 'error'); return; }
      const block = blocks.length === 1 ? blocks[0] : await chooseBlock(blocks, `“${file.name}” has ${blocks.length} Mermaid blocks. Which one do you want to open?`);
      if (!block) return;
      // Extracted diagrams get their own name so saving never overwrites the Markdown file.
      loadDocument(block.source, baseName(file.name) + '.mmd', null, false);
      toast(`Opened the Mermaid block from ${file.name}`);
      return;
    }
    loadDocument(text, file.name, handle, true);
    toast(`Opened ${file.name}`);
  }

  async function openFile() {
    if (!(await confirmDiscard('Opening another file'))) return;
    if (window.showOpenFilePicker) {
      try {
        const [handle] = await window.showOpenFilePicker({
          types: [{ description: 'Mermaid or Markdown', accept: { 'text/plain': ['.mmd', '.mermaid', '.txt', '.md'] } }]
        });
        await readFileInto(await handle.getFile(), handle);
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

  async function writeToHandle(handle, text) {
    const writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
  }

  function markSaved(text) {
    state.savedText = text;
    state.savedToDisk = true;
    updateDocMeta();
    persist();
  }

  const sourceName = () => (/\.(?:mmd|mermaid|txt)$/i.test(state.fileName) ? state.fileName : baseName(state.fileName) + '.mmd');

  // Downloads the source. Nothing tells us how that ends, so it counts as saved only once the user says so.
  function downloadSource(text, name) {
    download(new Blob([text], { type: 'text/plain;charset=utf-8' }), name);
    if (!isSafeElsewhere()) { state.downloadedText = text; state.downloadedName = name; }
    updateDocMeta();
    persist();
    toast(`Downloading ${name}`, 'info');
  }

  // The user has seen the file.
  function confirmDownload() {
    state.copiedText = state.downloadedText;
    updateDocMeta();
    persist();
  }

  // Asks where to put the text, and writes it there. Resolves to the file, to null when the user
  // cancels, or to undefined when the browser can't do it and a download has to.
  async function pickAndWrite(text, suggestedName) {
    if (!window.showSaveFilePicker) return undefined;
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName,
        types: [{ description: 'Mermaid diagram', accept: { 'text/vnd.mermaid': ['.mmd'], 'text/plain': ['.mmd', '.mermaid', '.txt'] } }]
      });
      await writeToHandle(handle, text);
      return handle;
    } catch (err) {
      return err && err.name === 'AbortError' ? null : undefined;
    }
  }

  // Puts the source in another file. The document stays linked to its own file, if it has one.
  async function saveCopy() {
    const text = code.value;
    const name = sourceName();
    const handle = await pickAndWrite(text, name);
    if (handle === null) return;
    if (!handle) { downloadSource(text, name); return; }
    state.copiedText = text;
    updateDocMeta();
    toast(`Saved a copy as ${handle.name}`);
  }
  $('draft-copy').addEventListener('click', saveCopy);
  $('draft-got').addEventListener('click', () => {
    confirmDownload();
    code.focus({ preventScroll: true });   // the button is gone
  });
  $('draft-retry').addEventListener('click', () => {
    saveStateSoon.flush();
    if (draftFailing()) toast('The draft still can’t be saved', 'error');
    else toast('Draft saved locally');
  });

  async function saveFileAs() {
    const text = code.value;
    const suggestedName = sourceName();
    const handle = await pickAndWrite(text, suggestedName);
    if (handle === null) return;
    if (handle) {
      linkFile(handle);
      state.fromFile = true;
      state.fileName = handle.name;
      state.downloadedText = null;
      markSaved(text);
      toast(`Saved ${handle.name}`);
      return;
    }
    downloadSource(text, suggestedName);
    state.fileName = suggestedName;
    if (state.linkLost) { state.linkLost = ''; state.fromFile = false; }
    markSaved(text);
  }

  async function saveFile() {
    endRename(true);
    await linkReady;
    if (state.recovered && !(await reconnectFile())) return;
    const text = code.value;
    if (state.fileHandle) {
      try {
        await writeToHandle(state.fileHandle, text);
        state.downloadedText = null;
        markSaved(text);
        toast(`Saved ${state.fileName}`);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        // Permission was declined or the file moved: ask where to save instead.
      }
    }
    await saveFileAs();
  }

  async function newFile() {
    if (!(await confirmDiscard('Starting a new diagram'))) return;
    loadDocument(BLANK_DOC, 'diagram.mmd', null, false);
    code.focus({ preventScroll: true });
  }

  async function revertFile() {
    if (!isDirty()) { toast('Nothing to revert', 'info'); return; }
    const ok = await confirmDialog({
      title: 'Revert to the saved version?',
      body: `This restores “${state.fileName}” to how it was last saved. ${fmtKeys('Mod+Z')} brings your edits back.`,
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
    docInput.value = state.fileName;
    docInput.focus();
    const dot = state.fileName.lastIndexOf('.');
    docInput.setSelectionRange(0, dot > 0 ? dot : state.fileName.length);
  }

  function endRename(commit) {
    if (docInput.hidden) return;
    docInput.hidden = true;
    docBtn.hidden = false;
    if (!commit) return;
    let next = docInput.value.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim();
    if (!next || next === state.fileName) return;
    if (!/\.[a-z0-9]+$/i.test(next)) next += '.mmd';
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
    // The handle (when the browser offers one) lets Save write straight back to the dropped file.
    const item = e.dataTransfer.items && e.dataTransfer.items[0];
    const pendingHandle = item && typeof item.getAsFileSystemHandle === 'function'
      ? item.getAsFileSystemHandle().catch(() => null)
      : Promise.resolve(null);
    if (!(await confirmDiscard(`Opening ${file.name}`))) return;
    const handle = await pendingHandle;
    await readFileInto(file, handle && handle.kind === 'file' ? handle : null);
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

  // Every image export goes through here. It waits for a render that is still due, and asks
  // before exporting a diagram that doesn't match the source and settings as they are now.
  async function readyToExport(verb) {
    for (let i = 0; i < 5 && hasMermaid && !isCurrentInput(shown) && !isCurrentInput(failed); i++) {
      if (!code.value.trim() && !diagram.w) break;
      await renderDiagram();
    }
    // With nothing on the canvas, the export itself says so.
    if (!diagram.w || isCurrentInput(shown)) return true;
    return confirmDialog({
      title: `${verb} the previous version?`,
      body: `The current source of “${state.fileName}” ${errorLine ? `has an error on line ${errorLine}` : 'can’t be drawn'}, so the canvas still shows the last version that worked. Your latest changes won’t be in the image.`,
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
      holder.innerHTML = markup;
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
    const name = baseName(state.fileName) + '.svg';
    download(new Blob([serializeSvg(svg, diagram.w, diagram.h, exportBackground())], { type: 'image/svg+xml;charset=utf-8' }), name);
    toast(`Exported ${name}`);
  }

  async function exportPng() {
    if (!(await readyToExport('Export'))) return;
    try {
      const plan = pngPlan(diagram.w || 1, diagram.h || 1);
      const blob = await makePng();
      const scale = Number(plan.scale.toFixed(2));
      const name = `${baseName(state.fileName)}${scale === 1 ? '' : '@' + scale + 'x'}.png`;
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

  // Mermaid 13 also draws diagrams as text: box-drawing characters, or plain ASCII, for code
  // comments, terminals and chat. Layouts, looks and styling that text can't show are left out.
  function renderText() {
    const src = code.value;
    if (!hasMermaid) return Promise.reject(new Error('Mermaid is not loaded yet'));
    if (!src.trim()) return Promise.reject(new Error('Nothing to export yet'));
    return enqueue(async () => {
      const id = 'ms-txt-' + Date.now();
      applyConfig({ ascii: { charset: state.charset } });
      try {
        return (await mermaid.render(id, src, { format: 'ascii' })).text.replace(/\s+$/, '') + '\n';
      } catch (err) {
        if (err && err.name === 'UnsupportedFormatError') throw new Error('This kind of diagram can’t be drawn as text');
        throw new Error(describeError(err, src).summary);
      } finally {
        cleanupRenderNodes(id);
      }
    });
  }

  async function copyAsText() {
    if (!navigator.clipboard || !window.ClipboardItem) {
      try { copyText(await renderText(), 'Diagram copied as text'); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    // Handing the clipboard a promise keeps the click's permission while the text is drawn.
    const text = renderText();
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then((t) => new Blob([t], { type: 'text/plain' })) })]);
      toast('Diagram copied as text');
    } catch (err) {
      const reason = await text.then(() => null, (e) => e);
      toast(reason ? reason.message : err && err.name === 'NotAllowedError' ? 'Clipboard access was blocked' : 'Couldn’t copy the text', 'error');
    }
  }

  async function exportText() {
    try {
      const text = await renderText();
      const name = baseName(state.fileName) + '.txt';
      download(new Blob([text], { type: 'text/plain;charset=utf-8' }), name);
      toast(`Exported ${name}`);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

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
  function setCharset(v) { state.charset = v; syncControls(); persist(); }
  function setGrid(v) { state.grid = v; applyCanvasLook(); syncControls(); persist(); }
  function setPngScale(v) { state.pngScale = v; updateExportMeta(); syncControls(); persist(); }
  function setExportBg(v) { state.exportBg = v; updateExportMeta(); syncControls(); persist(); }

  function toggleUiTheme() {
    state.uiTheme = state.uiTheme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-ui-theme', state.uiTheme);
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

  // Items: { key, id, title, desc, tag, code }, and `pattern` when it has parameters.
  const LIBRARY = [
    { id: 'templates', label: 'Diagram types', scope: 'Examples to start from', noun: 'templates', source: '',
      about: 'At least one example for every type of diagram that Mermaid draws, whatever it is about.',
      groups: GROUPED_TEMPLATES.map((g) => ({ label: g.label, items: g.templates.map((t) => ({ ...t, key: t.id })) })) },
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
    }))
  ];
  const homeOf = (item) => LIBRARY.find((tab) => tab.groups.some((g) => g.items.includes(item)));
  const ITEMS = new Map(LIBRARY.flatMap((tab) => tab.groups.flatMap((g) => g.items.map((item) => [item.key, item]))));
  let tplTab = LIBRARY[0];
  let tplFamily = 'all';

  /* ---------- Previews ---------- */
  // Previews are there to compare diagrams, so they don't follow the theme, look and layout chosen for
  // the diagram that is open: they always have the design that is the clearest when it is small.
  const previewConfig = () => ({ theme: state.uiTheme === 'dark' ? 'dark' : 'default', look: 'classic', layout: DEFAULT_LAYOUT, htmlLabels: false });
  const drawPreview = (id, text, isWanted) => enqueue(async () => {
    if (!isWanted()) throw CANCELLED;
    applyConfig(previewConfig());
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
      try { markup = await drawPreview(`ms-thumb-${gen}-${item.id}`, item.code, isWanted); } catch (err) { if (err === CANCELLED) return; }
      thumbCache.set(key, markup);
      if (!isWanted()) return;
      paintThumb(item.key);
    }
  }

  /* ---------- The library ---------- */
  // The families of a catalogue with the items that match the filter. The name of a family or a
  // catalogue matches all of it, from the start of a word: "charts" finds Charts and not Flowcharts.
  function matchingGroups(tab = tplTab, family = tplFamily) {
    const q = tplSearch.value.trim().toLowerCase();
    return tab.groups
      .filter((g) => family === 'all' || g.label === family)
      .map((g) => {
        const isFamily = ` ${g.label} ${tab.label} ${tab.short || ''}`.toLowerCase().includes(` ${q}`);
        return { label: g.label, items: g.items.filter((t) => !q || isFamily || `${t.title} ${t.tag} ${t.desc}`.toLowerCase().includes(q)) };
      })
      .filter((g) => g.items.length);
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
          + `<span class="tpl-meta"><span class="tpl-top"><span class="tpl-title">${esc(t.title)}</span><span class="tpl-tag">${esc(t.tag)}</span></span>`
          + `<span class="tpl-desc">${esc(t.desc)}</span></span></button>`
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

  function showDetail(item) {
    const { pattern } = item;
    const home = homeOf(item);
    if (home !== tplTab) { tplTab = home; tplFamily = 'all'; }
    detail = { item, raw: (pattern && typed.get(item.key)) || {}, reuse: true, frame: true };
    if (pattern) typed.set(item.key, detail.raw);
    showPage('detail');
    $('tpl-heading').textContent = item.title;
    $('tpl-intro').textContent = item.desc;
    $('tpl-kind').textContent = item.tag;
    $('tpl-from').textContent = [home, home.groups.find((g) => g.items.includes(item))].map((x) => x.label).join(' · ');
    $('tpl-notes').hidden = $('tpl-see').hidden = !pattern;
    if (pattern) {
      $('tpl-when').textContent = pattern.when;
      $('tpl-gains').textContent = pattern.gains;
      $('tpl-costs').textContent = pattern.costs;
      $('tpl-see-list').innerHTML = pattern.see.map(([id, why]) => {
        const other = ITEMS.get('pattern/' + id);
        const from = homeOf(other);
        return `<button type="button" data-see="${other.key}"><b>${esc(other.title)}</b>${from === home ? '' : `<i>${esc(from.short || from.label)}</i>`}<span>${esc(why)}</span></button>`;
      }).join('');
    }
    $('tpl-notes').parentElement.scrollTop = 0;
    $('tpl-new').textContent = pattern ? 'New diagram' : 'Use this template';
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
  $('tpl-see-list').addEventListener('click', (e) => {
    const other = e.target instanceof Element ? e.target.closest('[data-see]') : null;
    if (!other) return;
    trail.push(detail.item);
    showDetail(ITEMS.get(other.dataset.see));
  });

  const DIRECTION = { key: 'direction', label: 'Direction', type: 'choice', options: [['LR', 'Left to right'], ['TB', 'Top to bottom']] };
  const PARAM_HINTS = { list: 'Separate them with commas', sets: 'One per line, such as “Sales: CRM, Web shop”' };
  function renderParams() {
    const { item: { pattern }, raw } = detail;
    tplForm.innerHTML = (pattern ? [...pattern.params, DIRECTION] : []).map((p) => {
      const value = raw[p.key] === undefined ? p.value : raw[p.key];
      const hint = PARAM_HINTS[p.type] ? `<small>${PARAM_HINTS[p.type]}</small>` : '';
      if (p.type === 'flag') return `<label class="tpl-check" data-param="${p.key}"><input type="checkbox" data-field="${p.key}"${value ? ' checked' : ''}>${esc(p.label)}</label>`;
      const field = p.type === 'choice' ? `<select data-field="${p.key}">${p.options.map(([v, label]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select>`
        : p.type === 'sets' ? `<textarea data-field="${p.key}" rows="5" spellcheck="false">${esc(value)}</textarea>`
          : `<input type="text" data-field="${p.key}" value="${esc(value)}" autocomplete="off" spellcheck="false">`;
      return `<label class="tpl-param" data-param="${p.key}"><span>${esc(p.label)}</span>${field}${hint}</label>`;
    }).join('');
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
    const { item: { pattern, code: text }, raw } = detail;
    const built = detail.built = pattern ? PatternLibrary.build(pattern, raw) : { text };
    let note = '';
    let canInsert = false;
    if (pattern) {
      for (const row of tplForm.children) row.hidden = row.dataset.param === 'direction' ? !built.dir : !built.needs.has(row.dataset.param);
      if (built.dir) tplForm.querySelector('[data-field="direction"]').value = built.dir;
      $('tpl-kind').textContent = KINDS[built.kind].label;
      if (code.value.trim()) {
        if (!isCurrentInput(shown)) note = isCurrentInput(failed) ? 'Your diagram has an error. Once it is fixed, this can be inserted into it.' : '';
        else if (!KINDS[built.kind].types.includes(shown.type)) note = `This is ${KINDS[built.kind].name}, and yours is of another type, so it can only start a new diagram.`;
        else {
          canInsert = true;
          const { used } = PatternLibrary.build(pattern, raw, surroundings());
          if (used.length) note = `Links to ${new Intl.ListFormat('en', { type: 'conjunction' }).format(used)} in your diagram.`;
        }
      }
    }
    $('tpl-reset').hidden = !Object.keys(raw).length;
    $('tpl-into').hidden = !canInsert;
    $('tpl-frame').parentElement.hidden = built.kind !== 'flow';
    $('tpl-insert').hidden = !canInsert;
    $('tpl-new').className = canInsert ? 'btn btn-soft' : 'btn btn-primary';
    $('tpl-note').textContent = note;
    $('tpl-note').classList.remove('is-error');
  }
  const primaryAction = () => ($('tpl-insert').hidden ? $('tpl-new') : $('tpl-insert'));

  let detailGen = 0;
  let detailTimer = 0;
  async function drawDetail() {
    clearTimeout(detailTimer);
    if (!hasMermaid) { showPreview($('tpl-stage'), null); return; }
    const gen = ++detailGen;
    const isWanted = () => gen === detailGen && !!detail;
    let markup = null;
    try { markup = await drawPreview(`ms-detail-${gen}`, detail.built.text, isWanted); } catch (err) { if (err === CANCELLED) return; }
    if (isWanted()) showPreview($('tpl-stage'), markup);
  }

  tplForm.addEventListener('submit', (e) => e.preventDefault());
  tplForm.addEventListener('input', (e) => {
    detail.raw[e.target.dataset.field] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    syncDetail();
    clearTimeout(detailTimer);
    detailTimer = setTimeout(() => { if (detail) drawDetail(); }, 120);
  });
  $('tpl-reset').addEventListener('click', () => {
    for (const key of Object.keys(detail.raw)) delete detail.raw[key];
    renderParams();
    syncDetail();
    drawDetail();
    primaryAction().focus({ preventScroll: true });
  });
  for (const option of ['reuse', 'frame']) $('tpl-' + option).addEventListener('change', (e) => { detail[option] = e.target.checked; syncDetail(); });

  async function useTemplate(item, text = item.code) {
    if (!(await confirmDiscard(`Starting with “${item.title}”`))) return;
    closeTemplates();
    loadDocument(text, item.id + '.mmd', null, false);
    code.focus({ preventScroll: true });
    toast(`Loaded “${item.title}”`, 'info');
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
    const { lines, used, isNew } = PatternLibrary.build(pattern, job.raw, surroundings());
    if (!isNew) { refuse('All its elements are in your diagram already. To add them again, don’t link to elements of the same name.'); return; }
    const statements = statementsOf(shown.parsed.ast);
    const last = statements[statements.length - 1];
    const indent = last && last.parent.type === 'Document' ? indentAt(src, last.start) : '  ';
    const end = src.trimEnd().length;
    const text = lines.map((l) => indent + l).join('\n');
    const edits = [{ start: end, end, text: '\n\n' + text }];
    const change = await tryDrawing(withEdits(src, edits));
    if (detail !== job) return;
    if (code.value !== src) { refuse('The text has changed. Try again.'); return; }
    if (!change || change.lost.length || !change.gained.length) { refuse('This can’t be inserted without changing what is there. Try other names.'); return; }
    closeTemplates();
    unlinkRows();
    if (state.layout === 'preview') setLayout('split');
    view.auto = true;   // so that all of it comes into view
    applyEdits(src, edits, { start: end + 2, end: end + 2 + text.length });
    code.focus({ preventScroll: true });
    toast(`Inserted “${title}”${used.length ? ', linked to what was there' : ''}`);
  }
  $('tpl-new').addEventListener('click', () => useTemplate(detail.item, detail.built.text));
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
    $('start-continue').textContent = state.returning ? `Continue with “${state.fileName}”` : 'Explore the example';
    $('start-continue-sub').textContent = state.returning
      ? `Your draft in this browser: ${lines} line${lines === 1 ? '' : 's'}${isDirty() || isDownloadUnsure() ? unsaved : ''}${link}`
      : 'A flowchart of an API gateway, ready to edit';
  }
  function openStart() {
    if (modals.length) return;
    describeDraft();
    $('start-show').checked = state.showStart;
    $('start-warn').hidden = !draftFailing();
    $('start-warn').lastElementChild.textContent = draft === 'failed'
      ? 'This browser’s storage is full, so your draft can’t be saved in it.'
      : 'Local storage is unavailable, so your draft can’t be kept in this browser.';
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
     COMMANDS & PALETTE
     ============================================================ */
  const COMMANDS = [
    { id: 'file.new', group: 'File', title: 'New diagram', keys: 'Alt+N', run: newFile },
    { id: 'file.open', group: 'File', title: 'Open file…', sub: '.mmd, .mermaid, .txt, .md', keys: 'Mod+O', run: openFile },
    { id: 'file.templates', group: 'File', title: 'Browse templates…', sub: 'For every diagram type', run: () => openTemplates({ tab: 'templates' }) },
    { id: 'file.patterns', group: 'File', title: 'Browse patterns…', sub: 'Styles, DDD, microservices, EIP, GoF and more', run: () => openTemplates({ tab: tplTab.id === 'templates' ? 'styles' : '' }) },
    { id: 'file.start', group: 'File', title: 'Start screen…', sub: 'A template, a file or a new diagram', run: openStart },
    { id: 'file.save', group: 'File', title: 'Save', keys: 'Mod+S', run: saveFile },
    { id: 'file.saveAs', group: 'File', title: 'Save as…', keys: 'Mod+Shift+S', run: saveFileAs },
    { id: 'file.saveCopy', group: 'File', title: 'Save a copy', run: saveCopy },
    { id: 'file.rename', group: 'File', title: 'Rename', keys: 'F2', run: startRename },
    { id: 'file.revert', group: 'File', title: 'Revert to saved', run: revertFile },

    { id: 'export.svg', group: 'Export', title: 'Download SVG', run: exportSvg },
    { id: 'export.png', group: 'Export', title: 'Download PNG', run: exportPng },
    { id: 'export.copyPng', group: 'Export', title: 'Copy diagram as image', run: copyPng },
    { id: 'export.copySvg', group: 'Export', title: 'Copy SVG markup', run: copySvg },
    { id: 'export.copyText', group: 'Export', title: 'Copy diagram as text', sub: 'Unicode or ASCII, as set in Export', run: copyAsText },
    { id: 'export.text', group: 'Export', title: 'Download diagram as text', sub: '.txt', run: exportText },
    { id: 'export.copySource', group: 'Export', title: 'Copy Mermaid source', run: () => copyText(code.value, 'Source copied') },

    ...LAYOUTS.map((l) => ({
      id: 'view.' + l.value, group: 'View', title: 'Layout: ' + l.label, keys: l.keys,
      run: () => setLayout(l.value), active: () => state.layout === l.value
    })),
    { id: 'view.fit', group: 'View', title: 'Zoom to fit', keys: 'Alt+0', run: () => fitView({ cap: 4 }) },
    { id: 'view.reveal', group: 'View', title: 'Go to the shape in the diagram', sub: 'Then on with the arrow keys', keys: 'Alt+Enter', run: showInDiagram },
    { id: 'view.outline', group: 'View', title: 'Outline', sub: 'Find anything in the diagram', keys: 'Alt+O', run: toggleOutline, active: () => state.outline },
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
    { id: 'edit.delete', group: 'Edit', title: 'Delete shape', sub: 'With its links', keys: 'Alt+Delete', run: () => deleteShape() },
    { id: 'edit.uses', group: 'Edit', title: 'Go to the next use', sub: 'Of the element at the cursor', keys: 'Alt+U', run: nextUse },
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
    ...LIBRARY.slice(1).flatMap((tab) => tab.groups.flatMap((g) => g.items.map((item) =>
      ({ id: item.key, group: 'Patterns', title: 'Pattern: ' + item.title, sub: tab.label, run: () => openTemplates({ item }) })))),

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
  bindPopover($('doc-btn'), $('menu-file'), { beforeOpen: () => { $('mi-revert').disabled = !isDirty(); } });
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

  $('cmd-btn').addEventListener('click', openPalette);
  $('btn-templates').addEventListener('click', () => openTemplates());
  $('empty-templates').addEventListener('click', () => openTemplates({ tab: 'templates' }));
  $('btn-save').addEventListener('click', saveFile);
  $('btn-theme').addEventListener('click', toggleUiTheme);
  $('btn-copy-source').addEventListener('click', () => copyText(code.value, 'Source copied'));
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
    KeyI: () => toggleFocus(),
    KeyC: () => editShape('connect'),
    Delete: () => deleteShape(),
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
      else if (e.shiftKey) saveFileAs();
      else saveFile();
      return;
    }
    if (e.key === 'F2') { e.preventDefault(); startRename(); return; }
    if (e.altKey && !mod && !e.shiftKey && ALT_SHORTCUTS[e.code]) {
      e.preventDefault();
      closePopover();
      ALT_SHORTCUTS[e.code]();
    }
  });

  /* ============================================================
     BOOT
     ============================================================ */
  loadState();
  document.documentElement.setAttribute('data-ui-theme', state.uiTheme);
  workspaceEl.dataset.layout = state.layout;
  applyTypography();
  setSplit(state.split, false);
  applyCanvasLook();
  syncControls();
  renderEditor();
  updateDocMeta();
  applyView();
  saveState();   // shows straight away whether this browser can keep the draft
  recoverLink();

  code.setSelectionRange(0, 0);

  startMermaid();

  code.focus({ preventScroll: true });
  syncOutline();
  if (state.showStart) openStart();
})();
