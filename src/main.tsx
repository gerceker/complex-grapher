import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import { MathfieldElement } from 'mathlive';
import 'mathlive/fonts.css';
import 'mathlive/static.css'; // layout for typeset labels (Functions panel)
import '@fontsource-variable/space-grotesk';
import '@fontsource/jetbrains-mono/400.css';
import './styles.css';
import App from './App';

// Fonts come from the bundled CSS above; don't let MathLive fetch them at runtime.
MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;

// Math convention: z is up (x = Re, y = Im, z = height).
THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
