import React from 'react';
import { Composition } from 'remotion';
import { PhishtraLaunch } from './PhishtraLaunch';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="PhishtraLaunch"
      component={PhishtraLaunch}
      durationInFrames={1800}
      fps={60}
      width={1920}
      height={1080}
    />
  );
};
