import { abCalcApp } from "../apps/ab-calc/src/index.js";
import { billSplitApp } from "../apps/bill-split/src/index.js";
import { budgetSplitterApp } from "../apps/budget-splitter/src/index.js";
import { contrastLabApp } from "../apps/contrast-lab/src/index.js";
import { copyDiffApp } from "../apps/copy-diff/src/index.js";
import { decisionScorecardApp } from "../apps/decision-scorecard/src/index.js";
import { loanPayoffApp } from "../apps/loan-payoff/src/index.js";
import { meetingTimeFinderApp } from "../apps/meeting-time-finder/src/index.js";
import { riceMatrixApp } from "../apps/rice-matrix/src/index.js";
import { runwaySandboxApp } from "../apps/runway-sandbox/src/index.js";
import { utmStudioApp } from "../apps/utm-studio/src/index.js";
import type { SeedMcpAppSpec } from "@onedock/kit";

export const HOSTED_APPS: readonly SeedMcpAppSpec[] = [
  abCalcApp,
  billSplitApp,
  budgetSplitterApp,
  contrastLabApp,
  copyDiffApp,
  decisionScorecardApp,
  loanPayoffApp,
  meetingTimeFinderApp,
  riceMatrixApp,
  runwaySandboxApp,
  utmStudioApp,
];
