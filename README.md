<h1 align="center">Alicerce</h1>

<p align="center">
  <b>Draw a floor plan in your browser, see it in 3D, and get a construction budget as you go.</b><br>
  Draw the walls; Alicerce finds the rooms, measures them and prices floors, walls, paint, ceilings and roof.
</p>

<p align="center">
  <sub>PT-BR: editor de plantas baixas open source, com vista 3D e orçamento de obra. A interface está em português e inglês.</sub>
</p>

<p align="center">
  <img alt="React 18" src="https://img.shields.io/badge/React-18-1f2328?logo=react&logoColor=61DAFB">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-1f2328?logo=typescript&logoColor=3178C6">
  <img alt="Three.js with React Three Fiber" src="https://img.shields.io/badge/Three.js-R3F-1f2328?logo=threedotjs&logoColor=white">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-5-1f2328?logo=vite&logoColor=FFC517">
  <img alt="Runs in the browser, no server" src="https://img.shields.io/badge/server-none-C79A6B">
  <img alt="License MIT" src="https://img.shields.io/badge/License-MIT-C79A6B">
</p>

<p align="center">
  <a href="https://alicerce-sigma.vercel.app/"><b>Open Alicerce →</b></a><br>
  <sub>alicerce-sigma.vercel.app · free, nothing to install</sub>
</p>

<p align="center">
  <img width="900" alt="Alicerce in split view: a two-story house with a curved balcony in the 2D editor on the left, the same house in 3D in the middle, and the list of rooms with their areas on the right" src="media/split-view.png"><br>
  <sub>Split view: the 2D plan and the 3D model are two views of the same plan, and both update as you draw</sub>
</p>

- **No account, no server.** Everything runs in the browser and your projects are saved there automatically.
- **Rooms come from the walls.** Close a loop of walls and you get a room with its usable area, perimeter and costs.
- **A budget you can follow.** Every line says what was measured and how it was priced, e.g. `22.86 m² × R$90.00 · +8% waste`.

---

## What it looks like

<table>
  <tr>
    <td width="50%"><img alt="A two-bedroom house drawn in the 2D editor, with room names, areas and dimension lines" src="media/house-plan-2d.png"></td>
    <td width="50%"><img alt="The same house in the 3D view" src="media/house-3d.png"></td>
  </tr>
  <tr>
    <td align="center"><sub>A house in the 2D editor</sub></td>
    <td align="center"><sub>The same house in 3D</sub></td>
  </tr>
</table>

<p align="center">
  <img width="900" alt="The compact house example with the laundry room selected: the panel shows its usable area, perimeter, floor and ceiling costs, and the wall finish, ceramic wall tile up to the ceiling" src="media/wall-finishes.png"><br>
  <sub>Select a room to see its areas and costs, and choose its floor, ceiling and wall finishes</sub>
</p>

<p align="center">
  <img width="900" alt="The Budget tab: estimated total, built, floor, wall and roof areas, the currency switch, and a line per material with quantity, unit price and waste" src="media/budget.png"><br>
  <sub>The budget, by material and by room, in reais or dollars</sub>
</p>

<p align="center">
  <img width="900" alt="The three-bedroom example in the 3D view, seen from above with the roof off" src="media/house-3d-family.png"><br>
  <sub>The 3D view: orbit, pan and zoom around the house</sub>
</p>

<p align="center">
  <img width="900" alt="The Examples dialog with four houses: two-story house with balcony, compact house, studio and three-bedroom house, each with a thumbnail, description, area, rooms and cost" src="media/examples.png"><br>
  <sub>"Load example" opens four ready-made houses to start from</sub>
</p>

<table>
  <tr>
    <td width="50%" align="center"><img width="300" alt="The studio example on a phone: the plan fills the screen, with the tool bar and the total at the bottom" src="media/phone-plan.png"></td>
    <td width="50%" align="center"><img width="300" alt="The same studio on a phone with the bottom sheet pulled up, showing the rooms and their areas" src="media/phone-panel.png"></td>
  </tr>
  <tr>
    <td align="center"><sub>On a phone: the plan, tools and total</sub></td>
    <td align="center"><sub>Pull the sheet up for the panels</sub></td>
  </tr>
</table>

---

## Features

**Drawing**

- Walls with snapping to the grid, corners, 45° angles and other walls (T-junctions). Type a number while drawing for an exact length.
- Curved walls.
- Doors and windows cut into the walls. Doors can be hinged, double or sliding, made of wood or glass, and flipped to either side or hinge.
- On short walls a new door or window narrows itself to fit, so a 0.70 m bathroom window goes on a 1.00 m wall.
- Dimension lines, drawn outside the house where possible. Hide them for the whole plan or for single walls.
- Text notes anywhere on the plan, and room names you can drag inside their room.
- Several floors, each with show/hide, and the floor below shown as a guide.
- Multi-selection (Shift/Ctrl+click and box select), bulk editing and a right-click menu.
- Merge two rooms next to each other (removes the walls between them).

**Rooms and finishes**

