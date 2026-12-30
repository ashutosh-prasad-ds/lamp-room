// The board's operations, offered to the agents. The rules live in js/desk.js and
// js/rules.js: the page's own forms call the same methods.
import { desk } from "./js/desk.js";
import { EXTRAS, FIGURES, SHARED_ACTIONS } from "./js/shared-actions.js";

await desk.ready;
const district = {
  type: "string",
  enum: desk.mine.districts.map(({ id }) => id),
  description: `District id. ${desk.mine.districts.map(({ id, name }) => `${id} is ${name}`).join(", ")}.`,
};
const person = (description) => ({ type: "string", minLength: 1, maxLength: 80, description });

const ACTIONS = [
  {
    name: "get_board",
    description: "Read the whole board: each district's status, its limits, latest readings and closed places with their regulation, what is still open, the last handover and the book's version. Call it before answering anything about this mine, and again in every turn that needs it, since readings change. A district's status is the board's, never yours to change.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: async () => { await desk.ready; return desk.board(); },
  },
  ...SHARED_ACTIONS,
  {
    name: "record_reading",
    description: "Write one air reading in the book, only when the visitor asks for it to be added. Entries cannot be edited or removed. Use only figures the visitor gave, never figures from the board: methane, oxygen, carbon dioxide, the place and who took it are all needed. The browser reads the figures back and asks the visitor to confirm.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["district", "place", "methane", "oxygen", "carbonDioxide", "by"],
      properties: { district, ...FIGURES, ...EXTRAS, by: person("Who took the reading, as the visitor gave it.") },
    },
    execute: (args) => desk.recordToldReading(args),
  },
  {
    name: "reopen_place",
    description: "Write a competent person's examination that finds a closed place free of gas, which reopens it (reg. 166(5)). Only for a place the board shows as closed, and only when the visitor says a competent person examined it: a lower reading is not enough. Needs that person's name, the figures they found, and that they used a flame safety lamp or approved detector. The browser asks the visitor to confirm.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["district", "place", "methane", "oxygen", "carbonDioxide", "by", "approvedDetector"],
      properties: {
        district,
        ...FIGURES,
        by: person("The competent person who examined the place."),
        approvedDetector: { type: "boolean", description: "True only if the visitor said a flame safety lamp or approved detector was used." },
      },
    },
    execute: (args) => desk.reopenPlace(args),
  },
  {
    name: "sign_handover",
    description: "Sign the shift over from one named person to another. The board adds every open item itself. In the same turn, first call website_get_board and wait for its result: this needs its current version. The browser shows the open items and asks the visitor to confirm.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["from", "to", "expectedVersion"],
      properties: {
        from: person("The outgoing person."),
        to: person("The incoming person."),
        remarks: { type: "string", maxLength: 600, description: "Anything else the visitor wants passed on, in their words." },
        expectedVersion: { type: "integer", minimum: 0, description: "version from website_get_board in this turn." },
      },
    },
    execute: (args) => desk.signHandover(args),
  },
];

export function registerActions(actions) {
  for (const action of ACTIONS) {
    actions.register(action);
  }
}
