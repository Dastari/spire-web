// Everything she can wear or carry. A thing is its name, what it is, what sort of
// place takes it (see PLACES in character.js) and its numbers, all optional:
//   arm    [damage, speed, range]              two      takes both hands
//   guard  [cuts, blows, heat]                 drag     what it costs in speed
//   skill  [command, warmth, front, nerve, insight, standing]
//   pockets  how many a belt has
// Its picture has the same key in THINGS, site/ui/icons.js.
const STOCK = {
  worn: {}, // place: thing, when nothing has been kept yet
  things: {
    lamp: ["Hand lamp", "Light, one hand", "lamp"],
  },
};
