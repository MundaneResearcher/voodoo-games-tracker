import './style.css';
import { initApp } from './app';

initApp().catch((err) => {
  console.error(err);
  const app = document.getElementById('app');
  if (app) {
    app.innerHTML = `<div class="load-error panel" role="alert">
      <h1>Voodoo Games Tracker</h1>
      <p>The tracker could not start. Check your connection and refresh.</p>
      <p class="small muted">${String(err instanceof Error ? err.message : err)}</p>
    </div>`;
  }
});