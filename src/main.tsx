import { render } from "preact";
import { App } from "./App";
import "./styles.css";

render(<App />, document.getElementById("app")!);

// CSS can't tell whether the page overflows, so mark it for the no-bounce rule in styles.css.
const root = document.documentElement;
new ResizeObserver(() => root.classList.toggle("fits", root.scrollHeight <= root.clientHeight)).observe(document.body);

// Zooming the whole app only looks like a broken layout. iOS Safari ignores `user-scalable=no`, so pinch is
// cancelled here; the map is a cross-origin iframe, its gestures never reach this document and it still zooms.
document.addEventListener("gesturestart", (e) => e.preventDefault());
