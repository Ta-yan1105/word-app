import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';

// 自分専用の訓練アプリが表。生徒向けに作った旧版は #classic で開く（src/classic）
const classic = window.location.hash === '#classic';
const Root = lazy(() => (classic ? import('./classic') : import('./App')));

const back = () => { window.location.hash = ''; window.location.reload(); };
const backStyle = { position: 'fixed', left: 12, bottom: 'calc(12px + env(safe-area-inset-bottom))', zIndex: 99999, padding: '10px 14px', background: '#fff', color: '#16181d', border: '1px solid #16181d', borderRadius: 4, font: '600 13px sans-serif', cursor: 'pointer' };

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Suspense fallback={null}>
      <Root />
      {classic && <button style={backStyle} onClick={back}>訓練アプリに戻る</button>}
    </Suspense>
  </React.StrictMode>
);

if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
