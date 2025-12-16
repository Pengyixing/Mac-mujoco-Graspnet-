export enum AppTab {
  SIMULATION = 'SIMULATION',
  GUIDE = 'GUIDE',
  ASSISTANT = 'ASSISTANT'
}

export interface JointState {
  base: number;
  shoulder: number;
  elbow: number;
  wrist: number;
  gripper: number; // 0 = open, 1 = closed
}

export interface Message {
  role: 'user' | 'model';
  text: string;
  isError?: boolean;
}

export enum SimulationStatus {
  IDLE = 'IDLE',
  DETECTING = 'DETECTING',
  PLANNING = 'PLANNING',
  EXECUTING = 'EXECUTING',
  COMPLETED = 'COMPLETED',
  MOUSE_CONTROL = 'MOUSE_CONTROL' // New mode for AWE/Mouse control
}

export enum MouseControlPhase {
  PLANAR = 'PLANAR', // Step 1: Moving in X-Z plane
  HEIGHT = 'HEIGHT'  // Step 2: Moving in Y axis
}

export interface GraspPose {
  position: [number, number, number];
  rotation: [number, number, number];
  score: number;
}