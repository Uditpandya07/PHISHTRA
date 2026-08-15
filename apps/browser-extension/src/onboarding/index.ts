import React from 'react';
import { createRoot } from 'react-dom/client';
import { OnboardingApp } from './OnboardingApp';

document.addEventListener('DOMContentLoaded', () => {
  const container = document.getElementById('app');
  if (container) {
    const root = createRoot(container);
    root.render(React.createElement(OnboardingApp));
  } else {
    // If onboarding container is onboarding-container (which was in index.html)
    // Let's search if container can be onboarding-container
    const container2 = document.querySelector('.onboarding-container') || document.body;
    // Replace its inner content with React root
    const rootEl = document.createElement('div');
    rootEl.id = 'app';
    container2.innerHTML = '';
    container2.appendChild(rootEl);
    const root = createRoot(rootEl);
    root.render(React.createElement(OnboardingApp));
  }
});
