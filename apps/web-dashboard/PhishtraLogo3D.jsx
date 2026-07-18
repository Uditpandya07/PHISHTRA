import React, { useMemo } from 'react';
import * as THREE from 'three';
import { Edges } from '@react-three/drei';

/* ============================================================
   CONSTANTS
   ============================================================ */

const CYAN = '#00ffcc';

const EXTRUDE_BORDER = {
  depth: 0.35,
  bevelEnabled: true,
  bevelThickness: 0.03,
  bevelSize: 0.03,
  bevelSegments: 2,
};

const EXTRUDE_INNER_BORDER = {
  depth: 0.22,
  bevelEnabled: true,
  bevelThickness: 0.02,
  bevelSize: 0.02,
  bevelSegments: 2,
};

const EXTRUDE_CORE = {
  depth: 0.3,
  bevelEnabled: true,
  bevelThickness: 0.02,
  bevelSize: 0.02,
  bevelSegments: 2,
};

/* ============================================================
   SHAPE GENERATORS
   ============================================================ */

// 6 vertices of a regular hexagon. startAngle = PI/2 puts a vertex straight up.
function getHexagonVertices(radius, startAngle = Math.PI / 2) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const angle = startAngle + (Math.PI / 3) * i;
    pts.push(new THREE.Vector2(radius * Math.cos(angle), radius * Math.sin(angle)));
  }
  return pts;
}

// Hexagonal border ring: outer hex hull with a smaller hex hole cut out of it.
function createHexagonBorderShape(outerRadius, thickness, startAngle = Math.PI / 2) {
  const outer = getHexagonVertices(outerRadius, startAngle);
  const inner = getHexagonVertices(outerRadius - thickness, startAngle);
  const shape = new THREE.Shape(outer);
  shape.holes.push(new THREE.Path(inner));
  return shape;
}

// Flat circular ring (annulus) used for the core ring.
function createRingShape(outerRadius, innerRadius) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerRadius, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, innerRadius, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return shape;
}

// Solid disc used for the center dot.
function createDiscShape(radius) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, radius, 0, Math.PI * 2, false);
  return shape;
}

// Tapered structural beam, drawn pointing along +Y, rotated into place afterward.
function createBeamShape(innerRadius, outerRadius, innerWidth, outerWidth) {
  const hi = innerWidth / 2;
  const ho = outerWidth / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hi, innerRadius);
  shape.lineTo(hi, innerRadius);
  shape.lineTo(ho, outerRadius);
  shape.lineTo(-ho, outerRadius);
  shape.closePath();
  return shape;
}

/* ============================================================
   REUSABLE MATERIAL
   ============================================================ */

function CyberMaterial({ emissiveIntensity = 1.4 }) {
  return (
    <meshPhysicalMaterial
      color={CYAN}
      emissive={CYAN}
      emissiveIntensity={emissiveIntensity}
      metalness={0.92}
      roughness={0.12}
      clearcoat={0.6}
      clearcoatRoughness={0.15}
      reflectivity={0.9}
    />
  );
}

/* ============================================================
   PhishtraLogo3D
   ============================================================
   Layers (outer -> inner):
     1. Thick outer hexagon border
     2. Thin inner hexagon border
     3. Three tapered beams in a "Y" formation, running from the
        central ring out to alternating vertices of the inner hexagon
     4. Central circular ring
     5. Solid center dot

   All geometry is generated procedurally via THREE.Shape/Path +
   ExtrudeGeometry — no external model files.
   ============================================================ */

export function PhishtraLogo3D(props) {
  const START_ANGLE = Math.PI / 2; // vertex points straight up

  const outerHexGeo = useMemo(
    () => new THREE.ExtrudeGeometry(createHexagonBorderShape(3.2, 0.35, START_ANGLE), EXTRUDE_BORDER),
    []
  );

  const innerHexGeo = useMemo(
    () => new THREE.ExtrudeGeometry(createHexagonBorderShape(2.5, 0.15, START_ANGLE), EXTRUDE_INNER_BORDER),
    []
  );

  const centralRingGeo = useMemo(
    () => new THREE.ExtrudeGeometry(createRingShape(0.55, 0.38), EXTRUDE_CORE),
    []
  );

  const centerDotGeo = useMemo(
    () => new THREE.ExtrudeGeometry(createDiscShape(0.18), EXTRUDE_CORE),
    []
  );

  // Beam spans from the central ring's outer edge (0.55) to the inner hexagon's
  // hole radius (2.5 - 0.15 = 2.35), so it terminates exactly at the border seam.
  const beamGeo = useMemo(
    () => new THREE.ExtrudeGeometry(createBeamShape(0.55, 2.35, 0.4, 0.22), EXTRUDE_CORE),
    []
  );

  // Alternating hexagon vertices (indices 1, 3, 5) are 120° apart and form the "Y".
  const beamAngles = useMemo(
    () => [1, 3, 5].map((i) => START_ANGLE + (Math.PI / 3) * i),
    []
  );

  return (
    <group {...props}>
      {/* Outer thick hexagon border */}
      <mesh geometry={outerHexGeo} castShadow receiveShadow>
        <CyberMaterial emissiveIntensity={1.3} />
        <Edges color={CYAN} />
      </mesh>

      {/* Inner thin hexagon border */}
      <mesh geometry={innerHexGeo} castShadow receiveShadow>
        <CyberMaterial emissiveIntensity={1.3} />
        <Edges color={CYAN} />
      </mesh>

      {/* Three structural beams, Y formation */}
      {beamAngles.map((angle, i) => (
        <mesh
          key={i}
          geometry={beamGeo}
          rotation={[0, 0, angle - Math.PI / 2]}
          castShadow
          receiveShadow
        >
          <CyberMaterial emissiveIntensity={1.6} />
          <Edges color={CYAN} />
        </mesh>
      ))}

      {/* Central ring */}
      <mesh geometry={centralRingGeo} castShadow receiveShadow>
        <CyberMaterial emissiveIntensity={2.0} />
        <Edges color={CYAN} />
      </mesh>

      {/* Solid center dot, slightly forward to avoid z-fighting with the ring */}
      <mesh geometry={centerDotGeo} position={[0, 0, 0.025]} castShadow receiveShadow>
        <CyberMaterial emissiveIntensity={2.4} />
        <Edges color={CYAN} />
      </mesh>
    </group>
  );
}

export default PhishtraLogo3D;
