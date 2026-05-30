CREATE TYPE "public"."category" AS ENUM('E', 'S', 'G');--> statement-breakpoint
CREATE TYPE "public"."data_type" AS ENUM('quantitative', 'qualitative', 'hybrid');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('queued', 'processing', 'completed', 'failed');--> statement-breakpoint
CREATE TABLE "agent_traces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_name" text NOT NULL,
	"input_snapshot" jsonb NOT NULL,
	"output_snapshot" jsonb NOT NULL,
	"execution_duration_ms" integer NOT NULL,
	"llm_model_used" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"ticker" text NOT NULL,
	"industry_group" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "companies_ticker_unique" UNIQUE("ticker")
);
--> statement-breakpoint
CREATE TABLE "evaluation_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"primer_code" text NOT NULL,
	"reporting_year" integer NOT NULL,
	"status" "job_status" DEFAULT 'queued' NOT NULL,
	"raw_input" jsonb NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "primer_data" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"primer_id" uuid NOT NULL,
	"reporting_year" integer NOT NULL,
	"raw_value" jsonb NOT NULL,
	"normalized_value" jsonb,
	"confidence_score" real,
	"agent_trace_id" uuid,
	"data_source" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "primer_data_unique" UNIQUE("company_id","primer_id","reporting_year")
);
--> statement-breakpoint
CREATE TABLE "primers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"category" "category" NOT NULL,
	"data_type" "data_type" NOT NULL,
	"validation_rules" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "primers_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "scores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"primer_id" uuid NOT NULL,
	"primer_data_id" uuid,
	"reporting_year" integer NOT NULL,
	"score_value" real NOT NULL,
	"percentile_rank" real,
	"methodology_version" text DEFAULT '1.0.0' NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"metadata" jsonb,
	CONSTRAINT "scores_unique" UNIQUE("company_id","primer_id","reporting_year")
);
--> statement-breakpoint
ALTER TABLE "evaluation_jobs" ADD CONSTRAINT "evaluation_jobs_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "primer_data" ADD CONSTRAINT "primer_data_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "primer_data" ADD CONSTRAINT "primer_data_primer_id_primers_id_fk" FOREIGN KEY ("primer_id") REFERENCES "public"."primers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "primer_data" ADD CONSTRAINT "primer_data_agent_trace_id_agent_traces_id_fk" FOREIGN KEY ("agent_trace_id") REFERENCES "public"."agent_traces"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scores" ADD CONSTRAINT "scores_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scores" ADD CONSTRAINT "scores_primer_id_primers_id_fk" FOREIGN KEY ("primer_id") REFERENCES "public"."primers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scores" ADD CONSTRAINT "scores_primer_data_id_primer_data_id_fk" FOREIGN KEY ("primer_data_id") REFERENCES "public"."primer_data"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "jobs_company_id_idx" ON "evaluation_jobs" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "jobs_status_idx" ON "evaluation_jobs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "primer_data_company_id_idx" ON "primer_data" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "primer_data_primer_id_idx" ON "primer_data" USING btree ("primer_id");--> statement-breakpoint
CREATE INDEX "primer_data_year_idx" ON "primer_data" USING btree ("reporting_year");--> statement-breakpoint
CREATE INDEX "scores_company_id_idx" ON "scores" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "scores_primer_id_idx" ON "scores" USING btree ("primer_id");--> statement-breakpoint
CREATE INDEX "scores_year_idx" ON "scores" USING btree ("reporting_year");