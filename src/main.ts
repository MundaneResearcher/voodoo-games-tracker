import './style.css';
import { initApp } from './app';

initApp().catch((err) => {
  console.error(err);
  const app = document.getElementById('app');
  if (app) {
    app.innerHTML = `<p class="error">Failed to load tracker data. Run <code>npm run build:data</code> and refresh.</p>`;
  }
});