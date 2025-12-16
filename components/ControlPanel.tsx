import React from 'react';
import { JointState, SimulationStatus } from '../types';
import { Play, RotateCcw, Box, BrainCircuit, Hand, MousePointer2 } from 'lucide-react';

interface ControlPanelProps {
  jointState: JointState;
  setJointState: React.Dispatch<React.SetStateAction<JointState>>;
  status: SimulationStatus;
  onDetectGrasp: () => void;
  onReset: () => void;
  onToggleMouseControl: () => void;
}

const ControlPanel: React.FC<ControlPanelProps> = ({ 
  jointState, 
  setJointState, 
  status, 
  onDetectGrasp, 
  onReset,
  onToggleMouseControl
}) => {
  
  const handleSliderChange = (joint: keyof JointState, value: number) => {
    // Only allow manual sliding if NOT in mouse control mode (to prevent conflict)
    if (status !== SimulationStatus.MOUSE_CONTROL) {
      setJointState(prev => ({ ...prev, [joint]: value }));
    }
  };

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-lg p-4 space-y-6 h-full overflow-y-auto">
      <div>
        <h3 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-4 flex items-center gap-2">
           <Hand className="w-4 h-4" /> Robot Control
        </h3>
        
        {/* Mode Switcher */}
        <button
          onClick={onToggleMouseControl}
          className={`w-full mb-6 flex items-center justify-between p-3 rounded-lg border transition-all ${
            status === SimulationStatus.MOUSE_CONTROL
              ? 'bg-indigo-600 border-indigo-500 text-white shadow-[0_0_15px_rgba(79,70,229,0.5)]'
              : 'bg-gray-800 border-gray-700 text-gray-300 hover:bg-gray-750'
          }`}
        >
          <div className="flex items-center gap-2">
            <MousePointer2 className="w-5 h-5" />
            <div className="text-left">
              <div className="text-sm font-bold">AWE / Mouse Control</div>
              <div className="text-[10px] opacity-80">Teleoperation Mode</div>
            </div>
          </div>
          <div className={`w-3 h-3 rounded-full ${status === SimulationStatus.MOUSE_CONTROL ? 'bg-green-400 animate-pulse' : 'bg-gray-600'}`} />
        </button>

        <div className={`space-y-4 transition-opacity duration-300 ${status === SimulationStatus.MOUSE_CONTROL ? 'opacity-50 pointer-events-none grayscale' : 'opacity-100'}`}>
          <JointSlider 
            label="Base Rotation (J1)" 
            value={jointState.base} 
            min={-3.14} max={3.14} 
            onChange={(v) => handleSliderChange('base', v)} 
          />
          <JointSlider 
            label="Shoulder (J2)" 
            value={jointState.shoulder} 
            min={-1.5} max={1.5} 
            onChange={(v) => handleSliderChange('shoulder', v)} 
          />
          <JointSlider 
            label="Elbow (J3)" 
            value={jointState.elbow} 
            min={-2.5} max={2.5} 
            onChange={(v) => handleSliderChange('elbow', v)} 
          />
          <JointSlider 
            label="Wrist (J4)" 
            value={jointState.wrist} 
            min={-3.14} max={3.14} 
            onChange={(v) => handleSliderChange('wrist', v)} 
          />
        </div>
      </div>

      <div className="border-t border-gray-800 pt-6">
        <h3 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-4 flex items-center gap-2">
          <BrainCircuit className="w-4 h-4" /> GraspNet Simulation
        </h3>
        
        <div className="bg-gray-800 p-3 rounded text-xs text-gray-400 mb-4">
          Simulates the inference step of GraspNet-1Billion. 
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button 
            onClick={onDetectGrasp}
            disabled={status === SimulationStatus.DETECTING || status === SimulationStatus.MOUSE_CONTROL}
            className={`
              flex flex-col items-center justify-center p-3 rounded-lg border transition-all
              ${status === SimulationStatus.DETECTING 
                ? 'bg-indigo-900/50 border-indigo-700 text-indigo-300' 
                : 'bg-gray-800 border-gray-700 text-white hover:bg-indigo-600 hover:border-indigo-500'}
              disabled:opacity-50 disabled:cursor-not-allowed
            `}
          >
            <Box className={`w-6 h-6 mb-2 ${status === SimulationStatus.DETECTING ? 'animate-pulse' : ''}`} />
            <span className="text-xs font-semibold">
              {status === SimulationStatus.DETECTING ? 'Running Inference...' : 'Detect Grasps'}
            </span>
          </button>

          <button 
            onClick={onReset}
            className="flex flex-col items-center justify-center p-3 rounded-lg bg-gray-800 border border-gray-700 text-white hover:bg-gray-700 transition-all"
          >
            <RotateCcw className="w-6 h-6 mb-2 text-gray-400" />
            <span className="text-xs font-semibold">Reset Scene</span>
          </button>
        </div>
      </div>
    </div>
  );
};

const JointSlider: React.FC<{label: string, value: number, min: number, max: number, onChange: (v: number) => void}> = ({ label, value, min, max, onChange }) => (
  <div className="space-y-1">
    <div className="flex justify-between text-xs text-gray-500">
      <span>{label}</span>
      <span className="font-mono">{value.toFixed(2)} rad</span>
    </div>
    <input 
      type="range" 
      min={min} max={max} step={0.01} 
      value={value} 
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full h-1.5 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
    />
  </div>
);

export default ControlPanel;