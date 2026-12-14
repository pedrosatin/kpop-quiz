import { defineConfig } from "vitest/config";
import baseConfig from "./vitest.config";

// Tests that import files outside web/ (e.g. ../data/map-pilot or .github/workflows)
// cannot resolve inside Stryker's web/.stryker-tmp sandbox.
const outsideWebTests = [
  "**/MapPilot/**",
  "**/map-pilot*",
  "**/loading-reserve.test.tsx",
  "**/ga4-consent.test.ts",
  "**/analytics-beacon.test.ts",
];

export default defineConfig(async (env) => {
  const resolved = await (typeof baseConfig === "function" ? baseConfig(env) : baseConfig);
  return {
    ...resolved,
    test: {
      ...resolved.test,
      projects: (resolved.test?.projects ?? []).map((project) =>
        typeof project === "object" && project !== null && "test" in project
          ? {
              ...project,
              test: {
                ...project.test,
                exclude: [...(project.test?.exclude ?? []), ...outsideWebTests],
              },
            }
          : project,
      ),
    },
  };
});
