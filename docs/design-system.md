# Design System Baseline

This project uses global design tokens from `/src/app/globals.css` as the single source of truth for UI styling.

## Tokens

- Typography: `--ds-font-size-2xs`, `--ds-font-size-xs`, `--ds-font-size-sm`, `--ds-font-size-md`, `--ds-font-size-lg`, `--ds-font-size-xl`
- Font families: `--ds-font-family-base`, `--ds-font-family-display`, `--ds-font-family-mono`
- Spacing: `--ds-space-1` to `--ds-space-6`
- Radius: `--ds-radius-sm`, `--ds-radius-md`, `--ds-radius-lg`, `--ds-radius-xl`, `--ds-radius-pill`
- Colors:
  - Text: `--ds-color-text-primary`, `--ds-color-text-secondary`, `--ds-color-text-muted`
  - Surfaces: `--ds-color-surface`, `--ds-color-surface-soft`, `--ds-color-surface-alt`
  - Borders: `--ds-color-border`, `--ds-color-border-strong`
  - Brand: `--ds-color-brand`, `--ds-color-brand-strong`
- Icons: `--ds-icon-sm`, `--ds-icon-md`, `--ds-icon-lg`, `--ds-icon-xl`
- Shadows: `--ds-shadow-sm`, `--ds-shadow-md`

## Rules

- Do not hardcode colors or font sizes in new components.
- Prefer tokens in CSS modules.
- Keep inline styles only for dynamic values that come from runtime data (for example, chart point size or mouse position).
- Reuse existing component patterns (card, chip, tab, list row) before creating new variants.

## Example

```css
.card {
  background: var(--ds-color-surface);
  border: 1px solid var(--ds-color-border-strong);
  border-radius: var(--ds-radius-lg);
  padding: var(--ds-space-4);
}

.title {
  color: var(--ds-color-text-primary);
  font-size: var(--ds-font-size-sm);
}
```
