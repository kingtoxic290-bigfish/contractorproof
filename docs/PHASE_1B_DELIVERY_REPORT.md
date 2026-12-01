# ContractorProof — Phase 1B: Scheduling Engine Completion (Delivery Report)

## 1. Exact files changed

- `backend/src/services/programme/scheduling.types.ts` — extended scheduling domain types (WBS `parentId`, per-activity `calendarId`, manual `constraintType`/`constraintDate`, `progressPercent`, `ConstraintType`, `SchedulingConfig` with per-calendar map, `ScheduledActivity` additions).
- `backend/src/services/programme/scheduling.service.ts` — rewrote the scheduling engine: forward/backward CPM passes, manual constraints (ASAP/ALAP/SNET/SNLT/FNET/FLNT/MSO/MFO), WBS summary roll-up, activity-specific calendars, total/free float, criticality, circular dependency + circular hierarchy prevention.
- `backend/src/services/programme/programme.service.ts` — wired `parentId` through `getProgramme` and `recalculateSchedule`; added circular parent-child (WBS) cycle prevention in `updateActivityAuthorized` when reparenting.
- `backend/test/programme.scheduling.phase1b.test.ts` — new independently-calculated expected-result tests (49 tests).

No database schema/migration files were changed (see section 7).

## 2. Features completed

### 2.1 WBS and summary tasks
- `ProgrammeActivity.parentId` (already present in the schema) is now passed into the scheduler, so hierarchy flows through `getProgramme`/`recalculateSchedule`.
- Summary start/finish roll up from leaf descendants: summary `ES = min(leaf ES)`, `EF = max(leaf EF)`, duration = working-day span on the project/activity calendar.
- Summary duration is calculated via the calendar (`countWorkingDays`), not stored.
- Summary progress = duration-weighted average over leaf activities only (nested summaries contribute their leaves, so no double-counting).
- Circular parent-child relationships are rejected (`CIRCULAR_HIERARCHY`), including self-parent, on `updateActivityAuthorized` reparenting.
- Existing activity identifiers and FS/SS/FF/SF dependencies are preserved.

### 2.2 Activity-specific calendars
- The scheduler accepts `ActivityInput.calendarId` and a `SchedulingConfig.calendars` map; an activity with a `calendarId` computes durations, dependency offsets, and float on its own calendar; activities without one fall back to the project calendar.
- Weekends, holidays and exceptions are handled per-calendar (exceptions override holidays/weekday).
- Cross-calendar dependencies: forward-pass offsets are evaluated on the successor's calendar; backward-pass offsets on the activity's calendar.
- Note: the `ProgrammeActivity` table has no `calendarId` column and there is no activity-calendar table (only one `ProgrammeCalendar` per programme), so the REST API cannot yet store/assign a per-activity calendar. Engine support is complete; schema change required (section 7).

### 2.3 Manual scheduling constraints
All eight constraint types are supported, and manually constrained dates are not overwritten by automatic recalculation:
- ASAP: default dependency-driven start.
- ALAP: scheduled at late start (LS), as late as possible without delaying the project.
- SNET: start floored at constraint date.
- SNLT: start ceiling; violation flagged (`SNLT_VIOLATED`) when the network starts later, date not overridden.
- FNET: finish floored at constraint date (start derived backward).
- FLNT: finish ceiling; violation flagged (`FLNT_VIOLATED`) when the network finishes later, date not overridden.
- MSO: start and finish fixed at constraint date (absolute; dependency conflicts are not used to move it).
- MFO: finish fixed at constraint date; start derived from duration.
- Constraint type without a constraint date, or an unknown constraint type, is rejected.

### 2.4 Float calculations (verified independently)
- Total float = `countWorkingDays(ES, LS) - 1` per activity calendar; negative = constraint conflict.
- Free float: FS successors bounded by `addWorkingDays(ES[succ], -(offset+1))`; SS/FF/SF successors bounded by total float; terminal activities `freeFloat = totalFloat`; result capped at total float and floored at 0.
- Critical = `totalFloat <= 0`.
- Terminal activities: `LF = projectEnd`.
- Parallel successor paths: convergence driven by the longest path.
- Multiple critical paths: every activity with `totalFloat <= 0` is flagged, so multiple critical paths are naturally identified.
- Activities with no successors and activities on different calendars are handled (see tests).

## 3. Features not completed

- Persisting activity-specific calendars through the REST API (`ProgrammeActivity.calendarId` + activity calendar definitions) — engine ready; schema missing (section 7).
- Persisting manual scheduling constraints through the REST API (`ProgrammeActivity.constraintType`/`constraintDate`) — engine ready; schema missing (section 7).
- Persisting activity `progressPercent` — engine computes summary progress from input; no storage column (section 7).
- Gantt redesign (explicitly out of scope for Phase 1B).
- No schedule calculation approves a payment, variation or extension of time (none do).

## 4. Independent expected calculations used

Calendar: UTC, Mon–Fri, no holidays unless stated. 2026-01-05 is Monday. Working-day sequence from 2026-01-05: Jan 5, 6, 7, 8, 9, 12, 13, 14, 15, 16, 19.

