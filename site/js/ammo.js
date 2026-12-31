// What the guns are fed with. Two ways, and the setting `physical` says which.
// It can be switched at any time:
//   reserve    a number for each kind of round, one of what she is and not of
//              what is in her bag. The kinds are STOCK.ammo in items.js, a gun
//              names its own in `ammo`, and what she wears can add to how many
//              she holds with `carry`.
//   magazines  every magazine and box counts its own rounds.
// The gun counts the ones that are in it. `worn()` tells what is where,
// `change(place, id)` moves it: character.js.
function createAmmo({ worn, change, way }) {
  /** The gun she has with her. */
  const gun = () => [worn().main, worn().side].map((id) => ITEMS[id]).find((it) => it?.ammo) || null;

  // ------------------------------------------------------------- by kind
  const KINDS = Object.entries(STOCK.ammo || {}).map(([id, [name, most]]) => ({ id, name, most })),
    held = Object.fromEntries(KINDS.map((k) => [k.id, k.most]));
  /** How many of a kind she can hold. Whatever is to change that comes in here. */
  const most = (id, of = worn()) => Math.max(0, Object.values(of).reduce((n, it) => n + (ITEMS[it]?.carry?.[id] || 0), KINDS.find((k) => k.id === id)?.most || 0));
  // What no longer fits is only out of reach until she uses some or can hold more again.
  const left = (id, of) => Math.min(held[id] || 0, most(id, of));
  function take(id, n) {
    const got = Math.min(n, left(id));
    if (got > 0) held[id] = left(id) - got;
    return got;
  }
  function add(id, n) {
    const got = Math.min(n, most(id) - left(id));
    if (got > 0) held[id] = left(id) + got;
    return got;
  }
  const reserve = {
    of: () => undefined,
    room: () => 0,
    get spare() { return left(gun()?.ammo); },
    better: (rounds, size) => rounds < size && left(gun()?.ammo) > 0,
    next: (rounds, size) => ({ size, rounds: rounds + take(gun()?.ammo, size - rounds) }),
    short: null,
    get: () => ({ room: 0 }),
    press: () => false,
    fill: () => KINDS.forEach((k) => (held[k.id] = most(k.id))),
  };

  // ------------------------------------------------------------- by magazine
  const rounds = Object.fromEntries(Object.values(ITEMS).filter((it) => it.rounds).map((it) => [it.id, it.rounds])),
    magazine = (id) => !!ITEMS[id]?.rounds && !ITEMS[id].box,
    pocketed = () => Object.keys(PLACES).filter((p) => PLACES[p].group === "Pockets" && magazine(worn()[p])).map((p) => worn()[p]),
    boxes = () => Object.keys(rounds).filter((id) => ITEMS[id].box && rounds[id] > 0),
    fullest = () => pocketed().reduce((best, id) => (best && rounds[best] >= rounds[id] ? best : id), null),
    told = (id) => ({ id, size: ITEMS[id].rounds, rounds: rounds[id] });
  const magazines = {
    of: (id) => rounds[id],
    room: (id) => (magazine(id) && id !== worn().loaded ? Math.min(ITEMS[id].rounds - rounds[id], boxes().reduce((n, b) => n + rounds[b], 0)) : 0),
    get spare() { return pocketed().reduce((n, id) => n + rounds[id], 0); },
    better: (now) => rounds[fullest()] > now,
    /** The fullest comes out of its pocket, and the one from the gun with what is left in it goes there. */
    next(now) {
      const id = fullest(), old = worn().loaded, place = Object.keys(PLACES).find((p) => p !== "loaded" && worn()[p] === id);
      if (!id || !old) return null;
      rounds[old] = now;
      return change(place, old) ? told(id) : null;
    },
    get short() { return pocketed().find((id) => this.room(id) > 0) || null; },
    get(id) { return { ...told(id), room: this.room(id) }; },
    press(id) {
      const box = boxes()[0];
      if (!this.room(id)) return false;
      rounds[box]--;
      rounds[id]++;
      return true;
    },
    fill: () => Object.keys(rounds).forEach((id) => (rounds[id] = ITEMS[id].rounds)),
  };

  const by = () => (way?.() ? magazines : reserve);
  return {
    most, left, take, add,
    /** The kinds of rounds as { id, name, most }, and none where magazines count. */
    get kinds() { return by() === reserve ? KINDS : []; },
    /** What the gun fires, while kinds count. */
    get kind() { return this.kinds.find((k) => k.id === gun()?.ammo) || null; },
    /** Rounds in a magazine or a box, when those count. */
    of: (id) => by().of(id),
    /** The magazine in the gun, as { id, size, rounds }. What is in it now, the gun knows. */
    get inside() { return worn().loaded ? told(worn().loaded) : null; },
    /** All rounds she has for the gun outside of it. */
    get spare() { return by().spare; },
    /** Is there a better magazine than the one in the gun, with so many of so many rounds? */
    better: (now, size) => by().better(now, size),
    /** The magazine that goes in instead, as { size, rounds }, or null. */
    next: (now, size) => by().next(now, size),
    /** Filling magazines by hand: the first that has room, how much, all about one, and one round more in it. */
    get short() { return by().short; },
    room: (id) => by().room(id),
    get: (id) => by().get(id),
    press: (id) => by().press(id),
    /** As much of everything as she can have. */
    fill: () => by().fill(),
  };
}
