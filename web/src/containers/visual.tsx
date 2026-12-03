import { createRoot } from 'react-dom/client';
import App from '../App';
import '../styles/tokens.css';
import '../styles/global.css';

const query = new URLSearchParams(location.search);
const locale = query.get('locale') === 'tr' ? 'tr' : 'en';
document.documentElement.dataset.theme = query.get('theme') ?? 'light';
document.documentElement.lang = locale;
localStorage.setItem('demleme.locale', locale);
location.hash = '#/containers';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');

createRoot(root).render(<App />);
