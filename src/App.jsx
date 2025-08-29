import React, { useEffect, useMemo, useRef, useState } from "react";

const STORAGE_KEY = "cctrainer:v1";


export default function App() {
  // --- Core state ---
  const [totalDecks, setTotalDecks] = useState(8);
  const [decksRemaining, setDecksRemaining] = useState(8);
  const [rc, setRC] = useState(0);       // Running Count
  const [seen, setSeen] = useState(0);   // number of revealed cards logged

  // history stacks for undo/redo (store increments −1/0/+1)
  const [history, setHistory] = useState([]);
  const [redoStack, setRedoStack] = useState([]);

  // Confidence Gate settings (user-tunable)
  const [minSeen, setMinSeen] = useState(15);
  const [mode, setMode] = useState("TC"); // "TC" | "RC"
  const [tcTrigger, setTcTrigger] = useState(1.5);

  // Display & UX
  const [dark, setDark] = useState(true);
  const [showShortcuts, setShowShortcuts] = useState(true);
  const [autoReset, setAutoReset] = useState(true);
const [cutStop, setCutStop] = useState(1.5); // وقتی DecksRemaining ≤ cutStop → ریست
const prevGate = useRef(false);

// Load settings on first mount
useEffect(() => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const s = JSON.parse(raw);
    if (typeof s.totalDecks === "number") setTotalDecks(s.totalDecks);
    if (typeof s.decksRemaining === "number") setDecksRemaining(s.decksRemaining);
    if (typeof s.minSeen === "number") setMinSeen(s.minSeen);
    if (typeof s.tcTrigger === "number") setTcTrigger(s.tcTrigger);
    if (s.mode === "TC" || s.mode === "RC") setMode(s.mode);
    if (typeof s.dark === "boolean") setDark(s.dark);
    if (typeof s.showShortcuts === "boolean") setShowShortcuts(s.showShortcuts);
    if (typeof s.autoReset === "boolean") setAutoReset(s.autoReset);
    if (typeof s.cutStop === "number") setCutStop(s.cutStop);
  } catch (e) {
    console.warn("Settings load failed", e);
  }
}, []);

// Save whenever settings change
useEffect(() => {
  const s = {
    totalDecks, decksRemaining, minSeen, tcTrigger, mode, dark, showShortcuts,
    autoReset, cutStop
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch (e) {
    console.warn("Settings save failed", e);
  }
}, [totalDecks, decksRemaining, minSeen, tcTrigger, mode, dark, showShortcuts, autoReset, cutStop]);
useEffect(() => {
  document.documentElement.classList.toggle('dark', dark);
}, [dark]);

useEffect(() => {
  if (autoReset && decksRemaining <= cutStop) {
    resetShoe();
  }
}, [decksRemaining, autoReset, cutStop]);


  // --- Derived values ---
  const tcRaw = rc === 0 || decksRemaining <= 0 ? 0 : rc / decksRemaining;
  const tc = useMemo(() => roundToHalf(tcRaw), [tcRaw]);

  const gateActive = useMemo(() => {
    if (seen < minSeen) return false;
    if (mode === "TC") return Math.abs(tc) >= tcTrigger;
    const T = Math.ceil(0.5 * Math.sqrt(seen)); // RC-mode threshold
    return Math.abs(rc) >= T;
  }, [seen, minSeen, mode, tc, tcTrigger, rc]);
// --- Pie data (from history) ---
const counts = useMemo(() => {
  let low = 0, mid = 0, high = 0;
  for (const inc of history) {
    if (inc === 1) low++;       // 2–6
    else if (inc === 0) mid++;  // 7–9
    else if (inc === -1) high++; // 10–A
  }
  return { low, mid, high };
}, [history]);

const totalCards = counts.low + counts.mid + counts.high;
const pLow  = totalCards ? Math.round((counts.low  / totalCards) * 100) : 0;
const pMid  = totalCards ? Math.round((counts.mid  / totalCards) * 100) : 0;
// برای جمع دقیق 100%
const pHigh = totalCards ? Math.max(0, 100 - pLow - pMid) : 0;

  // --- Recommendations ---
  const betRamp = useMemo(() => {
    if (!gateActive) return "Min";
    if (tc <= 0) return "Min";
    if (tc === 1) return "2×";
    if (tc === 2 || tc === 3) return "4×";
    if (tc >= 4) return "Max";
    if (tc > 1 && tc < 2) return "~3×";
    if (tc > 3 && tc < 4) return "~5×";
    return "Min";
  }, [tc, gateActive]);


  const insurance = gateActive && tc >= 3 ? "Yes" : "No";

  const deviations = useMemo(() => {
    if (!gateActive) return [];
    const out = [];
    if (tc >= 0) out.push("16 vs 10 → Stand");
    if (tc >= 2) out.push("12 vs 3 → Stand");
    if (tc >= 3) out.push("12 vs 2 → Stand", "10 vs A → Double (if allowed)");
    if (tc >= 4) out.push("15 vs 10 → Stand");
    return out;
  }, [tc, gateActive]);

  // --- Actions ---
  const applyIncrement = (inc) => {
    setRC((prev) => prev + inc);
    setSeen((prev) => prev + 1);
    setHistory((prev) => [...prev, inc]);
    setRedoStack([]); // clear redo after new action
  };

  const onUndo = () => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRC((r) => r - last);
      setSeen((s) => Math.max(0, s - 1));
      setRedoStack((st) => [...st, last]);
      return prev.slice(0, -1);
    });
  };

  const onRedo = () => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRC((r) => r + last);
      setSeen((s) => s + 1);
      setHistory((h) => [...h, last]);
      return prev.slice(0, -1);
    });
  };

  const resetRC = () => {
    setRC(0);
    setSeen(0);
    setHistory([]);
    setRedoStack([]);
  };

  const resetShoe = () => {
    resetRC();
    setDecksRemaining(totalDecks);
  };

  const adjustDecks = (delta) => {
    setDecksRemaining((d) => clamp(toQuarter(d + delta), 0.25, 12));
  };

  const setDeckPreset = (d) => {
    setTotalDecks(d);
    setDecksRemaining(d);
  };

  // --- Keyboard listeners ---
