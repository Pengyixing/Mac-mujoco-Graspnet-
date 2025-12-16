import React, { useRef, useState, useEffect } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, Grid, Environment, ContactShadows, PerspectiveCamera, Html, Line, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import RobotArm from './RobotArm';
import { JointState, GraspPose, MouseControlPhase } from '../types';
import { MousePointer2, Move, ArrowUpFromLine, CheckCircle2, Box as BoxIcon } from 'lucide-react';

interface SceneProps {
  jointState: JointState;
  setJointState: React.Dispatch<React.SetStateAction<JointState>>;
  grasps: GraspPose[];
  showGrasps: boolean;
  isMouseControl: boolean;
  onTargetMove: (target: [number, number, number]) => void;
  targetPos: [number, number, number] | null;
}

interface SimObject {
  id: number;
  type: 'box' | 'cylinder';
  position: THREE.Vector3;
  rotation: THREE.Euler;
  color: string;
  args: any[]; // Geometry args
  velocity: THREE.Vector3; // Physics state
}

// Shader for the blue checkerboard floor
const Floor: React.FC = () => {
  return (
    // Floor positioned at -0.85 to match the bottom of the table legs (table surface at 0)
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.85, 0]} receiveShadow>
      <planeGeometry args={[20, 20]} />
      <meshStandardMaterial color="#1e3a8a" roughness={0.8} />
      <Grid 
        position={[0, 0, 0.01]} 
        args={[20, 20]} 
        cellSize={1} 
        cellThickness={1.5} 
        cellColor="#172554" 
        sectionSize={5} 
        sectionThickness={2} 
        sectionColor="#60a5fa" 
        fadeDistance={25}
        infiniteGrid
      />
    </mesh>
  );
};

