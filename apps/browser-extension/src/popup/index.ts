import React from 'react';
import { createRoot } from 'react-dom/client';
import { PopupApp } from './PopupApp';

document.addEventListener('DOMContentLoaded', () => {
  const container = document.getElementById('app');
  if (container) {
    const root = createRoot(container);
    root.render(React.createElement(PopupApp));
  }
});
