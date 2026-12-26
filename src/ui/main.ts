// Browser entry: mount the Effect UI app into #app and register the PWA worker.
import { Effect, Layer } from "effect";
import { BrowserHost } from "effect/ui/html";
import { App } from "./App";

const container = document.getElementById("app");
if (container) {
  // The view builder types report an `any` service requirement; the browser
  // host supplies every service the app needs.
  const program = BrowserHost.mount(App, {}, container).pipe(Layer.launch) as unknown as Effect.Effect<void, never, never>;
  Effect.runFork(program);
}

if ("serviceWorker" in navigator && ["http:", "https:"].includes(window.location.protocol)) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
