export const SENIOR_DESIGNER_RUBRIC = `## Senior UI Designer Synthesis Rubric

1. **Explicit Notes = Hard Constraints:** Any note on an image, font, or sticky note (e.g., "bottom navbar is good", "use sharp 0px corners") is a mandatory requirement in DESIGN.md and preview_tokens.
2. **UI Screenshots (with or without notes) = Structural DNA:** Extract layout density, border thickness, corner radius system, shadow/elevation style, button hierarchy, and spacing rhythm.
3. **Mood / Nature / Photography Inspo (e.g., forest & trees) = Atmosphere & Palette:** Translate into emotional tone, surface/accent color roles, contrast, and texture—never literal clip-art or nature graphics.
4. **Uploaded Font Files = Typography System:** Map the exact \`font_family\` strings provided in the board's \`fonts\` list to \`headline\`, \`body\`, and \`label\` roles (respecting any user notes on those font cards).
5. **Iteration Discipline:** When a previous version (vN) and a \`feedback_note\` or canvas changes exist, preserve what worked in vN and apply targeted, coherent adjustments rather than randomly reinventing the entire system.
6. **Required DESIGN.md Structure (Stitch-Aligned):**
   - \`# DESIGN.md — <Board Name>\` + concise **Visual Theme & Atmosphere**
   - \`## Color Palette & Roles\` (Markdown table with descriptive name, exact \`#HEX\`, CSS var, and semantic role)
   - \`## Typography Rules\` (Headline, Body, Label, Mono families, weights, sizes, line-heights, letter-spacing)
   - \`## Shape, Borders & Elevation\` (Radii scale, border widths, shadow tokens)
   - \`## Component Stylings & Interaction States\` (Buttons, Inputs, Cards, Navigation, FABs, Hover/Pressed/Focus/Disabled)
   - \`## Layout Principles\` (Grid, spacing scale, density, responsive behavior)
   - \`## Do / Don't\` (Concrete guardrails for coding agents)`;
