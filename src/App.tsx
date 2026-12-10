import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { deck } from "./data/deck";
import { applyUpdate, onUpdateReady } from "./lib/appUpdate";
import type { Item } from "./lib/items";
import type { StudyCard } from "./types";
import { saveRun } from "./lib/savedRun";
import { retryHintPack, setHintLanguage } from "./lib/hintPacks";
import { setSoundEnabled } from "./lib/sound";
import { setReadAloud } from "./lib/speech";
import { startedOnNewVersion, versionLabel } from "./lib/version";
import { load, rollDay, save, studyDeck, type SavedState } from "./lib/storage";
import { Lessons } from "./views/Lessons";
import { Practice } from "./views/Practice";
import { Stats } from "./views/Stats";
import { Guide } from "./views/Guide";
import { Icon } from "./views/Icon";

// `exam` is the Practice tab's saved name from when it held only the mock test: a saved tab still opens it.
const TABS = { lessons: "Lessons", exam: "Practice", stats: "Progress", guide: "Guide" } as const;
type Tab = keyof typeof TABS;
/** The tab last open, so the app closed in the background opens where it was: a lesson or a mock paper is restored there. */
const TAB_KEY = "lifeuk:tab";
const UPDATED_NOTICE_MS = 6_000;

function savedTab(): Tab | null {
  try {
    const saved = localStorage.getItem(TAB_KEY);
    return (Object.keys(TABS) as Tab[]).find((t) => t === saved) ?? null;
  } catch {
    return null;
  }
}

export type Update = (change: (s: SavedState) => SavedState) => void;

export function App() {
  const [state, setState] = useState(() => load(new Date()));
  // Until the first card is learnt, open on the guide.
  const [tab, setTab] = useState<Tab>(() => savedTab() ?? (Object.keys(state.progress).length === 0 ? "guide" : "lessons"));
  useEffect(() => {
    try {
      localStorage.setItem(TAB_KEY, tab);
    } catch {
      // Storage blocked: the app opens on its default tab.
    }
  }, [tab]);
  // The tabs share the page's scroll, so a tap on the bar saves it for the tab left and restores the new tab's own.
  const tabScroll = useRef<Partial<Record<Tab, number>>>({});
  const scrollOnShow = useRef<number | null>(null);
  const switchTab = (next: Tab) => {
    if (next === tab) return;
    tabScroll.current[tab] = scrollY;
    scrollOnShow.current = tabScroll.current[next] ?? 0;
    setTab(next);
  };
  useLayoutEffect(() => {
    if (scrollOnShow.current === null) return;
    scrollTo(0, scrollOnShow.current);
    scrollOnShow.current = null;
  }, [tab]);
  // Progress points at a part of the course (a missing item's checkpoints); a new `id` scrolls there again.
  const [focus, setFocus] = useState<{ part: Item["id"]; id: number } | null>(null);
  const find = (item: Item) => (setFocus((f) => ({ part: item.id, id: (f?.id ?? 0) + 1 })), setTab("lessons"));
  const [updateReady, setUpdateReady] = useState(false);
  useEffect(() => onUpdateReady(() => setUpdateReady(true)), []);
  // An update can reload the app on its own (src/lib/appUpdate.ts), so the first start on a new version says so.
  const [updated, setUpdated] = useState(startedOnNewVersion);
  useEffect(() => {
    if (!updated) return;
    const t = setTimeout(() => setUpdated(false), UPDATED_NOTICE_MS);
    return () => clearTimeout(t);
  }, [updated]);
  useEffect(() => setSoundEnabled(state.sound), [state.sound]);
  useEffect(() => setReadAloud(state.readAloud), [state.readAloud]);
  useEffect(() => setHintLanguage(state.hintLanguage), [state.hintLanguage]);
  useEffect(() => {
    addEventListener("online", retryHintPack);
    return () => removeEventListener("online", retryHintPack);
  }, []);
  // An app left open past midnight rolls the day over by itself, so the streak and due counts don't wait for a tap.
  useEffect(() => {
    const t = setInterval(() => setState((prev) => rollDay(prev, new Date())), 60_000);
    return () => clearInterval(t);
  }, []);

  const update: Update = (change) =>
    setState((prev) => {
      const next = change(rollDay(prev, new Date()));
      save(next);
      return next;
    });
  // An import starts the study tabs afresh: a lesson or a round kept from before would ask about cards the imported
  // progress may not have.
  const [imports, setImports] = useState(0);
  const importState = (imported: SavedState) => (update(() => imported), saveRun(null), setImports((n) => n + 1));
  // One array per set of skips: the card index (cardIndex.ts) is built once per array.
  const cards = useMemo(() => studyDeck(deck, state.skipped), [state.skipped]);

  return (
    <div class="app">
      <main>
        {/* Always mounted, so a lesson, a review or Mistakes round, a mock test, a timeline round or a Progress drill
            left for another tab is still there on return. */}
        <div hidden={tab !== "lessons"} key={`lessons-${imports}`}>
          <Lessons deck={cards} state={state} update={update} focus={focus} />
        </div>
        <div hidden={tab !== "exam"} key={`exam-${imports}`}>
          <Practice deck={cards} state={state} update={update} visible={tab === "exam"} />
        </div>
        <div hidden={tab !== "stats"}>
          <Stats deck={cards} state={state} update={update} onFind={find} onImport={importState} />
        </div>
        {tab === "guide" && <Guide onStart={() => setTab("lessons")} />}
      </main>
      {updated && !updateReady && (
        <button class="updated" onClick={() => setUpdated(false)}>
          Updated · {versionLabel()}
        </button>
      )}
      {updateReady && (
        <button class="update" onClick={applyUpdate}>
          New version — tap to update
        </button>
      )}
      <nav>
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <button class={t === tab ? "active" : ""} aria-current={t === tab ? "page" : undefined} onClick={() => switchTab(t)}>
            <Icon name={t} />
            <span>{TABS[t]}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
