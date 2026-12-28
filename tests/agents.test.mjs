// The published network with the real runtime and a scripted model. No provider is called.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { buildToolTable, dispatchToolCall, runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { ScriptedModel } from "./scripted_model.mjs";
import { registerActions } from "../site-actions.js";
import { registerActions as registerBridge } from "../bridge/bridge-actions.js";
import { AssistantMount } from "../site.js";
import { desk } from "../js/desk.js";

const BASE = "http://localhost:8080";
const read = async (name) => JSON.parse(await readFile(new URL(`../${name}`, import.meta.url), "utf8"));
const network = new AgentNetwork(await read("lamp_room.network.json"), "lamp_room");
const manifest = await read("agent-manifest.json");
const registry = new ActionRegistry();
await registerActions({ register: registry.register.bind(registry, { base: BASE, network: "lamp_room" }) });
const context = (model, answer) => ({
  network, manifest, actions: registry, baseOrigin: BASE, displayOrigin: "localhost:8080", trace: new TraceBus(),
  isTop: true, frontMan: network.findFrontMan(), history: [], llm: model, confirmWebsiteActions: async () => answer,
});
const toolOf = async (ctx, agent, name) => (await buildToolTable(ctx, network.getAgentSpec(agent), [], null)).toolByName.get(name);
const reading = { district: "1-dip", place: "working", methane: 0.05, oxygen: 20.6, carbonDioxide: 0.1, by: "S. Oraon" };
const item = (action, args) => ({ action, origin: BASE, effect: "irreversible", arguments: args });

test("the network is valid and only book_keeper can write", async () => {
  assert.deepEqual(validateNetwork(network).errors, []);
  const ctx = context(new ScriptedModel([]), true);
  for (const name of ["record_reading", "reopen_place", "sign_handover"]) {
    assert.equal(await toolOf(ctx, "lamp_room_desk", `website_${name}`), undefined);
    assert.ok(await toolOf(ctx, "book_keeper", `website_${name}`));
  }
});

test("the front agent reads the board, within the prompt budget", async () => {
  const model = new ScriptedModel([{ tool: "website_get_board", arguments: {} }, { text: "3 East is closed." }]);
  await runAgent(context(model, true), "lamp_room_desk", "What is closed?", null, []);
  const result = model.toolResults(1)[0];
  assert.equal(result.status, "succeeded");
  assert.match(result.result.districts[1].status, /^CLOSED/);
  assert.ok(model.calls[0].messages[0].content.length + JSON.stringify(model.calls[0].tools).length <= 16000);
});

test("declining writes nothing, and confirming writes one entry", async () => {
  const before = desk.entries.length;
  const no = context(new ScriptedModel([]), false);
  assert.equal((await dispatchToolCall(no, await toolOf(no, "book_keeper", "website_record_reading"), reading, null, [])).status, "cancelled");
  assert.equal(desk.entries.length, before);
  const yes = context(new ScriptedModel([]), true);
  assert.equal((await dispatchToolCall(yes, await toolOf(yes, "book_keeper", "website_record_reading"), reading, null, [])).result.ok, true);
  assert.equal(desk.entries.length, before + 1);
});

test("each dialog shows the real call, and a refused call opens none", () => {
  const add = AssistantMount.dialogContent(item("record_reading", { ...reading, methane: 0.3 }));
  assert.equal(add.details.Methane, "0.3%");
  assert.match(add.details["What it means"], /Withdraw everyone/);
  const exam = { ...reading, district: "3-east", approvedDetector: true };
  assert.equal(AssistantMount.dialogContent(item("reopen_place", exam)).details["Competent person"], "S. Oraon");
  assert.match(AssistantMount.dialogContent(item("reopen_place", { ...exam, methane: 0.7 })).refusal, /cannot reopen/);
  assert.match(AssistantMount.dialogContent(item("reopen_place", { ...exam, district: "1-dip" })).refusal, /not closed/);
  const hand = { from: "S. Oraon", to: "R. Mahto", expectedVersion: desk.entries.length };
  assert.match(AssistantMount.dialogContent(item("sign_handover", hand)).details["Open items"], /^1\. 3 East/);
  assert.match(AssistantMount.dialogContent(item("sign_handover", { ...hand, expectedVersion: 0 })).refusal, /has changed/);
});

test("other sites get the two checks and nothing from the board", async () => {
  const shared = [];
  await registerBridge({ register: (action) => shared.push(action) });
  assert.deepEqual(shared.map(({ name, effect }) => [name, effect]), [["check_air", "read"], ["airflow_needed", "read"]]);
});
