// The desk: the mine, its book, and the few things that can be done with them. The page's
// forms and the assistant call the same methods. A refusal returns {ok: false, reason}
// and changes nothing.
import { COMMON_LIMITS, PLACES, airflowNeeded, cleanReading, gasLimitText, judgeReading } from "./rules.js";
import { firstBrokenEntry, makeEntry } from "./book.js";
import { DEMO_ENTRIES, DEMO_MINE } from "./demo.js";

const KEY = "lamp-room/v1";
const MINUTE = 60000;

/** Browser storage, or a plain variable where storage is blocked or missing. */
class Shelf {
  static memory = null;
  static read() {
    try {
      const text = globalThis.localStorage?.getItem(KEY);
      return text ? JSON.parse(text) : Shelf.memory;
    } catch {
      return Shelf.memory;
    }
  }
  static write(value) {
    Shelf.memory = value;
    try {
      globalThis.localStorage?.setItem(KEY, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
}

const refuse = (field, reason) => ({ ok: false, field, reason });

function cleanName(value, field, label) {
  const name = String(value ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 60) {
    return refuse(field, `${label} is missing. Give a name of 2 to 60 characters.`);
  }
  return { ok: true, name };
}

export class Desk extends EventTarget {
  constructor(now = Date.now) {
    super();
    this.now = now;
    this.mine = DEMO_MINE;
    this.entries = [];
    this.broken = null;
    this.saved = true;
    this.queue = Promise.resolve();
    this.ready = this.load();
  }

  async load() {
    const stored = Shelf.read();
    if (stored?.mine?.districts?.length && Array.isArray(stored.entries)) {
      this.mine = stored.mine;
      this.entries = stored.entries;
      this.broken = await firstBrokenEntry(this.entries);
      return;
    }
    await this.fillDemo();
  }

  async fillDemo() {
    const now = this.now();
    this.mine = DEMO_MINE;
    this.entries = [];
    this.broken = null;
    for (const { minutes, type, data } of DEMO_ENTRIES) {
      this.entries.push(await makeEntry(this.entries, type, data, new Date(now - minutes * MINUTE).toISOString()));
    }
    // Not stored: an untouched demo starts fresh, with current times, on every visit.
  }

  save() {
    this.saved = Shelf.write({ mine: this.mine, entries: this.entries });
    this.dispatchEvent(new Event("change"));
  }

  district(id) {
    return this.mine.districts.find((district) => district.id === id);
  }

  needed(district) {
    return airflowNeeded(district.persons, district.tonnes).needed;
  }

  /** Replay the book for one place: its latest figures, and whether it is still closed. */
  placeState(district, place) {
    let latest = null;
    let closure = null;
    let lowerSince = null;
    for (const entry of this.entries) {
      const { data } = entry;
      if (!["reading", "examination"].includes(entry.type) || data.district !== district.id || data.place !== place) {
        continue;
      }
      latest = entry;
      const withdraw = judgeReading(data, district.seamDegree, this.needed(district)).filter(({ level }) => level === "withdraw");
      if (withdraw.length) {
        closure = { entry, reasons: withdraw };
        lowerSince = null;
      } else if (entry.type === "examination") {
        closure = null;
      } else if (closure) {
        // Better figures alone do not reopen a place: reg. 166(5).
        lowerSince = entry;
      }
    }
    const age = latest ? Math.max(0, Math.floor((this.now() - Date.parse(latest.at)) / MINUTE)) : null;
    return {
      place,
      latest,
      age,
      current: latest !== null && age <= this.mine.readingHours * 60,
      closure,
      lowerSince,
      findings: latest ? judgeReading(latest.data, district.seamDegree, this.needed(district)) : [],
    };
  }

  districtState(district) {
    const places = Object.keys(PLACES).map((place) => this.placeState(district, place));
    const breaches = places.flatMap(({ findings }) => findings.filter(({ level }) => level === "breach"));
    let status = "no-breach";
    if (places.some(({ closure }) => closure)) {
      status = "closed";
    } else if (breaches.length) {
      status = "hold";
    } else if (places.some(({ current }) => !current)) {
      status = "not-read";
    }
    return { district, needed: this.needed(district), status, places, breaches };
  }

  /** What still needs doing, in words, worst first. The handover carries this list. */
  openItems() {
    const items = [];
    for (const state of this.mine.districts.map((district) => this.districtState(district))) {
      const { name } = state.district;
      for (const { place, closure, lowerSince } of state.places) {
        if (closure) {
          items.push({ rank: 0, text: `${name}, ${PLACES[place]}: closed. ${closure.reasons[0].text}${lowerSince
            ? ` A later reading was lower, but it stays closed until a competent person examines it and reports it free of gas (reg. 166(5)).` : ""}` });
        }
      }
      for (const breach of state.breaches) {
        items.push({ rank: 1, text: `${name}: ${breach.text} (reg. ${breach.regulation})` });
      }
      for (const { place, current, latest } of state.places) {
        if (!current) {
          items.push({ rank: 2, text: `${name}, ${PLACES[place]}: ${latest ? `last read more than ${this.mine.readingHours} hours ago` : "no reading yet"}.` });
        }
      }
    }
    return items.sort((a, b) => a.rank - b.rank).map(({ text }) => text);
  }

  static WORDS = {
    closed: "CLOSED: keep people out",
    hold: "HOLD: below the ventilation standard",
    "not-read": "NOT READ: no current reading",
    "no-breach": "NO LIMIT BROKEN in the current readings",
  };

  /** Plain JSON for the assistant. */
  board() {
    const when = (entry) => entry && new Date(entry.at).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const lastHandover = this.entries.findLast(({ type }) => type === "handover");
    return {
      mine: this.mine.name,
      demoData: Boolean(this.mine.demo),
      now: new Date(this.now()).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }),
      version: this.entries.length,
      bookCheck: this.broken ? `Entry ${this.broken} was changed after it was written. Do not rely on this book.` : "Every entry matches its seal.",
      readingLimitHours: this.mine.readingHours,
      limitsInEverySeam: COMMON_LIMITS,
      districts: this.mine.districts.map((district) => {
        const state = this.districtState(district);
        return {
          id: district.id,
          name: district.name,
          seamDegree: district.seamDegree,
          gasLimit: gasLimitText(district.seamDegree),
          status: Desk.WORDS[state.status],
          airflowNeeded: `${state.needed} m³/min`,
          places: state.places.map(({ place, latest, age, current, closure, lowerSince, findings }) => ({
            place,
            called: PLACES[place],
            closed: Boolean(closure),
            closedSince: when(closure?.entry),
            why: closure?.reasons.map(({ text, regulation }) => `${text} (reg. ${regulation})`),
            lowerReadingSince: lowerSince ? "Yes, but only an examination by a competent person can reopen it (reg. 166(5))." : undefined,
            latest: latest ? { ...latest.data, at: when(latest), minutesAgo: age, current } : "none",
            findings: findings.map(({ text, regulation }) => `${text} (reg. ${regulation})`),
          })),
        };
      }),
      openItems: this.openItems(),
      lastHandover: lastHandover ? { at: when(lastHandover), from: lastHandover.data.from, to: lastHandover.data.to, remarks: lastHandover.data.remarks } : "none in this book",
    };
  }

  checkBook() {
    return this.broken ? refuse("book", `Entry ${this.broken} was changed after it was written, so nothing more can be added. Start a new book.`) : { ok: true };
  }

  /** Every rule for a new reading. Changes nothing. */
  checkReading(input) {
    const book = this.checkBook();
    if (!book.ok) return book;
    const district = this.district(input.district);
    if (!district) return refuse("district", "Choose a district on this board.");
    const checked = cleanReading(input);
    if (!checked.ok) return checked;
    const by = cleanName(input.by, "by", "The name of the person who took the reading");
    if (!by.ok) return by;
    const findings = judgeReading(checked.reading, district.seamDegree, this.needed(district));
    return { ok: true, district, findings, data: { district: district.id, ...checked.reading, by: by.name } };
  }

  /**
   * The rules for a reading that comes through the assistant. A model can copy the last
   * reading off the board and offer it back as a new one, so an exact repeat is refused.
   * The page's own form still takes one.
   */
  checkToldReading(input) {
    const checked = this.checkReading(input);
    if (!checked.ok) return checked;
    const { latest } = this.placeState(checked.district, checked.data.place);
    const figures = ["methane", "oxygen", "carbonDioxide", "airflow", "wetBulb", "velocity"];
    if (latest && figures.every((name) => latest.data[name] === checked.data[name])) {
      return refuse("methane", `These are the figures already in the book as entry ${latest.no}, so nothing was written. If the visitor only asked a question, answer it from the board. If someone really took a new reading with the same figures, they can add it with the form on the page.`);
    }
    return checked;
  }

  recordToldReading(input) {
    return this.write("reading", () => this.checkToldReading(input));
  }

  recordReading(input) {
    return this.write("reading", () => this.checkReading(input));
  }

  /** Every rule for reopening a closed place. Changes nothing. */
  checkExamination(input) {
    const checked = this.checkReading({ ...input, airflow: undefined, wetBulb: undefined, velocity: undefined });
    if (!checked.ok) {
      return checked.field === "by" ? refuse("by", "The competent person's name is missing. Give a name of 2 to 60 characters.") : checked;
    }
    const state = this.placeState(checked.district, input.place);
    if (!state.closure) {
      return refuse("place", `The ${PLACES[input.place]} in ${checked.district.name} is not closed, so there is nothing to reopen. Record a normal reading instead.`);
    }
    if (input.approvedDetector !== true) {
      return refuse("approvedDetector", "The examination must use a flame safety lamp or an approved detector (reg. 166(6)).");
    }
    const still = checked.findings.find(({ level }) => level === "withdraw");
    if (still) {
      return refuse("methane", `It cannot reopen on these figures. ${still.text}`);
    }
    return { ...checked, closure: state.closure, data: { ...checked.data, approvedDetector: true } };
  }

  reopenPlace(input) {
    return this.write("examination", () => this.checkExamination(input));
  }

  checkHandover(input) {
    const book = this.checkBook();
    if (!book.ok) return book;
    const from = cleanName(input.from, "from", "The outgoing person's name");
    if (!from.ok) return from;
    const to = cleanName(input.to, "to", "The incoming person's name");
    if (!to.ok) return to;
    if (from.name.toLowerCase() === to.name.toLowerCase()) {
      return refuse("to", "The outgoing and incoming person must be two different people.");
    }
    const remarks = String(input.remarks ?? "").trim();
    if (remarks.length > 600) return refuse("remarks", "Keep the remarks under 600 characters.");
    if (input.expectedVersion !== this.entries.length) {
      return refuse("expectedVersion", "The book has changed since you read it. Read the board again before handing over.");
    }
    return { ok: true, data: { from: from.name, to: to.name, remarks, openItems: this.openItems() } };
  }

  signHandover(input) {
    return this.write("handover", () => this.checkHandover(input));
  }

  /** Check and add one entry. Entries wait for each other, so numbers never clash. */
  write(type, check) {
    const job = this.queue.then(async () => {
      await this.ready;
      const checked = check();
      if (!checked.ok) return checked;
      const entry = await makeEntry(this.entries, type, checked.data, new Date(this.now()).toISOString());
      this.entries = [...this.entries, entry];
      this.save();
      const district = checked.district && this.districtState(checked.district);
      return {
        ok: true,
        entry: entry.no,
        seal: entry.hash.slice(0, 12),
        version: this.entries.length,
        savedInThisBrowser: this.saved,
        district: district && { name: checked.district.name, status: Desk.WORDS[district.status] },
        findings: checked.findings?.map(({ text, regulation }) => `${text} (reg. ${regulation})`),
        openItems: type === "handover" ? checked.data.openItems : undefined,
      };
    });
    this.queue = job.catch(() => {});
    return job;
  }

  checkMine(input) {
    const name = cleanName(input.name, "name", "The mine's name");
    if (!name.ok) return name;
    const hours = Number(input.readingHours);
    if (!Number.isFinite(hours) || hours < 1 || hours > 24) return refuse("readingHours", "Readings must be renewed within 1 to 24 hours.");
    if (!input.districts?.length || input.districts.length > 8) return refuse("districts", "Add 1 to 8 districts.");
    const districts = [];
    for (const row of input.districts) {
      const label = cleanName(row.name, "districts", "A district's name");
      if (!label.ok) return label;
      if (![1, 2, 3].includes(Number(row.seamDegree))) return refuse("districts", `Choose the seam degree for ${label.name}.`);
      const air = airflowNeeded(Number(row.persons), Number(row.tonnes));
      if (!air.ok) return refuse("districts", `${label.name}: ${air.reason}`);
      const base = label.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "district";
      let id = base;
      for (let n = 2; districts.some((other) => other.id === id); n += 1) id = `${base}-${n}`;
      districts.push({ id, name: label.name, seamDegree: Number(row.seamDegree), persons: Number(row.persons), tonnes: Number(row.tonnes) });
    }
    return { ok: true, mine: { name: name.name, demo: false, readingHours: hours, districts } };
  }

  /** Start an empty book for the visitor's own mine. The page reloads afterwards. */
  startBook(input) {
    const checked = this.checkMine(input);
    if (!checked.ok) return checked;
    this.mine = checked.mine;
    this.entries = [];
    this.broken = null;
    this.save();
    return { ok: true };
  }

  async resetDemo() {
    try { globalThis.localStorage?.removeItem(KEY); } catch { /* storage is blocked */ }
    Shelf.memory = null;
    await this.fillDemo();
    this.dispatchEvent(new Event("change"));
  }
}

export const desk = new Desk();
