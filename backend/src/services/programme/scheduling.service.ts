import { programmeCalendarService } from "./calendar.service";
import type {
  ActivityInput,
  DependencyInput,
  ScheduledActivity,
  ConstraintType,
  CalendarConfig,
  SchedulingConfig,
} from "./scheduling.types";

const IS_CONSTRAINT_DATE_REQUIRED: Record<ConstraintType, boolean> = {
  ASAP: false,
  ALAP: false,
  SNET: true,
  SNLT: true,
  FNET: true,
  FLNT: true,
  MSO: true,
  MFO: true,
};

function normalizeConfig(config: any): SchedulingConfig {
  if (config && config.default && config.calendars) {
    return config as SchedulingConfig;
  }
  return { default: config as CalendarConfig, calendars: {} };
}

function calendarOf(activity: ActivityInput, configs: SchedulingConfig): CalendarConfig {
  const cid = (activity as any).calendarId;
  if (cid && configs.calendars[cid]) {
    return configs.calendars[cid];
  }
  return configs.default;
}

function snapForward(date: Date, cal: CalendarConfig): Date {
  const result = new Date(date.getTime());
  while (!programmeCalendarService.isWorkingDay(result, cal)) {
    result.setUTCDate(result.getUTCDate() + 1);
  }
  return result;
}

function snapBackward(date: Date, cal: CalendarConfig): Date {
  const result = new Date(date.getTime());
  while (!programmeCalendarService.isWorkingDay(result, cal)) {
    result.setUTCDate(result.getUTCDate() - 1);
  }
  return result;
}

