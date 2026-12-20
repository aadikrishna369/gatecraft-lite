# Gatecraft (Lite) — Digital Logic Simulator

A browser-based digital logic workbench built with **pure Vanilla HTML, CSS and JavaScript** — no Fabric.js, Konva, React Flow or graph libraries. Rendering is done with an inline `<svg>` plus a `<canvas>` for the timing diagram.

**Live site:** _add your deployed link here_

## Screenshots / recording

Add your captures to the `screenshots/` folder and keep these links:

![Half Adder running](screenshots/half-adder.png)
![SR-Latch with timing diagram](screenshots/sr-latch.png)

_Screen recording:_ add your link or `screenshots/demo.mp4` here.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page structure: toolbar, SVG workspace, timing panel, sidebar |
| `style.css` | Dark theme, layout, all animations (current flow, ripples, pop-ins) |
| `script.js` | Graph model, rendering, tick engine, persistence, inspector, timing diagram |

Open `index.html` directly in a browser, or deploy the folder as a static site (e.g. `vercel --prod`).

## Features by checkpoint

**Checkpoint 1 — Workspace & wiring**
- Fixed-grid (20px snap) SVG workspace. Add **Input (toggle), AND, OR, NOT, XOR, LED** (plus an optional **Clock**).
- Drag gates, select them, delete with `Delete`/`Backspace` or the *Delete selected* button.
- Wire by clicking an **output pin**, then an **input pin**. Click a wire to delete it. `Esc` cancels a pending wire.
- HIGH (1) is amber with glowing, flowing current dots; LOW (0) is dim blue — on wires, pins, inputs and LEDs.

**Checkpoint 2 — Feedback-safe tick engine**
- Double-buffered discrete simulation with **Play / Pause / Step** and a 1–30 ticks-per-second slider.
- SR-Latch, Oscillator and any feedback loop run with zero recursion, so no "Maximum call stack size exceeded".

**Checkpoint 3 — Save, load & presets**
- Auto-saves to `localStorage` on every change and restores on reload.
- **Export / Import JSON** (validated; bad files show a message, never throw).
- One-click presets: **Half Adder**, **SR-Latch**, **Oscillator**.

**Extras:** Clock component, live **timing diagram** (last 64 ticks of Inputs/Clocks/LEDs), circuit stats, per-gate **inspector** with live truth table, renamable gates, keyboard shortcuts (`Space` = play/pause).

## How the simulation works

Every gate stores its output in `gate.out`. A tick is two phases: **read** (compute every gate's next value from the *previous* tick's outputs into a `next` Map) and **commit** (copy `next` back into `gate.out`).

```js
function stepSimulation(){
  const wm=wireMap(), next=new Map(), prevOut=new Map([...gates].map(([i,g])=>[i,g.out]));
  for(const g of gates.values()) next.set(g.id,evaluateGate(g,inputsOf(g,wm),tick)); // read previous tick only
  for(const [id,v] of next) gates.get(id).out=v;                                      // then commit
  activity=0;
  for(const g of gates.values()){
    g.changed=prevOut.get(g.id)!==g.out; if(g.changed) activity++;
    if(HK.includes(g.type)){const a=hist.get(g.id)||[];a.push(g.out);if(a.length>HN)a.shift();hist.set(g.id,a);}
  }
  tick++;
}
```

## JSON format

```json
{
  "version": 1,
  "nextId": 12,
  "gates": [{ "id": "g1", "type": "IN", "name": "A", "x": 100, "y": 100, "val": 0 }],
  "wires": [{ "id": "w9", "from": "g1", "to": "g3", "pin": 0 }]
}
```
`from` is the source gate (its single output); `to` + `pin` identify the destination input pin. Only one wire can drive an input pin.

---

## README Questions

### Question 01
> Walk me through two ticks of an SR-Latch using your actual variables. What would break if you updated the wire values directly instead of using a second buffer?

The SR-Latch preset is built from OR and NOT gates (`Q = NOT(OR(R, Qbar))`, `Qbar = NOT(OR(S, Q))`). Call the gates `O1=OR(R, N2)`, `N1=NOT(O1)` (this is Q), `O2=OR(S, N1)`, `N2=NOT(O2)` (this is Qbar). `S.out=0`, `R.out=1` (reset), all other `out` start at 0.

**Tick 0** — `stepSimulation` first snapshots `prevOut` and builds `next` using only the *current* `gate.out` values (inside `inputsOf`, which reads `gates.get(sourceId).out`):

| gate | inputs read (old `out`) | `next` |
|---|---|---|
| O1 | R=1, N2=0 | 1 |
| N1 | O1=0 | 1 |
| O2 | S=0, N1=0 | 0 |
| N2 | O2=0 | 1 |

Only after the loop finishes does `for (const [id,v] of next) gates.get(id).out = v` commit them all together.

**Tick 1** — now the old values are O1=1, N1=1, O2=0, N2=1:

| gate | inputs read | `next` |
|---|---|---|
| O1 | R=1, N2=1 | 1 |
| N1 | O1=1 | 0 |
| O2 | S=0, N1=1 | 1 |
| N2 | O2=0 | 1 |

A tick later the latch settles with Q=0, Qbar=1 (and holds that after R goes LOW).

**What breaks without the second buffer:** if each gate wrote straight into `gate.out` (or the wire value) while the loop was still running, gates later in the loop would read values that were *already updated this same tick*. The result would depend on the order gates were added (Map insertion order), not on the circuit. A signal could race through several gates in a single tick, so delays disappear. Symmetric feedback like the S=R=0 latch could not be reproduced consistently, and the oscillator/timing diagram would depend on evaluation order. The `next` Map guarantees every gate sees one consistent snapshot of the previous tick.

### Question 02
> When I delete a gate that has 3 wires attached, show me everything you clean up in your state and on the screen. Also, after I import a saved JSON file and place a new gate, how do you stop its ID from clashing with the imported ones?

**Deleting a gate** runs this function:

```js
function deleteGate(id){
  gates.delete(id);hist.delete(id);
  wires=wires.filter(w=>w.from!==id&&w.to!==id);          // no dangling wires
  if(selected===id) selected=null;
  if(pending&&pending.from===id) pending=null;
}
```

- `gates.delete(id)` removes the gate from the graph, and `hist.delete(id)` removes its timing-diagram history.
- `wires.filter(...)` drops **every** wire where the gate is the `from` *or* the `to`, so all 3 wires vanish and no dangling references remain for `stepSimulation`.
- If it was selected, `selected` is cleared (the inspector closes). If a half-drawn wire started on it, `pending` is cleared.
- Then `changed()` runs: it saves to `localStorage` and re-renders, so the gate, its pins, its 3 wires, its flow animation and its timing row disappear from the screen and the stats (gates/wires/HIGH) update.

**ID clashes after import:** IDs are generated as `"g" + nextId++` / `"w" + nextId++` from one shared counter. `load()` rebuilds the graph, then computes the highest numeric suffix of every imported gate and wire ID and sets `nextId = Math.max(file.nextId, maxId + 1)`. Any gate placed afterwards gets an ID higher than everything imported, so it can't collide. Imports are also validated: wires pointing to missing gates or invalid pins are dropped, and names are regenerated if missing.

## Tech stack
- **HTML5:** SVG workspace, DOM toolbar/sidebar, `<canvas>` timing diagram.
- **CSS3:** dark IDE-style layout, CSS variables, keyframe animations (respects `prefers-reduced-motion`).
- **JavaScript (ES6+):** Pointer Events, Map-based graph state, double-buffered tick loop, JSON + `localStorage`.
