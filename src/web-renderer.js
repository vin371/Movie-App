const { createRoot } = require('react-dom/client');
const { flushSync } = require('react-dom');

const roots = new Map();

function unmountWithin(target, keepTarget = false) {
  const removed = [...roots].filter(([node]) => target === node ? !keepTarget : target.contains(node));
  // Descendant roots must unmount before their parent disconnects their DOM containers.
  for (const [node, root] of removed.reverse()) {
    root.unmount();
    roots.delete(node);
  }
}

function render(target, content) {
  if (!target) return;
  unmountWithin(target, true);
  if (!roots.has(target)) roots.set(target, createRoot(target));
  // Media and the native bridge immediately look up the controls for the new view.
  flushSync(() => roots.get(target).render(content));
}

module.exports = { render, unmountWithin };