// --- Keyboard listeners ---
useEffect(() => {
  const handler = (e) => {
    // وقتی داخل input/textarea هستی، میانبرها کار نکنه
    const tag = (e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '');
    if (tag === 'input' || tag === 'textarea' || e.target.isContentEditable) return;

    switch (e.code) {
      case 'KeyA': applyIncrement(-1); break;           // −1
      case 'KeyS': applyIncrement(0);  break;           // 0
      case 'KeyD': applyIncrement(1);  break;           // +1

      case 'KeyZ': onUndo(); break;
      case 'KeyX': onRedo(); break;
      case 'KeyC': resetRC(); break;
      case 'KeyR': resetShoe(); break;

      case 'ArrowLeft':  e.preventDefault(); adjustDecks(-0.25); break;
      case 'ArrowRight': e.preventDefault(); adjustDecks(0.25);  break;

      case 'Digit1': setDeckPreset(1); break;
      case 'Digit2': setDeckPreset(2); break;
      case 'Digit4': setDeckPreset(4); break;
      case 'Digit6': setDeckPreset(6); break;
      case 'Digit8': setDeckPreset(8); break;
      default: break;
    }
  };
  window.addEventListener('keydown', handler);
  return () => window.removeEventListener('keydown', handler);
}, []);

  const statusColor = gateActive ? "bg-emerald-500" : "bg-gray-500";

  return (
    <div className="min-h-screen w-full font-sans
                bg-neutral-50 text-neutral-900
                dark:bg-neutral-950 dark:text-neutral-100
                flex items-center justify-center p-4">

      <div className="w-full max-w-3xl rounded-2xl border bg-white shadow-xl
                border-neutral-300 dark:border-neutral-800
                dark:bg-neutral-900/60">

        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-6">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Card Count</h1>
            {showShortcuts && (
              <p className="mt-1 text-xs text-neutral-400">
                Shortcuts: [A]=−1 [S]=0 [D]=+1 · [Z]=Undo [X]=Redo [C]=Reset RC [R]=Reset Shoe · [←]/[→]=Decks ±0.25 · [1/2/4/6/8]=Deck preset
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setDark(v => !v)} className="px-3 py-1.5 text-xs rounded-md border border-neutral-700 hover:bg-neutral-800">{dark ? "Light" : "Dark"}</button>
            <button onClick={() => setShowShortcuts(v => !v)} className="px-3 py-1.5 text-xs rounded-md border border-neutral-700 hover:bg-neutral-800">{showShortcuts ? "Hide Shortcuts" : "Show Shortcuts"}</button>
          </div>
        </div>

        {/* Metrics strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-4 sm:px-6">
          <Metric label="RC" value={fmtSigned(rc)} />
          <Metric label="Decks Remaining" value={decksRemaining.toFixed(2)} />
          <Metric label="TC (rounded ±0.5)" value={fmtSigned(tc)} />
          <div className="flex items-center gap-2 rounded-xl border border-neutral-800 p-3">
            <span className={`inline-block h-3 w-3 rounded-full ${statusColor}`} aria-label={gateActive ? "Confidence On" : "Confidence Off"}></span>
            <span className="text-sm text-neutral-300">Confidence</span>
          </div>
        </div>

        {/* Deck controls */}
        <div className="px-4 sm:px-6 mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-neutral-400">Decks:</span>
          <button className="btn" onClick={() => adjustDecks(-0.25)}>−0.25</button>
          <button className="btn" onClick={() => adjustDecks(0.25)}>+0.25</button>
          <span className="mx-2 text-xs text-neutral-500">Presets:</span>
          {[1,2,4,6,8].map(d => (
            <button key={d} className="btn" onClick={() => setDeckPreset(d)}>{d}D</button>
          ))}
          <span className="grow" />
          <span className="text-xs text-neutral-500">Total:</span>
          <button className="btn" onClick={() => setTotalDecks(t => Math.max(1, t - 1))}>−</button>
          <span className="px-2 text-sm">{totalDecks}D</span>
          <button className="btn" onClick={() => setTotalDecks(t => Math.min(12, t + 1))}>+</button>
          <button className="btn ml-2" onClick={() => setDecksRemaining(totalDecks)}>Reset to Total</button>
        </div>

        {/* Mode & thresholds */}
        <div className="px-4 sm:px-6 mt-3 flex flex-wrap items-center gap-3">
          <span className="text-xs text-neutral-400">Confidence Gate:</span>
          <select className="select" value={mode} onChange={e => setMode(e.target.value)}>
            <option value="TC">TC-based</option>
            <option value="RC">RC-based</option>
          </select>
          <label className="text-xs text-neutral-400 flex items-center gap-2">Min seen
            <input className="input w-16" type="number" min={1} value={minSeen} onChange={e => setMinSeen(Number(e.target.value || 0))} />
          </label>
          {mode === "TC" && (
            <label className="text-xs text-neutral-400 flex items-center gap-2">TC trigger
              <input className="input w-16" type="number" step={0.5} value={tcTrigger} onChange={e => setTcTrigger(Number(e.target.value || 0))} />
            </label>
          )}
        </div>

        {/* Buttons row */}
        <div className="px-4 sm:px-6 mt-5 grid grid-cols-3 gap-3">
          <BigButton label="−1" sub="10/J/Q/K/A" onClick={() => applyIncrement(-1)} hotkey="A" />
          <BigButton label="0" sub="7–9" onClick={() => applyIncrement(0)} hotkey="S" />
          <BigButton label="+1" sub="2–6" onClick={() => applyIncrement(1)} hotkey="D" />
        </div>

        {/* Controls */}
        <div className="px-4 sm:px-6 mt-3 grid grid-cols-3 gap-3">
          <SmallButton label="Undo" hotkey="Z" onClick={onUndo} />
          <SmallButton label="Redo" hotkey="X" onClick={onRedo} />
          <SmallButton label="Reset RC" hotkey="C" onClick={resetRC} />
          <SmallButton label="Reset Shoe" hotkey="R" onClick={resetShoe} className="col-span-3 sm:col-span-1" />
        </div>

        {/* Recommendation panel */}
        {/* Card mix pie (donut) */}
<div className="px-4 sm:px-6 mt-3">
  <div className="rounded-2xl border bg-white shadow-xl
                  border-neutral-300 dark:border-neutral-800
                  dark:bg-neutral-900/60 p-4">
    <div className="flex items-center justify-between">
      <h2 className="text-sm tracking-wide text-neutral-600 dark:text-neutral-300">
        CARD MIX (SEEN SO FAR)
      </h2>
    </div>

    <div className="mt-3 flex items-center gap-6">
      {/* Donut */}
      <div className="relative">
        <div
          aria-label="Card distribution pie chart"
          style={{
            background: `conic-gradient(
              #22c55e 0 ${pLow}%,
              #eab308 ${pLow}% ${pLow + pMid}%,
              #ef4444 ${pLow + pMid}% 100%
            )`
          }}
          className="w-32 h-32 rounded-full"
        />
        <div className="absolute inset-6 rounded-full bg-white dark:bg-neutral-900
                        border border-neutral-200 dark:border-neutral-800
                        flex items-center justify-center">
          <span className="text-xs text-neutral-600 dark:text-neutral-300">
            {totalCards} cards
          </span>
        </div>
      </div>

      {/* Legend */}
      <ul className="text-sm space-y-1">
        <li>
          <span className="inline-block w-3 h-3 rounded-sm mr-2 align-middle" style={{background:'#22c55e'}}></span>
          Low (2–6): {counts.low} ({pLow}%)
        </li>
        <li>
          <span className="inline-block w-3 h-3 rounded-sm mr-2 align-middle" style={{background:'#eab308'}}></span>
          Mid (7–9): {counts.mid} ({pMid}%)
        </li>
        <li>
          <span className="inline-block w-3 h-3 rounded-sm mr-2 align-middle" style={{background:'#ef4444'}}></span>
          High (10–A): {counts.high} ({pHigh}%)
        </li>
      </ul>
    </div>
  </div>
</div>
        <div className="px-4 sm:px-6 mt-6 pb-6">
          <div className="rounded-2xl border border-neutral-800 p-4 bg-neutral-900/70">
            <div className="flex items-center justify-between">
              <h2 className="text-sm tracking-wide text-neutral-300">BEST SCENARIO NOW</h2>
              <span className={`px-2 py-0.5 text-xs rounded ${gateActive ? "bg-emerald-500/20 text-emerald-300" : "bg-neutral-700/40 text-neutral-300"}`}>{gateActive ? "CONFIDENT" : "NEUTRAL"}</span>
            </div>
            <div className="mt-2 grid sm:grid-cols-3 gap-3">
              <RecCard title="Bet" value={betRamp} note={gateActive ? `TC ${fmtSigned(tc)}` : "Waiting for confidence"} />
              <RecCard title="Insurance" value={insurance} note={gateActive ? (tc >= 3 ? "TC ≥ +3" : "TC < +3") : "—"} />
              <RecCard title="TC" value={fmtSigned(tc)} note={`RC ${fmtSigned(rc)} / Decks ${decksRemaining.toFixed(2)}`} />
            </div>
            <div className="mt-4">
              <h3 className="text-xs text-neutral-400">Active deviations</h3>
              {deviations.length === 0 ? (
                <p className="text-sm text-neutral-300 mt-1">None yet.</p>
              ) : (
                <ul className="list-disc list-inside text-sm text-neutral-200 mt-1 space-y-1">
                  {deviations.map((d, i) => <li key={i}>{d}</li>)}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* helper classes via Tailwind (defined in index.css) */}
    </div>
  );
}

function Metric({ label, value }) {
  return (
    <div className="rounded-xl border border-neutral-800 p-3">
      <div className="text-[11px] uppercase tracking-wide text-neutral-400">{label}</div>
      <div className="text-lg font-semibold mt-1">{value}</div>
    </div>
  );
}

function BigButton({ label, sub, onClick, hotkey }) {
  return (
    <button onClick={onClick} className="rounded-2xl border border-neutral-700 bg-neutral-800/60 hover:bg-neutral-800 p-4 text-center">
      <div className="text-2xl font-bold leading-none">{label}</div>
      <div className="mt-1 text-xs text-neutral-400">{sub} · [{hotkey}]</div>
    </button>
  );
}

function SmallButton({ label, onClick, hotkey, className = "" }) {
  return (
    <button onClick={onClick} className={`rounded-xl border border-neutral-700 bg-neutral-800/60 hover:bg-neutral-800 p-3 text-sm ${className}`}>
      {label} <span className="text-xs text-neutral-400">[{hotkey}]</span>
    </button>
  );
}

function RecCard({ title, value, note }) {
  return (
    <div className="rounded-xl border border-neutral-800 p-3">
      <div className="text-[11px] uppercase tracking-wide text-neutral-400">{title}</div>
      <div className="text-xl font-semibold mt-1">{value}</div>
      {note && <div className="text-xs text-neutral-400 mt-1">{note}</div>}
    </div>
  );
}

// --- Utils ---
function roundToHalf(x) {
  return Math.sign(x) * (Math.round(Math.abs(x) * 2) / 2);
}
function fmtSigned(n) {
  const s = Number.isInteger(n) ? n.toFixed(0) : n.toFixed(1);
  return (n > 0 ? "+" : n < 0 ? "" : "") + s;
}
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function toQuarter(v) { return Math.round(v * 4) / 4; }
