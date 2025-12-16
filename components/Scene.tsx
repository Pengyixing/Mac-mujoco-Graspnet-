import React, { useRef, useState, useEffect } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, Grid, Environment, PerspectiveCamera, Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import RobotArm from './RobotArm';
import { JointState, GraspPose, MouseControlPhase } from '../types';
import { MousePointer2, Move, ArrowUpFromLine } from 'lucide-react';

interface SceneProps {
  jointState: JointState;
  setJointState: React.Dispatch<React.SetStateAction<JointState>>;
  grasps: GraspPose[];
  showGrasps: boolean;
  isMouseControl: boolean;
  onTargetMove: (target: [number, number, number]) => void;
  targetPos: [number, number, number] | null;
  gripperBlocked: React.MutableRefObject<boolean>;
}

interface SimObject {
  id: number;
  type: 'box' | 'cylinder';
  position: THREE.Vector3;
  rotation: THREE.Euler;
  color: string;
  args: any[];
  velocity: THREE.Vector3;
  isGripped: boolean;
  gripOffset: THREE.Vector3 | null;
  width: number;
  height: number;
}

// --- PHYSICAL CONSTANTS ---
const TABLE_WIDTH = 4;
const TABLE_DEPTH = 2.5;
const BORDER_HEIGHT = 0.15;
const BORDER_THICK = 0.1;

// Table Surface Logic
// The visual table is centered at (0.5, 0, 0.5)
const TABLE_CENTER_X = 0.5;
const TABLE_CENTER_Z = 0.5;
const TABLE_SURFACE_Y = 0.1; // The top of the table mesh (height is 0.1, pos is 0, so top is 0.05... actually logic below)

const BOUNDS = {
  minX: TABLE_CENTER_X - TABLE_WIDTH/2 + BORDER_THICK + 0.05,
  maxX: TABLE_CENTER_X + TABLE_WIDTH/2 - BORDER_THICK - 0.05,
  minZ: TABLE_CENTER_Z - TABLE_DEPTH/2 + BORDER_THICK + 0.05,
  maxZ: TABLE_CENTER_Z + TABLE_DEPTH/2 - BORDER_THICK - 0.05,
};

const TableWithBorders: React.FC = () => {
  return (
    <group position={[TABLE_CENTER_X, -0.05, TABLE_CENTER_Z]}>
       {/* Main Surface (Height 0.1, so Top is at y=0 relative to parent 0.5,-0.05,0.5 -> World Y = 0) */}
       <mesh position={[0, 0, 0]} receiveShadow>
          <boxGeometry args={[TABLE_WIDTH, 0.1, TABLE_DEPTH]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.5} metalness={0.1} />
       </mesh>
       
       {/* Borders */}
       <mesh position={[0, 0.05 + BORDER_HEIGHT/2, -TABLE_DEPTH/2 + BORDER_THICK/2]} castShadow receiveShadow>
          <boxGeometry args={[TABLE_WIDTH, BORDER_HEIGHT, BORDER_THICK]} />
          <meshStandardMaterial color="#334155" />
       </mesh>
       <mesh position={[0, 0.05 + BORDER_HEIGHT/2, TABLE_DEPTH/2 - BORDER_THICK/2]} castShadow receiveShadow>
          <boxGeometry args={[TABLE_WIDTH, BORDER_HEIGHT, BORDER_THICK]} />
          <meshStandardMaterial color="#334155" />
       </mesh>
       <mesh position={[-TABLE_WIDTH/2 + BORDER_THICK/2, 0.05 + BORDER_HEIGHT/2, 0]} castShadow receiveShadow>
          <boxGeometry args={[BORDER_THICK, BORDER_HEIGHT, TABLE_DEPTH - BORDER_THICK*2]} />
          <meshStandardMaterial color="#334155" />
       </mesh>
       <mesh position={[TABLE_WIDTH/2 - BORDER_THICK/2, 0.05 + BORDER_HEIGHT/2, 0]} castShadow receiveShadow>
          <boxGeometry args={[BORDER_THICK, BORDER_HEIGHT, TABLE_DEPTH - BORDER_THICK*2]} />
          <meshStandardMaterial color="#334155" />
       </mesh>

       <Grid position={[0, 0.051, 0]} args={[TABLE_WIDTH, TABLE_DEPTH]} cellSize={0.1} cellThickness={1} cellColor="#64748b" sectionSize={0.5} sectionThickness={1} sectionColor="#475569" fadeDistance={10} />

       {/* Green Mat */}
       <mesh position={[1.2, 0.06, 0]} receiveShadow>
          <boxGeometry args={[1.2, 0.02, 2.0]} />
          <meshStandardMaterial color="#22c55e" roughness={0.8} />
       </mesh>

       {/* Legs */}
       {[[-1.8, -1.1], [1.8, -1.1], [-1.8, 1.1], [1.8, 1.1]].map((pos, i) => (
         <mesh key={i} position={[pos[0], -0.4, pos[1]]}>
           <boxGeometry args={[0.1, 0.8, 0.1]} />
           <meshStandardMaterial color="#334155" />
         </mesh>
       ))}
    </group>
  );
};

