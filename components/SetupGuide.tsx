import React from 'react';
import { Terminal, Copy, AlertTriangle, CheckCircle, Cpu } from 'lucide-react';

const SetupGuide: React.FC = () => {
  return (
    <div className="max-w-4xl mx-auto p-6 space-y-8 animate-in fade-in duration-500">
      <div className="bg-blue-900/20 border border-blue-800 rounded-lg p-6">
        <h2 className="text-xl font-bold text-blue-100 flex items-center gap-2">
          <Cpu className="w-5 h-5" />
          macOS (Apple Silicon) Setup Strategy
        </h2>
        <p className="text-blue-200 mt-2 text-sm leading-relaxed">
          Running <strong>GraspNet</strong> and <strong>MuJoCo</strong> on M1/M2/M3 chips requires careful dependency management because official GraspNet CUDA extensions do not run natively on Metal (GPU). We recommend using a Conda environment with CPU fallback for PointNet++ modules, or utilizing a Docker container if you need exact reproducibility of the Linux environment.
        </p>
      </div>

      <div className="space-y-6">
        <Step 
          number={1} 
          title="Install Miniforge (Conda)" 
          desc="Use Miniforge for better Apple Silicon support than standard Anaconda."
          code="brew install miniforge"
        />
        
        <Step 
          number={2} 
          title="Create Environment & Install MuJoCo" 
          desc="MuJoCo is now available via pip and supports macOS ARM64 natively."
          code={`conda create -n graspnet python=3.9\nconda activate graspnet\npip install mujoco\npip install mujoco-python-viewer`}
        />

        <Step 
          number={3} 
          title="Clone the Repository" 
          desc="Clone the modified repository that supports the simulation environment."
          code={`git clone https://gitee.com/chaomingsanhua/manipulator_grasp.git\ncd manipulator_grasp`}
        />

        <Step 
          number={4} 
          title="Install Dependencies (The Tricky Part)" 
          desc="GraspNet requires 'pointnet2' custom ops. On Mac, you may need to compile these from source or use a pure PyTorch implementation if available. If compilation fails, use the 'Official Docker' method."
          code={`pip install -r requirements.txt\n# Note: If 'pointnet2_ops' fails:\n# Try finding a CPU-only fork or comment out CUDA specific lines for inference testing.`}
          warning="Compilation of CUDA kernels will fail on macOS. You must use CPU-compatible versions of the geometric layers or run in a Linux Docker container with emulation (slow)."
        />
      </div>

      <div className="bg-gray-800 rounded-lg p-6 border border-gray-700">
        <h3 className="text-lg font-semibold text-white mb-4">Troubleshooting Common Mac Errors</h3>
        <div className="space-y-4">
          <ErrorItem 
            error="OSError: dlopen(...): image not found (MuJoCo)" 
            solution="Ensure 'DYLD_LIBRARY_PATH' is set correctly if you are using the old 'mujoco-py'. For newer 'mujoco' pip package, this is usually auto-handled." 
          />
          <ErrorItem 
            error="RuntimeError: CUDA not available" 
            solution="The GraspNet code explicitly looks for .cuda() devices. You must modify the code to use 'mps' (Metal) or 'cpu'. Search for '.cuda()' in the python files and replace with '.to(device)' where device is defined globally." 
          />
        </div>
      </div>
    </div>
  );
};

const Step: React.FC<{number: number, title: string, desc: string, code: string, warning?: string}> = ({ number, title, desc, code, warning }) => (
  <div className="flex gap-4">
    <div className="flex-shrink-0 w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center font-bold text-white">
      {number}
    </div>
    <div className="flex-1 space-y-2">
      <h3 className="text-lg font-medium text-white">{title}</h3>
      <p className="text-gray-400 text-sm">{desc}</p>
      <div className="bg-gray-900 rounded-md p-4 font-mono text-sm text-green-400 relative group border border-gray-800 overflow-x-auto">
        <pre>{code}</pre>
        <button 
          onClick={() => navigator.clipboard.writeText(code)}
          className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity bg-gray-700 p-1.5 rounded hover:bg-gray-600"
          title="Copy code"
        >
          <Copy className="w-4 h-4 text-white" />
        </button>
      </div>
      {warning && (
        <div className="flex items-start gap-2 text-amber-400 text-sm bg-amber-900/20 p-3 rounded border border-amber-900/50">
          <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>{warning}</span>
        </div>
      )}
    </div>
  </div>
);

const ErrorItem: React.FC<{error: string, solution: string}> = ({ error, solution }) => (
  <div className="border-l-2 border-red-500 pl-4 py-1">
    <p className="text-red-400 font-mono text-sm font-bold">{error}</p>
    <p className="text-gray-400 text-sm mt-1">{solution}</p>
  </div>
);

export default SetupGuide;