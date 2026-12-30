// Air rules from the Coal Mines Regulations, 2017 (India). Pure functions: no page, no
// storage, no model. The assistant and the page both get their answers from here.

export const SOURCE_NOTE = "Limits follow regulations 153 and 166 of the Coal Mines Regulations, 2017 (India).";

/** Methane percentage that counts as "gas detected", by gassiness of the seam: reg. 166(1). */
export const DETECTION_LIMIT = { 1: 0.1, 2: 0.5, 3: 1.25 };
export const RETURN_LIMIT = 0.75;
export const ANYWHERE_LIMIT = 1.25;
export const OXYGEN_MIN = 19;
export const CO2_MAX = 0.5;
export const WET_BULB_MAX = 33.5;
export const WET_BULB_VELOCITY = 30.5;
export const AIR_PER_PERSON = 6;
export const AIR_PER_TONNE = 2.5;

export const PLACES = { working: "working place", return: "return airway" };

const FIELDS = {
  methane: { label: "Methane", unit: "%", min: 0, max: 100, required: true },
  oxygen: { label: "Oxygen", unit: "%", min: 0, max: 21, required: true },
  carbonDioxide: { label: "Carbon dioxide", unit: "%", min: 0, max: 100, required: true },
  airflow: { label: "Airflow", unit: "m³/min", min: 0, max: 100000, required: false },
  wetBulb: { label: "Wet bulb temperature", unit: "°C", min: -10, max: 60, required: false },
  velocity: { label: "Air speed", unit: "m/s", min: 0, max: 30, required: false },
};

/** Compare in hundredths, so 0.1 and 0.75 are exact. */
const cents = (value) => Math.round(value * 100);
const given = (value) => value !== undefined && value !== null && value !== "";

/**
 * Least airflow for a ventilating district: reg. 153(2)(a), whichever is larger.
 */
export function airflowNeeded(persons, tonnes) {
  if (!Number.isInteger(persons) || persons < 1 || persons > 5000) {
    return { ok: false, field: "persons", reason: "Give the people on the largest shift as a whole number from 1 to 5000." };
  }
  if (!Number.isFinite(tonnes) || tonnes < 0 || tonnes > 100000) {
    return { ok: false, field: "tonnes", reason: "Give the daily output in tonnes, from 0 to 100000." };
  }
  const byPersons = persons * AIR_PER_PERSON;
  const byOutput = Math.round(tonnes * AIR_PER_TONNE * 10) / 10;
  return {
    ok: true,
    persons,
    tonnes,
    byPersons,
    byOutput,
    needed: Math.max(byPersons, byOutput),
    decidedBy: byOutput > byPersons ? "daily output" : "people on the largest shift",
    unit: "m³/min",
    regulation: "153(2)(a)",
  };
}

/** Check a reading's shape. Returns {ok, reading} or {ok: false, field, reason}. */
export function cleanReading(input) {
  if (!Object.hasOwn(PLACES, input.place)) {
    return { ok: false, field: "place", reason: "Say whether the reading is from the working place or the return airway." };
  }
  const reading = { place: input.place };
  for (const [name, rule] of Object.entries(FIELDS)) {
    if (!given(input[name])) {
      if (rule.required) {
        return { ok: false, field: name, reason: `${rule.label} is missing. A reading needs methane, oxygen and carbon dioxide.` };
      }
      continue;
    }
    const value = Number(input[name]);
    if (!Number.isFinite(value) || value < rule.min || value > rule.max) {
      return { ok: false, field: name, reason: `${rule.label} must be between ${rule.min} and ${rule.max} ${rule.unit}.` };
    }
    reading[name] = cents(value) / 100;
  }
  if (reading.methane + reading.oxygen + reading.carbonDioxide > 100) {
    return { ok: false, field: "methane", reason: "Methane, oxygen and carbon dioxide add up to more than 100%. Check the figures." };
  }
  return { ok: true, reading };
}

/**
 * Compare one clean reading with the limits.
 *
 * level "withdraw": people leave and the place is fenced. level "breach": below the
 * ventilation standard, to be put right.
 */