// Inner component to handle 3D Logic & Events
const SceneContent: React.FC<{ 
  isMouseControl: boolean; 
  onTargetMove: (target: [number, number, number]) => void;
  jointState: JointState;
}> = ({ isMouseControl, onTargetMove, jointState }) => {
  const { camera, raycaster, pointer, scene, gl } = useThree();
  
  // State for the 2-phase control
  const [phase, setPhase] = useState<MouseControlPhase>(MouseControlPhase.PLANAR);
  const [localTarget, setLocalTarget] = useState<THREE.Vector3>(new THREE.Vector3(0.5, 0.5, 0.5));
  
  // --- Multi-Object Simulation State ---
  const [objects, setObjects] = useState<SimObject[]>([
    { 
      id: 1, 
      type: 'box', 
      position: new THREE.Vector3(0.6, 0.2, 0.4), // Start slightly higher
      rotation: new THREE.Euler(0, 0, 0),
      color: '#ec4899', // Pink
      args: [0.15, 0.15, 0.15],
      velocity: new THREE.Vector3(0, 0, 0)
    },
    { 
      id: 2, 
      type: 'cylinder', 
      position: new THREE.Vector3(0.9, 0.2, 0.6), 
      rotation: new THREE.Euler(0, 0, Math.PI / 2), 
      color: '#facc15', // Yellow
      args: [0.04, 0.04, 0.25, 32],
      velocity: new THREE.Vector3(0, 0, 0)
    },
    { 
      id: 3, 
      type: 'box', 
      position: new THREE.Vector3(0.5, 0.2, 0.7), 
      rotation: new THREE.Euler(0, 0.5, 0),
      color: '#3b82f6', // Blue
      args: [0.15, 0.15, 0.15],
      velocity: new THREE.Vector3(0, 0, 0)
    }
  ]);

  const [grippedObjectId, setGrippedObjectId] = useState<number | null>(null);
  const ghostRef = useRef<THREE.Mesh>(null);

  // Plane for planar movement (XZ) - y=0 (Table Surface)
  const planeY = 0;

  useEffect(() => {
    if (isMouseControl) {
      setPhase(MouseControlPhase.PLANAR);
    }
  }, [isMouseControl]);

  // Handle Grasping & Physics Logic
  useFrame((state, delta) => {
    // 1. Grasping Logic (Magnetic)
    let currentGrippedId = grippedObjectId;
    
    // Try to Grip
    if (jointState.gripper > 0.5 && grippedObjectId === null) {
      // Find closest object
      let closestId = null;
      let minDist = 0.25; // Grasp threshold

      objects.forEach(obj => {
        const dist = localTarget.distanceTo(obj.position);
        if (dist < minDist) {
          minDist = dist;
          closestId = obj.id;
        }
      });

      if (closestId !== null) {
        setGrippedObjectId(closestId);
        currentGrippedId = closestId;
      }
    } 
    // Release Grip
    else if (jointState.gripper < 0.5 && grippedObjectId !== null) {
      setGrippedObjectId(null);
      currentGrippedId = null;
    }

    // 2. Update Objects (Physics or Follow Grip)
    setObjects(prevObjects => prevObjects.map(obj => {
      // Case A: Object is Gripped
      if (obj.id === currentGrippedId) {
        return {
          ...obj,
          velocity: new THREE.Vector3(0, 0, 0), // Reset velocity while holding
          position: localTarget.clone(),
          rotation: obj.rotation // Keep rotation or align? Keeping is simpler
        };
      }

      // Case B: Object is Free (Apply Gravity)
      // Calculate resting height (half height or radius)
      let restingHeight = 0;
      if (obj.type === 'box') {
        restingHeight = obj.args[1] / 2; // half y-size
      } else {
        // cylinder lying down
        restingHeight = obj.args[0]; // radius
      }

      // Simple Euler Integration
      const gravity = 9.81;
      let newVy = obj.velocity.y - gravity * delta;
      let newY = obj.position.y + newVy * delta;

      // Floor Collision
      if (newY < restingHeight) {
        newY = restingHeight;
        newVy = 0; // Stop
        // Could add bounce here if desired: newVy = -newVy * 0.3
      }

      return {
        ...obj,
        velocity: new THREE.Vector3(0, newVy, 0),
        position: new THREE.Vector3(obj.position.x, newY, obj.position.z)
      };
    }));
  });

  // Mouse Control Event Listeners
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (!isMouseControl) return;
      if (e.button !== 0) return; 

      if (phase === MouseControlPhase.PLANAR) {
        setPhase(MouseControlPhase.HEIGHT);
      } else {
        setPhase(MouseControlPhase.PLANAR);
      }
    };

    const canvas = gl.domElement;
    canvas.addEventListener('mousedown', handleClick);
    return () => canvas.removeEventListener('mousedown', handleClick);
  }, [isMouseControl, phase, gl.domElement]);

  // Update Target Logic
  useFrame((state) => {
    if (!isMouseControl) return;

    let newPos = localTarget.clone();

    if (phase === MouseControlPhase.PLANAR) {
      state.raycaster.setFromCamera(state.pointer, state.camera);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
      const intersect = new THREE.Vector3();
      state.raycaster.ray.intersectPlane(plane, intersect);
      
      if (intersect) {
        const maxReach = 2.8;
        const currentReach = Math.sqrt(intersect.x * intersect.x + intersect.z * intersect.z);
        
        if (currentReach > maxReach) {
           const ratio = maxReach / currentReach;
           intersect.x *= ratio;
           intersect.z *= ratio;
        }
        newPos.set(intersect.x, localTarget.y, intersect.z);
      }
    } else {
      const screenY = state.pointer.y; 
      const minH = 0.02;
      const maxH = 1.5;
      const normalizedY = (screenY + 1) / 2;
      newPos.y = minH + normalizedY * (maxH - minH);
    }

    setLocalTarget(newPos);
    onTargetMove([newPos.x, newPos.y, newPos.z]);

    // Update Ghost Visuals
    if (ghostRef.current) {
      ghostRef.current.position.copy(newPos);
      const scale = 1 + Math.sin(state.clock.elapsedTime * 10) * 0.1;
      ghostRef.current.scale.set(scale, scale, scale);
      const material = ghostRef.current.material as THREE.MeshBasicMaterial;
      material.color.set(phase === MouseControlPhase.PLANAR ? '#34d399' : '#f472b6');
    }
  });

  return (
    <>
      {/* Ghost Target Marker */}
      {isMouseControl && (
        <group>
            <Line
              points={[[0, 0.02, 0], [localTarget.x, 0.02, localTarget.z]]}
              color={phase === MouseControlPhase.PLANAR ? "#34d399" : "#4a5568"}
              lineWidth={1}
              opacity={0.3}
              transparent
              dashed={true}
              dashScale={20}
              gapSize={10}
            />
            {/* Target Indicator */}
            <mesh ref={ghostRef} position={[0.5, 0.5, 0.5]} rotation={[Math.PI, 0, 0]}>
              <coneGeometry args={[0.05, 0.1, 16]} />
              <meshBasicMaterial color="#34d399" transparent opacity={0.8} wireframe={true} />
            </mesh>
             
            {/* Height Reference Line */}
            <mesh position={[localTarget.x, localTarget.y / 2, localTarget.z]}>
               <cylinderGeometry args={[0.002, 0.002, localTarget.y, 8]} />
               <meshBasicMaterial color={phase === MouseControlPhase.HEIGHT ? "#f472b6" : "#4a5568"} opacity={0.5} transparent />
            </mesh>

            {/* Floor Spot Marker */}
             <mesh position={[localTarget.x, 0.01, localTarget.z]} rotation={[-Math.PI/2, 0, 0]}>
               <ringGeometry args={[0.05, 0.1, 32]} />
               <meshBasicMaterial color={phase === MouseControlPhase.PLANAR ? "#34d399" : "#4a5568"} opacity={0.8} transparent side={THREE.DoubleSide} />
            </mesh>
            
            <Html position={[localTarget.x, localTarget.y + 0.1, localTarget.z]} center pointerEvents="none" zIndexRange={[100, 0]}>
              <div className="flex flex-col items-center gap-1 pointer-events-none select-none">
                <div className={`
                    flex items-center gap-2 px-3 py-1.5 rounded-full backdrop-blur-md border shadow-xl
                    whitespace-nowrap transition-colors duration-200
                    ${phase === MouseControlPhase.PLANAR 
                      ? 'bg-emerald-900/90 border-emerald-500 text-emerald-100' 
                      : 'bg-pink-900/90 border-pink-500 text-pink-100'}
                  `}>
                    {phase === MouseControlPhase.PLANAR ? <Move className="w-3 h-3" /> : <ArrowUpFromLine className="w-3 h-3" />}
                    <span className="text-xs font-bold font-mono">
                      {phase === MouseControlPhase.PLANAR ? 'Position' : 'Height'}
                    </span>
                </div>
              </div>
            </Html>
        </group>
      )}

      {/* RENDER OBJECTS */}
      {objects.map(obj => (
        <mesh 
          key={obj.id}
          position={obj.position} 
          rotation={obj.rotation}
          castShadow 
          receiveShadow
        >
          {obj.type === 'box' ? (
            <boxGeometry args={obj.args as [number, number, number]} />
          ) : (
            <cylinderGeometry args={obj.args as [number, number, number, number]} />
          )}
          <meshStandardMaterial color={obj.color} roughness={0.4} />
        </mesh>
      ))}
    </>
  );
};

