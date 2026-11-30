const assert = require("node:assert/strict");
const test = require("node:test");

const { forbiddenReason, inspectStats } = require("./check-no-angular");

test("matches only forbidden module paths", () => {
  assert.equal(
    forbiddenReason({ identifier: "/repo/node_modules/@angular/core/fesm2022/core.mjs" }),
    undefined,
  );
  assert.equal(
    forbiddenReason({ identifier: "/repo/node_modules/@angular/common/fesm2022/common.mjs" }),
    "@angular",
  );
  assert.equal(
    forbiddenReason({ identifier: "/repo/libs/components/src/tooltip/tooltip.directive.ts" }),
    "Angular component/module",
  );
  assert.equal(
    forbiddenReason({ identifier: "/repo/apps/web/src/app/settings.component.ts?ngResource" }),
    "Angular component/module",
  );
  assert.equal(forbiddenReason({ identifier: "/repo/libs/react-core/src/module.ts" }), undefined);
  assert.equal(forbiddenReason({ identifier: "/repo/libs/example/src/component.tsx" }), undefined);
});

test("finds nested modules and reports an issuer chain", () => {
  const stats = {
    modules: [
      {
        identifier: "/repo/apps/web-react/src/main.tsx",
        name: "./apps/web-react/src/main.tsx",
        modules: [
          {
            identifier: "/repo/apps/web/src/app/app.module.ts",
            name: "./apps/web/src/app/app.module.ts",
            reasons: [
              {
                moduleIdentifier: "/repo/apps/web-react/src/main.tsx",
              },
            ],
          },
        ],
      },
    ],
  };

  assert.deepEqual(inspectStats(stats), [
    {
      module: "apps/web/src/app/app.module.ts",
      reason: "Angular component/module",
      chain: ["apps/web-react/src/main.tsx", "apps/web/src/app/app.module.ts"],
      occurrences: 1,
    },
  ]);
});

test("recognizes every forbidden dependency family", () => {
  const identifiers = [
    "/repo/node_modules/zone.js/fesm2015/zone.js",
    "/repo/node_modules/@ngtools/webpack/src/ivy/index.js",
    "/repo/apps/web/src/app/core/core.module.ts",
  ];
  const stats = { modules: identifiers.map((identifier) => ({ identifier })) };

  assert.deepEqual(
    inspectStats(stats).map(({ reason }) => reason),
    ["zone.js", "@ngtools", "Angular component/module"],
  );
});

test("reads modules from child compilations", () => {
  const stats = {
    children: [
      {
        modules: [{ identifier: "/repo/node_modules/@angular/router/fesm2022/router.mjs" }],
      },
    ],
  };

  assert.equal(inspectStats(stats).length, 1);
});

test("reports the ngtools loader once instead of once per compiled TypeScript module", () => {
  const loader = "/repo/node_modules/@ngtools/webpack/src/ivy/index.js";
  const stats = {
    modules: ["main.tsx", "start.tsx"].map((file) => ({
      identifier: `${loader}!/repo/apps/web-react/src/${file}`,
      nameForCondition: `/repo/apps/web-react/src/${file}`,
    })),
  };

  assert.deepEqual(inspectStats(stats), [
    {
      module: loader,
      reason: "@ngtools loader",
      chain: ["/repo/apps/web-react/src/main.tsx"],
      occurrences: 2,
    },
  ]);
});
