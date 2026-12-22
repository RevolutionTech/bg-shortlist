import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

// The first render of a route loads its code-split chunk, which can take over a second on a slow CI runner.
configure({ asyncUtilTimeout: 5000 });

// jsdom does not implement scrollTo, and the router calls it on navigation.
window.scrollTo = () => {};

afterEach(cleanup);

// jsdom lacks these browser APIs. Radix and dnd-kit use them.
window.HTMLElement.prototype.hasPointerCapture = () => false;
window.HTMLElement.prototype.setPointerCapture = () => {};
window.HTMLElement.prototype.releasePointerCapture = () => {};
window.HTMLElement.prototype.scrollIntoView = () => {};
window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
