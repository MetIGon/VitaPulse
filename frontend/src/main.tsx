import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider } from './context/AuthContext';
import { registerServiceWorker } from './lib/push';
import './index.css';

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root not found');

// Works for both root deployments (/) and GitHub Pages project sites (/<repo>/).
const basename = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';

createRoot(container).render(
  <StrictMode>
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter basename={basename}>
            <App />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
);

// Register the Service Worker after the first paint so it never blocks rendering.
if (document.readyState === 'complete') {
  void registerServiceWorker();
} else {
  window.addEventListener('load', () => void registerServiceWorker(), { once: true });
}
