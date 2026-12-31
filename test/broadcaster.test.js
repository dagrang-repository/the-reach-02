import { test } from "node:test";
import assert from "node:assert";

test("broadcaster module loads", async () => {
  const m = await import("../src/broadcaster.js");
  assert.ok(typeof m.broadcasterTick === "function");
  assert.ok(typeof m.handleBroadcaster === "function");
});
