import React, { useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { Group } from 'three';
import * as THREE from 'three';
import { JointState } from '../types';

interface RobotArmProps {
  jointState: JointState;
  setJointState?: React.Dispatch<React.SetStateAction<JointState>>;
  showGrasps: boolean;
  isMouseControl?: boolean;
  targetPos?: [number, number, number] | null; 
}

// Robot Geometry Constants
// BASE_HEIGHT: Base Cylinder (0.1) + Base Group offset (0.1) + Shoulder Height (0.2) = 0.4 visual height to shoulder pivot
const BASE_HEIGHT = 0.4; 
const L1 = 1.5; // Upper arm length
const L2 = 1.4; // Forearm length

// GRIPPER OFFSET: 
// Distance from Wrist Joint center to the Tip of the fingers when pointing down
// Wrist housing (0.15) + Gripper Base (0.15) + Finger length (0.2) = 0.5
const L_GRIPPER_TIP_OFFSET = 0.5; 

// Utility for shortest path angle interpolation
const lerpAngle = (start: number, end: number, t: number) => {
  let diff = end - start;
  // Wrap difference to -PI to PI
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  return start + diff * t;
};

// IK Solver for Vertical Grasp (Top-Down)
const solveIK = (tipTarget: THREE.Vector3): Partial<JointState> | null => {
  
  // 1. Calculate Base Rotation (J1)
  // Align the robot's reaching plane to the target
  const dx = tipTarget.x;
  const dz = tipTarget.z;
  // Local -X is the reaching direction
  const baseAngle = Math.atan2(dz, -dx);

  // 2. Wrist Position Calculation
  // For a VERTICAL grasp, the wrist pivot (J4) must be directly ABOVE the target tip.
  // Wrist Pos = Target Pos + [0, Offset, 0]
  
  // Horizontal distance to wrist (same as to tip, since it's directly above)
  const r_wrist = Math.sqrt(dx*dx + dz*dz);
  
  // Vertical position of wrist relative to Shoulder Pivot
  const targetWristY = tipTarget.y + L_GRIPPER_TIP_OFFSET;
  const wristY = targetWristY - BASE_HEIGHT;

  // 3. Solve Planar 2-Link IK (Shoulder & Elbow)
  // Triangle sides: L1, L2, D (dist to wrist)
  const D = Math.sqrt(r_wrist*r_wrist + wristY*wristY);
  const maxReach = L1 + L2 - 0.01;
  const clampedD = Math.min(D, maxReach);

  // Law of Cosines for Alpha (Shoulder internal angle)
  const cosAlpha = (L1*L1 + clampedD*clampedD - L2*L2) / (2 * L1 * clampedD);
  const alpha = Math.acos(Math.max(-1, Math.min(1, cosAlpha)));
  
  // Angle of the virtual line to wrist relative to horizontal
  const thetaH = Math.atan2(wristY, r_wrist);
  
  // Shoulder Angle (J2)
  // 0 is Up. Positive rotates forward (down).
  // Angle from Up = (PI/2 - thetaH) - alpha
  const shoulderAngle = (Math.PI / 2) - (thetaH + alpha); 

  // Law of Cosines for Beta (Elbow internal angle)
  const cosBeta = (L1*L1 + L2*L2 - clampedD*clampedD) / (2 * L1 * L2);
  const beta = Math.acos(Math.max(-1, Math.min(1, cosBeta)));
  
  // Elbow Angle (J3)
  // 0 is Straight. 
  const elbowAngle = Math.PI - beta; 

  // 4. Wrist Compensation (J4)
  // We want the Gripper to point vertically DOWN (World -Y).
  // In this chain, 0 rotation means the segments align.
  // If J2=0, J3=0, J4=0, the arm points straight UP.
  // To point straight DOWN, the sum of angles J2 + J3 + J4 should be PI (180 deg).
  const wristAngle = Math.PI - (shoulderAngle + elbowAngle);

  return {
    base: baseAngle,
    shoulder: shoulderAngle,
    elbow: elbowAngle,
    wrist: wristAngle
  };
};

const RobotArm: React.FC<RobotArmProps> = ({ jointState, setJointState, showGrasps, isMouseControl, targetPos }) => {
  const baseRef = useRef<Group>(null);
  const shoulderRef = useRef<Group>(null);
  const elbowRef = useRef<Group>(null);
  const wristRef = useRef<Group>(null);
  const fingerLeftRef = useRef<THREE.Mesh>(null);
  const fingerRightRef = useRef<THREE.Mesh>(null);

  const targetJoints = useRef<JointState>({ ...jointState });

  useEffect(() => {
    if (isMouseControl && targetPos) {
       const vec = new THREE.Vector3(targetPos[0], targetPos[1], targetPos[2]);
       const solution = solveIK(vec);
       if (solution) {
         targetJoints.current = { ...targetJoints.current, ...solution };
         if (setJointState) {
            setJointState(prev => ({ ...prev, ...solution }));
         }
       }
    } else {
       targetJoints.current = { ...jointState };
    }
  }, [targetPos, isMouseControl, jointState, setJointState]);

  useFrame((state, delta) => {
    const t = 15 * delta;
    // Use lerpAngle for rotations to prevent wrapping issues (spinning 360 deg)
    if (baseRef.current) baseRef.current.rotation.y = lerpAngle(baseRef.current.rotation.y, targetJoints.current.base, t);
    if (shoulderRef.current) shoulderRef.current.rotation.z = lerpAngle(shoulderRef.current.rotation.z, targetJoints.current.shoulder, t);
    if (elbowRef.current) elbowRef.current.rotation.z = lerpAngle(elbowRef.current.rotation.z, targetJoints.current.elbow, t);
    if (wristRef.current) wristRef.current.rotation.z = lerpAngle(wristRef.current.rotation.z, targetJoints.current.wrist, t);
    
    // Gripper Animation
    const gripperState = jointState.gripper; 
    // Increased max width to 0.07 (Total 14cm) for larger objects
    const currentPos = THREE.MathUtils.lerp(0.07, 0.0, gripperState); 
    
    // Fingers move inwards
    if (fingerLeftRef.current) fingerLeftRef.current.position.z = THREE.MathUtils.lerp(fingerLeftRef.current.position.z, currentPos, t);
    if (fingerRightRef.current) fingerRightRef.current.position.z = THREE.MathUtils.lerp(fingerRightRef.current.position.z, -currentPos, t);
  });

  // Styles matching UR Robots (White/Grey with Blue caps)
  const linkColor = "#f8fafc"; // White/Light Grey
  const jointColor = "#1e293b"; // Dark Slate (Simulation Grey)
  const accentColor = "#60a5fa"; // Blue Caps

  return (
    <group position={[0, 0, 0]}>
      {/* Base Pedestal */}
      <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.3, 0.35, 0.1, 32]} />
        <meshStandardMaterial color={jointColor} />
      </mesh>

      {/* Rotating Base (J1) */}
      <group ref={baseRef} position={[0, 0.1, 0]}>
        {/* Base Motor Housing */}
        <mesh position={[0, 0.1, 0]} castShadow>
          <cylinderGeometry args={[0.25, 0.25, 0.2, 32]} />
          <meshStandardMaterial color={accentColor} />
        </mesh>
        <mesh position={[0, 0.1, 0]}>
           <cylinderGeometry args={[0.26, 0.26, 0.05, 32]} />
           <meshStandardMaterial color={jointColor} />
        </mesh>

        {/* Shoulder Joint (J2) */}
        <group ref={shoulderRef} position={[0, 0.2, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.22, 0.22, 0.35, 32]} />
            <meshStandardMaterial color={accentColor} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.1, 0.1, 0.36, 32]} />
            <meshStandardMaterial color={jointColor} />
          </mesh>
          
          {/* Upper Arm Link */}
          <mesh position={[0, 0.75, 0]} castShadow>
            <cylinderGeometry args={[0.12, 0.12, L1, 32]} />
            <meshStandardMaterial color={linkColor} />
          </mesh>

          {/* Elbow Joint (J3) */}
          <group ref={elbowRef} position={[0, L1, 0]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.18, 0.18, 0.3, 32]} />
              <meshStandardMaterial color={accentColor} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
               <cylinderGeometry args={[0.1, 0.1, 0.31, 32]} />
               <meshStandardMaterial color={jointColor} />
            </mesh>

            {/* Forearm Link */}
            <mesh position={[0, 0.7, 0]} castShadow>
              <cylinderGeometry args={[0.1, 0.1, L2, 32]} />
              <meshStandardMaterial color={linkColor} />
            </mesh>

            {/* Wrist Joint (J4) */}
            <group ref={wristRef} position={[0, L2, 0]}>
              <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.12, 0.12, 0.25, 32]} />
                <meshStandardMaterial color={accentColor} />
              </mesh>

              {/* End Effector / Parallel Gripper */}
              <group position={[0, 0.15, 0]}>
                 {/* Gripper Base (Black Box) */}
                 <mesh position={[0, 0.08, 0]} castShadow>
                   <boxGeometry args={[0.12, 0.16, 0.25]} />
                   <meshStandardMaterial color="#111827" />
                 </mesh>
                 
                 {/* Rails */}
                 <mesh position={[0, 0.16, 0]} rotation={[0,0,Math.PI/2]}>
                    <cylinderGeometry args={[0.01, 0.01, 0.2, 16]} />
                    <meshStandardMaterial color="#9ca3af" />
                 </mesh>

                 {/* Fingers */}
                 <group position={[0, 0.25, 0]}> 
                    {/* Left Finger */}
                    <mesh ref={fingerLeftRef} position={[0, 0, 0.04]} castShadow>
                       <boxGeometry args={[0.04, 0.2, 0.02]} />
                       <meshStandardMaterial color="#374151" />
                       <mesh position={[0.02, 0.08, -0.01]}>
                          <boxGeometry args={[0.02, 0.04, 0.01]} />
                          <meshStandardMaterial color="#ef4444" />
                       </mesh>
                    </mesh>
                    
                    {/* Right Finger */}
                    <mesh ref={fingerRightRef} position={[0, 0, -0.04]} castShadow>
                        <boxGeometry args={[0.04, 0.2, 0.02]} />
                        <meshStandardMaterial color="#374151" />
                         <mesh position={[0.02, 0.08, 0.01]}>
                          <boxGeometry args={[0.02, 0.04, 0.01]} />
                          <meshStandardMaterial color="#ef4444" />
                       </mesh>
                    </mesh>
                 </group>
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
};

export default RobotArm;