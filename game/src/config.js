// config.js — one job: every tunable number and label of TumbleWorks in one place.
export const CFG = {
  W: 1280,
  H: 720,
  gravity: 1500,
  // Playfield: HUD row, toolbar row, then the sandbox floor.
  hudH: 40,
  toolbarY: 44,
  toolbarH: 46,
  floorTop: 660,
  // Two wooden platforms with a gap between them (the bridge goal's gap).
  platforms: [
    { x: 40, w: 480, top: 560 },
    { x: 760, w: 480, top: 560 },
  ],
  gap: { left: 520, right: 760, top: 560 },
  // Spawnable part sizes.
  boxSize: 56,
  ballR: 26,
  plankW: 300,
  plankH: 18,
  wheelR: 34,
  // Goals.
  towerHeight: 5,
  goalScore: 100,
  // Physics tuning.
  iterations: 10,
  restitution: 0.12,
  friction: 0.55,
  maxSpeed: 1600,
};

// Seeded RNG (mulberry32) so screenshot staging is deterministic.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Toolbar buttons, in order. Layout is computed by render.js / input.js from these.
export const TOOLS = [
  { id: 'box', label: 'Box', key: '1', hint: 'wood crate' },
  { id: 'ball', label: 'Ball', key: '2', hint: 'rubber ball' },
  { id: 'plank', label: 'Plank', key: '3', hint: 'long beam' },
  { id: 'wheel', label: 'Wheel', key: '4', hint: 'rolls fast' },
  { id: 'rope', label: 'Rope', key: '5', hint: 'click two points' },
  { id: 'delete', label: 'Delete', key: '6', hint: 'click a part' },
];

export const GOALS = [
  { id: 'tower', label: 'Tower 5 high', short: 'TOWER' },
  { id: 'bridge', label: 'Bridge the gap', short: 'BRIDGE' },
  { id: 'target', label: 'Knock the target down', short: 'TARGET' },
];
