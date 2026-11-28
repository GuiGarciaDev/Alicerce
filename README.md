# Alicerce

Open-source floor plan editor with a live 3D view and a construction budget.
Draw walls (straight or curved), add doors and windows, and Alicerce detects the rooms,
measures them (e.g. "Bedroom — 16 m²") and estimates the cost (e.g. floor 89 m² × R$ 56,00/m²).

> PT-BR: Editor de plantas baixas open source com vista 3D e orçamento de obra.
> Desenhe paredes (retas ou curvas), coloque portas e janelas, e o Alicerce detecta os cômodos,
> calcula as áreas e estima o custo.

## Features

- 2D editor: walls with snapping (grid, corners, 45° angles, T-junctions), typed exact lengths, curved walls
- Automatic room detection from closed walls, plus hand-drawn rooms
- Usable area (inside the wall faces) and built area per room / floor
- Doors and windows cut into walls (2D symbols + 3D openings). Doors can be hinged, double hinged or
  sliding, flipped to either side and hinge; glass doors show see-through in 3D. On short walls a new
  window or door narrows itself to fit (e.g. a 0.70 m bathroom window on a 1.00 m wall)
- Multiple floors with show/hide, and the floor below shown as a guide
- Live 3D view (React Three Fiber), view-only
- Budget by material and by room, with waste %, editable prices and opening-deduction rules
- Multi-selection (Shift/Ctrl+click, AutoCAD-style box select), bulk editing and a right-click menu
- Merge adjacent rooms (removes the walls between them)
- Drag a room's name label anywhere inside the room; text notes anywhere on the plan
- **Wall finishes**: tile a room's walls (up to the ceiling or up to a height) and paint the rest;
  any single wall side can differ from its room — e.g. one untiled laundry wall — or get a finish
  of its own outside. Shown as a lining in 2D, a colored band in 3D, and priced in the budget
- Each wall side shows exactly what it gets: the finish, full height or a custom height, and the
  tiled and painted areas
- Interior and exterior paint as separate materials (outside faces and open rooms get exterior paint)
- Ceilings per room (painted slab, plaster, PVC…) and rooms open to the sky (balconies, yards)
- Roof estimate: covered area not under another floor, plus eaves, corrected for the slope
- Dimension lines on walls (outside the house where possible): show or hide them for the whole plan,
  or hide them for selected walls (wall panel or right-click menu)
- Works on phones and tablets: bottom sheet panel you can drag open, taller or closed, pinch to zoom, two-finger pan, long-press menu,
  and "drag to aim, lift to place" drawing with a finger
- **My projects**: every plan is saved automatically in the browser (IndexedDB) with a list to
  open, rename, duplicate and delete projects
- Undo/redo, export/import `.alicerce.json` files
- Portuguese (BR) and English (US)

## Getting started

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # geometry, room detection and cost tests
npm run build
```

## Shortcuts

| Key | Tool |
|---|---|
| V | Select / move |
| W | Wall (type a number + Enter for an exact length, Esc to stop) |
| C | Curved wall |
| D / J | Door / Window |
| R | Manual room |
| T | Text note (double-click a note to edit it) |
| H or Space + drag | Pan |
| Shift | Hold to turn snapping off |
| Shift/Ctrl + click | Add to / remove from selection |
| Drag on empty space | Box select (left→right: fully inside; right→left: touching) |
| Right-click | Context menu |
| Ctrl+A | Select everything on the floor |
| Ctrl+O | My projects |
| Del | Delete selection |
| Ctrl+Z / Ctrl+Y | Undo / Redo |

## Project structure

```
src/
  core/        pure TypeScript: data model, geometry, wall graph, room detection, costs (unit-tested)
  store/       Zustand store with undo/redo, autosave and the IndexedDB project list
  editor2d/    SVG editor and snapping
  viewer3d/    React Three Fiber scene built from the plan
  ui/          panels, controls, styles (tokens.css holds the design tokens)
  i18n/        pt-BR and en-US messages
```

The plan is one JSON document (`src/core/types.ts`); the 2D editor and 3D viewer are just two
views of it. All lengths are in meters. Plan (x, y) maps to three.js (x, z).

## Known limitations

- Doors and windows only go on straight walls.
- Curved walls don't split other walls where they cross them (draw them corner-to-corner).
- Prices are example values for planning, not quotes.
- The roof is a budget estimate (no roof shapes or 3D roof yet), and it assumes each floor sits within the floor below.
- Projects live in one browser on one computer; clearing site data deletes them. Export a file to back up or move a plan.

## License

MIT
