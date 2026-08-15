import React from 'react';
import { createRoot } from 'react-dom/client';
import { WarningApp } from './WarningApp';

document.addEventListener('DOMContentLoaded', () => {
  const container = document.getElementById('react-app');
  if (container) {
    const root = createRoot(container);
    root.render(React.createElement(WarningApp));
  }
});