export function judgeReading(reading, degree, needed) {
  const findings = [];
  const add = (level, code, regulation, measured, limit, text) => findings.push({ level, code, regulation, measured, limit, text });
  const { methane, oxygen, carbonDioxide, airflow, wetBulb, velocity, place } = reading;

  if (cents(methane) >= cents(DETECTION_LIMIT[degree])) {
    add("withdraw", "gas-detected", "166(1), 166(3)", `${methane}%`, `${DETECTION_LIMIT[degree]}% (degree ${degree} seam)`,
      `Methane ${methane}% counts as gas detected in a degree ${degree} seam. Withdraw everyone and fence off the place.`);
  }
  if (cents(oxygen) < cents(OXYGEN_MIN)) {
    add("withdraw", "low-oxygen", "153(2)(b)", `${oxygen}%`, `at least ${OXYGEN_MIN}%`,
      `Oxygen ${oxygen}% is below ${OXYGEN_MIN}%. The air is not fit for people to work or pass.`);
  }
  if (cents(carbonDioxide) > cents(CO2_MAX)) {
    add("withdraw", "high-co2", "153(2)(b)", `${carbonDioxide}%`, `at most ${CO2_MAX}%`,
      `Carbon dioxide ${carbonDioxide}% is above ${CO2_MAX}%. The air is not fit for people to work or pass.`);
  }
  if (place === "return" && cents(methane) > cents(RETURN_LIMIT)) {
    add("breach", "return-methane", "153(2)(c)", `${methane}%`, `at most ${RETURN_LIMIT}%`,
      `Methane ${methane}% in the return air is above ${RETURN_LIMIT}%.`);
  }
  if (cents(methane) > cents(ANYWHERE_LIMIT)) {
    add("breach", "methane-anywhere", "153(2)(c)", `${methane}%`, `at most ${ANYWHERE_LIMIT}%`,
      `Methane ${methane}% is above ${ANYWHERE_LIMIT}%, the limit for any place in the mine.`);
  }
  if (given(airflow) && given(needed) && cents(airflow) < cents(needed)) {
    add("breach", "low-airflow", "153(2)(a)", `${airflow} m³/min`, `at least ${needed} m³/min`,
      `Airflow ${airflow} m³/min is less than the ${needed} m³/min this district needs.`);
  }
  if (given(wetBulb)) {
    if (cents(wetBulb) > cents(WET_BULB_MAX)) {
      add("breach", "too-hot", "153(2)(d)", `${wetBulb} °C`, `at most ${WET_BULB_MAX} °C`,
        `Wet bulb ${wetBulb} °C is above ${WET_BULB_MAX} °C.`);
    } else if (cents(wetBulb) > cents(WET_BULB_VELOCITY) && (!given(velocity) || cents(velocity) < 100)) {
      add("breach", "hot-and-still", "153(2)(d)", given(velocity) ? `${velocity} m/s` : "air speed not given", "at least 1 m/s",
        `Wet bulb ${wetBulb} °C is above ${WET_BULB_VELOCITY} °C, so the air must move at 1 m/s or more.`);
    }
  }
  return findings;
}

/** The gas-detected limit for one seam, in words, so an assistant quotes it and never guesses. */
export function gasLimitText(degree) {
  return `Gas counts as detected from ${DETECTION_LIMIT[degree]}% methane in a degree ${degree} seam: withdraw everyone and fence off the place (reg. 166(1), 166(3)).`;
}

/** The limits that are the same in every seam, in words. */
export const COMMON_LIMITS = [
  `Methane in the return air: at most ${RETURN_LIMIT}% (reg. 153(2)(c)).`,
  `Methane anywhere in the mine, working places included: at most ${ANYWHERE_LIMIT}% (reg. 153(2)(c)).`,
  `Oxygen: at least ${OXYGEN_MIN}% (reg. 153(2)(b)).`,
  `Carbon dioxide: at most ${CO2_MAX}% (reg. 153(2)(b)).`,
  `Wet bulb: at most ${WET_BULB_MAX} °C, and above ${WET_BULB_VELOCITY} °C the air must move at 1 m/s or more (reg. 153(2)(d)).`,
];

/** Check a set of figures without a board: what other sites' assistants call. */
export function checkAir(input) {
  if (!Object.hasOwn(DETECTION_LIMIT, input.seamDegree)) {
    return { ok: false, field: "seamDegree", reason: "Give the seam's gassiness: degree 1, 2 or 3." };
  }
  const checked = cleanReading(input);
  if (!checked.ok) {
    return checked;
  }
  let needed;
  if (given(input.persons) || given(input.tonnes)) {
    const air = airflowNeeded(input.persons, input.tonnes ?? 0);
    if (!air.ok) {
      return air;
    }
    needed = air.needed;
  }
  const findings = judgeReading(checked.reading, input.seamDegree, needed);
  const withdraw = findings.some((finding) => finding.level === "withdraw");
  return {
    ok: true,
    verdict: withdraw ? "withdraw people" : findings.length ? "below standard" : "no limit broken",
    findings,
    reading: checked.reading,
    limits: [gasLimitText(input.seamDegree), ...COMMON_LIMITS],
    note: `${SOURCE_NOTE} This checks figures only. It never says a place is safe to enter.`,
  };
}
