import { GoogleGenAI } from "@google/genai";
import { ToneProfile } from '../types';

const MODEL_NAME = 'gemini-2.5-flash';

interface UploadedFile {
  name: string;
  content: string;
}

export async function generateEmailResponse(
  emailBody: string, 
  aiRole: string,
  tone: ToneProfile,
  files: UploadedFile[],
  urls: string[]
): Promise<string> {
  if (!process.env.API_KEY) {
    throw new Error("API_KEY environment variable not set");
  }

  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

  let policyData = '';
  if (files.length > 0) {
    policyData += '--- UPLOADED FILES ---\n' + files.map(f => `File Name: ${f.name}\nContent:\n${f.content}`).join('\n\n');
  }
  if (urls.length > 0) {
    policyData += '\n\n--- PROVIDED URLS ---\n' + urls.join('\n');
  }

  const prompt = `
    ${aiRole}. Your task is to draft the BODY of a professional and helpful response to the following customer email.
    
    You MUST use the provided "Policy Data" as your single source of truth to answer customer questions. Base your answer strictly on this information. Do not invent details. If the answer is not in the provided data, state that you cannot find the specific information.

    --- POLICY DATA START ---
    ${policyData.trim() ? policyData : 'No policy data provided.'}
    --- POLICY DATA END ---

    The desired tone for the response is: "${tone.name}". 
    The style guide for this tone is: "${tone.description}". 
    Adhere to this tone strictly.
    
    Analyze the customer's email carefully and address all their points clearly and effectively based on the provided policy data.
    
    IMPORTANT: 
    - Do NOT include a subject line (e.g., "Re: ...").
    - Do NOT include a greeting (e.g., "Hi Jane,"). The app will add this.
    - Do NOT include a sign-off (e.g., "Best,"). The app will add this.
    - Start the response directly with the main content.

    --- CUSTOMER EMAIL BODY START ---
    ${emailBody}
    --- CUSTOMER EMAIL BODY END ---

    Draft your response body below:
  `;

  try {
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
    });
    // Add a simple greeting and sign-off
    const greeting = `Hi,`;
    const signOff = `\n\nBest regards,\nThe Support Team`;
    return `${greeting}\n\n${response.text.trim()}${signOff}`;
  } catch (error) {
    console.error("Error generating response from Gemini API:", error);
    throw new Error("Failed to generate response. Please check your API key and try again.");
  }
}