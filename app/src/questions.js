/* Copyright (C) 2026 Konstantinos Mavridis - SPDX-License-Identifier: AGPL-3.0-only

   Which type of diagram to choose, by what it has to answer. The gallery in MermaiDaC.js shows it as
   "By question".

   One case is written in several types, with the same words in all of them, so that only the view is
   different. They are views of one case: none can be turned into another without losing something, so each
   says what it leaves out, and nothing here converts a diagram.

     ask(id, the question, the case in a sentence or two, what people may call it (only for the search),
       { the words of the case, by key },
       [view(type, (w) => the diagram, the answer it gives, what it leaves out, { shows, pick })],
       [[what to compare, a letter for each view: y(es), p(artly) or n(o)]])

   `type` is an id in types.js. In the texts, {key} stands for a word as it is now, because all of them can be
   changed. So a word must not be needed for its meaning: numbers and times that a view counts with are its own.

   The diagrams are made of the pieces in patterns.js, and of those below for the other types. */
const QuestionLibrary = (() => {
  'use strict';

  /* ============================================================
     PIECES OF A DIAGRAM
     ============================================================ */
  const { id, quoted, el, flow, who, sequence, st, start, states, name, valueOf, build } = PatternLibrary.PIECES;
  const said = (item) => (typeof item === 'string' ? item : item.label);

  // The same as in patterns.js, for words of a case instead of plain texts.
  const { PIECES } = PatternLibrary;
  const to = (from, target, label, arrow) => PIECES.to(from, target, label && said(label), arrow);
  const group = (title, ...body) => PIECES.group(said(title), body);
  const say = (from, target, text, arrow) => PIECES.say(from, target, said(text), arrow);
  const reply = (from, target, text) => PIECES.reply(from, target, said(text));
  const lost = (from, target, text) => say(from, target, text, '--x');
  const note = (over, text) => PIECES.note(over, said(text));
  const either = (...parts) => PIECES.block('alt', ...parts.map((part, i) => (i % 2 ? part : said(part))));
  const go = (from, target, label) => PIECES.go(from, target, said(label));
  const end = (...items) => items.map((item) => ({ ...PIECES.link([id(item)], `${id(item)} --> [*]`), isOnlyAlone: true }));
  const swimlane = (dir, ...body) => ({ kind: 'own', header: `swimlane ${dir}`, body: body.flat(Infinity).filter(Boolean) });
  // One frame below the other. Side by side, they are too wide to read.
  const c4 = (header, ...body) => PIECES.c4(header, ...body, { ids: [], lines: ['UpdateLayoutConfig($c4ShapeInRow="2", $c4BoundaryInRow="1")'] });
  const c4el = (macro, ...items) => PIECES.c4el(macro, items);
  const c4rel = (from, target, text) => PIECES.c4rel(from, target, said(text));
  const within = (macro, title, ...body) => PIECES.boundary(macro, said(title), body);

  // The other types, line by line.
  const text = (header, ...lines) => ({ kind: 'own', header, body: lines.flat(Infinity).filter(Boolean).map((line) => ({ ids: [], lines: [line] })) });
  const bare = (item) => PIECES.bare(said(item));   // where a colon or a comma ends the text
  const shown = (item) => quoted(said(item));

  const CLOCK = ['dateFormat YYYY-MM-DD HH:mm', 'axisFormat %H:%M'];
  const DAYS = ['dateFormat YYYY-MM-DD', 'axisFormat %d.%m.'];
  const NUMBERS = ['dateFormat X', 'axisFormat %s'];   // plain ones, but every bar has to begin at 0
  const gantt = (scale, ...lines) => text('gantt', scale, 'todayMarker off', lines);
  const tasks = (...all) => all.map(([what, how]) => `  ${bare(what)} :${how}`);
  const section = (item, ...all) => [`section ${bare(item)}`, tasks(...all)];
  const timeline = (...points) => text('timeline', points.map((point) => point.map(bare).join(' : ')));
  const er = (items, ...lines) => text('erDiagram', items.map((item) => `${id(item)}[${shown(item).replace(/%/g, '#37;')}]`), lines);
  const has = (one, ends, other, label) => `${id(one)} ${ends} ${id(other)} : ${shown(label)}`;
  const chart = (along, up, most, ...rows) => text('xychart', `x-axis [${along.map(shown).join(', ')}]`, `y-axis ${shown(up)} ${most}`, rows);
  const pie = (...parts) => text('pie showData', parts.map(([what, n]) => `${shown(what)} : ${n}`));
  const treemap = (whole, ...parts) => text('treemap', shown(whole), parts.map(([what, n]) => `  ${shown(what)}: ${n}`));   // without a whole, the areas have no colour
  const kanban = (...columns) => text('kanban', columns.map(([column, ...cards]) => [`${id(column)}[${shown(column)}]`, cards.map((card) => `  ${id(card)}[${shown(card)}]`)]));
  const branch = ([item, ...below], pad = '  ') => [`${pad}${id(item)}[${shown(item)}]`, below.map((one) => branch(one, pad + '  '))];
  const mindmap = (root, ...branches) => text('mindmap', `${id(root)}((${shown(root)}))`, branches.map((one) => branch(one)));
  // A name that doesn't follow the word, for types that only take ASCII there, or no L, R, T or B at the beginning.
  const lower = (item) => item.key.split('\n')[1];
  // Mermaid reads the codes here before it looks for tags and formulas, so they have to be codes of codes.
  const deeper = (item) => shown(item).replace(/#(quot|\d+);/g, (_, code) => `#38;#35;${code === 'quot' ? 34 : code};`);
  const usecase = (place, inside, ...actors) => text('usecase', actors.map(([actor]) => `actor ${lower(actor)}(${deeper(actor)})`), `systemBoundary ${lower(place)}[${deeper(place)}]`, inside.map((one) => `  ${lower(one)}(${deeper(one)})`), 'end',
    actors.flatMap(([actor, ...can]) => can.map((one) => `${lower(actor)} --> ${lower(one)}`)));
  // places: [place, its icon, [service, its icon], ...], and what is connected, from left to right.
  const architecture = (places, ...lines) => text('architecture', places.map(([place, icon]) => `group ${lower(place)}(${icon})[${shown(place)}]`),
    places.flatMap(([place, , ...services]) => services.map(([one, icon]) => `service ${lower(one)}(${icon})[${shown(one)}] in ${lower(place)}`)), lines.map(([a, b]) => `${lower(a)}:R --> L:${lower(b)}`));

  /* ============================================================
     QUESTIONS
     ============================================================ */
  // What a type shows, and when to choose it, unless a view says it better for its case.
  const TYPICAL = {
    sequence: ['Who asks whom and who answers, in the order in which it happens.', 'It lies between people or systems, and they have to agree who does what.'],
    state: ['All that it can be, how it gets there, and what may follow. What isn’t drawn isn’t allowed.', 'People ask what it is now and what may happen to it next, or a program has to keep track of it.'],
    flowchart: ['Each step, and where one way becomes two.', 'You go through it step by step, also with people who don’t know the systems.'],
    swimlane: ['Who does which step, and where it goes from one to the other.', 'Several have to work together, and each wants to see their own part.'],
    gantt: ['When each part begins, how long it takes, and what comes after it.', 'Time is what matters, and you want to see where most of it goes.'],
    timeline: ['What happened when, in a few words.', 'Somebody who wasn’t there has to understand the course of it.'],
    er: ['What is stored, and how many of one belong to one of the other.', 'You design what is kept, or want to know what can be looked up at all.'],
    c4: ['The people and the systems, what belongs to whom, and what connects them.', 'Somebody who doesn’t know the systems needs an overview.'],
    xychart: ['How large each number is, next to the others.', 'The numbers are the message, and there are only a few of them.'],
    pie: ['The parts of one total, and which of them is large.', 'You want to show a share at a glance, also to people who don’t like tables.'],
    treemap: ['The parts of a total as areas: the larger the number, the larger the box.', 'It is about what takes up the most.'],
    kanban: ['How far each one is, at one moment.', 'You want to see many at once, and what is stuck.'],
    mindmap: ['What belongs to what, from the middle outwards.', 'You collect something, or want to give an overview before the details.'],
    requirement: ['What is demanded, what fulfils it, and what checks that.', 'Somebody has to rely on it, and wants to see how it is made sure of.'],
    usecase: ['Who can do what with it, and what belongs to it.', 'You agree on what there should be, before anybody thinks about how.'],
    architecture: ['What runs where, and what connects the places.', 'You talk to those who operate it.']
  };
  // For flowcharts that show parts and not steps.
  const PARTS = { shows: 'The parts, and what goes from one to the other.', pick: 'You talk about how it is built, and not about a single case.' };

  const own = (key, label) => ({ label, key: `word\n${key}`, hint: label });   // never the same as another word
  const fill = (what, v) => what.replace(/\{(\w+)\}/g, (all, key) => (key in v ? v[key] : all));
  const HAS = { y: 'yes', p: 'in part', n: 'no' };
  const view = (type, draw, answer, omits, { shows = TYPICAL[type][0], pick = TYPICAL[type][1] } = {}) => ({
    type, answer: (v) => fill(answer, v), omits: (v) => fill(omits, v), shows: (v) => fill(shows, v), pick: (v) => fill(pick, v),
    draw: (v) => draw(new Proxy({}, { get: (_, key) => own(key, v[key]) }))
  });
  const ask = (key, title, desc, words, says, views, rows) => ({
    id: key, title, desc, words, views,
    params: Object.entries(says).map(([one, label]) => name(one, label, label)),
    rows: rows.map(([what, letters]) => [what, Object.fromEntries(views.map(({ type }, i) => [type, HAS[letters[i]]]))])
  });

  const GROUPS = [
    { label: 'Something goes wrong', questions: [
      ask('order-fails', 'Where can an order fail after it was paid?', 'A shop has taken the money, and then there is nothing left in stock.',
        'transaction transactions payment pay paid failure failures fails failing failed error errors wrong break breaks problem step steps process checkout purchase booking refund refunds rollback undo compensate compensation cancel cancelled retry timeout reservation stock service services call calls between happens happen course path lifecycle status state',
        { customer: 'Customer', shop: 'Shop', payment: 'Payment', stock: 'Stock', support: 'Support', placed: 'Order placed', charge: 'Charge', paid: 'Paid', reserve: 'Reserve', reserved: 'Reserved', soldOut: 'Sold out', refund: 'Refund', refunded: 'Refunded', refundFails: 'Refund fails', confirmed: 'Order confirmed', cancelled: 'Order cancelled' },
        [
          view('sequence', (w) => sequence(who(w.customer, 'actor'), who([w.shop, w.payment, w.stock, w.support]),
            say(w.customer, w.shop, w.placed), say(w.shop, w.payment, w.charge), reply(w.payment, w.shop, w.paid), say(w.shop, w.stock, w.reserve),
            either(w.reserved, [reply(w.stock, w.shop, w.reserved), reply(w.shop, w.customer, w.confirmed)],
              w.soldOut, [reply(w.stock, w.shop, w.soldOut), say(w.shop, w.payment, w.refund),
                either(w.refunded, [reply(w.payment, w.shop, w.refunded)], w.refundFails, [reply(w.payment, w.shop, w.refundFails), say(w.shop, w.support, w.refund), reply(w.support, w.shop, w.refunded)]),
                reply(w.shop, w.customer, w.cancelled)])),
            'Two answers that come back: “{soldOut}” from {stock}, and “{refundFails}” from {payment}.',
            'What the order counts as in between. Other ways only fit in as boxes, and with more than a few it gets hard to read.',
            { shows: 'Who asks whom and who answers, in the order in which it happens. {customer} hears of it last.', pick: 'The failure lies between systems or teams, and they have to agree who does what then.' }),
          view('state', (w) => states('TB', st([w.placed, w.paid, w.refund, w.support, w.confirmed, w.cancelled]), start(w.placed), go(w.placed, w.paid, w.charge), go(w.paid, w.confirmed, w.reserved), go(w.paid, w.refund, w.soldOut),
            go(w.refund, w.cancelled, w.refunded), go(w.refund, w.support, w.refundFails), go(w.support, w.cancelled, w.refunded), end(w.confirmed, w.cancelled)),
            'Two states that can be left in more than one way: “{paid}” and “{refund}”.',
            'Who does it. That {payment} and {stock} take part can’t be seen.',
            { shows: 'All that the order can be, how it gets there, and what may follow. What isn’t drawn isn’t allowed.', pick: 'People ask what the order is now and what may happen to it next, or a program has to keep track of it.' }),
          view('flowchart', (w) => flow('TB', el(w.placed, 'pill'), el(w.charge), el(w.reserve, 'choice'), el(w.refund, 'choice'), el(w.support), el([w.confirmed, w.cancelled], 'pill'),
            to(w.placed, w.charge), to(w.charge, w.reserve, w.paid), to(w.reserve, w.confirmed, w.reserved), to(w.reserve, w.refund, w.soldOut), to(w.refund, w.cancelled, w.refunded), to(w.refund, w.support, w.refundFails), to(w.support, w.cancelled, w.refunded)),
            'Two decisions with a second way out: “{reserve}” and “{refund}”.',
            'Who does which step, and who waits for whom. A swimlane diagram has a lane for each of them.',
            { pick: 'You go through a case step by step, also with people who don’t know the systems.' })
        ],
        [['Who asks whom, and who answers', 'ynn'], ['The steps, one after the other', 'ypy'], ['Where one way becomes two', 'pyy'], ['What the order is at any moment', 'nyn'], ['What may not follow from there', 'nyn'], ['How long it takes, and how often it fails', 'nnn']]),

      ask('no-answer', 'What happens if no answer comes in time?', 'A payment has ten seconds. They pass, and the other side says nothing.',
        'timeout silence unclear unknown payment transfer bank instant reconciliation',
        { payer: 'Payer', bank: 'Bank', clearing: 'Clearing', desk: 'Investigation desk', transfer: 'Transfer', silence: 'Ten seconds without an answer', unclear: 'Unclear', free: 'Give the money back', asks: 'What became of it?', notDone: 'Not carried out', done: 'Carried out', failed: 'It didn’t go through', arrived: 'It arrived after all', open: 'Open a case', sent: 'Sent', inTime: 'Accepted in time', completed: 'Completed', settled: 'Settled', closed: 'The case is closed' },
        [
          view('sequence', (w) => sequence(who(w.payer, 'actor'), who([w.bank, w.clearing, w.desk]), say(w.payer, w.bank, w.transfer), say(w.bank, w.clearing, w.transfer), note(w.bank, w.silence), reply(w.bank, w.payer, w.unclear), say(w.bank, w.clearing, w.asks),
            either(w.notDone, [reply(w.clearing, w.bank, w.notDone), reply(w.bank, w.payer, w.failed)], w.done, [reply(w.clearing, w.bank, w.done), reply(w.bank, w.payer, w.arrived), say(w.bank, w.desk, w.open)])),
            '{payer} hears twice: “{unclear}” at once, and what became of it when {clearing} has answered.',
            'That the money goes back before anybody knows more. {payer} is only told.'),
          view('state', (w) => states('TB', st([w.sent, w.completed, w.unclear, w.failed, w.arrived, w.settled]), start(w.sent), go(w.sent, w.completed, w.inTime), go(w.sent, w.unclear, w.silence), go(w.unclear, w.failed, w.notDone), go(w.unclear, w.arrived, w.done), go(w.arrived, w.settled, w.closed), end(w.completed, w.failed, w.settled)),
            '“{unclear}” is a state of its own, and not an error. Two ways lead out of it.',
            'Who asks, and that {payer} hears of it twice.'),
          view('flowchart', (w) => flow('TB', el(w.transfer, 'pill'), el(w.sent, 'choice'), el(w.free), el(w.asks, 'choice'), el(w.open), el([w.completed, w.failed, w.settled], 'pill'),
            to(w.transfer, w.sent), to(w.sent, w.completed, w.inTime), to(w.sent, w.free, w.silence), to(w.free, w.asks), to(w.asks, w.failed, w.notDone), to(w.asks, w.open, w.done), to(w.open, w.settled)),
            'First “{free}”, and only then “{asks}”',
            'Who does it, and that {payer} is told in between.')
        ],
        [['Who is told, and when', 'ynn'], ['What the payment counts as meanwhile', 'pyn'], ['What is done first', 'pny'], ['What can still come of it', 'yyy'], ['How often it happens', 'nnn']]),

      ask('room-gone', 'What has to be undone when one step fails?', 'A flight and a hotel are sold as one trip. The seats are held, and then the last room is gone.',
        'saga compensation compensate rollback undo booking travel transaction distributed failed cancel release',
        { coordinator: 'Trip coordinator', payment: 'Payment service', flight: 'Flight service', hotel: 'Hotel service', money: 'Reserve the payment', seats: 'Hold the seats', room: 'Reserve the room', none: 'None left', dropSeats: 'Release the seats', dropMoney: 'Release the payment', released: 'Released', reserving: 'Reserving', all: 'All reserved', booked: 'Booked', undoing: 'Undoing', undone: 'Undone', stuck: 'Not undone after 30 minutes', staff: 'With staff' },
        [
          view('sequence', (w) => sequence(who([w.coordinator, w.payment, w.flight, w.hotel]), say(w.coordinator, w.payment, w.money), say(w.coordinator, w.flight, w.seats), say(w.coordinator, w.hotel, w.room), reply(w.hotel, w.coordinator, w.none), note(w.coordinator, w.undoing),
            say(w.coordinator, w.flight, w.dropSeats), say(w.coordinator, w.payment, w.dropMoney), reply(w.flight, w.coordinator, w.released), reply(w.payment, w.coordinator, w.released)),
            'What was done before: “{dropSeats}” and “{dropMoney}”. The room was never reserved, so there is nothing to undo there.',
            'What happens if undoing fails as well.'),
          view('state', (w) => states('TB', st([w.reserving, w.booked, w.undoing, w.undone, w.staff]), start(w.reserving), go(w.reserving, w.booked, w.all), go(w.reserving, w.undoing, w.none), go(w.undoing, w.undone, w.released), go(w.undoing, w.staff, w.stuck), go(w.staff, w.undone, w.released), end(w.booked, w.undone)),
            'It can’t say what. But it shows that undoing can get stuck, and that a person takes over then.',
            'Which steps have to be undone, and by whom.'),
          view('swimlane', (w) => swimlane('LR', group(w.payment, el([w.money, w.dropMoney])), group(w.flight, el([w.seats, w.dropSeats])), group(w.hotel, el(w.room, 'choice')), group(w.coordinator, el([w.booked, w.undone], 'round')),
            to(w.money, w.seats), to(w.seats, w.room), to(w.room, w.dropSeats, w.none), to(w.dropSeats, w.dropMoney), to(w.dropMoney, w.undone), to(w.room, w.booked, w.all)),
            'Each lane that has done something has a second step that takes it back.',
            'That this can fail, too, and that somebody has to look at it then.')
        ],
        [['What has to be undone', 'yny'], ['Who undoes it', 'yny'], ['What the booking counts as meanwhile', 'pyn'], ['What happens if undoing fails', 'nyn'], ['How often it happens', 'nnn']]),

      ask('charged-twice', 'Is anybody charged twice when an answer gets lost?', 'A toll gantry reports a lorry. The answer doesn’t arrive, so it reports the same lorry again.',
        'duplicate duplicates twice idempotent idempotency at-least-once message queue delivery retry acknowledgement exactly once',
        { gantry: 'Toll gantry', queue: 'Queue', charges: 'Charges', number: 'Passage 88417', write: 'Write it down', haveIt: 'I have it', silence: 'No answer for 5 seconds', charge: 'Charge 0.61', known: 'I have that one already', arrived: 'Has the answer arrived?', isKnown: 'Is the number known?', yes: 'Yes', no: 'No', drop: 'Don’t send it again', nothing: 'Do nothing', lorry: 'Lorry', passage: 'Passage', message: 'Message', booking: 'Booking', makes: 'makes', reported: 'is reported in', leads: 'leads to' },
        [
          view('sequence', (w) => sequence(who([w.gantry, w.queue, w.charges]), say(w.gantry, w.queue, w.number), lost(w.queue, w.gantry, w.haveIt), note(w.gantry, w.silence), say(w.gantry, w.queue, w.number), reply(w.queue, w.gantry, w.haveIt),
            say(w.queue, w.charges, w.number), note(w.charges, w.charge), say(w.queue, w.charges, w.number), reply(w.charges, w.queue, w.known)),
            'No. The same number arrives twice, and {charges} says “{known}”.',
            'For how long {charges} has to remember the number.'),
          view('flowchart', (w) => flow('TB', el(w.number, 'pill'), el(w.write), el(w.arrived, 'choice'), el(w.isKnown, 'choice'), el([w.drop, w.charge, w.nothing], 'pill'),
            to(w.number, w.write), to(w.write, w.arrived, w.haveIt), to(w.arrived, w.number, w.no), to(w.arrived, w.drop, w.yes), to(w.write, w.isKnown), to(w.isKnown, w.charge, w.no), to(w.isKnown, w.nothing, w.yes)),
            'No. It can go round as often as it likes, and each time “{isKnown}” is asked before any money moves.',
            'Who asks these questions, and that the answer got lost on the way back.'),
          view('er', (w) => er([w.lorry, w.passage, w.message, w.booking], has(w.lorry, '||--o{', w.passage, w.makes), has(w.passage, '||--|{', w.message, w.reported), has(w.passage, '||--o|', w.booking, w.leads)),
            'No. A passage can be reported in one or more messages, but it leads to one booking at most.',
            'How it comes to a second message, and who notices that.')
        ],
        [['What happens to the second report', 'yyn'], ['Why there is a second one', 'ypn'], ['What must never be there twice', 'nny'], ['Who has to remember something', 'ynn'], ['How often answers get lost', 'nnn']]),

      ask('silent-fault', 'Who notices a fault that nobody reports?', 'A part takes in every emergency call, and passes none of them on. It doesn’t report an error.',
        'monitoring silent outage alarm health check watchdog emergency call incident failover undetected',
        { phones: 'Phone network', first: 'First core', second: 'Second core', watcher: 'Watcher', room: 'Watch room', call: 'A call', silence: 'It doesn’t ring', same: 'The same call', rings: 'It rings', test: 'Test call', stop: 'Take no more calls', out: 'The first core is out', full: 'A counter is full', before: '23:54', after: '23:56' },
        [
          view('sequence', (w) => sequence(who([w.phones, w.first, w.second, w.watcher]), who(w.room, 'actor'), say(w.phones, w.first, w.call), note(w.phones, w.silence), say(w.phones, w.second, w.same), reply(w.second, w.phones, w.rings), say(w.watcher, w.first, w.test), note(w.watcher, w.silence), say(w.watcher, w.first, w.stop), say(w.watcher, w.room, w.out)),
            'Two do. {phones} tries somewhere else, and {watcher} makes a call of its own and waits for the ringing.',
            'How long all this takes, and what was wrong.'),
          view('flowchart', (w) => flow('LR', el(w.phones), el([w.first, w.second], 'hex'), el(w.watcher), el(w.room, 'pill'), to(w.phones, w.first, w.call), to(w.phones, w.second, w.same, '-.->'), to(w.watcher, [w.first, w.second], w.test), to(w.watcher, w.room, w.out)),
            'Not {first}: no arrow leads away from it, so whoever waits for its report hears nothing. {watcher} has to ask.',
            'What happened that night, and in which order.', PARTS),
          view('timeline', (w) => timeline([w.before, w.full, w.silence], [w.after, w.test, w.stop, w.out]),
            'It can’t say who. But it takes two minutes from “{full}” to “{out}”.',
            'Who makes the test call, and who is told.')
        ],
        [['Who notices it', 'yyn'], ['What is tried in which order', 'ynp'], ['How long it takes', 'nny'], ['What has to be built for it', 'pyn'], ['Why the fault was there', 'nnp']]),

      ask('place-or-data', 'Is the place gone, or is the data broken?', 'A data centre burns down, or a program deletes three months of orders. Each needs something else.',
        'disaster recovery backup restore ransomware outage failover standby continuity fire deleted lost corrupt',
        { trouble: 'No orders can be taken', fine: 'Is the data fine?', yes: 'Yes', no: 'No', place: 'The place is gone', data: 'The data is broken', standby: 'Standby site', copy: 'Copy that follows at once', vault: 'Backup nobody can change', journal: 'Journal of all orders', takeOver: 'Take over', before: 'Go back to before the fault', since: 'What has come in since?', orders: 'Orders', add: 'Add what is missing', release: 'Release it', team: 'Recovery team' },
        [
          view('flowchart', (w) => flow('TB', el(w.trouble, 'pill'), el(w.fine, 'choice'), el([w.takeOver, w.before, w.add]), el(w.release, 'pill'), to(w.trouble, w.fine), to(w.fine, w.takeOver, w.yes), to(w.fine, w.before, w.no), to([w.takeOver, w.before], w.add), to(w.add, w.release)),
            'One question decides: “{fine}” Only if the answer is “{yes}” does a fresh copy help.',
            'What has to be there before it happens.'),
          view('mindmap', (w) => mindmap(w.trouble, [w.place, [w.standby], [w.copy]], [w.data, [w.vault], [w.journal]]),
            'Two branches, and nothing stands in both. A copy that follows at once doesn’t help with broken data, and a backup doesn’t replace a site.',
            'What to do, and in which order.'),
          view('sequence', (w) => sequence(who(w.team, 'actor'), who([w.vault, w.journal, w.standby]), say(w.team, w.vault, w.before), say(w.team, w.journal, w.since), reply(w.journal, w.team, w.orders), say(w.team, w.standby, w.add), say(w.team, w.standby, w.release)),
            'This is for broken data: first the past, then what has come in since, and only then “{release}”.',
            'The other case. That would be a diagram of its own.')
        ],
        [['What has to be prepared', 'nyp'], ['What to do first', 'yny'], ['Both cases, side by side', 'yyn'], ['Who has what is needed', 'nny'], ['How long it takes', 'nnn']]),

      ask('no-figure', 'Is it zero, or is there no figure?', '412 sensors of a waterworks are silent. A program once took that for zero, and closed the valves.',
        'missing data null zero sensor sensors stream streaming monitoring gap silence iot network alarm unknown',
        { sensors: 'Sensors', calculator: 'Calculator', watch: 'Silence watch', room: 'Control room', none: 'No figure', silent: 'All are silent at once', late: 'All values, with their times', normal: 'All was normal', came: 'Has a value come?', every: 'Are all of them silent?', yes: 'Yes', no: 'No', show: 'Show the value', network: 'It is the network', sensor: 'It is that sensor', arrives: 'Figures arrive', quiet: 'Silent', corrected: 'Corrected' },
        [
          view('sequence', (w) => sequence(who([w.sensors, w.calculator, w.watch]), who(w.room, 'actor'), say(w.calculator, w.room, w.none), say(w.watch, w.room, w.silent), note(w.room, w.network), say(w.sensors, w.calculator, w.late), say(w.calculator, w.room, w.normal)),
            '“{none}”, says {calculator}. {watch} adds “{silent}”, and from that, {room} sees the reason.',
            'What it would mean if a single sensor were silent.'),
          view('flowchart', (w) => flow('TB', el([w.came, w.every], 'choice'), el([w.show, w.network, w.sensor], 'pill'), el(w.none), to(w.came, w.show, w.yes), to(w.came, w.none, w.no), to(w.none, w.every), to(w.every, w.network, w.yes), to(w.every, w.sensor, w.no)),
            'Two questions tell. A zero would be a value, and on the way to “{show}”.',
            'What becomes of the values that come later.'),
          view('state', (w) => states('LR', st([w.arrives, w.quiet, w.corrected]), start(w.arrives), go(w.arrives, w.quiet, w.none), go(w.quiet, w.corrected, w.late), go(w.corrected, w.arrives, w.normal)),
            '“{quiet}” is a state of its own, and not a number.',
            'How to tell the network from a broken sensor.')
        ],
        [['How to tell them apart', 'nyn'], ['Who notices it', 'ynn'], ['That silence isn’t a value', 'yyy'], ['What becomes of the late values', 'yny'], ['How much water is flowing', 'nnn']])
    ] },

    { label: 'How long it takes', questions: [
      ask('town-warned', 'How long until the town is warned?', 'Ammonia is leaking, and a cloud drifts towards a town. It arrives after 14 minutes.',
        'time duration minutes schedule deadline warning alert emergency fast slow delay latency longest',
        { works: 'Chemical works', services: 'Hospital', officer: 'Duty officer', second: 'Second officer', town: 'Town', leak: 'Ammonia is leaking', tell: 'Tell the services', write: 'Write the warning', check: 'Check it', yes: 'Yes, it is real', send: 'Send it', warn: 'Go inside, shut the windows', left: 'Time to shut the windows', arrives: 'The cloud arrives', t0: '16:10', t1: '16:11', t5: '16:15', t8: '16:18', t14: '16:24' },
        [
          view('gantt', (w) => gantt(CLOCK, section(w.services, [w.tell, '2027-01-04 16:10, 1m']), section(w.officer, [w.write, 'write, 2027-01-04 16:10, 5m']), section(w.second, [w.check, 'check, after write, 2m']), section(w.town, [w.send, 'send, after check, 1m'], [w.left, 'active, crit, left, after send, 6m'], [w.arrives, 'milestone, after left, 0m'])),
            'Eight minutes, and five of them go into writing. That leaves six to shut the windows.',
            'What the warning says, and who hears of it from whom.'),
          view('sequence', (w) => sequence(who(w.works), who([w.officer, w.second], 'actor'), who([w.services, w.town]), say(w.works, w.officer, w.leak), say(w.officer, w.services, w.leak), say(w.officer, w.second, w.check), reply(w.second, w.officer, w.yes), say(w.officer, w.town, w.warn)),
            'Until {second} has agreed. That is one more step, and it is there on purpose.',
            'The minutes, and that the cloud is on its way.'),
          view('timeline', (w) => timeline([w.t0, w.leak], [w.t1, w.tell], [w.t5, w.check], [w.t8, w.warn], [w.t14, w.arrives]),
            'Until {t8}, and the cloud comes at {t14}.',
            'What takes so long. All points are equally far apart, whether it is one minute or six.')
        ],
        [['How long each step takes', 'ynn'], ['What is left in the end', 'ynp'], ['Who has to agree', 'pyn'], ['What the warning says', 'nyy'], ['Whether people hear it', 'nnn']]),

      ask('nobody-answers', 'Who is called if nobody answers?', 'At night, a laboratory value is alarming, and the doctor on the ward is at another bed.',
        'escalation escalate on-call alarm alert pager notify hospital doctor reminder false',
        { lab: 'Laboratory', desk: 'Case desk', ward: 'Ward doctor', other: 'Second doctor', value: 'Potassium 6.9', come: 'Please come', silence: '5 minutes, no answer', going: 'I’m going', corrected: 'Corrected: 4.1', stop: 'Stop, it was wrong', next: 'Call the next one', answers: 'Does anybody answer?', yes: 'Yes', no: 'No' },
        [
          view('sequence', (w) => sequence(who([w.lab, w.desk]), who([w.ward, w.other], 'actor'), say(w.lab, w.desk, w.value), say(w.desk, w.ward, w.come), note(w.desk, w.silence), say(w.desk, w.other, w.come), reply(w.other, w.desk, w.going), say(w.lab, w.desk, w.corrected), say(w.desk, w.other, w.stop)),
            '{other}, after “{silence}”. And whoever is on the way is told if the value was wrong.',
            'What happens if {other} doesn’t answer either.'),
          view('flowchart', (w) => flow('TB', el(w.value, 'pill'), el(w.come), el(w.answers, 'choice'), el(w.next), el(w.going, 'pill'), to(w.value, w.come), to(w.come, w.answers), to(w.answers, w.going, w.yes), to(w.answers, w.next, w.no), to(w.next, w.answers)),
            'The next one, and then the one after that, until somebody answers.',
            'Who that is, and what happens at the end of the list.'),
          view('gantt', (w) => gantt(CLOCK, section(w.ward, [w.silence, 'active, crit, wait, 2027-01-04 04:02, 5m']), section(w.other, [w.come, 'ring, after wait, 1m'], [w.going, 'going, after ring, 7m']), section(w.lab, [w.corrected, 'milestone, after going, 0m'])),
            'After six minutes, {other} is on the way. Five of them were waiting.',
            'Who calls whom, and to whom one could still turn.')
        ],
        [['Who is called', 'yny'], ['What if the next one is silent, too', 'nyn'], ['How long it takes', 'pny'], ['That the alarm was false', 'yny'], ['How many alarms are false', 'nnn']]),

      ask('who-holds-up', 'What is an application waiting for?', 'Seven offices have four weeks to give their opinion. One of them says nothing.',
        'waiting stuck delay overdue deadline approval bottleneck permit process office reminder responsible late',
        { desk: 'Planning desk', six: 'Six offices', water: 'Water office', clerk: 'Clerk', askAll: 'Ask for an opinion', replied: 'Replied', silent: 'No reply', wait: 'Waiting for a reply', remind: 'Reminder', due: 'Time is up', phone: 'Phone them', more: 'One more week', decide: 'Decide', next: 'Next' },
        [
          view('gantt', (w) => gantt([...DAYS, 'tickInterval 1week'], section(w.six, [w.replied, 'done, 2027-03-04, 14d']), section(w.water, [w.wait, 'active, crit, wait, 2027-03-04, 28d'], [w.remind, 'milestone, 2027-03-25, 0d'], [w.due, 'milestone, 2027-04-01, 0d']), section(w.clerk, [w.more, 'after wait, 7d'])),
            'For {water}, for four weeks. After “{due}”, a person takes over, and not the program.',
            'Who asks whom, and what has to be there before anybody can decide.'),
          view('kanban', (w) => kanban([w.wait, w.water], [w.replied, w.six], [w.next, w.decide]),
            'For the card in the first column.',
            'Since when it has been there, and what is done about it.'),
          view('swimlane', (w) => swimlane('TB', group(w.six, el(w.replied)), group(w.desk, el([w.askAll, w.remind])), group(w.water, el(w.silent)), group(w.clerk, el([w.phone, w.decide])), to(w.askAll, [w.replied, w.silent]), to(w.silent, w.remind), to(w.remind, w.phone, w.due), to([w.replied, w.phone], w.decide)),
            'For the lane of {water}. The other way to “{decide}” has long been open, but one of them isn’t enough.',
            'How long it has been waiting already.')
        ],
        [['What it is waiting for', 'yyy'], ['Since when, and until when', 'ynn'], ['Who does something about it', 'yny'], ['What has to come before the decision', 'npy'], ['How far each office is, at one moment', 'pyp'], ['Why there is no reply', 'nnn']]),

      ask('interface-ends', 'How does one get rid of an old interface?', '37 shops still use it. It takes fourteen months, and most of that isn’t technology.',
        'deprecate deprecation retire sunset api version migration remove legacy phase out months interface',
        { shops: 'Shops that use it', tell: 'Say so with each answer', ring: 'Ring up the last ones', hour: 'Closed for an hour', day: 'Closed for a day', closed: 'Closed for good', inUse: 'In use', announced: 'Announced', few: 'Few are left', somebody: 'Somebody rings up', nobody: 'Nobody rings up', m0: 'Start', m3: '3 months', m7: '7 months', m8: '8 months', m9: '9 months', m14: '14 months' },
        [
          view('timeline', (w) => timeline([w.m0, w.tell], [w.m7, w.ring], [w.m8, w.hour], [w.m9, w.day], [w.m14, w.closed]),
            'By saying so, by ringing up, and then by closing it for an hour, for a day and for good.',
            'Whether anybody has changed over by then.'),
          view('xychart', (w) => chart([w.m0, w.m3, w.m7, w.m14], w.shops, '0 --> 40', 'bar [37, 18, 4, 0]'),
            'Slowly. The last four take as long as the 33 before them.',
            'What was done so that they changed over.'),
          view('state', (w) => states('TB', st([w.inUse, w.announced, w.hour, w.day, w.closed]), start(w.inUse), go(w.inUse, w.announced, w.tell), go(w.announced, w.hour, w.few), go(w.hour, w.announced, w.somebody), go(w.hour, w.day, w.nobody), go(w.day, w.announced, w.somebody), go(w.day, w.closed, w.nobody), end(w.closed)),
            'By trying it out. From each trial, there is a way back: “{somebody}”.',
            'That this takes more than a year.')
        ],
        [['What is done when', 'ynn'], ['Whether it works', 'nyn'], ['What happens if somebody complains', 'nny'], ['How long it takes', 'yyn'], ['Who the last ones are', 'nnn']]),

      ask('forgotten', 'When is somebody really forgotten?', 'A customer wants their data deleted. It is in files, in older versions of them, and in a copy.',
        'privacy gdpr delete deletion erase erasure retention personal data right copies backup forget',
        { customer: 'Customer', caretaker: 'Caretaker', keys: 'Card keys', files: 'Files', copy: 'Copy', please: 'Please delete my data', which: 'Which number is it here?', number: 'The number', rewrite: 'Write them without it', drop: 'Remove the key', search: 'Is it still there?', no: 'No', gone: 'Gone for good', next: 'Wait for the next run', old: 'Older versions go', copyGoes: 'The copy goes', card: 'Card', key: 'Key', line: 'Receipt line', version: 'Version', means: 'is known by', marks: 'is written on', kept: 'is kept in' },
        [
          view('gantt', (w) => gantt(DAYS, section(w.files, [w.next, 'next, 2027-01-01, 4d'], [w.rewrite, 'milestone, after next, 0d'], [w.old, 'old, after next, 7d']), section(w.copy, [w.copyGoes, 'active, crit, copy, after old, 14d']), section(w.customer, [w.gone, 'milestone, after copy, 0d'])),
            'After up to 25 days. Deleting takes no time. Waiting until nothing old is left does.',
            'Who does it, and how they know what to look for.'),
          view('sequence', (w) => sequence(who(w.customer, 'actor'), who([w.caretaker, w.keys, w.files, w.copy]), say(w.customer, w.caretaker, w.please), say(w.caretaker, w.keys, w.which), reply(w.keys, w.caretaker, w.number), say(w.caretaker, w.files, w.rewrite), say(w.caretaker, w.keys, w.drop), say(w.caretaker, w.files, w.search), reply(w.files, w.caretaker, w.no), say(w.caretaker, w.copy, w.search), reply(w.copy, w.caretaker, w.no), reply(w.caretaker, w.customer, w.gone)),
            'When somebody has looked, and the answer was “{no}”. “{drop}” comes after the files, because only the key says what to look for.',
            'That there are weeks between the steps.'),
          view('er', (w) => er([w.card, w.key, w.line, w.version], has(w.card, '||--o|', w.key, w.means), has(w.key, '|o--o{', w.line, w.marks), has(w.line, '||--|{', w.version, w.kept)),
            'When the last {version} with this {key} is gone. A line that was rewritten today is still there as it was in the older ones.',
            'When each of them is deleted, and by whom.')
        ],
        [['How long it takes', 'ynn'], ['What is done first', 'yyn'], ['Where there is something to delete', 'ppy'], ['Who makes sure of it', 'nyn'], ['Whether the law asks for it', 'nnn']])
    ] },

    { label: 'How many, and how much', questions: [
      ask('stopped-for-nothing', 'How many are stopped for nothing?', 'Of 400,000 payments a day, six are fraud. The bank stops 200, and finds four of them.',
        'fraud false positive positives alarm accuracy rate share percentage detection wrongly blocked numbers proportion',
        { customer: 'Customer', bank: 'Bank', checks: 'Fraud check', payee: 'Payee', payment: 'Payment', unusual: 'Unusual', usual: 'As always', call: 'Did you want this?', genuine: 'Genuine', fraud: 'Fraud', pass: 'Let it go', refuse: 'Refuse it' },
        [
          view('pie', (w) => pie([w.genuine, 196], [w.fraud, 4]),
            '196 of 200. For each payment that is rightly stopped, 49 are stopped for nothing.',
            'The payments that aren’t stopped, and the two frauds among them.'),
          view('flowchart', (w) => flow('TB', el(w.payment, 'pill'), el(w.checks, 'choice'), el(w.call, 'choice'), el([w.pass, w.refuse], 'pill'), to(w.payment, w.checks), to(w.checks, w.pass, w.usual), to(w.checks, w.call, w.unusual), to(w.call, w.pass, w.genuine), to(w.call, w.refuse, w.fraud)),
            'It can’t say how many. It shows that a genuine payment can be stopped, and how it gets free again.',
            'All numbers. Both ways out of “{call}” look equally likely.'),
          view('sequence', (w) => sequence(who(w.customer, 'actor'), who([w.bank, w.checks, w.payee]), say(w.customer, w.bank, w.payment), say(w.bank, w.checks, w.payment), reply(w.checks, w.bank, w.unusual), say(w.bank, w.customer, w.call), reply(w.customer, w.bank, w.genuine), say(w.bank, w.payee, w.payment)),
            'It shows one of the 196: somebody who has to answer first, although nothing is wrong.',
            'That this is what happens to nearly everybody who is stopped.')
        ],
        [['How many there are', 'ynn'], ['What it is like for one of them', 'npy'], ['What decides about it', 'nyp'], ['What happens to a fraud', 'nyn'], ['How many frauds get through', 'nnn']]),

      ask('which-programs', 'Which programs go, and which stay?', 'A city runs 214 programs. To replace all of them would take 24 years.',
        'legacy modernisation modernization portfolio replace retire keep cost budget money million applications decision priorities rationalise',
        { program: 'Program', used: 'Does anybody use it?', stay: 'Can it stay?', reach: 'Could we repair it?', standard: 'Is there a standard one?', yes: 'Yes', no: 'No', off: 'Switch it off', keep: 'Keep it', shell: 'Add a shell', buy: 'Buy a standard one', replace: 'Replace it piece by piece' },
        [
          view('pie', (w) => pie([w.keep, 96], [w.off, 41], [w.shell, 38], [w.buy, 27], [w.replace, 12]),
            'Nearly two thirds stay: 96 as they are, and 38 with something new in front of them.',
            'What it costs. The smallest slice is the most expensive one.'),
          view('treemap', (w) => treemap(w.program, [w.replace, 36], [w.buy, 16.2], [w.shell, 3.04], [w.off, 1.64]),
            'It can’t say how many. But it shows, in millions, that replacing twelve of them costs more than all the rest.',
            'The 96 that are kept as they are. They cost nothing, so they have no area.'),
          view('flowchart', (w) => flow('TB', el(w.program, 'pill'), el([w.used, w.stay, w.reach, w.standard], 'choice'), el([w.off, w.keep, w.shell, w.buy, w.replace], 'pill'), to(w.program, w.used), to(w.used, w.off, w.no), to(w.used, w.stay, w.yes), to(w.stay, w.reach, w.yes), to(w.stay, w.standard, w.no), to(w.reach, w.keep, w.yes), to(w.reach, w.shell, w.no), to(w.standard, w.buy, w.yes), to(w.standard, w.replace, w.no)),
            'At most three questions decide it for each of them. The first is “{used}”, and a no ends it there.',
            'How many end up where, and what that costs.')
        ],
        [['How many there are of each', 'ynn'], ['Where the money goes', 'nyn'], ['Why a program stays or goes', 'nny'], ['Which share is the largest', 'yyn'], ['When it will be done', 'nnn']]),

      ask('one-missing', '412 were sent and 411 arrived. Where is the other one?', 'Orders go from a shop to a factory. One of them has a colour that the factory doesn’t know.',
        'missing lost count message messages dead letter queue integration reconcile numbers add up translation unknown',
        { shop: 'Shop', translator: 'Translator', factory: 'Factory', siding: 'Siding', team: 'Team', order: 'Order in sage', unknown: 'Unknown colour', isKnown: 'Is the colour known?', yes: 'Yes', no: 'No', add: 'Add the colour', again: 'Once again, please', orders: 'Orders' },
        [
          view('sequence', (w) => sequence(who([w.shop, w.translator, w.siding, w.factory]), who(w.team, 'actor'), say(w.shop, w.translator, w.order), say(w.translator, w.siding, w.order), say(w.siding, w.team, w.unknown), say(w.team, w.translator, w.add), say(w.team, w.siding, w.again), say(w.siding, w.translator, w.order), say(w.translator, w.factory, w.order)),
            'In the {siding}, until {team} says “{again}”.',
            'That the other 411 went on meanwhile.'),
          view('flowchart', (w) => flow('LR', el(w.shop, 'pill'), el(w.isKnown, 'choice'), el(w.siding, 'store'), el(w.add), el(w.factory, 'pill'), to(w.shop, w.isKnown, w.order), to(w.isKnown, w.factory, w.yes), to(w.isKnown, w.siding, w.no), to(w.siding, w.add), to(w.add, w.isKnown, w.again)),
            'In the {siding}, like every order that hasn’t arrived: {factory} and {siding} are the only two ways out.',
            'How many are where, and whether one is waiting right now.'),
          view('xychart', (w) => chart([w.shop, w.factory, w.siding], w.orders, '0 --> 450', 'bar [412, 411, 1]'),
            'In the {siding}: 411 and 1 make 412. The one can hardly be seen, so it has to be counted.',
            'Why it is there, and what has to be done.')
        ],
        [['Whether one is lost', 'npy'], ['Why one is waiting', 'yyn'], ['Who does something about it', 'ynn'], ['Where an order can be', 'yyy'], ['How long it has been waiting', 'nnn']]),

      ask('needs-a-person', 'Which steps need a person?', 'An assistant looks things up, moves visits and prepares orders for motors. A motor can’t be sent back.',
        'approval human loop ai agent assistant automation confirm irreversible tool mcp permission',
        { dispatcher: 'Dispatcher', assistant: 'Assistant', parts: 'Parts system', find: 'Look it up', move: 'Move a visit', prepare: 'Prepare the order', draft: 'A draft for you', read: 'Read it and order', order: 'One motor', ordered: 'Ordered', looks: 'Only looks', undo: 'Can be undone', never: 'Can’t be undone' },
        [
          view('swimlane', (w) => swimlane('TB', group(w.assistant, el([w.find, w.move, w.prepare])), group(w.dispatcher, el(w.read)), group(w.parts, el(w.order)), to(w.find, [w.move, w.prepare]), to(w.prepare, w.read), to(w.read, w.order)),
            'One: “{read}”. “{move}” needs nobody, because it can be undone.',
            'How often that is. If it were all day long, nobody would read any more.'),
          view('pie', (w) => pie([w.looks, 57000], [w.undo, 2400], [w.never, 600]),
            'One in a hundred: 600 of 60,000 a day.',
            'Who is asked, and what happens then.'),
          view('sequence', (w) => sequence(who(w.dispatcher, 'actor'), who([w.assistant, w.parts]), say(w.assistant, w.parts, w.find), say(w.assistant, w.parts, w.prepare), reply(w.assistant, w.dispatcher, w.draft), say(w.dispatcher, w.parts, w.order), reply(w.parts, w.dispatcher, w.ordered)),
            'The last one. {assistant} never says “{order}” to {parts}: only {dispatcher} does.',
            'That a visit is moved without asking anybody.')
        ],
        [['Who does which step', 'yny'], ['What is done without asking', 'yyp'], ['How often somebody is asked', 'nyn'], ['What is said to whom', 'nny'], ['Whether it is the right motor', 'nnn']])
    ] },

    { label: 'Who may do what', questions: [
      ask('app-sees', 'What can an app see of me?', 'Somebody connects an app to their health record, and doesn’t want it to know everything.',
        'consent permission authorization authorisation oauth scope access privacy health patient app login grant revoke smart fhir',
        { patient: 'Patient', app: 'App', desk: 'Key desk', record: 'Health record', want: 'Medicines, allergies, diagnoses', less: 'Not the diagnoses', key: 'Key for two of three', read: 'Read what was allowed', entries: 'Nine entries', connect: 'Connect an app', choose: 'Choose what it may see', back: 'Take it back', asked: 'Asked for', allowed: 'Allowed', nothing: 'Nothing at all', ended: 'Ended' },
        [
          view('sequence', (w) => sequence(who(w.patient, 'actor'), who([w.app, w.desk, w.record]), say(w.patient, w.app, w.connect), say(w.app, w.desk, w.want), say(w.desk, w.patient, w.want), reply(w.patient, w.desk, w.less), reply(w.desk, w.app, w.key), say(w.app, w.record, w.read), reply(w.record, w.app, w.entries)),
            'Less than it wanted. {patient} is asked by {desk}, and not by {app}.',
            'How to take it back.'),
          view('usecase', (w) => usecase(w.record, [w.connect, w.choose, w.back, w.read], [w.patient, w.connect, w.choose, w.back], [w.app, w.read]),
            'What {patient} chooses. {app} can do one thing here, and {patient} the other three.',
            'In which order it happens, and what {app} is told.'),
          view('state', (w) => states('LR', st([w.asked, w.allowed, w.ended]), start(w.asked), go(w.asked, w.allowed, w.choose), go(w.asked, w.ended, w.nothing), go(w.allowed, w.ended, w.back), end(w.ended)),
            'Nothing before “{allowed}”, and nothing new after “{back}”.',
            'What it has read until then. That can’t be fetched back.')
        ],
        [['Who decides about it', 'yyn'], ['That it can be taken back', 'nyy'], ['What comes first', 'yny'], ['What the app is told', 'ynn'], ['What the app does with it', 'nnn']]),

      ask('says-stop', 'What may a company read after I say stop?', 'An app shows all my accounts on one page. This morning, I ended the agreement with it.',
        'consent agreement revoke withdraw open banking account access permission expire contract bank',
        { customer: 'Customer', company: 'Company', bank: 'Bank', what: 'What is new?', three: 'Three bookings', stop: 'Stop', valid: 'Valid', ended: 'Ended by the customer', late: 'The time is over', over: 'Run out', agreement: 'Agreement', account: 'Account', gives: 'gives', gets: 'gets', covers: 'is for' },
        [
          view('sequence', (w) => sequence(who(w.customer, 'actor'), who([w.bank, w.company]), say(w.company, w.bank, w.what), reply(w.bank, w.company, w.three), say(w.customer, w.bank, w.stop), say(w.company, w.bank, w.what), reply(w.bank, w.company, w.ended)),
            'Nothing. The same question gets “{ended}”, because {bank} looks each time.',
            'That it would have ended by itself one day.'),
          view('state', (w) => states('LR', st([w.valid, w.ended, w.over]), start(w.valid), go(w.valid, w.ended, w.stop), go(w.valid, w.over, w.late), end(w.ended, w.over)),
            'Nothing. No way leads back from “{ended}”: whoever wants to go on needs a new agreement.',
            'Who asks, and what they are told.'),
          view('er', (w) => er([w.customer, w.agreement, w.company, w.account], has(w.customer, '||--o{', w.agreement, w.gives), has(w.company, '||--o{', w.agreement, w.gets), has(w.agreement, '}o--|{', w.account, w.covers)),
            'It can’t say. But it shows where to look: at the agreement for this company and this account.',
            'Whether an agreement is still valid.')
        ],
        [['Whether it is still allowed', 'yyn'], ['Who is told', 'ynn'], ['What an agreement can become', 'nyn'], ['Which accounts it is about', 'nny'], ['What the company has kept', 'nnn']]),

      ask('stolen-laptop', 'How long can a thief use a stolen laptop?', 'Somebody was signed in when their laptop was stolen. The pages are still open.',
        'security zero trust session access revoke device lock theft stolen authorization check attacker',
        { owner: 'Owner', security: 'Security team', decision: 'Decision service', gateway: 'Gateway', thief: 'Thief', gone: 'My laptop is gone', lock: 'Lock it', page: 'The next page', still: 'Still allowed?', no: 'No', yes: 'Yes', stop: 'End of the session', signedIn: 'Signed in', locked: 'Locked', ended: 'Ended', person: 'Do we know the person?', device: 'Do we know the device?', may: 'May they do this?', open: 'Show it', refuse: 'Refuse it' },
        [
          view('sequence', (w) => sequence(who([w.owner, w.security, w.thief], 'actor'), who([w.gateway, w.decision]), say(w.owner, w.security, w.gone), say(w.security, w.decision, w.lock), say(w.thief, w.gateway, w.page), say(w.gateway, w.decision, w.still), reply(w.decision, w.gateway, w.no), reply(w.gateway, w.thief, w.stop)),
            'Until the next page after “{lock}”. What counts is the call, and not the theft.',
            'That every page before was checked in the same way.'),
          view('state', (w) => states('LR', st([w.signedIn, w.locked, w.ended]), start(w.signedIn), go(w.signedIn, w.signedIn, w.page), go(w.signedIn, w.locked, w.gone), go(w.locked, w.ended, w.page), end(w.ended)),
            'Until “{locked}”. After that, the same click leads to the end.',
            'Who locks it, and who checks it.'),
          view('flowchart', (w) => flow('LR', el(w.page, 'pill'), el([w.person, w.device, w.may], 'choice'), el([w.open, w.refuse], 'pill'), to(w.page, w.person), to(w.person, w.device, w.yes), to(w.device, w.may, w.yes), to(w.may, w.open, w.yes), to([w.person, w.device, w.may], w.refuse, w.no)),
            'Until one of three answers is “{no}”. The questions are asked for every page, and not only in the morning.',
            'How it becomes known that the laptop is gone.')
        ],
        [['Who does what', 'ynn'], ['What is asked each time', 'pny'], ['What ends it', 'yyp'], ['That it is checked on every page', 'nyy'], ['How soon the owner notices', 'nnn']]),

      ask('somebody-left', 'Who finds out that somebody has left?', 'A foreman leaves a building firm. The plans they could see are with another company.',
        'offboarding leaver identity federation sign-in account deactivate employee sso provisioning access left staff',
        { admin: 'Administrator', signIn: 'Sign-in service', accounts: 'Account service', plans: 'Plan room', firm: 'Building firm', provider: 'Software company', lock: 'Lock this account', left: 'No longer active', still: 'Still active?', no: 'No', stop: 'End the session', active: 'Active', locked: 'Locked', over: 'Signed out' },
        [
          view('sequence', (w) => sequence(who(w.admin, 'actor'), who([w.signIn, w.accounts, w.plans]), say(w.admin, w.signIn, w.lock), say(w.signIn, w.accounts, w.left), say(w.plans, w.accounts, w.still), reply(w.accounts, w.plans, w.no), say(w.plans, w.plans, w.stop)),
            '{accounts} is told at once. {plans} only finds out when it asks.',
            'Which of them belongs to whom.'),
          view('c4', (w) => c4('C4Container', within('Enterprise_Boundary', w.firm, c4el('Person', w.admin), c4el('Container', w.signIn)), within('Enterprise_Boundary', w.provider, c4el('Container', w.accounts, w.plans)), c4rel(w.admin, w.signIn, w.lock), c4rel(w.signIn, w.accounts, w.left), c4rel(w.plans, w.accounts, w.still)),
            'One arrow crosses the border between the two companies. If it is missing, nobody over there finds out.',
            'When each of them knows.'),
          view('state', (w) => states('LR', st([w.active, w.locked, w.over]), start(w.active), go(w.active, w.locked, w.left), go(w.locked, w.over, w.still), end(w.over)),
            'It can’t say who. But between “{locked}” and “{over}”, there is still a plan on the screen.',
            'Who tells whom, and that two companies take part.')
        ],
        [['Who tells whom', 'yyn'], ['What belongs to which company', 'nyn'], ['What comes first', 'yny'], ['What is still open meanwhile', 'pny'], ['Whether the firm remembers to do it', 'nnn']]),

      ask('admin-hour', 'Who can change everything, and for how long?', 'At three in the morning, a database has to be repaired. Nobody is an administrator all day long.',
        'privileged access admin administrator rights temporary just-in-time approval grant session security root password',
        { person: 'Person on call', desk: 'Request desk', owner: 'Owner', gateway: 'Session gateway', database: 'Database', hour: 'One hour, please', may: 'May they?', yes: 'Yes, go ahead', no: 'No', until: 'Until 04:10', open: 'Open it', record: 'Connected and recorded', none: 'No rights', asked: 'Asked for', granted: 'Rights for one system', over: 'The hour is over' },
        [
          view('sequence', (w) => sequence(who([w.person, w.owner], 'actor'), who([w.desk, w.gateway, w.database]), say(w.person, w.desk, w.hour), say(w.desk, w.owner, w.may), reply(w.owner, w.desk, w.yes), reply(w.desk, w.person, w.until), say(w.person, w.gateway, w.open), say(w.gateway, w.database, w.open), reply(w.gateway, w.person, w.record)),
            '{person}, once {owner} has agreed, and only through {gateway}.',
            'What happens when the hour is over.'),
          view('state', (w) => states('LR', st([w.none, w.asked, w.granted]), start(w.none), go(w.none, w.asked, w.hour), go(w.asked, w.granted, w.yes), go(w.asked, w.none, w.no), go(w.granted, w.none, w.over)),
            'Nobody, except between “{yes}” and “{over}”. Every way leads back to “{none}”.',
            'Who agrees, and that all of it is recorded.'),
          view('gantt', (w) => gantt(CLOCK, section(w.person, [w.none, 'done, before, 2027-01-04 02:30, 40m'], [w.granted, 'active, crit, hour, after before, 60m'], [w.none, 'done, after hour, 40m']), section(w.owner, [w.yes, 'milestone, after before, 0m'])),
            'For one hour. Before it and after it, it says “{none}”.',
            'How they get in, and what they do there.')
        ],
        [['Who has to agree', 'yny'], ['What happens after a no', 'nyn'], ['How long it lasts', 'ppy'], ['That it ends by itself', 'nyy'], ['That it is recorded', 'ynn'], ['Whether the repair was right', 'nnn']]),

      ask('model-learns', 'What does the language model get to know?', 'A clerk asks about a medical report. The model runs in the same house, and still needn’t know everything.',
        'llm ai privacy data minimisation confidential private model prompt personal medical log audit',
        { clerk: 'Clerk', assistant: 'Report assistant', door: 'Inner door', reports: 'Report system', model: 'Model server', log: 'Log', house: 'In the same house', question: 'Question', passages: 'Four passages', who: 'Name of the clerk', number: 'Number of the report', may: 'May they read it?', yes: 'Yes', only: 'Question and passages', forWhom: 'All of it, for this clerk', answer: 'Answer', entry: 'Who, when, which report' },
        [
          view('flowchart', (w) => flow('LR', el([w.question, w.passages, w.who, w.number], 'message'), el(w.door, 'hex'), el(w.model), el(w.log, 'store'), to([w.question, w.passages, w.who, w.number], w.door), to(w.door, w.model, w.only), to(w.door, w.log, w.entry)),
            'Two of four. {door} lets the question and the passages through, and the other two only get into {log}.',
            'Who asks, and that it is checked whether they may.', { shows: 'What goes in, and where each part of it ends up.', pick: 'It is about the data, and not about who talks to whom.' }),
          view('sequence', (w) => sequence(who(w.clerk, 'actor'), who([w.assistant, w.door, w.reports, w.model, w.log]), say(w.clerk, w.assistant, w.question), say(w.assistant, w.reports, w.number), reply(w.reports, w.assistant, w.passages), say(w.assistant, w.door, w.forWhom), say(w.door, w.reports, w.may), reply(w.reports, w.door, w.yes), say(w.door, w.model, w.only), reply(w.model, w.door, w.answer), reply(w.door, w.assistant, w.answer), reply(w.assistant, w.clerk, w.answer), say(w.door, w.log, w.entry)),
            '“{only}”, and only after {reports} has said “{yes}”.',
            'What it doesn’t get to know. A sequence only shows what is said.'),
          view('c4', (w) => c4('C4Container', c4el('Person', w.clerk), within('System_Boundary', w.house, c4el('Container', w.assistant, w.door), c4el('ContainerDb', w.reports), c4el('Container', w.model), c4el('ContainerDb', w.log)), c4rel(w.clerk, w.assistant, w.question), c4rel(w.assistant, w.reports, w.number), c4rel(w.assistant, w.door, w.forWhom), c4rel(w.door, w.model, w.only), c4rel(w.door, w.reports, w.may), c4rel(w.door, w.log, w.entry)),
            'What comes through {door}. No other arrow leads to {model}.',
            'What is left out on the way there.')
        ],
        [['What the model gets', 'yyy'], ['What it doesn’t get', 'ynn'], ['Whether somebody may ask', 'nyp'], ['What is inside the house', 'nny'], ['What comes first', 'nyn'], ['Whether the answer is right', 'nnn']])
    ] },

    { label: 'What belongs together', questions: [
      ask('who-saw-it', 'Who has seen the wrong value?', 'A laboratory corrects a result. Two people have already opened the old one.',
        'audit trail history version correction corrected log traceability data model record hospital notify mistake',
        { lab: 'Laboratory', records: 'Records', log: 'Log', clinicians: 'Clinicians', first: 'Potassium 6.9', show: 'Open it', right: 'Corrected: 4.1', which: 'Who saw the first one?', two: 'Two people', again: 'Please look again', opened: 'Two people open it', value: 'Value', version: 'Version', look: 'Look', person: 'Person', has: 'has', seen: 'is opened in', takes: 'takes', t0: '14:02', t1: '14:10', t2: '14:40' },
        [
          view('er', (w) => er([w.value, w.version, w.look, w.person], has(w.value, '||--|{', w.version, w.has), has(w.version, '||--o{', w.look, w.seen), has(w.person, '||--o{', w.look, w.takes)),
            'Everybody with a {look} at the first {version}. If either of the two weren’t kept, nobody could say.',
            'Who it was this time, and when.'),
          view('sequence', (w) => sequence(who(w.lab), who([w.records, w.log]), who(w.clinicians, 'actor'), say(w.lab, w.records, w.first), say(w.clinicians, w.records, w.show), say(w.lab, w.records, w.right), say(w.records, w.log, w.which), reply(w.log, w.records, w.two), say(w.records, w.clinicians, w.again)),
            '“{two}”, says {log}, and they are told.',
            'What has to be kept so that {log} can answer.'),
          view('timeline', (w) => timeline([w.t0, w.first], [w.t1, w.opened], [w.t2, w.right, w.again]),
            'Whoever opened it before {t2}.',
            'How anybody knows that, and who tells them.')
        ],
        [['What has to be kept', 'ynn'], ['Who tells whom', 'nyn'], ['When it happened', 'npy'], ['That there are two versions', 'ypy'], ['What they did with the old value', 'nnn']]),

      ask('why-this-figure', 'Why is the figure lower than last year?', 'A pension was forecast at 1,160. Now it says 1,104, and somebody asks why.',
        'history event sourcing audit explain change changed reason journal correction past trend figure number difference',
        { member: 'Member', clerk: 'Clerk', journal: 'Journal', before: 'Last year it was 1,160', both: 'As of today, and of May 2025', entry: 'Entry 441 is new', letter: 'Here is the letter', wrong: 'That is wrong', forecast: 'Forecast', fewer: 'Fewer hours reported', back: 'Correction taken back', pension: 'Pension', d1: 'May 2025', d2: 'March 2026', d3: 'July 2026' },
        [
          view('timeline', (w) => timeline([w.d1, w.forecast], [w.d2, w.fewer], [w.d3, w.back]),
            'Because of “{fewer}” in {d2}. Nothing was overwritten, so it can still be seen.',
            'How much it changed.'),
          view('xychart', (w) => chart([w.d1, w.d2, w.d3], w.pension, '1000 --> 1200', 'line [1160, 1104, 1160]'),
            'It can’t say why. It shows how much: 56 less, and later 56 more.',
            'What had happened. And the axis begins at 1,000, so the change looks larger than it is.'),
          view('sequence', (w) => sequence(who([w.member, w.clerk], 'actor'), who(w.journal), say(w.member, w.clerk, w.before), say(w.clerk, w.journal, w.both), reply(w.journal, w.clerk, w.entry), reply(w.clerk, w.member, w.letter), say(w.member, w.clerk, w.wrong), say(w.clerk, w.journal, w.back)),
            '“{entry}”, says {journal}. It can still tell what was known a year ago.',
            'What became of the figure.')
        ],
        [['How much it changed', 'nyn'], ['What caused it', 'ynp'], ['What was known when', 'ynp'], ['How to find out', 'nny'], ['What the figure should be', 'nnn']]),

      ask('data-promise', 'What is promised about these data?', 'A report needs the waste figures of 500 stores by five o’clock. Today, twelve of them are missing.',
        'data contract quality service level sla data product owner mesh responsible requirement complete freshness promise',
        { bakery: 'Bakery desk', waste: 'Waste per store', checker: 'Checker', report: 'Morning report', forecast: 'Forecast', promise: 'Complete and on time', all: 'All 500 stores by 5:00', data: 'Data', program: 'Program', ready: 'Monday is ready', twelve: 'Twelve stores are missing', ask: 'Waste for Monday?', soFar: 'So far, 488 stores', makes: 'answers for', uses: 'is used by' },
        [
          view('requirement', (w) => text('requirementDiagram', `requirement ${shown(w.promise)} {`, '  id: R1', `  text: ${shown(w.all)}`, '  risk: medium', '  verifymethod: test', '}', [[w.waste, w.data], [w.checker, w.program]].map(([one, kind]) => [`element ${shown(one)} {`, `  type: ${shown(kind)}`, '}']), `${shown(w.waste)} - satisfies -> ${shown(w.promise)}`, `${shown(w.checker)} - verifies -> ${shown(w.promise)}`),
            '“{all}”. {waste} has to keep to it, and {checker} checks whether it does.',
            'What happens if it isn’t kept, and who has to do something then.'),
          view('sequence', (w) => sequence(who(w.bakery, 'actor'), who([w.checker, w.report]), say(w.bakery, w.checker, w.ready), reply(w.checker, w.bakery, w.twelve), say(w.report, w.checker, w.ask), reply(w.checker, w.report, w.soFar)),
            'It shows a day on which the promise isn’t kept. {bakery} is told, and {report} hears what is missing.',
            'What was promised in the first place.'),
          view('flowchart', (w) => flow('LR', el(w.bakery, 'pill'), el(w.waste, 'store'), el([w.report, w.forecast]), to(w.bakery, w.waste, w.makes), to(w.waste, [w.report, w.forecast], w.uses)),
            'It can’t say what. It shows who has to keep the promise, and who relies on it.',
            'Until when they are needed, and how complete.', { shows: 'Who makes something, and who uses it.', pick: 'You want to know whom to ask, or who has to be told about a change.' })
        ],
        [['What exactly is promised', 'ynn'], ['What checks it', 'yyn'], ['Who answers for it', 'npy'], ['Who relies on it', 'nyy'], ['What happens if it isn’t kept', 'nyn'], ['Why the stores are missing', 'nnn']]),

      ask('has-to-answer', 'Who has to answer before a guest gets a pitch?', 'A guest arrives at a campsite, and a public office has to be told. The office doesn’t answer.',
        'dependency dependencies synchronous asynchronous coupling module modules monolith blocking wait outage availability background',
        { reception: 'Reception', bookings: 'Bookings', pitches: 'Pitches', prices: 'Prices', worker: 'Later worker', office: 'Public office', program: 'Campsite program', guest: 'A guest has arrived', free: 'Is this pitch free?', yes: 'Yes', no: 'No', other: 'Try another one', price: 'Price for 7 nights', amount: 'It is 412', later: 'Later, please', done: 'Registered', save: 'Save all or nothing', pitch: 'Pitch 114', form: 'Form for the night', silence: 'No answer', again: 'Again in an hour' },
        [
          view('sequence', (w) => sequence(who(w.reception, 'actor'), who([w.bookings, w.pitches, w.prices, w.worker, w.office]), say(w.reception, w.bookings, w.guest), say(w.bookings, w.pitches, w.free), reply(w.pitches, w.bookings, w.yes), say(w.bookings, w.prices, w.price), reply(w.prices, w.bookings, w.amount), say(w.bookings, w.worker, w.later, '-)'), reply(w.bookings, w.reception, w.pitch), say(w.worker, w.office, w.form), lost(w.office, w.worker, w.silence), note(w.worker, w.again)),
            '{pitches} and {prices}. {office} is only asked when {reception} has long had its answer.',
            'That {bookings}, {pitches} and {prices} are one program, and don’t fail one by one.'),
          view('c4', (w) => c4('C4Component', c4el('Person', w.reception), within('Container_Boundary', w.program, c4el('Component', w.bookings, w.pitches, w.prices, w.worker)), c4el('System_Ext', w.office), c4rel(w.reception, w.bookings, w.guest), c4rel(w.bookings, w.pitches, w.free), c4rel(w.bookings, w.prices, w.price), c4rel(w.bookings, w.worker, w.later), c4rel(w.worker, w.office, w.form)),
            'Only what is inside the border. {office} is outside, and only {worker} has an arrow to it.',
            'What is asked first, and what waits.'),
          view('flowchart', (w) => flow('TB', el(w.guest, 'pill'), el(w.free, 'choice'), el([w.other, w.price, w.save]), el(w.pitch, 'pill'), el([w.form, w.again]), el(w.done, 'pill'), to(w.guest, w.free), to(w.free, w.other, w.no), to(w.other, w.free), to(w.free, w.price, w.yes), to(w.price, w.save), to(w.save, w.pitch), to(w.save, w.form, '', '-.->'), to(w.form, w.done, '', '-.->'), to(w.form, w.again, w.silence, '-.->'), to(w.again, w.form, '', '-.->')),
            'Nobody on the dotted way. It goes on without the guest.',
            'Which part of the program does what.')
        ],
        [['Who waits for whom', 'ynn'], ['What is one program', 'nyn'], ['What the answer depends on', 'ypy'], ['What is tried again', 'yny'], ['How long it takes', 'nnn']]),

      ask('which-terms', 'Which terms apply to this contract?', 'A hose has burst. The newest terms pay 5,000 for that, and the customer’s terms 1,500.',
        'version valid validity contract terms conditions insurance document retrieval rag search lookup old date period',
        { customer: 'Customer', contract: 'Contract', terms: 'Terms', passage: 'Passage', signs: 'signs', keeps: 'keeps', consist: 'consist of', offer: 'On offer', force: 'In force', t11: 'Terms of 2011', t19: 'Terms of 2019', c11: 'Contract of 2011', question: 'Is a burst hose covered?', lookUp: 'Look up the contract', inside: 'Search in its terms', right: 'Up to 1,500', all: 'Search everywhere', wrong: 'Up to 5,000' },
        [
          view('er', (w) => er([w.customer, w.contract, w.terms, w.passage], has(w.customer, '||--o{', w.contract, w.signs), has(w.contract, '}o--||', w.terms, w.keeps), has(w.terms, '||--|{', w.passage, w.consist)),
            'Exactly one set. Each contract keeps the terms with which it was signed.',
            'Which ones they are, for this contract.'),
          view('gantt', (w) => gantt(['dateFormat YYYY-MM-DD', 'axisFormat %Y'], section(w.offer, [w.t11, 'done, 2011-01-01, 2019-01-01'], [w.t19, '2019-01-01, 2027-01-01']), section(w.force, [w.c11, 'active, crit, 2011-06-01, 2027-01-01'])),
            '{t11}: they were on offer when the contract began.',
            'That the contract keeps them, although there are newer ones.'),
          view('flowchart', (w) => flow('TB', el(w.question, 'pill'), el([w.lookUp, w.inside, w.all]), el([w.right, w.wrong], 'pill'), to(w.question, w.lookUp), to(w.lookUp, w.inside), to(w.inside, w.right), to(w.question, w.all, '', '-.->'), to(w.all, w.wrong, '', '-.->')),
            'Those that “{lookUp}” finds. Whoever searches everywhere finds the newest ones, and promises too much.',
            'Why the old terms still count.')
        ],
        [['How many can apply', 'ynn'], ['When they were on offer', 'nyn'], ['How to find the right ones', 'pny'], ['How one gets it wrong', 'nny'], ['How large the damage is', 'nnn']]),

      ask('one-source', 'Do three findings prove more than one?', 'Three findings say that a motor is worn out. Two of them only quote the first.',
        'evidence source sources proof citation agents ai check verify confirm independent quote circular',
        { claim: 'The motor is worn out', three: 'Finding 3', seven: 'Finding 7', nine: 'Finding 9', remark: 'Note: motor, perhaps?', says: 'says', quotes: 'quotes', analyst: 'Analyst', checker: 'Checker', folder: 'Case folder', engineer: 'Engineer', against: 'What speaks against it?', one: 'All go back to one note', unclear: 'Unclear, please measure' },
        [
          view('flowchart', (w) => flow('LR', el(w.remark, 'message'), el([w.three, w.seven, w.nine]), el(w.claim, 'pill'), to([w.three, w.seven, w.nine], w.claim, w.says), to([w.seven, w.nine], w.three, w.quotes, '-.->'), to(w.three, w.remark, w.quotes, '-.->')),
            'Not here. Whoever follows the dotted arrows always ends at “{remark}”',
            'Who noticed it, and what is done now.', { shows: 'What says something, and what it rests on.', pick: 'You want to check a line of reasoning.' }),
          view('mindmap', (w) => mindmap(w.remark, [w.three, [w.seven], [w.nine]]),
            'Not here. There is one branch, and all three hang on it.',
            'What they claim. That they agree so well can’t be seen.'),
          view('sequence', (w) => sequence(who([w.analyst, w.folder, w.checker]), who(w.engineer, 'actor'), say(w.analyst, w.folder, w.claim), say(w.checker, w.folder, w.against), reply(w.folder, w.checker, w.one), say(w.checker, w.engineer, w.unclear)),
            'Not to {checker}, who asks “{against}”',
            'Which finding quotes which.')
        ],
        [['What rests on what', 'yyp'], ['Why it looked convincing', 'ynn'], ['Who checks it', 'nny'], ['What is done now', 'nny'], ['Whether the motor is worn out', 'nnn']])
    ] },

    { label: 'Two places at once', questions: [
      ask('seat-twice', 'Can a seat be sold twice?', '200,000 people want 18,000 seats, and two cities sell them at the same time.',
        'concurrency reservation booking ticket lock double race consistency hold inventory',
        { buyer: 'Buyer', shop: 'Shop', seats: 'Seats', payment: 'Payment provider', hold: 'Hold it', held: 'Held', yours: 'Yours for ten minutes', pay: 'Pay', aside: 'Set the money aside', sold: 'Sold', take: 'Take the money', ticket: 'Your ticket', free: 'Free', late: 'Ten minutes are over', back: 'Given back', seat: 'Seat', order: 'Order', places: 'places', includes: 'includes' },
        [
          view('state', (w) => states('LR', st([w.free, w.held, w.sold]), start(w.free), go(w.free, w.held, w.hold), go(w.held, w.sold, w.pay), go(w.held, w.free, w.late), go(w.sold, w.free, w.back)),
            'No. Only a free seat can be held, and only a held one can be sold.',
            'Who holds it, and that somebody else may ask at the same moment.'),
          view('sequence', (w) => sequence(who(w.buyer, 'actor'), who([w.shop, w.seats, w.payment]), say(w.buyer, w.shop, w.hold), say(w.shop, w.seats, w.hold), reply(w.seats, w.shop, w.held), reply(w.shop, w.buyer, w.yours), say(w.buyer, w.shop, w.pay), say(w.shop, w.payment, w.aside), say(w.shop, w.seats, w.sold), say(w.shop, w.payment, w.take), reply(w.shop, w.buyer, w.ticket)),
            'Not if every shop asks {seats} first. The money is taken last, when the seat is safe.',
            'What a second buyer hears. That would be another diagram.'),
          view('er', (w) => er([w.buyer, w.order, w.seat], has(w.buyer, '||--o{', w.order, w.places), has(w.order, '|o--|{', w.seat, w.includes)),
            'No. An order includes one or more seats, and at any time, a seat is in one order at most.',
            'How that is kept up when two want the same seat.')
        ],
        [['What may follow what', 'ypn'], ['How many orders a seat can be in', 'nny'], ['When the money is taken', 'nyn'], ['What happens if nobody pays', 'ynn'], ['Who comes first if two ask at once', 'nnn']]),

      ask('shown-free', 'Why does it say free when nothing is free?', '9,000 people want a place on the same course. What they see on the page is a second old.',
        'cqrs eventual consistency stale cache read model view delay lag copy enrol enrolment outdated',
        { student: 'Student', pages: 'Pages', copy: 'Copy for the pages', enrolment: 'Enrolment', truth: 'List of all places', look: 'Statistics I?', three: '3 free, a second ago', want: 'I’d like that one', full: 'No, 300 of 300', other: 'Another course?', follows: 'a second later', left: 'Places left', s0: 'Start', s30: '30 seconds', s60: '60 seconds', s90: '90 seconds' },
        [
          view('sequence', (w) => sequence(who(w.student, 'actor'), who([w.pages, w.enrolment, w.truth]), say(w.student, w.pages, w.look), reply(w.pages, w.student, w.three), say(w.student, w.enrolment, w.want), say(w.enrolment, w.truth, w.want), reply(w.truth, w.enrolment, w.full), reply(w.enrolment, w.student, w.other)),
            'Because time passes between looking and asking. {enrolment} decides, and not the page.',
            'Where the page has its number from, and how fast the places go.'),
          view('flowchart', (w) => flow('LR', el(w.student, 'pill'), el([w.pages, w.enrolment]), el([w.copy, w.truth], 'store'), to(w.student, w.pages, w.look), to(w.student, w.enrolment, w.want), to(w.pages, w.copy), to(w.enrolment, w.truth), to(w.truth, w.copy, w.follows, '-.->')),
            'Because {pages} and {enrolment} ask two different places, and one of them lags behind.',
            'What happens in that second.', PARTS),
          view('xychart', (w) => chart([w.s0, w.s30, w.s60, w.s90], w.left, '0 --> 300', 'line [300, 200, 100, 0]'),
            'Because it goes so fast: three or four places a second, if they go evenly.',
            'That the number on the page is older than the one here.')
        ],
        [['Who decides in the end', 'yyn'], ['Where the number comes from', 'nyn'], ['What the student hears', 'ynn'], ['How fast it goes', 'nny'], ['Whether anybody did something wrong', 'nnn']]),

      ask('account-moves', 'Where does money go while an account moves?', 'A bank changes to a new system, one account after the other. At that very moment, 25.00 arrives.',
        'migration cutover move moving data core banking transfer switch meanwhile balance concurrent',
        { payments: 'Payment system', desk: 'Booking desk', old: 'Old system', new: 'New system', money: '25.00 arrives', lock: 'Lock it', balance: 'It has 1,204.50', wait: 'It waits', open: 'Open it with 1,204.50', zero: 'Set it to 0.00', booked: 'Booked', where: 'Where is the account?', atOld: 'In the old one', moving: 'Moving', atNew: 'In the new one', same: 'Both agree', differ: 'They differ' },
        [
          view('sequence', (w) => sequence(who([w.payments, w.desk, w.old, w.new]), say(w.desk, w.old, w.lock), reply(w.old, w.desk, w.balance), say(w.payments, w.desk, w.money), note(w.desk, w.wait), say(w.desk, w.new, w.open), say(w.desk, w.old, w.zero), say(w.desk, w.new, w.money), reply(w.desk, w.payments, w.booked)),
            'It waits at {desk}, and is then booked in {new}.',
            'Where it goes on any other day.'),
          view('state', (w) => states('LR', st([w.atOld, w.moving, w.atNew]), start(w.atOld), go(w.atOld, w.moving, w.lock), go(w.moving, w.atNew, w.same), go(w.moving, w.atOld, w.differ), end(w.atNew)),
            'It can’t say. But there is a state in between, and somebody has to settle what holds then.',
            'The money, and everybody who takes part.'),
          view('flowchart', (w) => flow('TB', el(w.money, 'pill'), el(w.where, 'choice'), el(w.wait), el([w.old, w.new], 'store'), to(w.money, w.where), to(w.where, w.old, w.atOld), to(w.where, w.wait, w.moving), to(w.where, w.new, w.atNew), to(w.wait, w.where)),
            'Into {old}, into {new}, or it waits. Never into both.',
            'How the account itself gets across.')
        ],
        [['What happens to the money', 'yny'], ['How the account gets across', 'ypn'], ['What if the balances differ', 'nyn'], ['Before, during and after', 'nyy'], ['How many can move in one night', 'nnn']]),

      ask('which-system', 'Which of two systems is in charge?', 'An old program is replaced piece by piece. It takes 22 months, and until the end, the old one is still needed.',
        'migration strangler fig legacy modernisation parallel transition gradual replace roadmap plan phases coexistence',
        { branch: 'Branch', door: 'Front door', new: 'New service', old: 'Old system', accounting: 'Accounting', contract: 'New contract', copy: 'A copy, please lock it', done: 'Done', invoice: 'Invoice', moved: 'Has the branch moved?', yes: 'Yes', no: 'No', prepare: 'Prepare', prices: 'Prices', rest: 'Contracts and the rest', off: 'Switch the old one off' },
        [
          view('flowchart', (w) => flow('LR', el(w.contract, 'pill'), el(w.moved, 'choice'), el([w.new, w.old]), el(w.invoice, 'pill'), to(w.contract, w.moved), to(w.moved, w.new, w.yes), to(w.moved, w.old, w.no), to(w.new, w.old, w.copy, '-.->'), to(w.old, w.invoice)),
            'One question decides it for each branch. The other system gets a copy at most.',
            'How long this goes on.'),
          view('sequence', (w) => sequence(who(w.branch, 'actor'), who([w.door, w.new, w.old, w.accounting]), say(w.branch, w.door, w.contract), say(w.door, w.new, w.contract), say(w.new, w.old, w.copy), reply(w.old, w.new, w.done), say(w.old, w.accounting, w.invoice)),
            '{new}, for a branch that has moved. {old} is told, because it still writes the invoices.',
            'What holds for the other branches.'),
          view('gantt', (w) => gantt(['dateFormat YYYY-MM-DD', 'axisFormat %m/%y'], section(w.new, [w.prepare, 'prepare, 2027-01-01, 2027-05-01'], [w.prices, 'active, crit, prices, 2027-05-01, 2027-08-01'], [w.rest, 'rest, 2027-08-01, 2028-11-01']), section(w.old, [w.off, 'milestone, after rest, 0d'])),
            'It changes piece by piece. The first is of use after 7 months, and the last is done after 22.',
            'Who is in charge of what on a given day.')
        ],
        [['Who is in charge for one branch', 'yyn'], ['What holds for the other branches', 'ynn'], ['What the other system is told', 'yyn'], ['How long both are needed', 'nny'], ['What is of use first', 'nny'], ['What happens if the money runs out', 'nnn']]),

      ask('two-sites', 'What goes on while two sites can’t reach each other?', 'Orders are taken in the cloud and packed in a warehouse. The line between the two fails for a day.',
        'network partition offline outage connection broker event mesh sync catch up disconnected resilience',
        { cloud: 'Cloud', warehouse: 'Warehouse', shop: 'Shop', here: 'Cloud broker', there: 'Warehouse broker', packing: 'Packing', order: 'Order', stored: 'Stored', earlier: 'What had arrived before', missing: 'What is missing?', oldest: 'The oldest first', down: 'The line fails', up: 'The line is back', together: 'Connected', apart: 'Apart', catching: 'Catching up', nothing: 'Nothing is left' },
        [
          view('sequence', (w) => sequence(who([w.shop, w.here, w.there, w.packing]), note([w.here, w.there], w.down), say(w.shop, w.here, w.order), reply(w.here, w.shop, w.stored), say(w.there, w.packing, w.earlier), note([w.here, w.there], w.up), say(w.there, w.here, w.missing), reply(w.here, w.there, w.oldest)),
            'Both go on: {here} keeps what comes in, and {there} passes on what it has.',
            'That the line may fail again before everything is across.'),
          view('flowchart', (w) => flow('LR', group(w.cloud, el(w.shop), el(w.here, 'queue'), to(w.shop, w.here, w.order)), group(w.warehouse, el(w.there, 'queue'), el(w.packing), to(w.there, w.packing, w.order)), to(w.here, w.there, w.oldest, '-.->')),
            'Every arrow with both ends in the same frame. Only the dotted one stops.',
            'What happens when the line is back.', PARTS),
          view('state', (w) => states('LR', st([w.together, w.apart, w.catching]), start(w.together), go(w.together, w.apart, w.down), go(w.apart, w.catching, w.up), go(w.catching, w.together, w.nothing), go(w.catching, w.apart, w.down)),
            'It can’t say. But “{up}” doesn’t mean that all is well: first comes “{catching}”.',
            'What each site can still do.')
        ],
        [['What each site can still do', 'yyn'], ['What needs the line', 'pyn'], ['What happens when it is back', 'yny'], ['That it can fail again', 'nny'], ['How much piles up', 'nnn']]),

      ask('line-cut', 'What stands still when the line is cut?', 'A dairy fills bottles, and its orders are in the cloud. One Sunday, a digger cuts the cable.',
        'hybrid cloud edge offline deployment infrastructure servers run where on-premises dependency outage resilience hosting',
        { plant: 'Plant', cloud: 'Cloud', filling: 'Filling', labels: 'Labels', outbox: 'Outbox', intake: 'Intake', orders: 'Orders', shops: 'Supermarkets', milk: 'Milk for Monday', planned: 'It is in the plan', more: 'And 9,000 yoghurts', tomorrow: 'We’ll tell you tomorrow', cut: 'The cable is cut', mended: 'The cable is mended', pallets: '1,120 pallets', plan: 'Plan', space: 'Room for finished milk', bottles: 'Bottles and labels', room: 'Room in the outbox' },
        [
          view('architecture', (w) => architecture([[w.plant, 'server', [w.filling, 'server'], [w.labels, 'disk'], [w.outbox, 'database']], [w.cloud, 'cloud', [w.intake, 'internet'], [w.orders, 'database']]], [w.filling, w.labels], [w.labels, w.outbox], [w.outbox, w.intake], [w.intake, w.orders]),
            'Nothing that is needed for filling, because all of that is in {plant}.',
            'How long it can go on like that.'),
          view('gantt', (w) => gantt(NUMBERS, tasks([w.plan, 'active, crit, 0, 3'], [w.space, '0, 4'], [w.bottles, '0, 6'], [w.room, '0, 10'])),
            'Nothing for three days. Then the plan runs out, before anything else does.',
            'Where each of them is, and who can do something about it.', { shows: 'What there is without a line, and for how many days it lasts: the numbers are days.' }),
          view('sequence', (w) => sequence(who([w.shops, w.orders, w.intake, w.outbox]), note([w.intake, w.outbox], w.cut), say(w.shops, w.orders, w.milk), reply(w.orders, w.shops, w.planned), say(w.shops, w.orders, w.more), reply(w.orders, w.shops, w.tomorrow), note([w.intake, w.outbox], w.mended), say(w.outbox, w.intake, w.pallets)),
            'Only what needs an answer from the plant: “{tomorrow}”.',
            'What goes on in the plant meanwhile, and for how long.')
        ],
        [['What runs where', 'ynn'], ['How long it can go on', 'nyn'], ['What customers hear', 'nny'], ['What goes over the line', 'pny'], ['How often it is cut', 'nnn']])
    ] }
  ];

  const QUESTIONS = { id: 'questions', label: 'By question', scope: 'What do you want to show?', source: '',
    about: 'Start with what the diagram has to answer. One case is drawn in several types, and each says what it shows and what it leaves out. The cases and their figures are examples.',
    groups: GROUPS };

  // One view of a question, and its words as they are now.
  const buildView = (question, one, raw = {}) => build({ ...question, draw: one.draw }, raw);
  const wordsOf = (question, raw = {}) => Object.fromEntries(question.params.map((p) => [p.key, valueOf(p, raw[p.key])]));

  return { QUESTIONS, buildView, wordsOf };
})();
