import React from 'react';
import { createRoot } from 'react-dom/client';
import './vendor/studyhelper.css';
import { AppShell } from './AppShell.jsx';

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <React.StrictMode>
      <AppShell />
    </React.StrictMode>,
  );
}
