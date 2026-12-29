// Stand-in for Electron's main-process module. Used only when bundling the
// desktop Cloud client checks outside Electron. It performs no real action.
export const openedExternalUrls = [];

export const shell = {
  async openExternal(url) {
    openedExternalUrls.push(String(url));
  },
};
