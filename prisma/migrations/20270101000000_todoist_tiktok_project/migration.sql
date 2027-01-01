-- 틱톡 탭 분리: Todoist 프로젝트도 다른 탭처럼 따로 둔다
ALTER TABLE "TodoistConfig" ADD COLUMN IF NOT EXISTS "tiktokProjectId" TEXT;
ALTER TABLE "TodoistConfig" ADD COLUMN IF NOT EXISTS "tiktokProjectName" TEXT NOT NULL DEFAULT '틱톡';
