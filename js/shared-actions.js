// The two pure checks. This page's agents and, through the bridge, other sites' agents
// use the same definitions. They read no board and store nothing.
import { airflowNeeded, checkAir } from "./rules.js";

const number = (description, minimum, maximum) => ({ type: "number", minimum, maximum, description });

export const FIGURES = {
  place: { type: "string", enum: ["working", "return"], description: "working: where people work or pass. return: general body of the return air." },
  methane: number("Methane (firedamp, CH4) in percent, such as 0.6.", 0, 100),
  oxygen: number("Oxygen in percent, such as 20.1.", 0, 100),
  carbonDioxide: number("Carbon dioxide in percent, such as 0.3.", 0, 100),
};
export const EXTRAS = {
  airflow: number("Measured airflow in m³ per minute, if given.", 0, 100000),
  wetBulb: number("Wet bulb temperature in °C, if given.", -10, 60),
  velocity: number("Air speed in m/s, if given.", 0, 30),
};

export const SHARED_ACTIONS = [
  {
    name: "check_air",
    description: "Compare air figures with the limits in regulations 153 and 166 of India's Coal Mines Regulations, 2017. For a what-if or a question about figures. It does not read or change the board. Needs the seam degree, because the same methane reading can be allowed in one seam and mean withdrawal in another: ask if it was not given. Returns the verdict and each limit broken, with its regulation. Never says a place is safe to enter.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["seamDegree", "place", "methane", "oxygen", "carbonDioxide"],
      properties: {
        seamDegree: { type: "integer", minimum: 1, maximum: 3, description: "Gassiness of the seam: degree 1, 2 or 3." },
        ...FIGURES,
        ...EXTRAS,
      },
    },
    execute: (args) => checkAir(args),
  },
  {
    name: "airflow_needed",
    description: "Work out the least airflow a ventilating district needs under regulation 153(2)(a), from the people on its largest shift and its daily output. Returns both sums and the larger one.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["persons", "tonnes"],
      properties: {
        persons: { type: "integer", minimum: 1, maximum: 5000, description: "People in the district on the largest shift." },
        tonnes: number("Daily output of the district in tonnes.", 0, 100000),
      },
    },
    execute: (args) => airflowNeeded(args.persons, args.tonnes),
  },
];
