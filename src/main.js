import { App } from './ui/app.js';

const app = new App();
// Debug and test hook: lets automated tests drive and inspect the running application.
window.__murmelwerk = app;

app.init().catch((err) => {
  console.error(err);
  const box = document.getElementById('toast');
  if (box) {
    box.textContent = `Start fehlgeschlagen: ${err.message}`;
    box.classList.add('show');
  }
});
