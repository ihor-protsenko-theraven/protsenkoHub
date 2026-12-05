-- CreateEnum
CREATE TYPE "ChildSex" AS ENUM ('GIRL', 'BOY');

-- AlterTable
ALTER TABLE "ChildProfile" ADD COLUMN "sex" "ChildSex";
