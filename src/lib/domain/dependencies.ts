import type { GenerateTaskItem } from "@prisma/client";

export function parseDependencies(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is number => typeof item === "number");
}

export function areDependenciesSatisfied(
  task: Pick<GenerateTaskItem, "dependencyJson">,
  siblings: Pick<GenerateTaskItem, "imageNo" | "status">[]
) {
  const dependencies = parseDependencies(task.dependencyJson);
  if (dependencies.length === 0) return true;
  return dependencies.every((imageNo) => siblings.some((sibling) => sibling.imageNo === imageNo && sibling.status === "success"));
}

export function getBlockingDependencies(
  task: Pick<GenerateTaskItem, "dependencyJson">,
  siblings: Pick<GenerateTaskItem, "imageNo" | "status">[]
) {
  return parseDependencies(task.dependencyJson).filter(
    (imageNo) => !siblings.some((sibling) => sibling.imageNo === imageNo && sibling.status === "success")
  );
}
