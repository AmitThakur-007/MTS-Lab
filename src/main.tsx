import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initWebVitalsTelemetry } from '@/lib/webVitals';

// Performance Optimization: Ensure touchstart and touchmove event listeners
// default to { passive: true } when passive is unspecified, preventing scroll-blocking
// violations in Google Chrome and ensuring maximum scroll responsiveness across devices.
if (typeof window !== 'undefined' && typeof EventTarget !== 'undefined') {
  const originalAddEventListener = EventTarget.prototype.addEventListener;
  const passiveEvents = new Set(['touchstart', 'touchmove']);

  EventTarget.prototype.addEventListener = function (
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions
  ) {
    let modOptions = options;
    if (passiveEvents.has(type)) {
      if (typeof modOptions === 'boolean') {
        modOptions = { capture: modOptions, passive: true };
      } else if (typeof modOptions === 'object' && modOptions !== null) {
        if (modOptions.passive === undefined) {
          modOptions = { ...modOptions, passive: true };
        }
      } else if (modOptions === undefined) {
        modOptions = { passive: true };
      }
    }
    return originalAddEventListener.call(this, type, listener, modOptions as AddEventListenerOptions);
  };
}

const PRELOAD_RELOAD_KEY = 'mts_vite_preload_reload_attempted';

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    try {
      if (window.sessionStorage.getItem(PRELOAD_RELOAD_KEY) === '1') {
        // Already reloaded once this session; let the error reach ErrorBoundary.
        return;
      }
      window.sessionStorage.setItem(PRELOAD_RELOAD_KEY, '1');
      event.preventDefault();
      window.location.reload();
    } catch {
      // If sessionStorage is blocked/unavailable, skip auto-reload to prevent loops.
    }
  });
}

initWebVitalsTelemetry();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

