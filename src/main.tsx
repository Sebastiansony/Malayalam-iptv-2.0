import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// --- GLOBAL ERROR INTERCEPTION FOR PREVIEW SANDBOX ---
if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    // Suppress uninformative cross-origin script error noise resulting from external media links or CORS blocks
    if (event.message && (
      event.message.toLowerCase().includes('script error') ||
      event.message.toLowerCase().includes('cors') ||
      event.message.toLowerCase().includes('cross-origin') ||
      event.message.toLowerCase().includes('failed to load')
    )) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  window.addEventListener('unhandledrejection', (event) => {
    // Gracefully catch background promise rejections from failing network calls
    event.preventDefault();
    event.stopPropagation();
  }, true);
}

// --- VLC/IPTV PLAYER INTERCEPTOR ENGINE ---
const urlParams = new URLSearchParams(window.location.search);
const getM3UId = urlParams.get('get_m3u');
if (getM3UId) {
  document.body.style.background = '#09090b';
  document.body.style.color = '#f4f4f5';
  document.body.style.fontFamily = 'monospace';
  document.body.style.padding = '20px';
  document.body.style.fontSize = '12px';
  document.body.innerHTML = '🔍 Intercepting and compiling raw M3U playlist stream tables...';

  const dbUrl = `https://webapp-database-aa250-default-rtdb.firebaseio.com/iptv/raw_m3u/${getM3UId}.json`;
  fetch(dbUrl)
    .then(res => res.json())
    .then(data => {
      if (data && data.raw) {
        document.body.style.whiteSpace = 'pre-wrap';
        document.body.style.wordBreak = 'break-all';
        document.body.textContent = data.raw;
      } else {
        document.body.innerHTML = '<h2 style="color:#ef4444;font-family:sans-serif;padding:20px;">Error: Playlist file content could not be located in database.</h2>';
      }
    })
    .catch(err => {
      document.body.innerHTML = '<h2 style="color:#ef4444;font-family:sans-serif;padding:20px;">Connection failed and bypassed: ' + err.message + '</h2>';
    });
} else {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
