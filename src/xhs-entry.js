import './styles.css';
import './main.js';

function hideSplash() {
  const el = document.getElementById('boot-splash');
  if (!el) return;
  el.classList.add('hide');
  setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 420);
}
if (document.readyState === 'complete' || document.readyState === 'interactive') setTimeout(hideSplash, 60);
else window.addEventListener('DOMContentLoaded', () => setTimeout(hideSplash, 60));
