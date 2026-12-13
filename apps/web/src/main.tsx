import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './ErrorBoundary';
import { reactErrorOptions } from './react-error-options';

const el = document.getElementById('root');
if (!el) throw new Error('root element missing');

createRoot(el, reactErrorOptions).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
