import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis;

const prisma = globalForPrisma.prisma || new PrismaClient();

/* globalThis.prisma: This global variable ensures that the Prisma client instance is reused across hot reloads during
   development . Without this , each time your appliaction reloads , a new instance of the Prisma client would be created ,
   potentially leading to connection issues*/

if (process.env.NODE_ENV !== "production") 
{
    globalForPrisma.prisma = prisma;
}

export const db = prisma;