Examples of independently verified expectations encoded in tests:
- FS 2-day activity starting Mon Jan 5 finishes Tue Jan 6; successor starts Wed Jan 7.
- FS lag 2: successor starts Mon Jan 8 (Jan 6–7 lag).
- SS: successor starts on predecessor start (Jan 5).
- FF: 5-day predecessor Jan 5–Jan 9; 2-day successor finishes Jan 9, starts Jan 8.
- Holiday (Jan 6): 2-day activity starting Jan 5 finishes Wed Jan 7.
- Saturday exception (Jan 10 working): FS successor of a Jan 5–Jan 9 activity starts Sat Jan 10.
- MSO Jan 12, duration 2 → start Jan 12, finish Jan 13 (not pushed by a finishing Jan 16 predecessor).
- MFO Jan 16, duration 3 → start Jan 14, finish Jan 16.
- SNET Jan 12, duration 2 → start Jan 12, finish Jan 13.
- FNET Jan 12, duration 2 → start Jan 9, finish Jan 12.
- SNLT Jan 7 with network start Jan 19 → `SNLT_VIOLATED`, start Jan 19.
- FLNT Jan 6 with network finish Jan 7 → `FLNT_VIOLATED`, total float -1, critical.
- ALAP duration 3 with project end Jan 9 → scheduled Jan 7–Jan 9, total float 2, not critical.
- Single 5-day activity: LF = project end Jan 9, total float 0, critical (drives project end).
- Parallel paths Jan 5–Jan 9 then Jan 12: two critical paths both flagged.
- Free float: FS lag 3 with successor SNET floor Jan 15 → total float 3, free float 3.
- Summary with children Jan 5–Jan 9 and Jan 5–Jan 7 → summary Jan 5–Jan 9, duration 5.
- Nested summary: progress weighted over leaves only, e.g. (100×5 + 50×3)/8 = 81.25; inner summary = 100.
- Summary with predecessor floor p (Jan 5–Jan 6) FS→summary + child Jan 5–Jan 9 → summary start Jan 7 (max(dep floor Jan 7, child Jan 5)).
- Different calendar (Mon–Sat) cross-calendar dependency: successor starts Sat Jan 10, project end Sat Jan 10, both activities critical.

## 5. Tests executed and results

- `backend/test/programme.scheduling.test.ts` (existing, 8 tests) — passed.
- `backend/test/programme.scheduling.phase1b.test.ts` (new, 49 tests) — passed.
- `backend/test/programme.connectors.lag.test.ts` (6 tests) — passed.
- Total scheduling-related tests executed: 57, all passed.
- All tests are pure functions (no database/chain required); the DB-backed programme suite was not run because no Postgres was provisioned in this session, but all changes to `programme.service.ts` are additive (parentId passthrough; cycle check only on reparent updates).

## 6. TypeScript and build results

- `npx tsc` — exit 0 (clean).
- `npm run build` (`prisma generate && tsc`) — exit 0.
- `eslint` on changed files — no new errors/warnings introduced (programme.service.ts contains pre-existing lint errors on untouched lines: empty catch blocks and unused vars).

## 7. Migration requirements, if any

No migrations were applied. To make activity-specific calendars, manual constraints, and stored progress fully functional through the API, the following additive schema changes are required (reported, not silently introduced):

1. `ProgrammeActivity`: add `calendarId String?` (references activity calendars), `constraintType String?`, `constraintDate DateTime?`, `progressPercent Int?`.
2. Activity calendar definitions: the schema has one `ProgrammeCalendar` per programme (`programmeId` unique). To support per-activity calendars, add an activity-calendar table (e.g. `ActivityCalendar` with holidays/exceptions) or allow `ProgrammeActivity.calendarId` to reference reusable calendar definitions; wire it into `buildCalendarConfigFull`/`recalculateSchedule` so `SchedulingConfig.calendars` is populated.
3. `ProgrammeRevisionActivity` already has `calendarId` and `ProgrammeRevisionCalendar` exists; constraints (`constraintType`/`constraintDate`) and `progressPercent` would also need columns there for revisions.

None of these were added because the task instructs to report required schema changes rather than silently introduce them.

## 8. Known differences from Microsoft Project

- Free float of terminal activities: this engine reports `totalFloat`; MS Project may show 0/blank for the final activity.
- Negative total float is exposed (constraint conflict, e.g. FLNT/SNLT violated); MS Project suppresses or highlights differently.
- MSO/MFO are absolute: a manually constrained date is never moved by a dependency-driven recalculation (dependency conflicts are tolerated rather than resolved by shifting the constrained activity).
- SNLT/FLNT are treated as ceilings with a `constraintViolation` flag rather than hard blocks that prevent scheduling.
- Summary task duration is derived from the working-day span of descendants; MS Project derives summary dates from subtasks similarly, but summary linking semantics differ.
- All dates are snapped to working days per the activity's/project calendar in the configured timezone; constraint dates are honored exactly for MSO/MFO and snapped forward for ASAP/SNET/FNET-driven starts.
