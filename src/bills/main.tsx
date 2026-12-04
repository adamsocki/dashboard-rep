import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import BillsApp from './BillsApp';
import '../styles.css';
import './bills.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BillsApp />
  </StrictMode>,
);
