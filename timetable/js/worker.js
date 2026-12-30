/* Generates off the main thread so the page stays responsive. */
importScripts('model.js', 'scheduler.js');
onmessage = e => postMessage(TT.generate(e.data.data, { seed: e.data.seed }));
