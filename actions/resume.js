"use server"
import { db } from "@/lib/prisma";
import { auth } from "@clerk/nextjs/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { revalidatePath } from "next/cache";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({
    model: "gemini-1.5-flash",
});

// Helper function for retries with exponential backoff
async function retryWithBackoff(fn, retries = 3, delay = 1000, operationName = 'operation') {
    for (let i = 0; i < retries; i++) {
        try {
            return await fn();
        } catch (error) {
            // Check if the error is a 503 (Service Unavailable) or 429 (Too Many Requests)
            if ((error.message?.includes("503") || error.message?.includes("429")) && i < retries - 1) {
                console.log(`${operationName} failed. Retrying in ${delay / 1000}s... (Attempt ${i + 1}/${retries})`);
                await new Promise(res => setTimeout(res, delay));
                delay *= 2; // Exponential backoff
            } else {
                // Re-throw the error if it's not a retriable error or if we've run out of retries
                throw error;
            }
        }
    }
}

export async function saveResume(content){
    
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) throw new Error("User not found"); 

    try{
       
        const resume = await db.resume.upsert({

            where: {
                userId: user.id,
            },

            update: {
                content,
            },

            create: {
                userId: user.id,
                content,
            },
        });

        revalidatePath("/resume");
        return resume;
    }
    catch(error)
    {
        console.log("Error saving resume:" , error.message);
        throw new Error("Failed to save resume");
    }
}

export async function getResume(){

    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) throw new Error("User not found"); 

    return await db.resume.findUnique({
        where: {
            userId: user.id,
        },
    });
}

export async function improvedWithAI({current , type, organization, title, summary}){

    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) throw new Error("User not found"); 

    const promptContext = type === 'professional summary' 
        ? '' 
        : (summary ? `For context, here is the professional's summary: "${summary}".` : '');

    const prompt = `
       As an expert resume writer, improve the following ${type} for a ${user.industry}
       professional${title ? ` as a ${title}` : ''}${organization ? ` at ${organization}` : ''}.
       ${promptContext}
       Make it more impactful, quantifiable, and aligned with industry standards.
       Current content: "${current}"

       Requirements:
       1. Use action verbs
       2. Include metrics and results where possible
       3. Highlight relevent technical skills
       4. Keep it concise but detailed
       5. Focus on achievements over responsibilities
       6. Use industry-specific-keywords

       Format the response as a single paragraph without any addtional text and explanation
    `;

    const generate = async () => {
        const result = await model.generateContent(prompt);
        const response = result.response;
        const improvedContent = response.text().trim();
        
        return improvedContent;
    };

    try{
        const improvedContent = await retryWithBackoff(generate, 3, 2000, 'AI content improvement');
        return improvedContent;
    }
    catch(error)
    {
        console.error("Error improving content with AI after retries:", error);
        if (error.message?.includes("503") || error.message?.includes("429")) {
            throw new Error("The AI service is currently overloaded. Please try again in a few moments.");
        }
        throw new Error("Failed to improve content with AI. Please try again.");
    }

}