const Scene: React.FC<SceneProps> = ({ jointState, setJointState, grasps, showGrasps, isMouseControl, onTargetMove, targetPos }) => {
  return (
    <div className={`w-full h-full bg-gray-950 rounded-lg overflow-hidden relative border border-gray-800`}>
      <Canvas shadows>
        <PerspectiveCamera makeDefault position={[3.5, 3, 3.5]} fov={40} />
        
        <OrbitControls 
          makeDefault 
          target={[0, 0, 0]} 
          mouseButtons={isMouseControl ? {
            LEFT: null as any, 
            MIDDLE: THREE.MOUSE.DOLLY,
            RIGHT: THREE.MOUSE.ROTATE
          } : {
            LEFT: THREE.MOUSE.ROTATE,
            MIDDLE: THREE.MOUSE.DOLLY,
            RIGHT: THREE.MOUSE.PAN
          }}
        />
        
        <ambientLight intensity={0.6} />
        <directionalLight 
          position={[2, 5, 2]} 
          intensity={1.5} 
          castShadow 
          shadow-bias={-0.0001}
          shadow-mapSize={[2048, 2048]}
        />
        <Environment preset="city" />

        {/* --- SCENE ENVIRONMENT --- */}
        
        {/* Blue Checkerboard Floor */}
        <Floor />

        {/* Optical Table Structure */}
        {/* Adjusted position so surface is at y=0. Box height 0.1, center -0.05 */}
        <group position={[0.5, -0.05, 0.5]}>
           {/* Main Table Top (Grey) - Doubled area approx */}
           <mesh position={[0, 0, 0]} receiveShadow>
              <boxGeometry args={[4, 0.1, 2.5]} />
              <meshStandardMaterial color="#94a3b8" roughness={0.5} metalness={0.1} />
           </mesh>
           {/* Table Pattern (Dots) */}
           <Grid 
              position={[0, 0.051, 0]} 
              args={[4, 2.5]} 
              cellSize={0.1} 
              cellThickness={1} 
              cellColor="#64748b" 
              sectionSize={0.5} 
              sectionThickness={1} 
              sectionColor="#475569" 
              fadeDistance={10} 
           />

           {/* Green Mat Area - Distinct Zone */}
           <mesh position={[1.2, 0.06, 0]} receiveShadow>
              <boxGeometry args={[1.2, 0.02, 2.0]} />
              <meshStandardMaterial color="#22c55e" roughness={0.8} />
           </mesh>

           {/* Table Legs */}
           <mesh position={[-1.8, -0.4, -1.1]}>
             <boxGeometry args={[0.1, 0.8, 0.1]} />
             <meshStandardMaterial color="#334155" />
           </mesh>
           <mesh position={[1.8, -0.4, -1.1]}>
             <boxGeometry args={[0.1, 0.8, 0.1]} />
             <meshStandardMaterial color="#334155" />
           </mesh>
           <mesh position={[-1.8, -0.4, 1.1]}>
             <boxGeometry args={[0.1, 0.8, 0.1]} />
             <meshStandardMaterial color="#334155" />
           </mesh>
           <mesh position={[1.8, -0.4, 1.1]}>
             <boxGeometry args={[0.1, 0.8, 0.1]} />
             <meshStandardMaterial color="#334155" />
           </mesh>
        </group>

        <SceneContent 
          isMouseControl={isMouseControl} 
          onTargetMove={onTargetMove} 
          jointState={jointState} 
        />

        <RobotArm 
           jointState={jointState} 
           setJointState={setJointState}
           showGrasps={showGrasps} 
           isMouseControl={isMouseControl}
           targetPos={targetPos}
        />
        
        {/* Grasp Visualizations */}
        {showGrasps && grasps.map((grasp, i) => (
          <group key={i} position={grasp.position} rotation={[grasp.rotation[0], grasp.rotation[1], grasp.rotation[2]]}>
             <mesh position={[0,0,0]} rotation={[Math.PI, 0, 0]}>
               <cylinderGeometry args={[0.005, 0.005, 0.1, 8]} /> 
               <meshBasicMaterial color="#4ade80" />
             </mesh>
             <mesh position={[0.03, -0.05, 0]} rotation={[Math.PI, 0, 0]}>
                <boxGeometry args={[0.01, 0.05, 0.01]} />
                <meshBasicMaterial color="#4ade80" transparent opacity={0.6}/>
             </mesh>
             <mesh position={[-0.03, -0.05, 0]} rotation={[Math.PI, 0, 0]}>
                <boxGeometry args={[0.01, 0.05, 0.01]} />
                <meshBasicMaterial color="#4ade80" transparent opacity={0.6}/>
             </mesh>
          </group>
        ))}

      </Canvas>
      
      <div className="absolute bottom-4 left-4 bg-black/60 backdrop-blur-md text-xs text-gray-300 p-3 rounded-lg border border-gray-700 pointer-events-none select-none z-10">
        {isMouseControl 
          ? <div className="flex flex-col gap-2">
              <p className="text-white font-bold flex items-center gap-2 border-b border-gray-700 pb-1 mb-1">
                 <MousePointer2 className="w-4 h-4 text-emerald-400" />
                 Mouse Control Active
              </p>
              <div className="flex items-center gap-2 opacity-90">
                 <span className="bg-emerald-900/80 text-emerald-200 px-1.5 rounded border border-emerald-700 font-mono">LMB</span>
                 <span>Set Position &rarr; Set Height</span>
              </div>
              <div className="flex items-center gap-2 opacity-90">
                 <span className="bg-purple-900/80 text-purple-200 px-1.5 rounded border border-purple-700 font-mono">Key 'C'</span>
                 <span>Toggle Gripper ({jointState.gripper > 0.5 ? 'Closed' : 'Open'})</span>
              </div>
            </div>
          : <div className="flex items-center gap-4">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gray-500"></span> LMB: Rotate</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gray-500"></span> RMB: Pan</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gray-500"></span> Scroll: Zoom</span>
            </div>
        }
      </div>
    </div>
  );
};

export default Scene;