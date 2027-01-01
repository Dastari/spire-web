// Everything she can wear or carry. A thing is its name, what it is, what sort of
// place takes it (see PLACES in character.js) and its numbers, all optional:
//   arm    [damage, speed, range]              two      takes both hands
//   guard  [cuts, blows, heat]                 drag     what it costs in speed
//   skill  [command, warmth, front, nerve, insight, standing]
//   pockets  how many a belt has              rounds   how many a magazine takes, or with `box` a box has
//   ammo    the kind of round a gun fires    carry    how many more of a kind she can hold: { light: 40 }
//   sole   for shoes: which recordings its steps use, see SOLES in sound.js. Without shoes they are bare feet
// Its picture has the same key in THINGS, site/ui/icons.js, or the one in `picture`.
const STOCK = {
  ammo: { light: ["Light", 200], heavy: ["Heavy", 50], explosive: ["Explosive", 6] }, // kinds of rounds: name, how many she can hold
  worn: { main: "skorpion", p1: "magazine20", p2: "magazine10", p3: "cartridgebox", loaded: "magazine20b", outfit: "suit", belt: "straps", shoes: "heels" }, // place: thing, to begin with
  things: {
    skorpion: ["Škorpion vz. 61", "Machine pistol, one hand", "pistol", { arm: [38, 85, 50], ammo: "light" }],
    magazine20: ["Magazine, 20 rounds", "7.65 × 17 mm", "use", { rounds: 20 }],
    magazine20b: ["Magazine, 20 rounds", "7.65 × 17 mm", "use", { rounds: 20, picture: "magazine20" }],
    magazine10: ["Magazine, 10 rounds", "7.65 × 17 mm", "use", { rounds: 10 }],
    cartridgebox: ["Cartridges, box of 50", "7.65 × 17 mm", "use", { rounds: 50, box: true }],
    suit: ["The Apocathary Suit", "Suit", "outfit", { skill: [2, -1, 1, 3, 4, 2] }],
    straps: ["Double Strap Belt", "Belt, four pockets", "belt", { skill: [1, 0, 2, 1, 0, -1], pockets: 4 }],
    heels: ["Heeled Combat Boots", "Boots", "shoes", { skill: [2, -1, 1, 2, 0, 1], sole: "boots" }],
    lamp: ["Hand lamp", "Light, one hand", "lamp"],
  },
};
