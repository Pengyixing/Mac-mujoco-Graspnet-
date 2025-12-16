import React, { useState, useEffect, useCallback } from 'react';
import { Layout, BookOpen, MessageSquare, Menu, Github } from 'lucide-react';
import Scene from './components/Scene';
import ControlPanel from './components/ControlPanel';
import SetupGuide from './components/SetupGuide';
import AIChat from './components/AIChat';
import { AppTab, JointState, SimulationStatus, GraspPose } from './types';

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AppTab>(AppTab.SIMULATION);
  const [simulationStatus, setSimulationStatus] = useState<SimulationStatus>(SimulationStatus.IDLE);
  const [jointState, setJointState] = useState<JointState>({
    base: 0,
    shoulder: 0.5,
    elbow: -1.0,
    wrist: 0,
    gripper: 0
  });
  const [grasps, setGrasps] = useState<GraspPose[]>([]);
  const [showGrasps, setShowGrasps] = useState(false);
  
  // Track the target for IK
  const [ikTarget, setIkTarget] = useState<[number, number, number] | null>(null);

  // Keyboard controls for Gripper
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'c') {
        setJointState(prev => ({
          ...prev,
          gripper: prev.gripper > 0.5 ? 0 : 1 // Toggle gripper
        }));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleDetectGrasp = () => {
    setSimulationStatus(SimulationStatus.DETECTING);
    setShowGrasps(false);
    
    setTimeout(() => {
      const newGrasps: GraspPose[] = [
        { position: [0.8, 0.5, 0.8], rotation: [0, 0, 0], score: 0.95 },
        { position: [0.75, 0.5, 0.85], rotation: [0, 0.5, 0], score: 0.88 },
        { position: [0.85, 0.5, 0.75], rotation: [0, -0.5, 0], score: 0.92 },
      ];
      setGrasps(newGrasps);
      setShowGrasps(true);
      setSimulationStatus(SimulationStatus.COMPLETED);
    }, 2000);
  };

  const handleReset = () => {
    setJointState({ base: 0, shoulder: 0.5, elbow: -1.0, wrist: 0, gripper: 0 });
    setShowGrasps(false);
    setSimulationStatus(SimulationStatus.IDLE);
    setIkTarget(null);
  };

  const toggleMouseControl = () => {
    if (simulationStatus === SimulationStatus.MOUSE_CONTROL) {
      setSimulationStatus(SimulationStatus.IDLE);
      setIkTarget(null);
    } else {
      setSimulationStatus(SimulationStatus.MOUSE_CONTROL);
    }
  };

  return (
    <div className="flex flex-col h-screen bg-gray-950 text-gray-200 font-sans">
      {/* Navbar */}
      <header className="flex items-center justify-between px-6 py-4 border-b border-gray-800 bg-gray-900/50 backdrop-blur-md sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-gradient-to-tr from-indigo-500 to-purple-600 rounded flex items-center justify-center font-bold text-white shadow-lg">
            M
          </div>
          <h1 className="text-lg font-bold tracking-tight text-white">
            MuJoCo <span className="text-indigo-400">GraspNet</span> Visualizer
          </h1>
        </div>
        
        <nav className="flex bg-gray-800/50 rounded-lg p-1 border border-gray-700/50">
          <TabButton 
            active={activeTab === AppTab.SIMULATION} 
            onClick={() => setActiveTab(AppTab.SIMULATION)} 
            icon={<Layout className="w-4 h-4" />} 
            label="Simulation" 
          />
          <TabButton 
            active={activeTab === AppTab.GUIDE} 
            onClick={() => setActiveTab(AppTab.GUIDE)} 
            icon={<BookOpen className="w-4 h-4" />} 
            label="Mac Setup Guide" 
          />
          <TabButton 
            active={activeTab === AppTab.ASSISTANT} 
            onClick={() => setActiveTab(AppTab.ASSISTANT)} 
            icon={<MessageSquare className="w-4 h-4" />} 
            label="AI Assistant" 
          />
        </nav>

        <a 
          href="https://gitee.com/chaomingsanhua/manipulator_grasp" 
          target="_blank" 
          rel="noreferrer"
          className="text-gray-400 hover:text-white transition-colors"
        >
          <Github className="w-5 h-5" />
        </a>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 overflow-hidden p-4 relative">
        {activeTab === AppTab.SIMULATION && (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 h-full">
            <div className="lg:col-span-3 h-full rounded-lg overflow-hidden shadow-2xl border border-gray-800 relative">
              <Scene 
                jointState={jointState} 
                setJointState={setJointState}
                grasps={grasps} 
                showGrasps={showGrasps} 
                isMouseControl={simulationStatus === SimulationStatus.MOUSE_CONTROL}
                onTargetMove={setIkTarget}
                targetPos={ikTarget} // Passes the calculated target back down
              />
              
              {/* Overlay Badge */}
              <div className="absolute top-4 right-4 flex flex-col items-end gap-2 pointer-events-none">
                <div className="bg-gray-900/80 backdrop-blur border border-gray-700 px-3 py-1 rounded-full text-xs font-mono text-gray-300">
                  Environment: Digital Twin
                </div>
                {simulationStatus === SimulationStatus.MOUSE_CONTROL && (
                  <div className="bg-indigo-900/80 backdrop-blur border border-indigo-500/50 px-3 py-1 rounded-full text-xs font-bold text-indigo-100 animate-pulse">
                    ● AWE / Mouse Control Active
                  </div>
                )}
                {simulationStatus === SimulationStatus.MOUSE_CONTROL && (
                   <div className="bg-black/60 backdrop-blur text-xs text-white px-2 py-1 rounded border border-gray-700/50">
                      Phase 1: Plane (XZ) | Phase 2: Height (Y)
                   </div>
                )}
                {simulationStatus === SimulationStatus.MOUSE_CONTROL && (
                   <div className="bg-black/60 backdrop-blur text-xs text-white px-2 py-1 rounded border border-gray-700/50">
                      Press 'C' to toggle Gripper
                   </div>
                )}
              </div>
            </div>
            <div className="lg:col-span-1 h-full">
               <ControlPanel 
                  jointState={jointState} 
                  setJointState={setJointState} 
                  status={simulationStatus}
                  onDetectGrasp={handleDetectGrasp}
                  onReset={handleReset}
                  onToggleMouseControl={toggleMouseControl}
               />
            </div>
          </div>
        )}

        {activeTab === AppTab.GUIDE && (
          <div className="h-full overflow-y-auto">
            <SetupGuide />
          </div>
        )}

        {activeTab === AppTab.ASSISTANT && (
          <div className="max-w-3xl mx-auto h-full pt-4">
            <AIChat />
            <div className="mt-4 text-center text-xs text-gray-500">
              The AI is context-aware of the MuJoCo/GraspNet project requirements.
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

const TabButton: React.FC<{active: boolean, onClick: () => void, icon: React.ReactNode, label: string}> = ({ active, onClick, icon, label }) => (
  <button
    onClick={onClick}
    className={`
      flex items-center gap-2 px-4 py-1.5 rounded-md text-sm font-medium transition-all
      ${active 
        ? 'bg-gray-700 text-white shadow-sm' 
        : 'text-gray-400 hover:text-white hover:bg-gray-700/50'}
    `}
  >
    {icon}
    <span>{label}</span>
  </button>
);

export default App;