const Floor: React.FC = () => (
  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.85, 0]} receiveShadow>
    <planeGeometry args={[20, 20]} />
    <meshStandardMaterial color="#1e3a8a" roughness={0.8} />
    <Grid position={[0, 0, 0.01]} args={[20, 20]} cellSize={1} cellThickness={1.5} cellColor="#172554" sectionSize={5} sectionThickness={2} sectionColor="#60a5fa" fadeDistance={25} infiniteGrid />
  </mesh>
);

const SceneContent: React.FC<{ 
  isMouseControl: boolean; 
  onTargetMove: (target: [number, number, number]) => void;
  jointState: JointState;
  gripperBlocked: React.MutableRefObject<boolean>;
}> = ({ isMouseControl, onTargetMove, jointState, gripperBlocked }) => {
  const { camera, gl } = useThree();
  const [phase, setPhase] = useState<MouseControlPhase>(MouseControlPhase.PLANAR);
  const [localTarget, setLocalTarget] = useState<THREE.Vector3>(new THREE.Vector3(0.5, 0.5, 0.5));
  const ghostRef = useRef<THREE.Mesh>(null);

  // Initial Objects
  const [objects, setObjects] = useState<SimObject[]>([
    { 
      id: 1, type: 'box', 
      position: new THREE.Vector3(0.6, 0.2, 0.4), rotation: new THREE.Euler(0, 0, 0),
      color: '#ec4899', args: [0.06, 0.06, 0.06], velocity: new THREE.Vector3(0, 0, 0),
      isGripped: false, gripOffset: null, width: 0.06, height: 0.06
    },
    { 
      id: 2, type: 'cylinder', 
      position: new THREE.Vector3(0.9, 0.2, 0.6), rotation: new THREE.Euler(0, 0, Math.PI / 2), 
      color: '#facc15', args: [0.03, 0.03, 0.1, 32], velocity: new THREE.Vector3(0, 0, 0),
      isGripped: false, gripOffset: null, width: 0.06, height: 0.06 
    },
    { 
      id: 3, type: 'box', 
      position: new THREE.Vector3(0.5, 0.2, 0.7), rotation: new THREE.Euler(0, 0.5, 0),
      color: '#3b82f6', args: [0.08, 0.08, 0.08], velocity: new THREE.Vector3(0, 0, 0),
      isGripped: false, gripOffset: null, width: 0.08, height: 0.08
    }
  ]);

  // Mouse Control Logic
  useEffect(() => {
    if (isMouseControl) setPhase(MouseControlPhase.PLANAR);
  }, [isMouseControl]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (!isMouseControl || e.button !== 0) return;
      setPhase(p => p === MouseControlPhase.PLANAR ? MouseControlPhase.HEIGHT : MouseControlPhase.PLANAR);
    };
    const canvas = gl.domElement;
    canvas.addEventListener('mousedown', handleClick);
    return () => canvas.removeEventListener('mousedown', handleClick);
  }, [isMouseControl, gl.domElement]);

  useFrame((state) => {
    if (!isMouseControl) return;
    let newPos = localTarget.clone();
    if (phase === MouseControlPhase.PLANAR) {
      state.raycaster.setFromCamera(state.pointer, state.camera);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const intersect = new THREE.Vector3();
      state.raycaster.ray.intersectPlane(plane, intersect);
      if (intersect) {
        const maxRadius = 2.8;
        if (intersect.length() > maxRadius) intersect.setLength(maxRadius);
        newPos.set(intersect.x, localTarget.y, intersect.z);
      }
    } else {
      const normalizedY = (state.pointer.y + 1) / 2;
      newPos.y = Math.max(0, normalizedY * 1.0);
    }
    setLocalTarget(newPos);
    onTargetMove([newPos.x, newPos.y, newPos.z]);

    if (ghostRef.current) {
      ghostRef.current.position.copy(newPos);
      const s = 1 + Math.sin(state.clock.elapsedTime * 10) * 0.1;
      ghostRef.current.scale.set(s,s,s);
      (ghostRef.current.material as THREE.MeshBasicMaterial).color.set(phase === MouseControlPhase.PLANAR ? '#34d399' : '#f472b6');
    }
  });

  // --- IMPROVED PHYSICS LOOP ---
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05); // Cap delta to prevent tunneling on lag spikes
    const GRAVITY = 9.81;
    const FRICTION = 5.0; // Decay factor per second
    const PUSH_FORCE = 2.0; // Velocity adjustment when pushed

    // 1. Calculate Gripper Geometry in World Space
    const gripperCenter = localTarget.clone();
    
    // Gripper Opening
    const maxAperture = 0.14; // Meters
    const currentAperture = THREE.MathUtils.lerp(maxAperture, 0, jointState.gripper);
    const fingerOffset = currentAperture / 2;

    // Gripper Orientation (Based on Base Joint J1)
    const gripperRotationY = jointState.base;
    // Axis along which the fingers move (Close/Open axis)
    // At rotation 0, fingers move along World Z (Left finger at +Z, Right at -Z in local frame? No, local coords)
    // Let's assume standard alignment: 
    // Squeeze Axis is the vector pointing from Right Finger to Left Finger.
    const squeezeAxis = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), gripperRotationY);
    
    // Alignment Axis (Forward/Backward relative to gripper face)
    const alignAxis = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), gripperRotationY);

    let isAnyObjectGripped = false;

    setObjects(prev => prev.map(obj => {
      let { position, velocity, isGripped, gripOffset } = obj;
      let nextPos = position.clone();
      let nextVel = velocity.clone();

      // --- GRAVITY ---
      if (!isGripped) {
        nextVel.y -= GRAVITY * dt;
      }

      // --- INTEGRATION ---
      if (!isGripped) {
         nextPos.add(nextVel.clone().multiplyScalar(dt));
      } else if (gripOffset) {
         // Follow Gripper
         nextPos.copy(gripperCenter).add(gripOffset);
         nextVel.set(0, 0, 0);
      }

      // --- FLOOR COLLISION & FRICTION ---
      const objectBottom = obj.height / 2; // Assume origin at center
      const tableY = 0; // Surface Y
      
      if (!isGripped && nextPos.y < tableY + objectBottom) {
        nextPos.y = tableY + objectBottom;
        nextVel.y = 0;
        
        // Apply Friction
        nextVel.x *= Math.max(0, 1 - FRICTION * dt);
        nextVel.z *= Math.max(0, 1 - FRICTION * dt);
        
        if (nextVel.lengthSq() < 0.001) nextVel.set(0,0,0);
      }

      // --- BOUNDARY CHECKS (Hard Constraint) ---
      if (!isGripped && nextPos.y < BORDER_HEIGHT) {
         nextPos.x = THREE.MathUtils.clamp(nextPos.x, BOUNDS.minX, BOUNDS.maxX);
         nextPos.z = THREE.MathUtils.clamp(nextPos.z, BOUNDS.minZ, BOUNDS.maxZ);
      }

      // --- GRIPPER INTERACTION ---
      
      // Calculate relative position to gripper center
      const toObj = nextPos.clone().sub(gripperCenter);
      
      // Project onto axes
      const distSqueeze = toObj.dot(squeezeAxis); // Distance along the open/close line
      const distAlign = toObj.dot(alignAxis);     // Distance "deep" into the gripper
      const distVertical = toObj.y;               // Vertical distance relative to gripper center

      // Check if object is inside the "Grasp Zone"
      // Vertical: +/- 10cm
      const inZoneY = Math.abs(distVertical) < 0.1;
      // Alignment (Depth): +/- 4cm
      const inZoneAlign = Math.abs(distAlign) < 0.04;
      
      let newGripped = isGripped;

      if (inZoneY && inZoneAlign) {
         // Finger Positions relative to center along Squeeze Axis
         // Left Finger (Positive side)
         const fingerLeftPos = fingerOffset;
         const fingerRightPos = -fingerOffset;
         
         const objHalfWidth = obj.width / 2;
         const objLeftEdge = distSqueeze + objHalfWidth;
         const objRightEdge = distSqueeze - objHalfWidth;

         // Check Overlaps
         // Touching Left Finger (Inner Face)?
         // Condition: Object's Left Edge > Finger's Inner Face AND Object Center is to the right of the finger
         // Simplified: Distance check
         const touchingLeft = objLeftEdge > fingerLeftPos;
         const touchingRight = objRightEdge < fingerRightPos;

         if (newGripped) {
            // RELEASE Logic: If gripper opens wider than object width + tolerance
            if (currentAperture > obj.width + 0.02) {
               newGripped = false;
               gripOffset = null;
            }
         } else {
            // INTERACTION Logic
            if (touchingLeft && touchingRight) {
               // DUAL CONTACT -> GRIP
               newGripped = true;
               gripOffset = nextPos.clone().sub(gripperCenter);
               nextVel.set(0,0,0);
               isAnyObjectGripped = true; // Signals to stop the motor
            } else if (touchingLeft) {
               // SINGLE CONTACT LEFT -> PUSH RIGHT (Negative along axis)
               // Push away from the finger
               const pushVec = squeezeAxis.clone().multiplyScalar(-1); 
               // Add velocity impulse
               nextVel.add(pushVec.multiplyScalar(PUSH_FORCE * dt));
               // Positional correction (prevent clipping)
               const overlap = objLeftEdge - fingerLeftPos;
               if (overlap > 0) nextPos.add(pushVec.multiplyScalar(overlap));

            } else if (touchingRight) {
               // SINGLE CONTACT RIGHT -> PUSH LEFT (Positive along axis)
               const pushVec = squeezeAxis.clone().multiplyScalar(1);
               nextVel.add(pushVec.multiplyScalar(PUSH_FORCE * dt));
               const overlap = fingerRightPos - objRightEdge;
               if (overlap > 0) nextPos.add(pushVec.multiplyScalar(overlap));
            }
         }
      } else {
        // If moved out of zone while gripped (unlikely but possible), release?
        // No, if gripped, it follows.
        if (newGripped && currentAperture > obj.width + 0.02) {
           newGripped = false;
           gripOffset = null;
        }
      }

      return { 
        ...obj, 
        position: nextPos, 
        velocity: nextVel, 
        isGripped: newGripped, 
        gripOffset 
      };
    }));

    // Update global blocking state for App.tsx animation loop
    gripperBlocked.current = isAnyObjectGripped;
  });

  return (
    <>
      {isMouseControl && (
        <group>
            <Line points={[[0, 0.02, 0], [localTarget.x, 0.02, localTarget.z]]} color={phase === MouseControlPhase.PLANAR ? "#34d399" : "#4a5568"} lineWidth={1} transparent opacity={0.3} dashed dashScale={20} gapSize={10} />
            <mesh ref={ghostRef} position={[0.5, 0.5, 0.5]} rotation={[Math.PI, 0, 0]}>
              <coneGeometry args={[0.05, 0.1, 16]} />
              <meshBasicMaterial color="#34d399" transparent opacity={0.8} wireframe />
            </mesh>
            <mesh position={[localTarget.x, localTarget.y / 2, localTarget.z]}>
               <cylinderGeometry args={[0.002, 0.002, localTarget.y, 8]} />
               <meshBasicMaterial color={phase === MouseControlPhase.HEIGHT ? "#f472b6" : "#4a5568"} opacity={0.5} transparent />
            </mesh>
            <Html position={[localTarget.x, localTarget.y + 0.1, localTarget.z]} center pointerEvents="none" zIndexRange={[100, 0]}>
              <div className="flex flex-col items-center gap-1 pointer-events-none select-none">
                <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full backdrop-blur-md border shadow-xl whitespace-nowrap transition-colors duration-200 ${phase === MouseControlPhase.PLANAR ? 'bg-emerald-900/90 border-emerald-500 text-emerald-100' : 'bg-pink-900/90 border-pink-500 text-pink-100'}`}>
                    {phase === MouseControlPhase.PLANAR ? <Move className="w-3 h-3" /> : <ArrowUpFromLine className="w-3 h-3" />}
                    <span className="text-xs font-bold font-mono">{phase === MouseControlPhase.PLANAR ? 'Position' : 'Height'}</span>
                </div>
              </div>
            </Html>
        </group>
      )}

      {objects.map(obj => (
        <mesh key={obj.id} position={obj.position} rotation={obj.rotation} castShadow receiveShadow>
          {obj.type === 'box' ? <boxGeometry args={obj.args as [number, number, number]} /> : <cylinderGeometry args={obj.args as [number, number, number, number]} />}
          <meshStandardMaterial color={obj.color} roughness={0.4} />
        </mesh>
      ))}
    </>
  );
};

const Scene: React.FC<SceneProps> = ({ jointState, setJointState, grasps, showGrasps, isMouseControl, onTargetMove, targetPos, gripperBlocked }) => {
  return (
    <div className={`w-full h-full bg-gray-950 rounded-lg overflow-hidden relative border border-gray-800`}>
      <Canvas shadows>
        <PerspectiveCamera makeDefault position={[3.5, 3, 3.5]} fov={40} />
        <OrbitControls makeDefault target={[0, 0, 0]} mouseButtons={isMouseControl ? { LEFT: null as any, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE } : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }} />
        <ambientLight intensity={0.6} />
        <directionalLight position={[2, 5, 2]} intensity={1.5} castShadow shadow-bias={-0.0001} shadow-mapSize={[2048, 2048]} />
        <Environment preset="city" />
        <Floor />
        
        <TableWithBorders />

        <SceneContent isMouseControl={isMouseControl} onTargetMove={onTargetMove} jointState={jointState} gripperBlocked={gripperBlocked} />

        <RobotArm jointState={jointState} setJointState={setJointState} showGrasps={showGrasps} isMouseControl={isMouseControl} targetPos={targetPos} />
        
        {showGrasps && grasps.map((grasp, i) => (
          <group key={i} position={grasp.position} rotation={[grasp.rotation[0], grasp.rotation[1], grasp.rotation[2]]}>
             <mesh position={[0,0,0]} rotation={[Math.PI, 0, 0]}><cylinderGeometry args={[0.005, 0.005, 0.1, 8]} /><meshBasicMaterial color="#4ade80" /></mesh>
             <mesh position={[0.03, -0.05, 0]} rotation={[Math.PI, 0, 0]}><boxGeometry args={[0.01, 0.05, 0.01]} /><meshBasicMaterial color="#4ade80" transparent opacity={0.6}/></mesh>
             <mesh position={[-0.03, -0.05, 0]} rotation={[Math.PI, 0, 0]}><boxGeometry args={[0.01, 0.05, 0.01]} /><meshBasicMaterial color="#4ade80" transparent opacity={0.6}/></mesh>
          </group>
        ))}
      </Canvas>
      <div className="absolute bottom-4 left-4 bg-black/60 backdrop-blur-md text-xs text-gray-300 p-3 rounded-lg border border-gray-700 pointer-events-none select-none z-10">
        {isMouseControl 
          ? <div className="flex flex-col gap-2">
              <p className="text-white font-bold flex items-center gap-2 border-b border-gray-700 pb-1 mb-1"><MousePointer2 className="w-4 h-4 text-emerald-400" /> Mouse Control Active</p>
              <div className="flex items-center gap-2 opacity-90"><span className="bg-emerald-900/80 text-emerald-200 px-1.5 rounded border border-emerald-700 font-mono">LMB</span><span>Set Position &rarr; Set Height</span></div>
              <div className="flex items-center gap-2 opacity-90"><span className="bg-purple-900/80 text-purple-200 px-1.5 rounded border border-purple-700 font-mono">Hold C/V</span><span>Open / Close Gripper</span></div>
            </div>
          : <div className="flex items-center gap-4"><span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gray-500"></span> LMB: Rotate</span><span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gray-500"></span> RMB: Pan</span><span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gray-500"></span> Scroll: Zoom</span></div>
        }
      </div>
    </div>
  );
};

export default Scene;