import React, { useEffect } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { Shell } from './web-shell';

function App() {
  useEffect(() => {
    queueMicrotask(() => {
      require('./mobile-app');
      window.dispatchEvent(new Event('cpmv:shell-ready'));
    });
  }, []);
  return <Shell />;
}

const shell = document.getElementById('cpmv-shell');
if (shell) hydrateRoot(shell, <App />);
else require('./mobile-app');
