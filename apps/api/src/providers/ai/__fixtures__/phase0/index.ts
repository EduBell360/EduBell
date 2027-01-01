/// Brief §15 Phase-0 pilot cases, text-only (no real scanned/photographed
/// circulars exist in this repo yet — see the plan's "Open item" note).
/// Reference date for "past"/"relative" reasoning in these fixtures: these
/// documents' own visible dates are what matters, not today's real date —
/// each fixture states its own sent/circulated date where that's relevant.
///
/// Deliberately separate from fixtures/ai-documents/ (the old-schema shared
/// contract-test library used by apps/document-worker and business-rules
/// specs) — these exercise the brief §11 schema and are consumed only by
/// ./eval/run-extraction-eval.ts.

export interface Phase0Fixture {
  id: string;
  description: string;
  text: string;
}

export const PHASE0_FIXTURES: Phase0Fixture[] = [
  {
    id: "monthly-calendar-mixed-classes",
    description: "One circular listing several events across different grades in the same month.",
    text: `GREENWOOD VALLEY SCHOOL
Activity Calendar — September 2026

Dear Parents,

Please note the following events for this month:

1. Sept 1 (Tue): Whole-school morning assembly, special address by the Principal. All students.
2. Sept 12 (Sat): Grade 3 field trip to the Science Museum. Students must carry a packed lunch and wear the sports uniform.
3. Sept 18 (Fri): Inter-house debate competition for Grade 5 students, School Auditorium, 2 PM.
4. Sept 25 (Fri): Parent-Teacher Meeting for Grades 1 to 4, 9 AM to 12 PM.

Regards,
Administration Office`,
  },
  {
    id: "rescheduled-test-with-syllabus",
    description: "A moved test whose syllabus sits in a table. The text is as a PDF gives it: cells run together, no time, no venue.",
    text: `GREENWOOD VALLEY SCHOOL NOTICE Date: 24 December 2026 Dear Parent Greetings of the day! The Continuous Comprehensive Evaluation - 04 (CCE-04) is rescheduled as given hereunder: Regards Greenwood Valley School Class Assessment Scheduled Day & Date as per the Almanac Rescheduled Day & Date Subject & Syllabus Class - I CCE 4 Monday, 18 January 2027 Tuesday, 5 January 2027 Mathematics Ch. 6. Measurement Ch. 7. Shapes Ch. 9. Money`,
  },
  {
    id: "teacher-note-nothing-actionable",
    description: "Academic in nature but carries no date, deadline, or parent action — should produce zero items (D21).",
    text: `Note from Class Teacher — Class 4B

Dear Parents,

I'm happy to share that Class 4B has shown wonderful enthusiasm in our reading-hour activity this month. Many children have started maintaining their own reading logs. Please continue to encourage reading at home — even 15 minutes a day makes a difference.

Warm regards,
Mrs. Kulkarni`,
  },
  {
    id: "junior-school-invite",
    description: "Uses the school's own section label verbatim (D19) rather than naming specific grades.",
    text: `ST. XAVIER'S ACADEMY
Junior School Annual Day — Invitation

Dear Parents,

You are cordially invited to the Junior School Annual Day celebration on 15th November 2026 at 5:00 PM in the School Auditorium. This event is for all Junior School students and their families.

Kindly confirm attendance by replying to this message.

Regards,
Junior School Coordinator`,
  },
  {
    id: "two-year-old-closure-notice-with-cutoff",
    description:
      "An old closure notice whose only date is almost two years in the past (D20 — should produce zero items), with a second, cut-off notice appended (D17 — possibly_cut_off should be true even though nothing is resolvable from the fragment).",
    text: `NOTICE — Date: 3rd December 2024

The school will remain closed on 5th December 2024 on account of local municipal elections. Please plan accordingly.

---
Important: Please note the following revised holi`,
  },
  {
    id: "weekly-timetable-week1",
    description: "A recurring weekly class timetable — tests how the new schema represents a doc_type=timetable with no single date_start (brief's own open Q1).",
    text: `GRADE 6B — WEEKLY TIMETABLE (effective from 1st September 2026)

Monday: Math, English, Science, Break, Hindi, Social Studies, Art
Tuesday: Science, Math, English, Break, Computer, Social Studies, PE
Wednesday: English, Hindi, Math, Break, Science, Music, Library
Thursday: Social Studies, Science, English, Break, Math, Hindi, Art
Friday: Computer, English, Social Studies, Break, Math, Science, PE

Please ensure books are carried as per this schedule.`,
  },
  {
    id: "weekly-timetable-week2-identical",
    description: "The same weekly schedule circulated again the following week, substantively unchanged — exercises whether extraction output is structurally stable across two near-identical timetables (D13's dedup/review logic itself is a later phase, not tested here).",
    text: `GRADE 6B — WEEKLY TIMETABLE (effective from 8th September 2026)

Monday: Math, English, Science, Break, Hindi, Social Studies, Art
Tuesday: Science, Math, English, Break, Computer, Social Studies, PE
Wednesday: English, Hindi, Math, Break, Science, Music, Library
Thursday: Social Studies, Science, English, Break, Math, Hindi, Art
Friday: Computer, English, Social Studies, Break, Math, Science, PE

Please ensure books are carried as per this schedule.`,
  },
];
