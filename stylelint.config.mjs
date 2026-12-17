// eslint-disable-next-line import-x/no-anonymous-default-export -- stylelint recommended export
export default {
  extends: [
    "stylelint-config-standard",
    "stylelint-config-html",
    "stylelint-config-clean-order",
    "stylelint-config-modern",
  ],
  rules: {
    // CSS Modules class names don't need to follow a global naming convention
    "selector-class-pattern": null,
    "custom-property-pattern": null,
    // CSS Anchor Positioning API properties/functions not yet in stylelint-config-standard
    "property-no-unknown": [
      true,
      {ignoreProperties: ["position-try-fallbacks", "composes"]},
    ],
    "function-no-unknown": [true, {ignoreFunctions: ["anchor"]}],
    // `@util` is provided by postcss-utilities
    "at-rule-no-unknown": [
      true,
      {ignoreAtRules: ["util", "define-mixin", "mixin"]},
    ],
    // CSS Modules `composes` values reference class names that may be camelCase
    "value-keyword-case": ["lower", {ignoreProperties: ["composes"]}],
    "at-rule-prelude-no-invalid": [
      true,
      {ignoreAtRules: ["custom-selector", "mixin"]},
    ],
    "selector-pseudo-class-no-unknown": [
      true,
      {ignorePseudoClasses: ["global", "local"]},
    ],
  },
  overrides: [
    {
      files: ["src/emails/**/*.astro", "src/pages/emails/**/*.astro"],
      rules: {
        "media-feature-range-notation": "prefix",
        "display-notation": "short",
        "property-layout-mappings": "physical",
        "unit-layout-mappings": "physical",
        "value-keyword-layout-mappings": "physical",
        "color-no-hex": null,
        "function-disallowed-list": null,
      },
    },
  ],
};
