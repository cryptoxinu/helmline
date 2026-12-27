import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { ExecutionEnvironmentDescriptor } from "@t3tools/contracts/environment";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as ServerSecretStore from "../../../auth/ServerSecretStore.ts";
import * as ServerConfig from "../../../config.ts";
import * as ServerEnvironment from "../../../environment/ServerEnvironment.ts";
import * as ServerSettings from "../../../serverSettings.ts";
import { buildsInOneStep } from "./oneStep.ts";

const encode = Schema.encodeEffect(ExecutionEnvironmentDescriptor);

it.effect("the apps are told that a build is one step", () =>
  Effect.gen(function* () {
    const files = yield* FileSystem.FileSystem;
    const home = yield* files.makeTempDirectoryScoped({ prefix: "one-step-" });
    const descriptor = yield* ServerEnvironment.ServerEnvironment.pipe(
      Effect.flatMap(({ getDescriptor }) => getDescriptor),
      Effect.provide(
        buildsInOneStep(ServerEnvironment.layer).pipe(
          Layer.provide(ServerSecretStore.layer),
          Layer.provide(ServerSettings.layerTest()),
          Layer.provide(ServerConfig.layerTest(process.cwd(), home)),
        ),
      ),
    );
    const sent = yield* encode(descriptor);
    assert.isTrue(sent.capabilities.planBuild);
  }).pipe(Effect.scoped, Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);
