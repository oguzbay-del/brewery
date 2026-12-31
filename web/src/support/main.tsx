import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { SupportApp } from './App';
import '../styles/tokens.css';
import '../styles/global.css';
import './support.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <SupportApp />
  </StrictMode>,
);