export const programmeSchedulingService = {
  validateDependencies(activities: ActivityInput[], deps: DependencyInput[]) {
    const ids = new Set(activities.map((a) => a.id));
    const seen = new Set<string>();
    for (const d of deps) {
      if (d.predecessorId === d.successorId) throw new Error("SELF_DEPENDENCY");
      if (!ids.has(d.predecessorId) || !ids.has(d.successorId)) throw new Error("INVALID_ACTIVITY_REFERENCE");
      const key = `${d.predecessorId}|${d.successorId}|${d.type}`;
      if (seen.has(key)) throw new Error("DUPLICATE_DEPENDENCY");
      seen.add(key);
    }
    // validate constraints declared on activities
    for (const a of activities) {
      const ct = (a as any).constraintType;
      if (!ct) continue;
      if (!((ct as ConstraintType) in IS_CONSTRAINT_DATE_REQUIRED)) {
        throw new Error(`INVALID_CONSTRAINT: unknown constraint type "${ct}"`);
      }
      if (IS_CONSTRAINT_DATE_REQUIRED[ct as ConstraintType] && !(a as any).constraintDate) {
        throw new Error("CONSTRAINT_DATE_REQUIRED: constraint date is required for " + ct);
      }
    }
    // cycle detection
    const succ: Record<string, string[]> = {};
    for (const a of activities) succ[a.id] = [];
    for (const d of deps) succ[d.predecessorId].push(d.successorId);
    const color: Record<string, number> = {}; // 0 unvisited,1 visiting,2 done
    const dfs = (n: string) => {
      color[n] = 1;
      for (const m of succ[n] || []) {
        if (color[m] === 1) throw new Error("CIRCULAR_DEPENDENCY");
        if (color[m] === 0) dfs(m);
      }
      color[n] = 2;
    };
    for (const a of activities) if (!color[a.id]) dfs(a.id);
  },

  validateHierarchy(activities: ActivityInput[]) {
    const byId = Object.fromEntries(activities.map((a) => [a.id, a]));
    for (const a of activities) {
      const pid = (a as any).parentId;
      if (!pid) continue;
      if (!byId[pid]) throw new Error("INVALID_PARENT_REFERENCE");
      if (pid === a.id) throw new Error("CIRCULAR_HIERARCHY");
      // walk up the parent chain; revisiting a node means a cycle
      const visited = new Set<string>();
      let cur: string | null = pid;
      while (cur) {
        if (cur === a.id) throw new Error("CIRCULAR_HIERARCHY");
        if (visited.has(cur)) throw new Error("CIRCULAR_HIERARCHY");
        visited.add(cur);
        const node = byId[cur];
        cur = node ? ((node as any).parentId ?? null) : null;
      }
    }
  },

  schedule(activities: ActivityInput[], deps: DependencyInput[], configArg: any, startDate: Date) {
    const configs = normalizeConfig(configArg);
    const defaultCal = configs.default;
    const normDeps = deps.map((d) => {
      let off = d.offsetWorkingDays;
      if (off === undefined) {
        const lag = d.lag ?? 0;
        const lead = d.lead ?? 0;
        if (lag !== 0 && lead !== 0) throw new Error("CONFLICTING_OFFSET");
        if (lag < 0 || lead < 0) throw new Error("INVALID_OFFSET");
        off = lag - lead;
      }
      return { predecessorId: d.predecessorId, successorId: d.successorId, type: d.type, offsetWorkingDays: off as number };
    });
    this.validateDependencies(activities, normDeps);
    this.validateHierarchy(activities);
    (deps as any).length = 0;
    (deps as any).push(...normDeps);

    const dur = (a: ActivityInput) => {
      if (a.isMilestone) return 0;
      const d = (a as any).durationDays ?? (a as any).duration ?? 0;
      return Math.max(0, d);
    };

    for (const a of activities) {
      const raw = (a as any).durationDays ?? (a as any).duration ?? 0;
      if (typeof raw !== "number" || isNaN(raw) || raw < 0) throw new Error("INVALID_DURATION");
    }

    const preds: Record<string, DependencyInput[]> = {};
    const succs: Record<string, DependencyInput[]> = {};
    for (const a of activities) { preds[a.id] = []; succs[a.id] = []; }
    for (const d of deps) { preds[d.successorId].push(d); succs[d.predecessorId].push(d); }

    // topological order (Kahn)
    const inDeg: Record<string, number> = {};
    for (const a of activities) inDeg[a.id] = preds[a.id].length;
    const queue: string[] = activities.filter((a) => inDeg[a.id] === 0).map((a) => a.id);
    const topo: string[] = [];
    const inDegWork = { ...inDeg };
    while (queue.length) {
      const n = queue.shift()!;
      topo.push(n);
      for (const d of succs[n]) {
        if (--inDegWork[d.successorId] === 0) queue.push(d.successorId);
      }
    }
    if (topo.length !== activities.length) throw new Error("CIRCULAR_DEPENDENCY");

    const byId = Object.fromEntries(activities.map((a) => [a.id, a]));

    // hierarchy: an activity is a summary when it has children
    const children: Record<string, string[]> = {};
    for (const a of activities) children[a.id] = [];
    for (const a of activities) {
      const pid = (a as any).parentId;
      if (pid && children[pid]) children[pid].push(a.id);
    }
    const isSummary = (a: ActivityInput) => (children[a.id] || []).length > 0;

    // project start adjusted to working day on the project calendar
    let projectStart = new Date(startDate.getTime());
    while (!programmeCalendarService.isWorkingDay(projectStart, defaultCal)) {
      projectStart = programmeCalendarService.addWorkingDays(projectStart, 1, defaultCal);
    }

    const ES: Record<string, Date> = {};
    const EF: Record<string, Date> = {};
    const LS: Record<string, Date> = {};
    const LF: Record<string, Date> = {};
    const constraintViolation: Record<string, string | null> = {};
    for (const a of activities) constraintViolation[a.id] = null;

    // ---------- forward pass (early start / early finish) ----------
    // Leaf activities keep forward-pass ES/EF. Summaries are rolled up from descendants;
    // depStart[id] records the dependency-driven start for every activity (used as a
    // start floor for summaries).
    const depStart: Record<string, Date> = {};
    const forwardPass = () => {
      for (const id of topo) {
        const a = byId[id];
        const cal = calendarOf(a, configs);
        const d = dur(a);
        let depEs: Date | null = null;
        if (preds[id].length === 0) {
          depEs = projectStart;
        } else {
          for (const dep of preds[id]) {
            const p = byId[dep.predecessorId];
            if (!p) continue;
            const off = (dep.offsetWorkingDays as number);
            let cand: Date;
            switch (dep.type) {
              case "FS":
                cand = programmeCalendarService.addWorkingDays(EF[p.id], off + 1, cal);
                break;
              case "SS":
                cand = programmeCalendarService.addWorkingDays(ES[p.id], off, cal);
                break;
              case "FF":
                cand = programmeCalendarService.addWorkingDays(EF[p.id], off, cal);
                cand = programmeCalendarService.addWorkingDays(cand, d === 0 ? 0 : -(d - 1), cal);
                break;
              case "SF":
                cand = programmeCalendarService.addWorkingDays(ES[p.id], off, cal);
                if (d > 0) cand = programmeCalendarService.addWorkingDays(cand, -d + 1, cal);
                break;
              default:
                cand = new Date(ES[p.id].getTime());
            }
            if (!depEs || cand.getTime() > depEs.getTime()) depEs = cand;
          }
        }
        if (!depEs) depEs = projectStart;
        depStart[id] = new Date(depEs.getTime());

        if (isSummary(a)) continue; // ES/EF for summaries are set by the WBS roll-up

        const ct = (a as any).constraintType;
        const cd = (a as any).constraintDate;
        let es: Date;
        if (ct === "MSO") {
          es = cd ? new Date(cd.getTime()) : depEs;
        } else if (ct === "MFO") {
          const anchor = cd ?? depEs;
          es = d === 0 ? new Date(anchor.getTime()) : programmeCalendarService.addWorkingDays(anchor, -(d - 1), cal);
        } else if (ct === "SNET") {
          es = cd && (!depEs || cd.getTime() > depEs.getTime()) ? new Date(cd.getTime()) : new Date(depEs.getTime());
        } else if (ct === "FNET") {
          const base = depEs;
          const trialEF = d === 0 ? base : programmeCalendarService.addWorkingDays(base, d - 1, cal);
          if (cd && trialEF.getTime() < cd.getTime()) {
            es = d === 0 ? new Date(cd.getTime()) : programmeCalendarService.addWorkingDays(cd, -(d - 1), cal);
          } else {
            es = new Date(base.getTime());
          }
        } else {
          // ASAP, SNLT, ALAP: dependency-driven start (SNLT/FLNT ceilings are checked afterwards)
          es = new Date(depEs.getTime());
        }
        es = snapForward(es, cal);
        ES[id] = es;
        if (ct === "MFO") {
          EF[id] = cd ? new Date(cd.getTime()) : new Date(es.getTime());
          EF[id] = snapForward(EF[id], cal);
        } else {
          EF[id] = d === 0 ? new Date(es.getTime()) : programmeCalendarService.addWorkingDays(es, d - 1, cal);
        }
        if (ct === "SNLT" && cd && es.getTime() > cd.getTime()) constraintViolation[id] = "SNLT_VIOLATED";
        if (ct === "FLNT" && cd && EF[id].getTime() > cd.getTime()) constraintViolation[id] = "FLNT_VIOLATED";
      }
    };

    forwardPass();

    // project end = max EF (summaries still have placeholder EF; rolled up next)
    let projectEnd = new Date(projectStart.getTime());
    for (const a of activities) {
      if (EF[a.id] && EF[a.id].getTime() > projectEnd.getTime()) projectEnd = new Date(EF[a.id].getTime());
    }

    // ---------- WBS roll-up: summary start/finish/duration from descendants ----------
    // Depth of each activity (length of parent chain) to process deepest summaries first.
    const depthCache: Record<string, number> = {};
    const depthOf = (id: string): number => {
      if (depthCache[id] !== undefined) return depthCache[id];
      const a = byId[id];
      const pid = (a as any).parentId;
      if (!pid || !byId[pid]) { depthCache[id] = 0; return 0; }
      depthCache[id] = 1 + depthOf(pid);
      return depthCache[id];
    };
    const summaries = activities.filter((a) => isSummary(a)).sort((x, y) => depthOf(y.id) - depthOf(x.id));

    const leafDescendants = (id: string): string[] => {
      const out: string[] = [];
      const stack = [...(children[id] || [])];
      while (stack.length) {
        const cur = stack.pop()!;
        if (isSummary(byId[cur])) stack.push(...(children[cur] || []));
        else out.push(cur);
      }
      return out;
    };

    for (const a of summaries) {
      const id = a.id;
      const cal = calendarOf(a, configs);
      const leaves = leafDescendants(id);
      if (leaves.length === 0) continue;
      let minEs: Date | null = null;
      let maxEf: Date | null = null;
      for (const leafId of leaves) {
        if (!ES[leafId]) continue;
        if (!minEs || ES[leafId].getTime() < minEs.getTime()) minEs = new Date(ES[leafId].getTime());
        if (!maxEf || EF[leafId].getTime() > maxEf.getTime()) maxEf = new Date(EF[leafId].getTime());
      }
      if (!minEs || !maxEf) continue;
      // respect the summary's own dependency-driven start as a floor
      const depFloor = depStart[id] || projectStart;
      const summaryEs = minEs.getTime() > depFloor.getTime() ? new Date(minEs.getTime()) : new Date(depFloor.getTime());
      const summaryEf = maxEf.getTime() > summaryEs.getTime() ? new Date(maxEf.getTime()) : new Date(summaryEs.getTime());
      ES[id] = snapForward(summaryEs, cal);
      EF[id] = snapForward(summaryEf, cal);
      if (EF[id].getTime() > projectEnd.getTime()) projectEnd = new Date(EF[id].getTime());
    }

    // ---------- second forward pass: leaves whose predecessors are (rolled-up) summaries ----------
    for (const id of topo) {
      const a = byId[id];
      if (isSummary(a)) continue;
      const cal = calendarOf(a, configs);
      const d = dur(a);
      let depEs: Date | null = null;
      if (preds[id].length === 0) {
        depEs = projectStart;
      } else {
        for (const dep of preds[id]) {
          const p = byId[dep.predecessorId];
          if (!p) continue;
          if (!ES[p.id]) continue;
          const off = (dep.offsetWorkingDays as number);
          let cand: Date;
          switch (dep.type) {
            case "FS":
              cand = programmeCalendarService.addWorkingDays(EF[p.id], off + 1, cal);
              break;
            case "SS":
              cand = programmeCalendarService.addWorkingDays(ES[p.id], off, cal);
              break;
            case "FF":
              cand = programmeCalendarService.addWorkingDays(EF[p.id], off, cal);
              cand = programmeCalendarService.addWorkingDays(cand, d === 0 ? 0 : -(d - 1), cal);
              break;
            case "SF":
              cand = programmeCalendarService.addWorkingDays(ES[p.id], off, cal);
              if (d > 0) cand = programmeCalendarService.addWorkingDays(cand, -d + 1, cal);
              break;
            default:
              cand = new Date(ES[p.id].getTime());
          }
          if (!depEs || cand.getTime() > depEs.getTime()) depEs = cand;
        }
      }
      if (!depEs) depEs = projectStart;
      const ct = (a as any).constraintType;
      const cd = (a as any).constraintDate;
      let es: Date;
      if (ct === "MSO") {
        es = cd ? new Date(cd.getTime()) : depEs;
      } else if (ct === "MFO") {
        const anchor = cd ?? depEs;
        es = d === 0 ? new Date(anchor.getTime()) : programmeCalendarService.addWorkingDays(anchor, -(d - 1), cal);
      } else if (ct === "SNET") {
        es = cd && (!depEs || cd.getTime() > depEs.getTime()) ? new Date(cd.getTime()) : new Date(depEs.getTime());
      } else if (ct === "FNET") {
        const base = depEs;
        const trialEF = d === 0 ? base : programmeCalendarService.addWorkingDays(base, d - 1, cal);
        if (cd && trialEF.getTime() < cd.getTime()) {
          es = d === 0 ? new Date(cd.getTime()) : programmeCalendarService.addWorkingDays(cd, -(d - 1), cal);
        } else {
          es = new Date(base.getTime());
        }
      } else {
        es = new Date(depEs.getTime());
      }
      es = snapForward(es, cal);
      ES[id] = es;
      if (ct === "MFO") {
        EF[id] = cd ? new Date(cd.getTime()) : new Date(es.getTime());
        EF[id] = snapForward(EF[id], cal);
      } else {
        EF[id] = d === 0 ? new Date(es.getTime()) : programmeCalendarService.addWorkingDays(es, d - 1, cal);
      }
      if (ct === "SNLT" && cd && es.getTime() > cd.getTime()) constraintViolation[id] = "SNLT_VIOLATED";
      if (ct === "FLNT" && cd && EF[id].getTime() > cd.getTime()) constraintViolation[id] = "FLNT_VIOLATED";
    }

    // project end may have moved if a leaf was pushed by a rolled-up summary predecessor
    for (const a of activities) {
      if (EF[a.id] && EF[a.id].getTime() > projectEnd.getTime()) projectEnd = new Date(EF[a.id].getTime());
    }

    // ---------- backward pass (late finish / late start) ----------
    for (const id of [...topo].reverse()) {
      const a = byId[id];
      const cal = calendarOf(a, configs);
      const d = isSummary(a)
        ? programmeCalendarService.countWorkingDays(ES[id], EF[id], cal)
        : dur(a);
      let depLf: Date | null = null;
      if (succs[id].length === 0) {
        depLf = projectEnd;
      } else {
        for (const dep of succs[id]) {
          const s = byId[dep.successorId];
          if (!s || !LS[s.id]) continue;
          const off = (dep.offsetWorkingDays as number);
          let cand: Date;
          switch (dep.type) {
            case "FS":
              cand = programmeCalendarService.addWorkingDays(LS[s.id], -(off + 1), cal);
              break;
            case "SS":
              cand = programmeCalendarService.addWorkingDays(LS[s.id], -off, cal);
              break;
            case "FF":
              cand = programmeCalendarService.addWorkingDays(LF[s.id], -off, cal);
              break;
            case "SF":
              cand = programmeCalendarService.addWorkingDays(LS[s.id], -off, cal);
              break;
            default:
              cand = new Date(LF[s.id].getTime());
          }
          if (!depLf || cand.getTime() < depLf.getTime()) depLf = cand;
        }
      }
      if (!depLf) depLf = projectEnd;

      const ct = (a as any).constraintType;
      const cd = (a as any).constraintDate;
      let lf: Date;
      if (ct === "MSO" || ct === "MFO") {
        lf = cd ? new Date(cd.getTime()) : depLf;
      } else if (ct === "FLNT") {
        lf = cd && (!depLf || cd.getTime() < depLf.getTime()) ? new Date(cd.getTime()) : new Date(depLf.getTime());
      } else {
        // ASAP, ALAP, SNET, SNLT, FNET: no late ceiling from these constraints
        lf = new Date(depLf.getTime());
      }
      if (!(ct === "MSO" || ct === "MFO")) {
        lf = snapBackward(lf, cal);
      }
      LF[id] = lf;
      if (ct === "MSO") {
        LS[id] = cd ? new Date(cd.getTime()) : new Date(lf.getTime());
        LF[id] = cd ? new Date(cd.getTime()) : new Date(lf.getTime());
      } else {
        LS[id] = d === 0 ? new Date(lf.getTime()) : programmeCalendarService.addWorkingDays(lf, -(d - 1), cal);
      }
    }

    // ---------- floats ----------
    const totalFloat: Record<string, number> = {};
    for (const a of activities) {
      const cal = calendarOf(a, configs);
      totalFloat[a.id] = programmeCalendarService.countWorkingDays(ES[a.id], LS[a.id], cal) - 1;
    }

    const freeFloat: Record<string, number> = {};
    for (const a of activities) {
      const id = a.id;
      const succList = succs[id] || [];
      const cal = calendarOf(a, configs);
      if (succList.length === 0) {
        // terminal activity: free to slip up to total float without delaying anything
        freeFloat[id] = totalFloat[id];
      } else {
        let best: number | null = null;
        for (const dep of succList) {
          const s = byId[dep.successorId];
          if (!s || !ES[s.id]) continue;
          let cand: number;
          if (dep.type === "FS") {
            const off = (dep.offsetWorkingDays as number);
            const scal = calendarOf(s, configs);
            let maxEF = programmeCalendarService.addWorkingDays(ES[s.id], -(off + 1), scal);
            while (!programmeCalendarService.isWorkingDay(maxEF, cal)) {
              maxEF = programmeCalendarService.addWorkingDays(maxEF, -1, cal);
            }
            cand = maxEF.getTime() < EF[id].getTime() ? 0 : programmeCalendarService.countWorkingDays(EF[id], maxEF, cal) - 1;
          } else {
            // SS/FF/SF successors are not gated by this activity's finish; bounded by total float
            cand = totalFloat[id];
          }
          if (best === null || cand < best) best = cand;
        }
        const raw = best === null ? totalFloat[id] : best;
        freeFloat[id] = Math.max(0, Math.min(raw, totalFloat[id]));
      }
    }

    // ---------- progress roll-up for summaries (duration-weighted, leaves only, no double-count) ----------
    const summaryProgress: Record<string, number | null> = {};
    for (const a of activities) summaryProgress[a.id] = null;
    for (const a of summaries) {
      const id = a.id;
      const leaves = leafDescendants(id);
      let weighted = 0;
      let weight = 0;
      let any = false;
      for (const leafId of leaves) {
        const leaf = byId[leafId];
        const pp = (leaf as any).progressPercent;
        if (pp === null || pp === undefined) continue;
        const w = dur(leaf);
        if (w <= 0) continue;
        any = true;
        weighted += pp * w;
        weight += w;
      }
      summaryProgress[id] = any && weight > 0 ? weighted / weight : null;
    }

    // ---------- build results ----------
    const result: ScheduledActivity[] = activities.map((a) => {
      const id = a.id;
      const cal = calendarOf(a, configs);
      const d = isSummary(a)
        ? programmeCalendarService.countWorkingDays(ES[id], EF[id], cal)
        : dur(a);
      const ct = (a as any).constraintType;
      const cd = (a as any).constraintDate;
      let start: Date;
      let finish: Date;
      if (ct === "ALAP") {
        start = new Date(LS[id].getTime());
        finish = d === 0 ? new Date(LS[id].getTime()) : programmeCalendarService.addWorkingDays(LS[id], d - 1, cal);
      } else if (ct === "MSO") {
        const anchor = cd ? new Date(cd.getTime()) : ES[id];
        start = new Date(anchor.getTime());
        finish = d === 0 ? new Date(anchor.getTime()) : programmeCalendarService.addWorkingDays(anchor, d - 1, cal);
      } else if (ct === "MFO") {
        finish = cd ? new Date(cd.getTime()) : EF[id];
        start = d === 0 ? new Date(finish.getTime()) : new Date(LS[id].getTime());
      } else {
        start = new Date(ES[id].getTime());
        finish = new Date(EF[id].getTime());
      }
      return {
        id,
        parentId: (a as any).parentId ?? null,
        es: ES[id],
        ef: EF[id],
        ls: LS[id],
        lf: LF[id],
        durationDays: d,
        totalFloat: totalFloat[id],
        freeFloat: freeFloat[id],
        isMilestone: a.isMilestone,
        isSummary: isSummary(a),
        isCritical: totalFloat[id] <= 0,
        constraintType: ct ?? null,
        constraintDate: cd ? new Date(cd.getTime()) : null,
        constraintViolation: constraintViolation[id],
        start,
        finish,
        progressPercent: (a as any).progressPercent ?? null,
        summaryProgress: summaryProgress[id],
      };
    });
    return result;
  },
};
