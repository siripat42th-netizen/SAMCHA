/* ============================================================================
   CORE/EVENTBUS.JS — Lightweight Decoupled Pub/Sub Bus for Game Modules
   ============================================================================ */
window.GSC = window.GSC || {};

GSC.EventBus = (() => {
  const listeners = new Map();
  return {
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
      return () => listeners.get(event)?.delete(fn);
    },
    emit(event, payload) {
      const set = listeners.get(event);
      if (!set) return;
      set.forEach(fn => {
        try { fn(payload); } catch (_) {}
      });
    }
  };
})();
