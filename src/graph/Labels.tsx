import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

export type LabelItem = { p: [number, number, number]; text: string; cls: string };

// DOM text labels pinned to 3D points (one CSS2D layer over the canvas).
export function Labels({ items }: { items: LabelItem[] }) {
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const [renderer] = useState(() => {
    const r = new CSS2DRenderer();
    r.domElement.className = 'label-layer';
    return r;
  });

  useEffect(() => {
    const host = gl.domElement.parentElement?.parentElement;
    host?.appendChild(renderer.domElement);
    return () => renderer.domElement.remove();
  }, [gl, renderer]);

  useEffect(() => renderer.setSize(size.width, size.height), [renderer, size]);

  const group = useMemo(() => {
    const g = new THREE.Group();
    for (const it of items) {
      const el = document.createElement('div');
      el.className = it.cls;
      el.textContent = it.text;
      const o = new CSS2DObject(el);
      o.position.set(...it.p);
      g.add(o);
    }
    return g;
  }, [items]);
  // Removing children fires their 'removed' event, which detaches the DOM elements.
  useEffect(() => () => { group.remove(...group.children); }, [group]);

  useFrame(({ scene, camera }) => renderer.render(scene, camera));

  return <primitive object={group} />;
}
