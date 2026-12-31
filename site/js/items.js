// Everything she can wear or carry. A thing is its name, what it is, what sort of
// place takes it (see PLACES in character.js) and its numbers, all optional:
//   arm    [damage, speed, range]              two      takes both hands
//   guard  [cuts, blows, heat]                 drag     what it costs in speed
//   skill  [command, warmth, front, nerve, insight, standing]
//   pockets  how many a belt has
// Its picture has the same key in THINGS, site/ui/icons.js.
const STOCK = {
  worn: { outfit: "suit", belt: "straps", shoes: "heels" }, // place: thing, to begin with
  things: {
    suit: ["The Apocathary Suit", "Suit", "outfit", { skill: [2, -1, 1, 3, 4, 2] }],
    straps: ["Double Strap Belt", "Belt, four pockets", "belt", { skill: [1, 0, 2, 1, 0, -1], pockets: 4 }],
    heels: ["Heeled Combat Boots", "Boots", "shoes", { skill: [2, -1, 1, 2, 0, 1] }],
    lamp: ["Hand lamp", "Light, one hand", "lamp"],
  },
};
