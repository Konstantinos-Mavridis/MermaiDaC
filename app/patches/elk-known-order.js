// What ELK knows about the order of the nodes in a layer, for its ModelOrderNodeComparator.
// Copyright (C) 2026 Konstantinos Mavridis - SPDX-License-Identifier: EPL-2.0 OR GPL-3.0-or-later
//
// While ELK sorts a layer, it remembers each answer and all that follows from it: when x comes after y, it
// also comes after everything that y comes after. It keeps that in two sets per node and copies them into
// each other, one object at a time, which takes up to half of the time for a large layout. This keeps the
// same sets as bits, so that a set is merged 32 nodes at a time. It gives the same answers: see elk.json.
class KnownOrder {
  constructor() {
    this.places = new Map();   // node -> its bit
    this.over = [];            // for each node, those it comes after
    this.under = [];           // and those that come after it
    this.words = 4;
  }
  placeOf(node) {
    let place = this.places.get(node);
    if (place !== undefined) return place;
    place = this.places.size;
    this.places.set(node, place);
    if (place >= this.words * 32) {
      this.words *= 2;
      const widen = (bits) => { const wider = new Int32Array(this.words); wider.set(bits); return wider; };
      this.over = this.over.map(widen);
      this.under = this.under.map(widen);
    }
    this.over.push(new Int32Array(this.words));
    this.under.push(new Int32Array(this.words));
    return place;
  }
  // 1 when x is known to come after y, -1 when y is known to come after x, and 0 when neither is known.
  compare(x, y) {
    const a = this.placeOf(x), b = this.placeOf(y);
    if (KnownOrder.has(this.over[a], b)) return 1;
    return KnownOrder.has(this.over[b], a) || KnownOrder.has(this.under[a], b) ? -1 : 0;
  }
  // x comes after y, and so after all that y comes after. The same goes for all that come after x.
  note(x, y) {
    const a = this.placeOf(x), b = this.placeOf(y);
    const lower = this.over[b].slice(), upper = this.under[a].slice();
    const belowX = lower.slice(), aboveY = upper.slice();
    belowX[b >> 5] |= 1 << (b & 31);
    aboveY[a >> 5] |= 1 << (a & 31);
    KnownOrder.each(lower, (i) => KnownOrder.add(this.under[i], aboveY));
    KnownOrder.each(upper, (i) => KnownOrder.add(this.over[i], belowX));
    KnownOrder.add(this.over[a], belowX);
    KnownOrder.add(this.under[b], aboveY);
  }
  static has(bits, i) { return ((bits[i >> 5] >>> (i & 31)) & 1) === 1; }
  static add(bits, more) { for (let w = 0; w < bits.length; w++) bits[w] |= more[w]; }
  static each(bits, act) {
    for (let w = 0; w < bits.length; w++) {
      for (let left = bits[w]; left; left &= left - 1) act((w << 5) + 31 - Math.clz32(left & -left));
    }
  }
}
