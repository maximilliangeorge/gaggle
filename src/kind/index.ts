import { GitKind } from "./git";
import type { ProjectKind } from "./types";

export type { ProjectKind } from "./types";

// Finds the kind of project around cwd. Only git projects are supported for
// now; a plain-folder kind will slot in here and pass the same contract tests.
export function detectKind(cwd: string): ProjectKind | null {
  return GitKind.detect(cwd);
}
