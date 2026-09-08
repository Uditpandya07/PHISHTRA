import React from 'react';
import { createRoot } from 'react-dom/client';
import { PopupApp } from './PopupApp';
import { LICENSE_STORAGE_KEYS } from '../shared/license-constants';
import * as LicenseUi from './license-ui';

document.addEventListener('DOMContentLoaded', () => {
  const container = document.getElementById('app');
  if (container) {
    const root = createRoot(container);
    root.render(React.createElement(PopupApp));
  }
});
