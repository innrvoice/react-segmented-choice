# Dependency compatibility patches

These patches support the security dependency updates without changing the library API or version.

- `@storybook__react@10.6.9.patch` moves two misplaced inline `@ts-expect-error` directives onto the declaration lines they are meant to cover. It changes no runtime code and keeps library checking enabled. Remove it when the selected upstream release ships valid declarations.
- `@codecov__bundler-plugin-core@1.9.1.patch` adapts runtime validation messages to the scoped Zod 4 override. In particular, missing or invalid `bundleName` must keep its named error because Codecov uses that message to choose a fatal error. The declaration files use Zod's v3 type interface to retain the existing inferred option DTOs; runtime imports still use Zod 4. Invalid enum diagnostics can differ, while rejection is preserved. Remove this patch and the override together when Codecov supports a patched Zod version directly.

The scoped glob 14 override keeps the docgen plugin's existing `globSync` API and options. Validate static Storybook generation and interaction/visual coverage when changing it.
