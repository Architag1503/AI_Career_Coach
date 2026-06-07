import z from "zod";

export const onboardingSchema = z
  .object({
    industry: z.string().min(1, {
      message: "Please select an industry.",
    }),

    subIndustry: z.string().optional(), // Make optional here, validate with refine

    bio: z.string().max(500, "Bio cannot exceed 500 characters.").optional(),

    experience: z
      .string()
      .min(1, { message: "Years of experience is required." })
      .pipe(
        z.coerce // Use coerce for robust string-to-number conversion
          .number({ invalid_type_error: "Please enter a valid number." })
          .min(0, "Experience must be at least 0 years.")
          .max(50, "Experience cannot exceed 50 years.")
      ),

    skills: z
      .string()
      .optional()
      .transform((val) =>
        val ? val.split(",").map((skill) => skill.trim()).filter(Boolean) : []
      ),
  })
  .superRefine((data, ctx) => {
    // If an industry has been selected, then subIndustry must also be selected.
    if (data.industry && !data.subIndustry) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Please select a specialization.",
        path: ["subIndustry"], // Associate error with the subIndustry field
      });
    }
  });


export const contactSchema = z.object({
  email: z.string().email("Invalid email address"),
  mobile: z.string().optional(),
  linkedin: z.string().optional(),
  twitter: z.string().optional(),
});

export const entrySchema = z.object({
  title: z.string().min(1 , "Title is required"),
  organization: z.string().min(1 , "Organization is required"),
  startDate: z.string().min(1 , "Start date is required"),
  endDate: z.string().optional(),
  description: z.string().min(1 , "Description is required"),
  current: z.boolean().default(false),
}).refine(
  (data) => {
   
    if(!data.current && !data.endDate)
    {
      return false;
    }
  
    return true;
  },
  {
    message: "End date is required unless this is your current postion",
    path:["endDate"],
  }
);

export const resumeSchema = z.object({

  contactInfo: contactSchema,
  summary: z.string().min(1 , "Professional summary is required"),
  skills: z.string().min(1 , "Skills are required"),
  experience: z.array(entrySchema),
  education: z.array(entrySchema),
  projects: z.array(entrySchema),
});

export const coverLetterSchema = z.object({
  companyName: z.string().min(1, "Company name is required"),
  jobTitle: z.string().min(1, "Job title is required"),
  jobDescription: z.string().min(1, "Job description is required"),
});



  