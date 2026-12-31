// Cartridges: how many are left in each magazine and in the box, and which
// magazine goes into the gun next. The gun counts the ones that are in it.
// `worn()` tells what is where, `change(place, id)` moves it: character.js.
function createAmmo({ worn, change }) {
  const rounds = Object.fromEntries(Object.values(ITEMS).filter((it) => it.rounds).map((it) => [it.id, it.rounds])),
    magazine = (id) => !!ITEMS[id]?.rounds && !ITEMS[id].box,
    pocketed = () => Object.keys(PLACES).filter((p) => PLACES[p].group === "Pockets" && magazine(worn()[p])).map((p) => worn()[p]),
    boxes = () => Object.keys(rounds).filter((id) => ITEMS[id].box && rounds[id] > 0),
    told = (id) => ({ id, size: ITEMS[id].rounds, rounds: rounds[id] });
  /** How many would go into that one out of the box. */
  const room = (id) => (magazine(id) && id !== worn().loaded ? Math.min(ITEMS[id].rounds - rounds[id], boxes().reduce((n, b) => n + rounds[b], 0)) : 0);
  return {
    /** Rounds in a magazine or a box. */
    of: (id) => rounds[id],
    room,
    /** The magazine in the gun, as { id, size, rounds }. What is in it now, the gun knows. */
    get inside() { return worn().loaded ? told(worn().loaded) : null; },
    /** All rounds in her pockets. */
    get spare() { return pocketed().reduce((n, id) => n + rounds[id], 0); },
    /** The fullest magazine in her pockets, or null. */
    get next() {
      const id = pocketed().reduce((best, id) => (best && rounds[best] >= rounds[id] ? best : id), null);
      return id && told(id);
    },
    /** The first one in her pockets that has room, while there are cartridges for it. */
    get short() {
      const id = pocketed().find((id) => room(id) > 0);
      return id ? { ...told(id), room: room(id) } : null;
    },
    get: (id) => ({ ...told(id), room: room(id) }),
    /** That one comes out of its pocket, and the one from the gun with what is left in it goes there. */
    swap(id, left) {
      const place = Object.keys(PLACES).find((p) => p !== "loaded" && worn()[p] === id), old = worn().loaded;
      if (!place || !old) return null;
      rounds[old] = left;
      return change(place, old) ? told(id) : null;
    },
    /** One round out of the box and into a magazine. */
    press(id) {
      const box = boxes()[0];
      if (!room(id)) return false;
      rounds[box]--;
      rounds[id]++;
      return true;
    },
  };
}
