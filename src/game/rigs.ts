/* What sets the vehicles apart when driven (drive.ts). Accelerations in m/s², already divided by the mass; upgrades multiply what stands here. */
export type Rig = {
  /** pull away from rest; from `v1` m/s on the engine is at full power and the pull falls with the speed */ pull: number; v1: number;
  brake: number; /** grip of the tyres */ mu: number; /** the hardest bend it is steered into */ bend: number;
  /** stiffness of the springs: the softer, the more it dips and leans */ spring: number; /** dampers, going down and coming up, as a share of what lets nothing swing back */ damp: [number, number];
  /** how strongly it leans out of a bend */ lean: number; /** height of the weight, from its resting frame */ low: number; /** seconds without pull while it changes up */ shift: number;
};
const RIGS: Record<number, Rig> = {
  0: { pull: 5.5, v1: 11.5, brake: 9, mu: 1.05, bend: 7.6, spring: 21, damp: [0.34, 0.55], lean: 0.42, low: -0.05, shift: 0.16 }, // sedan
  1: { pull: 5.0, v1: 10.8, brake: 8.5, mu: 0.97, bend: 6.9, spring: 17, damp: [0.32, 0.5], lean: 0.5, low: 0.06, shift: 0.2 }, // off-roader: tall and soft
  2: { pull: 4.3, v1: 9.5, brake: 8, mu: 0.93, bend: 6.4, spring: 20, damp: [0.28, 0.42], lean: 0.58, low: 0.05, shift: 0.26 }, // van
  5: { pull: 8.4, v1: 17, brake: 11.5, mu: 1.28, bend: 9.5, spring: 42, damp: [0.42, 0.65], lean: 0.28, low: -0.18, shift: 0.07 }, // sports car
  6: { pull: 3.1, v1: 7.5, brake: 6.8, mu: 0.8, bend: 4.4, spring: 15, damp: [0.3, 0.45], lean: 0.55, low: 0.12, shift: 0.42 }, // school bus: slow to start, slow to stop
};
const BIKE: Rig = { pull: 3.6, v1: 99, brake: 6.5, mu: 0.95, bend: 6.2, spring: 55, damp: [0.21, 0.275], lean: 0, low: -0.35, shift: 0 };
export const rigOf = (kind: number, car: boolean) => (car ? RIGS[kind] ?? RIGS[0] : BIKE);
