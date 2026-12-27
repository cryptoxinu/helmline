// Tells the apps that a build brings its settings along. An older server would ignore them.
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { ServerEnvironment } from "../../../environment/ServerEnvironment.ts";

const make = Effect.map(ServerEnvironment, (environment) =>
  ServerEnvironment.of({
    ...environment,
    getDescriptor: Effect.map(environment.getDescriptor, (descriptor) => ({
      ...descriptor,
      capabilities: { ...descriptor.capabilities, planBuild: true },
    })),
  }),
);

/** Upstream's description of this server, with that added. */
export const buildsInOneStep = <A, E, R>(layer: Layer.Layer<A | ServerEnvironment, E, R>) =>
  Layer.effect(ServerEnvironment, make).pipe(Layer.provideMerge(layer));
