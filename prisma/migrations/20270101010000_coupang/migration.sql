-- 쿠팡 탭: 판매·광고 실적, 원가, 사입, 비용, 순위
-- CreateTable
CREATE TABLE "CoupangProduct" (
    "optionId" TEXT NOT NULL,
    "productName" TEXT NOT NULL DEFAULT '',
    "optionName" TEXT NOT NULL DEFAULT '',
    "unitCost" INTEGER NOT NULL DEFAULT 0,
    "logistics" INTEGER NOT NULL DEFAULT 0,
    "feeRate" DOUBLE PRECISION,
    "stock" INTEGER,
    "stockAt" TIMESTAMP(3),
    "targetRoas" INTEGER,
    "stars" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoupangProduct_pkey" PRIMARY KEY ("optionId")
);

-- CreateTable
CREATE TABLE "CoupangDaily" (
    "date" DATE NOT NULL,
    "optionId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 0,
    "cancelQty" INTEGER NOT NULL DEFAULT 0,
    "gross" INTEGER NOT NULL DEFAULT 0,
    "cancel" INTEGER NOT NULL DEFAULT 0,
    "coupon" INTEGER NOT NULL DEFAULT 0,
    "adSpend" INTEGER NOT NULL DEFAULT 0,
    "adSales" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CoupangDaily_pkey" PRIMARY KEY ("date","optionId")
);

-- CreateTable
CREATE TABLE "CoupangKeyword" (
    "date" DATE NOT NULL,
    "optionId" TEXT NOT NULL,
    "keyword" TEXT NOT NULL,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "adSpend" INTEGER NOT NULL DEFAULT 0,
    "adSales" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CoupangKeyword_pkey" PRIMARY KEY ("date","optionId","keyword")
);

-- CreateTable
CREATE TABLE "CoupangImport" (
    "kind" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "rows" INTEGER NOT NULL DEFAULT 0,
    "fileName" TEXT NOT NULL DEFAULT '',
    "source" TEXT NOT NULL DEFAULT 'file',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoupangImport_pkey" PRIMARY KEY ("kind","date")
);

-- CreateTable
CREATE TABLE "CoupangExpense" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "kind" TEXT NOT NULL,
    "optionId" TEXT,
    "amount" INTEGER NOT NULL,
    "memo" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoupangExpense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CoupangPurchase" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "optionId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "unitCost" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ORDERED',
    "receivedAt" TIMESTAMP(3),
    "memo" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoupangPurchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CoupangRank" (
    "date" DATE NOT NULL,
    "optionId" TEXT NOT NULL,
    "keyword" TEXT NOT NULL,
    "rank" INTEGER,

    CONSTRAINT "CoupangRank_pkey" PRIMARY KEY ("date","optionId","keyword")
);

-- CreateTable
CREATE TABLE "CoupangExcluded" (
    "optionId" TEXT NOT NULL,
    "keyword" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoupangExcluded_pkey" PRIMARY KEY ("optionId","keyword")
);

-- CreateTable
CREATE TABLE "CoupangSetting" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "feeRate" DOUBLE PRECISION NOT NULL DEFAULT 10.8,
    "payoutRate" INTEGER NOT NULL DEFAULT 90,
    "targetRoas" INTEGER NOT NULL DEFAULT 330,
    "reorderDays" INTEGER NOT NULL DEFAULT 45,
    "adVat" BOOLEAN NOT NULL DEFAULT true,
    "pushKeyHash" TEXT,
    "pushAt" TIMESTAMP(3),
    "pushOk" BOOLEAN,
    "pushNote" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoupangSetting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CoupangExpense_date_idx" ON "CoupangExpense"("date");

-- CreateIndex
CREATE INDEX "CoupangPurchase_optionId_idx" ON "CoupangPurchase"("optionId");


-- 다른 표와 같게 공개 키로는 못 읽게 막는다 (서버는 소유자 권한이라 그대로 읽고 쓴다)
ALTER TABLE "CoupangProduct" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CoupangDaily" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CoupangKeyword" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CoupangImport" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CoupangExpense" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CoupangPurchase" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CoupangRank" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CoupangExcluded" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CoupangSetting" ENABLE ROW LEVEL SECURITY;
