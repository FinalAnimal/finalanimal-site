// Fetch the Motion Instrument's hand-tracking files in the background once this
// page has finished loading, so Play starts quickly. Skipped when the visitor
// has asked to save data. The browser keeps the files, so this happens once.
(() => {
  const c = navigator.connection;
  if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return;
  const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1';
  const files = [
    '/instrument/cables/hand_landmarker-f16-v1.task',
    MP + '/vision_bundle.mjs', MP + '/wasm/vision_wasm_internal.js', MP + '/wasm/vision_wasm_internal.wasm',
    '/instrument/cables/cables.js', '/instrument/cables/ops.js', '/instrument/cables/cgl.js',
    '/instrument/cables/webaudio.js', '/instrument/cables/hand-instrument.json',
  ];
  const go = () => files.reduce((p, u) => p.then(() =>
    fetch(u, { priority: 'low', mode: u.startsWith('/') ? 'same-origin' : 'cors' }).then(r => r.arrayBuffer()).catch(() => {})
  ), Promise.resolve());
  const later = () => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 4000 }) : setTimeout(go, 2000));
  if (document.readyState === 'complete') later(); else addEventListener('load', later);
})();
