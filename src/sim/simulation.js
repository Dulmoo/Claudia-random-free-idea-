// Binds a machine (editor model) to a physics world. Used live in the browser and headless
// for tests and offline audio rendering.

import { World, FIXED_DT } from '../physics/world.js';
import { compileMachine, worldOptions } from '../machine/compile.js';
import { WORLD } from '../machine/model.js';

export class Simulation {
  constructor(machine, seed = 1) {
    this.world = new World({ ...worldOptions(machine), width: WORLD.width, height: WORLD.height, seed });
    this.machine = machine;
    this.apply(machine);
  }

  /** Re-reads the machine after an edit. Marbles and emitter timers survive. */
  apply(machine) {
    this.machine = machine;
    this.world.configure(worldOptions(machine));
    this.world.setGeometry(compileMachine(machine));
  }

  reset(seed) {
    this.world.reset(seed ?? this.world.seed);
  }

  advance(dt) {
    return this.world.advance(dt);
  }

  drainEvents() {
    const ev = this.world.events;
    this.world.events = [];
    return ev;
  }
}

/**
 * Runs the machine from t = 0 without any rendering.
 * @returns {{events: object[], world: World, sim: Simulation}}
 */
export function runHeadless(machine, seconds, { seed = 1 } = {}) {
  const sim = new Simulation(machine, seed);
  const events = [];
  const steps = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < steps; i++) {
    sim.world.step();
    if (sim.world.events.length) {
      for (const e of sim.world.events) events.push(e);
      sim.world.events.length = 0;
    }
  }
  return { events, world: sim.world, sim };
}
