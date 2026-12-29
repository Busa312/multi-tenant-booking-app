/**
 * Unit tests for the CMS's own logic: plain functions, and the hooks and forms
 * whose behaviour is the point, in jsdom. No API: specs mock `lib/cache.ts`
 * (or whatever reaches the network), which also keeps Vite's `import.meta.env`
 * out of these CommonJS builds. `.cjs` because the package is an ES module.
 */

/** @type {import("jest").Config} */
module.exports = {
  rootDir: ".",
  roots: ["<rootDir>/src"],
  testEnvironment: "jsdom",
  testRegex: "\\.spec\\.tsx?$",
  moduleFileExtensions: ["ts", "tsx", "js", "json"],
  transform: {
    "^.+\\.tsx?$": ["ts-jest", { tsconfig: "<rootDir>/tsconfig.spec.json" }],
  },
  // src/ uses `./foo.js` specifiers for `./foo.ts(x)`
  moduleNameMapper: {
    "^(\\.{1,2}/.*)\\.js$": "$1",
  },
  clearMocks: true,
};
