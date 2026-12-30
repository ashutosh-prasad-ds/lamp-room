// Draws the board and connects the page's own forms to the desk. No safety rule lives here.
import { DETECTION_LIMIT, PLACES, RETURN_LIMIT, ANYWHERE_LIMIT } from "./js/rules.js";
import { desk } from "./js/desk.js";

const $ = (selector) => document.querySelector(selector);
const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
};
const TALLY = { closed: "Closed", hold: "On hold", "not-read": "Not read", "no-breach": "No limit broken" };
const time = (iso) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const ago = (minutes) => minutes < 1 ? "just now" : minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ${minutes % 60} min ago`;
let selected = null;

function drawDistricts() {
  const focused = document.activeElement?.dataset?.district;
  $("#districts").replaceChildren(...desk.mine.districts.map((district) => {
    const state = desk.districtState(district);
    const button = make("button", { type: "button", className: `district is-${state.status}` });
    button.dataset.district = district.id;
    button.setAttribute("aria-pressed", String(district.id === selected));
    const roads = make("span", { className: "roads" }, ...state.places.map(({ place, closure, latest, current }) =>
      make("span", { className: `road ${closure ? "fenced" : ""}` },
        make("span", { className: "road-label", textContent: place === "working" ? "Working place" : "Return" }),
        make("span", { className: "road-value", textContent: closure ? "Fenced off" : latest ? `${latest.data.methane}% methane${current ? "" : ", old"}` : "No reading" }))));
    button.append(
      make("span", { className: "district-name", textContent: district.name }),
      roads,
      make("span", { className: "tally", textContent: TALLY[state.status] }));
    button.addEventListener("click", () => { selected = district.id; draw(); });
    return button;
  }));
  if (focused) $(`[data-district="${CSS.escape(focused)}"]`)?.focus();
}

function drawScale(state) {
  const top = 1.5;
  const at = (value) => `${Math.min(value, top) / top * 100}%`;
  const limit = DETECTION_LIMIT[state.district.seamDegree];
  const bar = make("div", { className: "scale-bar" });
  bar.style.setProperty("--limit", at(limit));
  const mark = (value, text, className) => {
    const node = make("span", { className: `mark ${className}` }, make("span", { textContent: text }));
    node.style.left = at(value);
    bar.append(node);
  };
  mark(limit, `${limit}% withdraw`, "limit");
  if (limit !== ANYWHERE_LIMIT) mark(ANYWHERE_LIMIT, `${ANYWHERE_LIMIT}%`, "other");
  mark(RETURN_LIMIT, `${RETURN_LIMIT}% return air`, "other");
  for (const { place, latest } of state.places) {
    if (!latest) continue;
    const over = latest.data.methane > top;
    mark(latest.data.methane, `${place === "working" ? "Working" : "Return"} ${latest.data.methane}%${over ? ", off the scale" : ""}`, `now ${place}`);
  }
  $("#scale").replaceChildren(make("h3", { textContent: `Methane in a degree ${state.district.seamDegree} seam` }), bar);
}

function drawDetail() {
  const state = desk.districtState(desk.district(selected));
  const { district } = state;
  $("#detail").className = `detail is-${state.status}`;
  $("#detail-name").textContent = district.name;
  $("#detail-status").textContent = {
    closed: "Closed. Keep people out of the fenced place.",
    hold: "On hold. Below the ventilation standard.",
    "not-read": "Not read. The latest figures are too old, or missing.",
    "no-breach": "No limit broken in the current readings.",
  }[state.status];
  $("#detail-facts").textContent = `${district.persons} people on the largest shift and ${district.tonnes} tonnes a day, so it needs at least ${state.needed} m³ of air a minute.`;
  drawScale(state);
  $("#places").replaceChildren(...state.places.map(({ place, latest, age, current, closure, lowerSince, findings }) => {
    const box = make("div", { className: "place" }, make("h3", { textContent: PLACES[place][0].toUpperCase() + PLACES[place].slice(1) }));
    if (!latest) return box.append(make("p", { textContent: "No reading yet. Add one below." })), box;
    const { data } = latest;
    const figures = [["Methane", data.methane, "%"], ["Oxygen", data.oxygen, "%"], ["Carbon dioxide", data.carbonDioxide, "%"], ["Airflow", data.airflow, " m³/min"], ["Wet bulb", data.wetBulb, " °C"], ["Air speed", data.velocity, " m/s"]];
    box.append(
      make("p", { className: current ? "" : "old", textContent: `${data.by}, ${ago(age)}${current ? "" : ". Too old to rely on."}` }),
      make("dl", {}, ...figures.filter(([, value]) => value !== undefined).flatMap(([name, value, unit]) => [make("dt", { textContent: name }), make("dd", { textContent: `${value}${unit}` })])));
    if (closure) {
      box.append(make("p", { className: "finding withdraw", textContent: `Closed since ${time(closure.entry.at)}. ${closure.reasons[0].text} (reg. ${closure.reasons[0].regulation})` }));
      if (lowerSince) box.append(make("p", { className: "finding", textContent: `The reading has dropped, but that does not reopen it. A competent person must examine the place and report it free of gas (reg. 166(5)).` }));
    }
    for (const { level, text, regulation } of findings) {
      if (level === "breach") box.append(make("p", { className: "finding", textContent: `${text} (reg. ${regulation})` }));
    }
    return box;
  }));
}

function drawOpenItems() {
  const items = desk.openItems();
  $("#open-intro").textContent = items.length ? "These go into the handover, so the next shift signs for them:" : "Nothing is open. The handover will say so.";
  $("#open-items").replaceChildren(...items.map((text) => make("li", { textContent: text })));
}

function drawBook() {
  const describe = ({ type, data }) => {
    if (type === "handover") return `Shift handed over to ${data.to} with ${data.openItems.length} open ${data.openItems.length === 1 ? "item" : "items"}.${data.remarks ? ` ${data.remarks}` : ""}`;
    const place = `${desk.district(data.district)?.name ?? data.district}, ${PLACES[data.place]}`;
    const extra = [data.airflow !== undefined && `airflow ${data.airflow}`, data.wetBulb !== undefined && `wet bulb ${data.wetBulb} °C`].filter(Boolean).join(", ");
    return `${type === "examination" ? "Examined and reported free of gas: " : ""}${place}: methane ${data.methane}%, oxygen ${data.oxygen}%, carbon dioxide ${data.carbonDioxide}%${extra ? `, ${extra}` : ""}`;
  };
  $("#book-rows").replaceChildren(...desk.entries.toReversed().map((entry) => make("tr", { className: entry.type },
    make("td", { textContent: entry.no }), make("td", { textContent: time(entry.at) }), make("td", { textContent: describe(entry) }),
    make("td", { textContent: entry.data.by ?? entry.data.from }), make("td", { textContent: entry.hash.slice(0, 8), title: entry.hash }))));
  const check = $("#book-check");
  check.className = desk.broken ? "message bad" : "";
  check.textContent = desk.broken
    ? `Entry ${desk.broken} was changed after it was written. Do not rely on this book.`
    : desk.entries.length ? `${desk.entries.length} entries, each sealed to the one before. None has been changed since it was written.${desk.saved ? "" : " This browser is not saving the book: download it before you close the page."}` : "No entries yet. Add the first reading above.";
}

function drawExamRow() {
  const form = $("#reading-form");
  const district = desk.district(form.district.value);
  const closed = district && desk.placeState(district, form.place.value).closure;
  $("#exam-row").hidden = !closed;
  if (!closed) form.examined.checked = false;
}

function draw() {
  if (!desk.district(selected)) {
    // Start on the district that most needs attention.
    const order = ["closed", "hold", "not-read", "no-breach"];
    const states = desk.mine.districts.map((district) => desk.districtState(district));
    selected = states.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status))[0].district.id;
  }
  document.title = `${desk.mine.name}: Lamp Room`;
  $("#mine-name").textContent = desk.mine.name;
  $("#demo-note").textContent = desk.mine.demo ? "This is a made-up mine, so you can try everything." : "Your mine. The book is kept only in this browser.";
  $("#reset-demo").hidden = desk.mine.demo && desk.entries.length <= 9;
  drawDistricts();
  drawDetail();
  drawOpenItems();
  drawBook();
  drawExamRow();
}

function say(element, text, bad) {
  element.textContent = text;
  element.className = `message ${bad ? "bad" : "good"}`;
}

function clearRefusal(form, element) {
  for (const input of form.elements) input.removeAttribute("aria-invalid");
  say(element, "");
}

/** Mark the refused field and explain why, in one place. */
function showRefusal(form, element, { field, reason }) {
  for (const input of form.elements) input.removeAttribute("aria-invalid");
  say(element, reason, true);
  const input = form.elements[field === "approvedDetector" ? "examined" : field];
  if (input?.focus) {
    input.setAttribute("aria-invalid", "true");
    input.focus();
  }
}

/** Read an entry back before it is written. The page's forms use this; the assistant has its own. */
export function review({ title, sentence, details, confirm }) {
  const dialog = $("#review");
  $("#review-title").textContent = title;
  $("#review-sentence").textContent = sentence;
  $("#review-list").replaceChildren(...Object.entries(details).flatMap(([name, value]) => [make("dt", { textContent: name }), make("dd", { textContent: value })]));
  $("#review-yes").textContent = confirm;
  return new Promise((resolve) => {
    dialog.returnValue = "";
    $("#review-yes").onclick = () => dialog.close("yes");
    $("#review-no").onclick = () => dialog.close("");
    dialog.onclose = () => resolve(dialog.returnValue === "yes");
    dialog.showModal();
    $("#review-title").focus();
  });
}

async function submitReading(event) {
  event.preventDefault();
  const form = event.target;
  const input = Object.fromEntries(new FormData(form));
  const exam = form.examined.checked;
  if (exam) input.approvedDetector = true;
  const checked = exam ? desk.checkExamination(input) : desk.checkReading(input);
  if (!checked.ok) return showRefusal(form, $("#reading-message"), checked);
  clearRefusal(form, $("#reading-message"));
  if (!await review(readingReview(exam ? "reopen_place" : "record_reading", checked))) return;
  const done = await (exam ? desk.reopenPlace(input) : desk.recordReading(input));
  if (!done.ok) return showRefusal(form, $("#reading-message"), done);
  for (const name of ["methane", "oxygen", "carbonDioxide", "airflow", "wetBulb", "velocity"]) form[name].value = "";
  form.examined.checked = false;
  selected = checked.district.id;
  draw();
  say($("#reading-message"), `Added as entry ${done.entry}. ${done.district.name} is now ${TALLY[desk.districtState(checked.district).status].toLowerCase()}.`);
}

/** The words that read an entry back, for the page's dialog and the assistant's. */
export function readingReview(action, checked) {
  const { data, district, findings } = checked;
  const units = { methane: ["Methane", "%"], oxygen: ["Oxygen", "%"], carbonDioxide: ["Carbon dioxide", "%"], airflow: ["Airflow", " m³/min"], wetBulb: ["Wet bulb", " °C"], velocity: ["Air speed", " m/s"] };
  const details = { District: district.name, Place: PLACES[data.place] };
  for (const [key, [name, unit]] of Object.entries(units)) if (data[key] !== undefined) details[name] = `${data[key]}${unit}`;
  details[action === "reopen_place" ? "Competent person" : "Taken by"] = data.by;
  const worst = findings.find(({ level }) => level === "withdraw") ?? findings[0];
  details["What it means"] = action === "reopen_place" ? "The place reopens on the board." : worst ? worst.text : "Breaks no limit.";
  if (action === "record_reading" && worst?.level !== "withdraw" && desk.placeState(district, data.place).closure) {
    details["What it means"] += " The place stays closed: only a competent person's examination can reopen it (reg. 166(5)).";
  }
  return { ...READ_BACK[action], details };
}

export const READ_BACK = {
  record_reading: { title: "Are these figures right?", sentence: "Check each one against the instrument or your notes. The entry cannot be changed afterwards.", confirm: "Add to the book" },
  reopen_place: { title: "Reopen this place?", sentence: "This records that a competent person examined it with a flame safety lamp or approved detector and reports it free of gas.", confirm: "Record and reopen" },
  sign_handover: { title: "Sign this handover?", sentence: "The next shift takes over every open item listed here.", confirm: "Sign the handover" },
};

export function handoverReview({ data }) {
  return { ...READ_BACK.sign_handover, details: { From: data.from, To: data.to, "Open items": data.openItems.length ? data.openItems.map((text, index) => `${index + 1}. ${text}`).join("\n") : "None", ...(data.remarks ? { "Also passed on": data.remarks } : {}) } };
}

async function submitHandover(event) {
  event.preventDefault();
  const form = event.target;
  const input = { ...Object.fromEntries(new FormData(form)), expectedVersion: desk.entries.length };
  const checked = desk.checkHandover(input);
  if (!checked.ok) return showRefusal(form, $("#handover-message"), checked);
  clearRefusal(form, $("#handover-message"));
  if (!await review(handoverReview(checked))) return;
  const done = await desk.signHandover(input);
  if (!done.ok) return showRefusal(form, $("#handover-message"), done);
  form.reset();
  say($("#handover-message"), `Handover signed as entry ${done.entry}.`);
}

function addSetupRow() {
  const count = $("#setup-rows").children.length;
  if (count >= 8) return say($("#setup-message"), "A board holds up to 8 districts.", true);
  const field = (text, name, value = "") => make("label", {}, `${text} `, make("input", { name, value, autocomplete: "off" }));
  const degree = make("select", { name: "seamDegree" }, ...[1, 2, 3].map((n) => make("option", { value: n, textContent: `Degree ${n}` })));
  const remove = make("button", { type: "button", className: "plain", textContent: "Remove" });
  const row = make("fieldset", { className: "row" }, make("legend", { textContent: `District ${count + 1}` }), field("Name", "district"), make("label", {}, "Seam gassiness ", degree), field("People, largest shift", "persons"), field("Tonnes a day", "tonnes"), remove);
  remove.addEventListener("click", () => {
    row.remove();
    [...$("#setup-rows").children].forEach((each, index) => { each.querySelector("legend").textContent = `District ${index + 1}`; });
  });
  $("#setup-rows").append(row);
}

function submitSetup(event) {
  event.preventDefault();
  const form = event.target;
  const districts = [...$("#setup-rows").children].map((row) => ({
    name: row.querySelector('[name="district"]').value,
    seamDegree: row.querySelector("select").value,
    persons: row.querySelector('[name="persons"]').value.trim() || NaN,
    tonnes: row.querySelector('[name="tonnes"]').value.trim() || NaN,
  }));
  const done = desk.startBook({ name: form.elements.name.value, readingHours: form.elements.readingHours.value, districts });
  if (!done.ok) return showRefusal(form, $("#setup-message"), done);
  // The assistant learns the districts when the page loads.
  location.reload();
}

function download() {
  const link = make("a", { download: `lamp-room-${new Date().toISOString().slice(0, 10)}.json`, href: URL.createObjectURL(new Blob([JSON.stringify({ mine: desk.mine, entries: desk.entries }, null, 2)], { type: "application/json" })) });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

if (typeof window !== "undefined") {
  await desk.ready;
  const form = $("#reading-form");
  form.district.replaceChildren(...desk.mine.districts.map(({ id, name }) => make("option", { value: id, textContent: name })));
  draw();
  form.district.value = selected;
  drawExamRow();
  desk.addEventListener("change", draw);
  form.addEventListener("submit", submitReading);
  form.district.addEventListener("change", drawExamRow);
  form.place.addEventListener("change", drawExamRow);
  $("#handover-form").addEventListener("submit", submitHandover);
  $("#open-setup").addEventListener("click", () => { if (!$("#setup-rows").children.length) addSetupRow(); $("#setup").showModal(); });
  $("#close-setup").addEventListener("click", () => $("#setup").close());
  $("#add-district").addEventListener("click", addSetupRow);
  $("#setup-form").addEventListener("submit", submitSetup);
  $("#download").addEventListener("click", download);
  $("#reset-demo").addEventListener("click", async () => { const own = !desk.mine.demo; await desk.resetDemo(); if (own) location.reload(); });
  // Readings age while the page is open.
  setInterval(draw, 60000);
}
