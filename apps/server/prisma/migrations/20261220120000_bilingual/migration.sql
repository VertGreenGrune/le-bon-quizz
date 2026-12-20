-- T70: bilingual mode, the quiz title in English (question texts live in Question.config.en).
ALTER TABLE "Quiz" ADD COLUMN "titleEn" TEXT;
