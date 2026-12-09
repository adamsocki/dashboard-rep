import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import ChamberApp from './ChamberApp';
import '../styles.css';
import '../bills/bills.css';
import './chamber.css';

const chamber = document.body.dataset.chamber === 'senate' ? 'S' : 'H';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ChamberApp chamber={chamber} />
  </StrictMode>,
);
