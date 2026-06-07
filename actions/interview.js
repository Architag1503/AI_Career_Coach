"use server"

import { db } from "@/lib/prisma";
import { auth } from "@clerk/nextjs/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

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

export async function generateQuiz(){
     
   const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) throw new Error("User not found"); 

    const prompt = `
       Generate 10 technical interview questions for a ${
         user.industry
       } professional${
        user.skills?.length ? `with expertise in ${user.skills.join(", ")}` : ""
    }.
         
        Each question should be multiple choice with 4 options.

        Return the response in this JSON format only, no addtional text:
        {
            "questions": [
               {
                 "question" : "string"
                 "options" : ["string" , "string" , "string" , "string"],
                 "correctAnswer" : "string",
                 "explanation" : "string"
               }
            ]
        }
    `;

    const generate = async () => {
        const result = await model.generateContent(prompt);
        const response = result.response;
        const text = response.text();
        const cleanedText = text.replace(/```(?:json)?\n?/g, "").trim();
        const quiz = JSON.parse(cleanedText);
        return quiz.questions;
    };

    try {
        return await retryWithBackoff(generate, 5, 1000, 'quiz generation');
    } catch (error) {
        console.log("Error generating quiz after retries:", error);
        if (error.message?.includes("503") || error.message?.includes("429")) {
            throw new Error("The AI service is currently overloaded. Please try again in a few moments.");
        }
        throw new Error("Failed to generate the quiz question");
    }
}

export async function saveQuizResult(questions ,  answers , score){
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) throw new Error("User not found");

    const questionResults = questions.map((q , index) => ({
        question: q.question,
        answer: q.correctAnswer,
        userAnswer: answers[index],
        isCorrect: q.correctAnswer === answers[index],
        explanation: q.explanation,
    }));

    const wrongAnswers = questionResults.filter((q) => !q.isCorrect);
    
    let improvementTip = null;

    if(wrongAnswers.length > 0)
    {
        const wrongQuestionsText = wrongAnswers
            .map(
                (q) => 
                    `Questions: "${q.question}"\nCorrect Answer: "${q.answer}"\nUser Answer: "${q.userAnswer}"`
            )
            .join("\n\n");
        
        const improvementPrompt = `
          The user got the following ${user.industry} technical interview questions wrong:
           
            ${wrongQuestionsText}

            Based on these mistakes , provide a concise , specific improvement tip.
            Focus on the knowledge gaps revealed by these wrong answers.
            Keep the response under 2 sentences and make it encouraging.
            Don't explicitly mention the mistakes , instead focus on what to learn/practice.
        `;

        const generateTip = async () => {
            const result = await model.generateContent(improvementPrompt);
            const response = result.response;
            return response.text().trim();
        };

        try{
            improvementTip = await retryWithBackoff(generateTip, 5 , 1000, 'improvement tip generation');
        }
        catch(error)
        {
            console.log("Error generating improvement tip:" , error);
            // Non-critical, so we don't re-throw. The assessment can be saved without it.
        }
    }

    try{
        
        const assessment = await db.assessment.create({
            data: {
                userId: user.id,
                quizScore: score,
                questions: questionResults,
                category: "Technical",
                improvementTip,
            },
        });

        return assessment;

    }
    catch(error)
    {
        console.log("Error saving quiz result:" , error);
        throw new Error("Failed to save quiz results");
    }

}

export async function getAssessments(){
    
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) throw new Error("User not found");

    try{

        const assessments = await db.assessment.findMany({
            where: {
                userId: user.id,
            },
            orderBy: {
                createdAt: "asc",
            },
        });

        return assessments;
    }
    catch(error)
    {
        console.log("Error fetching assessments: " , error);
        throw new Error("Failed to fetch assessment");
    }
}