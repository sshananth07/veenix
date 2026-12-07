import type { ProjectStage } from "@veenix/shared";
import { audit } from "../audit/audit";
import type { ProjectDoc } from "./project.model";

// The stages each automatic move may start from: forward only, never back (stage-rules.md).
const AUTO_FROM: Partial<Record<ProjectStage, ProjectStage[]>> = {
  QUOTING: ["SITE_VISIT"],
  WORK_IN_PROGRESS: ["SITE_VISIT", "QUOTING"],
};

/**
 * Moves the job forward when an event calls for it, noting why so the project can say so and offer Undo.
 * The caller saves the project. Does nothing when the job is already at or past that stage.
 */
export async function autoAdvance(project: ProjectDoc, to: ProjectStage, cause: string) {
  const from = project.stage as ProjectStage;
  if (!AUTO_FROM[to]?.includes(from)) return;
  const enteredAt = project.stageEnteredAt;
  project.set({ stage: to, stageEnteredAt: new Date(), stageAuto: { from, to, cause, at: new Date(), enteredAt } });
  await audit("project.stage", "project", project._id, { from, to, cause, auto: true }, project._id);
}
