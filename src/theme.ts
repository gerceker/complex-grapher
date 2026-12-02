// Colours for things drawn outside CSS (three.js scene, 2D canvas).
// The rest of the UI is themed with CSS variables in styles.css ([data-theme]).
export type ThemeKey = 'light' | 'dark';

export type ScenePalette = {
  bg: string;
  gridMinor: string;
  gridMajor: string;
  frame: string;
  axis: string;
  riser: string;
  zero: string;
  marker: string;
  groundLight: string; // hemisphere light from below
  tick: string; // 2D canvas labels
  axisName: string;
};

export const SCENE: Record<ThemeKey, ScenePalette> = {
  light: {
    bg: '#ffffff',
    gridMinor: '#eef0f4',
    gridMajor: '#d6dae2',
    frame: '#d3d8e0',
    axis: '#4a5163',
    riser: '#b6bcc8',
    zero: '#9aa1af',
    marker: '#1b1f2a',
    groundLight: '#8a90a0',
    tick: '#5f6878',
    axisName: '#b26f00',
  },
  dark: {
    bg: '#0b0e14',
    gridMinor: '#141925',
    gridMajor: '#222a3a',
    frame: '#1f2635',
    axis: '#6b7590',
    riser: '#3a4256',
    zero: '#4a5368',
    marker: '#ffffff',
    groundLight: '#30364a',
    tick: '#8790a5',
    axisName: '#f2b34a',
  },
};
