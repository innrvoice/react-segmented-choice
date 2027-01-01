# Changelog

Dates follow the original GitHub releases in UTC. Some npm versions, including `1.0.8`, have a tag without separate release notes.

<!--
Copy this template above the newest entry. Check the tag URL and UTC
publication date on GitHub. Start with the effect on the user. Use backticks
for API names. Omit optional bullets and sections that do not apply.

## [X.Y.Z](https://github.com/innrvoice/react-segmented-choice/releases/tag/vX.Y.Z) — YYYY-MM-DD

One sentence describing the most important change.

- Additional fixes, compatibility notes or maintenance details.

### Breaking changes

- Explain who needs to act and how to update their code.
-->

## [1.1.0](https://github.com/innrvoice/react-segmented-choice/releases/tag/v1.1.0) — 2027-01-01

The control follows the page’s text direction, respects reduced motion and lets people scroll across a draggable control without changing the selection.

- In right-to-left layouts, horizontal arrows follow the options on screen. `Home` and `End` keep array order. The control follows changes to an ancestor’s direction class or `dir`, including text changes under `dir="auto"`.
- Keep the selection and submitted value in sync even when a parent stops reset propagation. An uncontrolled choice accepts a new selection immediately after reset. Respect cancelled resets and disabled fieldsets.
- Prevent duplicate `onValueChange` calls on a single tap. Cancel a drag if a label or description moves or resizes options. Equivalent renders preserve the gesture.
- Select the tapped option in a scrolled list, including in vertical and right-to-left layouts. Drag from a wide option to a narrow one at the edge of the group.
- Keep the default background and both rounded ends in view when the list scrolls.
- Center single-line labels vertically and draw the focus outline around the full option when a neighboring option has a description.
- Keep a one-finger drag working in scrollable groups in iPhone Safari, even with slight movement across the control. Leave perpendicular scrolling and pinch zoom to the browser.
- Keep focus on the selected option after dragging. Show the keyboard outline at the edge of a non-looping group, after options move and when reset leaves focus on another radio.
- Keep the indicator visible and centered after reordering options or limiting the anchor or indicator size with CSS. Honor CSS minimum sizes even if the configured size is zero.
- Improve description contrast and selection visibility in forced colors. Honor `prefers-reduced-motion` and keep `instant` resizing immediate during drag.
- Suppress development warnings in production bundles, including browsers without a global `process`.

## [1.0.12](https://github.com/innrvoice/react-segmented-choice/releases/tag/v1.0.12) — 2026-06-18

Updated the README and npm description to explain how the control uses HTML radio inputs and CSS variables in React web apps.

## [1.0.11](https://github.com/innrvoice/react-segmented-choice/releases/tag/v1.0.11) — 2026-06-17

Updated development dependencies and package metadata.

## [1.0.10](https://github.com/innrvoice/react-segmented-choice/releases/tag/v1.0.10) — 2026-05-20

Added an animated preview and links to editable CodeSandbox examples in the README.

## [1.0.9](https://github.com/innrvoice/react-segmented-choice/releases/tag/v1.0.9) — 2026-05-17

Pressing and holding the selected option in overlay mode no longer makes it look like a drag has started.

- Capturing the pointer alone no longer activates `data-dragging`, `data-previewed`, `dragScale` or release feedback.
- Moving the pointer still starts a drag.

## [1.0.7](https://github.com/innrvoice/react-segmented-choice/releases/tag/v1.0.7) — 2026-05-17

Fixed a visible jump when overlay and ring indicators first appeared.

## [1.0.6](https://github.com/innrvoice/react-segmented-choice/releases/tag/v1.0.6) — 2026-05-17

Fixed the default indicator position and size. An explicit `geometry.indicator.inset` still takes effect.

- Equal-width options now resize correctly when the control size changes.
- Improved text contrast when hovering over an unselected option.
- Fixed a click transition in Storybook and updated the API guide.

## [1.0.5](https://github.com/innrvoice/react-segmented-choice/releases/tag/v1.0.5) — 2026-05-16

Improved initial indicator placement for both `value` and `defaultValue` when using custom CSS, cloned content or fixed sizes.

## [1.0.4](https://github.com/innrvoice/react-segmented-choice/releases/tag/v1.0.4) — 2026-05-16

When a later option is selected on load, the indicator no longer slides in from the first option.

- Selecting another option still animates the indicator.
- Expanded unit test coverage.

## [1.0.3](https://github.com/innrvoice/react-segmented-choice/releases/tag/v1.0.3) — 2026-05-16

Updated the documentation and Storybook examples. The API and runtime behavior are unchanged.

## [1.0.2](https://github.com/innrvoice/react-segmented-choice/releases/tag/v1.0.2) — 2026-05-15

On touchscreens, you can now tap or start a drag on the rail between labels. This makes wide controls easier to use.

- Improved how taps and drags skip disabled options.
- Turned off the default mobile tap highlight. Set `--rsc-tap-highlight-color` to bring it back.

## [1.0.1](https://github.com/innrvoice/react-segmented-choice/releases/tag/v1.0.1) — 2026-05-15

Minor project cleanup.

## [1.0.0](https://github.com/innrvoice/react-segmented-choice/releases/tag/v1.0.0) — 2026-05-15

The first stable release of `SegmentedChoice` lets users choose one option with a click, a drag or the keyboard.

- Use native radio inputs in a labelled group with controlled or uncontrolled values.
- Navigate with the arrow keys, Home and End.
- Import `react-segmented-choice/styles.css` and customize the control with CSS variables, classes and data attributes.
- Use `geometry` to position the indicator above or below the options, size the options and adjust the track.
