import React from 'react';
import { createRoot } from 'react-dom/client';
import { OnboardingApp } from './OnboardingApp';

document.addEventListener('DOMContentLoaded', () => {
  const container = document.getElementById('app') || document.body;
  const root = createRoot(container);
  root.render(React.createElement(OnboardingApp));
});
