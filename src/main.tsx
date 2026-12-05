import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import PWAInstallButton from './components/PWAInstallButton';
import './index.css';

// Register the PWA service worker only in production.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.error('Sitocarré service worker registration failed:', error);
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <PWAInstallButton />
  </>
);
