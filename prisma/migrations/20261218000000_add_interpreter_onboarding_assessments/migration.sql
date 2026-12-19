-- CreateEnum
CREATE TYPE "OnboardingStatus" AS ENUM ('ACTIVATED', 'DOCUMENTS_SIGNED', 'ASSESSMENT_SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'RETEST_REQUIRED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AssessmentStatus" AS ENUM ('IN_PROGRESS', 'SUBMITTED', 'GRADING', 'GRADED', 'GRADING_FAILED');

-- CreateTable
CREATE TABLE "interpreter_onboardings" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "status" "OnboardingStatus" NOT NULL DEFAULT 'ACTIVATED',
    "activated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activated_by_id" TEXT,
    "documents_signed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "interpreter_onboardings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signed_documents" (
    "id" TEXT NOT NULL,
    "onboarding_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "signed_name" TEXT NOT NULL,
    "signed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "content_hash" TEXT NOT NULL,
    "pdf_key" TEXT NOT NULL,

    CONSTRAINT "signed_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_attempts" (
    "id" TEXT NOT NULL,
    "onboarding_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "source_language" TEXT NOT NULL DEFAULT 'en',
    "target_language" TEXT NOT NULL,
    "attempt_number" INTEGER NOT NULL DEFAULT 1,
    "status" "AssessmentStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "consented_at" TIMESTAMP(3),
    "consent_version" TEXT,
    "english_question" TEXT,
    "english_from_attempt_id" TEXT,
    "scenario_meta" JSONB,
    "recording_parts" JSONB NOT NULL DEFAULT '[]',
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submitted_at" TIMESTAMP(3),
    "grading_started_at" TIMESTAMP(3),
    "grading_attempts" INTEGER NOT NULL DEFAULT 0,
    "grading_error" TEXT,
    "graded_at" TIMESTAMP(3),
    "overall_score" DOUBLE PRECISION,
    "recommendation" TEXT,
    "critical_error_count" INTEGER,
    "ai_confidence" DOUBLE PRECISION,
    "report" JSONB,
    "admin_decision" TEXT,
    "admin_notes" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "reviewed_by_id" TEXT,
    "media_deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assessment_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_segments" (
    "id" TEXT NOT NULL,
    "attempt_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "order_index" INTEGER NOT NULL,
    "speaker" TEXT,
    "speaker_language" TEXT NOT NULL,
    "source_text" TEXT NOT NULL,
    "reference_text" TEXT,
    "prompt_audio_key" TEXT,
    "response_audio_key" TEXT,
    "response_mime_type" TEXT,
    "response_duration_ms" INTEGER,
    "voiced_ms" INTEGER,
    "responded_at" TIMESTAMP(3),
    "transcript" TEXT,
    "transcript_confidence" DOUBLE PRECISION,
    "speech_duration_ms" INTEGER,
    "stt_status" TEXT,
    "analysis" JSONB,

    CONSTRAINT "assessment_segments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "interpreter_onboardings_user_id_key" ON "interpreter_onboardings"("user_id");

-- CreateIndex
CREATE INDEX "signed_documents_onboarding_id_idx" ON "signed_documents"("onboarding_id");

-- CreateIndex
CREATE UNIQUE INDEX "signed_documents_user_id_type_version_key" ON "signed_documents"("user_id", "type", "version");

-- CreateIndex
CREATE INDEX "assessment_attempts_user_id_idx" ON "assessment_attempts"("user_id");

-- CreateIndex
CREATE INDEX "assessment_attempts_status_idx" ON "assessment_attempts"("status");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_segments_attempt_id_order_index_key" ON "assessment_segments"("attempt_id", "order_index");

-- AddForeignKey
ALTER TABLE "interpreter_onboardings" ADD CONSTRAINT "interpreter_onboardings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signed_documents" ADD CONSTRAINT "signed_documents_onboarding_id_fkey" FOREIGN KEY ("onboarding_id") REFERENCES "interpreter_onboardings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_attempts" ADD CONSTRAINT "assessment_attempts_onboarding_id_fkey" FOREIGN KEY ("onboarding_id") REFERENCES "interpreter_onboardings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_attempts" ADD CONSTRAINT "assessment_attempts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_segments" ADD CONSTRAINT "assessment_segments_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "assessment_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

