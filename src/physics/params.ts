import type { PhysicsParams } from '../core/types';

/** Starting values; tuned by play-testing through the debug tuner. */
export const DEFAULT_PARAMS: PhysicsParams = {
  ballRadius: 13.5,
  ballMass: 0.08,
  // 9810 mm/s^2 * sin(6.5 deg)
  gravity: 1110,
  // 9810 mm/s^2 * cos(6.5 deg)
  gravityFull: 9747,
  maxSpeed: 8000,
  linearDamping: 0.02,
  rollingResistance: 15,
  restitutionFalloff: 0.15,
  surfaces: {
    steel: { restitution: 0.45, friction: 0.05 },
    wood: { restitution: 0.5, friction: 0.1 },
    plastic: { restitution: 0.5, friction: 0.1 },
    rubber: { restitution: 0.8, friction: 0.25 },
    flipperRubber: { restitution: 0.65, friction: 0.3 },
  },
  ballBallRestitution: 0.9,
  flipperAccelUp: 4000,
  flipperAccelDown: 250,
  flipperMaxOmega: 50,
  flipperInertia: 1500,
  flipperStopRestitution: 0.1,
  slingKick: 1400,
  slingThreshold: 350,
  bumperKick: 1300,
  plungerMinSpeed: 1200,
  plungerMaxSpeed: 3500,
  plungerChargeTime: 1,
};
