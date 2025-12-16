import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.API_KEY || '';

// Initialize the client safely
let ai: GoogleGenAI | null = null;
if (apiKey) {
  ai = new GoogleGenAI({ apiKey });
}

export const sendMessageToGemini = async (
  prompt: string,
  history: { role: string; text: string }[] = []
): Promise<string> => {
  if (!ai) {
    return "Error: API Key is missing. Please ensure process.env.API_KEY is set.";
  }

  try {
    const model = 'gemini-2.5-flash';
    
    // Construct a context-aware prompt specifically for MuJoCo/GraspNet
    const systemContext = `
      You are an expert Robotics Engineer specializing in MuJoCo, GraspNet, and Python simulation on macOS.
      The user is trying to reproduce a specific project: "5.1 MuJoCo Graspnet project simulation" on a Mac.
      
      Key knowledge:
      1. MuJoCo is now open source and installable via 'pip install mujoco'.
      2. GraspNet-1Billion is a large dataset/benchmark.
      3. macOS (especially M1/M2/M3) has specific challenges with CUDA. Users usually need to use CPU fallback or MPS (Metal Performance Shaders) if supported, but standard GraspNet often relies on custom CUDA kernels for PointNet++.
      4. Suggest using Docker or conda environments if native compilation fails.
      
      Help the user debug errors, explain code snippets, or guide them through installation.
      Keep answers concise and technical.
    `;

    const chat = ai.chats.create({
      model,
      config: {
        systemInstruction: systemContext,
      },
      history: history.map(h => ({
        role: h.role,
        parts: [{ text: h.text }]
      }))
    });

    const result = await chat.sendMessage({ message: prompt });
    return result.text;
  } catch (error: any) {
    console.error("Gemini API Error:", error);
    return `Error connecting to AI Assistant: ${error.message || 'Unknown error'}`;
  }
};