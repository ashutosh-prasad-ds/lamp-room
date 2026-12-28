// A made-up mine, so every part of the board can be tried. Times are minutes before now.
export const DEMO_MINE = {
  name: "Neelgarh Incline",
  demo: true,
  readingHours: 4,
  districts: [
    { id: "1-dip", name: "1 Dip", seamDegree: 1, persons: 28, tonnes: 120 },
    { id: "3-east", name: "3 East", seamDegree: 2, persons: 35, tonnes: 260 },
    { id: "5-rise", name: "5 Rise", seamDegree: 2, persons: 30, tonnes: 180 },
    { id: "bottom-seam", name: "Bottom Seam", seamDegree: 3, persons: 42, tonnes: 380 },
  ],
};

const reading = (minutes, district, place, methane, oxygen, carbonDioxide, extra, by) =>
  ({ minutes, type: "reading", data: { district, place, methane, oxygen, carbonDioxide, ...extra, by } });

export const DEMO_ENTRIES = [
  reading(410, "5-rise", "working", 0.2, 20.4, 0.2, {}, "R. Mahto"),
  reading(402, "5-rise", "return", 0.3, 20.2, 0.3, { airflow: 520 }, "R. Mahto"),
  reading(148, "1-dip", "working", 0, 20.7, 0.1, { wetBulb: 28.5 }, "S. Oraon"),
  reading(141, "1-dip", "return", 0.05, 20.5, 0.2, { airflow: 340 }, "S. Oraon"),
  reading(118, "3-east", "return", 0.4, 20.1, 0.3, { airflow: 690 }, "S. Oraon"),
  reading(112, "3-east", "working", 0.6, 19.9, 0.3, {}, "S. Oraon"),
  reading(74, "bottom-seam", "working", 0.5, 20, 0.3, { wetBulb: 31.2, velocity: 1.4 }, "A. Khalkho"),
  reading(68, "bottom-seam", "return", 0.82, 19.8, 0.4, { airflow: 980 }, "A. Khalkho"),
  reading(31, "3-east", "working", 0.2, 20.3, 0.2, {}, "S. Oraon"),
];
