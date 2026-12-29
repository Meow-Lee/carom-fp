import { createRoot } from 'react-dom/client';
import { TOUCH } from './game/touch.ts';
import { App } from './ui/App.tsx';
import './style.css';

document.documentElement.classList.toggle('touch', TOUCH);
createRoot(document.getElementById('root')!).render(<App />);