- Rooms are detected from closed walls; you can also draw a room by hand.
- Usable area (inside the wall faces) and built area, per room and per floor.
- Floor, ceiling and wall finishes per room. Tile the walls up to the ceiling or up to a height and paint the rest.
- Any single wall side can differ from its room, e.g. one untiled laundry wall.
- Rooms open to the sky (balconies, yards) get no ceiling or roof, and their walls get exterior paint.

**Budget**

- Cost by material and by room, with waste %, editable prices and rules for how much of each opening to deduct.
- Interior and exterior paint, ceilings and a roof estimate (covered area plus eaves, corrected for the slope).
- Brazilian reais (R$) or US dollars (US$). When you switch, convert the prices at the rate you type, or only change the symbol.

**Projects**

- **My projects**: every plan is saved in the browser as you work, with a list to open, rename, duplicate and delete them.
- Export and import `.alicerce.json` files to back up a plan or move it to another computer.
- Four example houses: two-story with balcony, compact, studio and three-bedroom.
- Undo and redo.
- Works on phones and tablets: a bottom sheet for the panels, pinch to zoom, two-finger pan, long-press menu, and "drag to aim, lift to place" drawing.
- Portuguese (Brazil) and English (US).

---

## Getting started

To just use it, open **[alicerce-sigma.vercel.app](https://alicerce-sigma.vercel.app/)**. To run it locally or work on the code, you need **[Node.js](https://nodejs.org) 18 or newer**.

```bash
git clone https://github.com/GuiGarciaDev/Alicerce.git
cd Alicerce
npm install
npm run dev
```

Then open **http://localhost:5173**. To try it right away, click **Load example** and pick a house.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the dev server with hot reload |
| `npm test` | Runs the tests (geometry, room detection, openings, costs, currency, examples) |
| `npm run typecheck` | Checks the types |
| `npm run build` | Builds a static site into `dist/` |
| `npm run preview` | Serves the built site locally |

The build is a plain static site. The live version is deployed on [Vercel](https://vercel.com) from `main`, but `dist/` can be hosted anywhere (GitHub Pages, Netlify, any web server).

---

## Usage

1. Pick the **Wall** tool (`W`) and click to place corners. Close the loop and a room appears.
2. Add doors (`D`) and windows (`J`) by clicking on a wall.
3. Click a room to name it and choose its floor, ceiling and wall finishes.
4. Open the **Budget** tab to see the total, or **Materials** to change prices.

### Keyboard

| Key | Does |
|---|---|
| `V` | Select / move |
| `W` | Wall (type a number + Enter for an exact length, Esc to stop) |
| `C` | Curved wall |
| `D` / `J` | Door / Window |
| `R` | Draw a room by hand |
| `T` | Text note (double-click a note to edit it) |
| `H` or `Space` + drag | Pan |
| Hold `Shift` | Turn snapping off |
| `Shift`/`Ctrl` + click | Add to / remove from the selection |
| Drag on empty space | Box select (left to right: fully inside; right to left: touching) |
| Right-click | Context menu |
| `Ctrl+A` | Select everything on the floor |
| `Ctrl+O` | My projects |
| `Del` | Delete the selection |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo |

---

## How the budget works

1. **Floors** are priced by usable area, the area inside the wall faces.
2. **Walls** are priced by the area of each wall side, minus doors and windows (by the deduction rule of each material). Each side gets its own finish: tile up to a height, paint above it, or exterior paint if it faces outside.
3. **Ceilings** use the same area as the floor; rooms open to the sky have none.
4. **The roof** covers the area that has no floor above it, plus the eaves, corrected for the slope.
5. Each line adds its material's **waste %**, and the total is the sum of all lines.

Prices are example values for planning, not quotes. Change them in the **Materials** tab.

---

## Project structure

| Folder | What's in it |
|---|---|
| `src/core/` | Pure TypeScript: data model, geometry, wall graph, room detection, finishes, roof, costs, currency and the example houses. Unit-tested. |
| `src/store/` | Zustand store with undo/redo and autosave, and the IndexedDB project list |
| `src/editor2d/` | The SVG plan editor, snapping and the context menu |
| `src/viewer3d/` | The React Three Fiber scene built from the plan |
| `src/ui/` | Panels, dialogs, controls and styles (`tokens.css` holds the design tokens) |
| `src/i18n/` | pt-BR and en-US messages |
| `media/` | Screenshots used in this README |

A plan is one JSON document (see `src/core/types.ts`). The 2D editor and the 3D viewer are two views of it. All lengths are in meters, and plan (x, y) maps to three.js (x, z).

### Where your projects are stored

Projects are kept in your browser's IndexedDB, on this computer only, and never sent to a server (the live site only serves the app's files). Clearing the site's data deletes them, so use **Export file** to back up a plan or move it to another browser.

---

## Known limitations

- Doors and windows only go on straight walls.
- Curved walls don't split other walls where they cross them. Draw them corner to corner.
- The roof is a budget estimate: there are no roof shapes or 3D roof yet, and it assumes each floor sits within the floor below.
- The exchange rate is not live. Type the day's rate when you convert.
- Prices are example values, not quotes.

---

## License

MIT. See [LICENSE](LICENSE).
