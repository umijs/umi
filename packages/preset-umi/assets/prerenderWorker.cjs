const { pathToFileURL } = require('url');
const { parentPort, workerData } = require('worker_threads');

async function start() {
  const server = await import(pathToFileURL(workerData.entry).href);
  const generate = server._markupGenerator || server.default._markupGenerator;
  const adapter = workerData.stateModule && require(workerData.stateModule);
  parentPort.on('message', async (route) => {
    try {
      await adapter?.begin?.(route);
      let html;
      try {
        html = await generate(route.path);
      } catch (error) {
        parentPort.postMessage({
          index: route.index,
          type: 'render-error',
          error: error instanceof Error ? error : Error(String(error)),
        });
        return;
      }
      const state = await adapter?.capture(route);
      parentPort.postMessage({ index: route.index, type: 'html', html, state });
    } catch (error) {
      // Adapter and transport failures cannot fall back to a page without SSR state.
      parentPort.postMessage({
        index: route.index,
        type: 'fatal',
        error: error instanceof Error ? error : Error(String(error)),
      });
    }
  });
  parentPort.postMessage({ type: 'ready' });
}

start().catch((error) => {
  throw error;
});
