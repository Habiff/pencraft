// Electron shell stand-in for the desktop Cloud client bundle in this offline
// test-mode harness. It records every URL the client asks the OS to open on a
// shared global so the bundled copy and the test runner see the same list.
globalThis.__pencraftOpenedExternalUrls ??= [];
export const openedExternalUrls = globalThis.__pencraftOpenedExternalUrls;

export const shell = {
  async openExternal(url) {
    globalThis.__pencraftOpenedExternalUrls.push(String(url));
  },
};
