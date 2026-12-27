// Effect-TS driver for the simulation loop: 20 Hz ticks, pause/resume, speed
// scale, and a clean fiber interrupt on cleanup.
import { Duration, Effect, Fiber, Ref } from "effect";
import { stepSimulation, type Simulation } from "./simulation.ts";

export interface RuntimeControl {
  paused: boolean;
  speedScale: number;
}

export interface SimulationRuntimeOptions {
  tickHz?: number;
  onTick?: (sim: Simulation) => void;
}

export interface SimulationRuntime {
  start(): void;
  stop(): void;
  pause(paused: boolean): void;
  setSpeedScale(scale: number): void;
  getControl(): RuntimeControl;
  isRunning(): boolean;
}

export function createSimulationRuntime(sim: Simulation, options: SimulationRuntimeOptions = {}): SimulationRuntime {
  const tickHz = options.tickHz ?? sim.contract.simulation.tickHz;
  const interval = Duration.millis(1000 / tickHz);
  const controlRef = Effect.runSync(Ref.make<RuntimeControl>({ paused: false, speedScale: 1 }));
  let fiber: ReturnType<typeof Effect.runFork> | null = null;

  const loop = Effect.gen(function* () {
    while (true) {
      const control = yield* Ref.get(controlRef);
      if (!control.paused) {
        yield* Effect.sync(() => {
          stepSimulation(sim, { speedScale: control.speedScale, dtFactor: 1 });
          options.onTick?.(sim);
        });
      }
      yield* Effect.sleep(interval);
    }
  });

  return {
    start() {
      if (fiber) return;
      fiber = Effect.runFork(loop);
    },
    stop() {
      const current = fiber;
      fiber = null;
      if (current) {
        Effect.runPromise(Fiber.interrupt(current)).catch(() => {});
      }
    },
    pause(paused: boolean) {
      Effect.runSync(Ref.update(controlRef, (control) => ({ ...control, paused })));
    },
    setSpeedScale(scale: number) {
      const next = Number.isFinite(scale) && scale > 0 ? scale : 1;
      Effect.runSync(Ref.update(controlRef, (control) => ({ ...control, speedScale: next })));
    },
    getControl() {
      return Effect.runSync(Ref.get(controlRef));
    },
    isRunning() {
      return fiber !== null;
    },
  };
}
