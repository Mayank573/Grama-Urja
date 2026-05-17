import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function calculatePumpDuration(cropType: string, area: string, soilType: string) {
  const prompt = `
    You are an expert agricultural assistant in India. 
    A farmer wants to know how long to run their irrigation pump.
    
    Crop Type: ${cropType}
    Farm Area: ${area}
    Soil Type: ${soilType}
    
    Please provide:
    1. Recommended pump duration in hours/minutes.
    2. Best time of day to irrigate.
    3. A quick productivity tip for this specific crop.
    
    Keep the response concise, helpful, and in a tone suitable for a farmer.
    Return the response in markdown format.
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
    });
    return response.text;
  } catch (error) {
    console.error("Gemini Error:", error);
    return "Sorry, I couldn't calculate the duration right now. Please try again.";
  }
}
