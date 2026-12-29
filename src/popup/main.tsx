import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import { bootstrapTheme } from '../hooks/useTheme';
import PopupApp from './PopupApp';

// Apply the stored theme before first paint to avoid a wrong-theme flash.
async function start(): Promise<void> {
  await bootstrapTheme();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <PopupApp />
    </StrictMode>,
  );
}

void start();
