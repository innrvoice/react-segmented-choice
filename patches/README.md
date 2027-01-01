# Dependency compatibility patches

This patch supports the security dependency updates without changing the library API or version.

- `@codecov__bundler-plugin-core@1.9.1.patch` adapts runtime validation messages to the scoped Zod 4 override. In particular, missing or invalid `bundleName` must keep its named error because Codecov uses that message to choose a fatal error. The declaration files use Zod's v3 type interface to retain the existing inferred option DTOs; runtime imports still use Zod 4. Invalid enum diagnostics can differ, while rejection is preserved. Remove this patch and the override together when Codecov supports a patched Zod version directly.

The scoped glob 15 override keeps the docgen plugin's existing `globSync` API and options. Validate static Storybook generation and interaction/visual coverage when changing it.
