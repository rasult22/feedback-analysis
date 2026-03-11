import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

const WB_FEEDBACKS_HOST = 'https://feedbacks-api.wildberries.ru';
const WB_ANALYTICS_HOST = 'https://seller-analytics-api.wildberries.ru';

function getToken(): string {
  const token = process.env.WB_TOKEN?.trim();
  if (!token) throw new Error('WB_TOKEN is not set');
  return token;
}

async function wbFetch(url: string, options: RequestInit = {}): Promise<unknown> {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: getToken(),
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`WB API error ${res.status}: ${text}`);
  }
  return res.json();
}

// --- Feedbacks tool ---

export const getFeedbacksTool = createTool({
  id: 'get-feedbacks',
  description: 'Fetches product reviews/feedbacks from Wildberries by nmId (article number). Returns review texts, ratings, pros, cons.',
  inputSchema: z.object({
    nmId: z.number().describe('Wildberries product nmId (article number)'),
    take: z.number().default(100).describe('Number of feedbacks to fetch (max 5000)'),
    skip: z.number().default(0).describe('Offset for pagination'),
  }),
  outputSchema: z.object({
    feedbacks: z.array(z.object({
      id: z.string(),
      text: z.string(),
      pros: z.string(),
      cons: z.string(),
      productValuation: z.number(),
      createdDate: z.string(),
      userName: z.string(),
      productName: z.string(),
      bables: z.array(z.string()).nullable(),
    })),
    countUnanswered: z.number(),
    totalFetched: z.number(),
  }),
  execute: async ({ nmId, take, skip }) => {
    const allFeedbacks: Array<{
      id: string;
      text: string;
      pros: string;
      cons: string;
      productValuation: number;
      createdDate: string;
      userName: string;
      productName: string;
      bables: string[] | null;
    }> = [];

    // Fetch both answered and unanswered
    for (const isAnswered of [true, false]) {
      let currentSkip = skip;
      let hasMore = true;
      const batchSize = Math.min(take, 5000);

      while (hasMore && allFeedbacks.length < take) {
        const remaining = take - allFeedbacks.length;
        const currentTake = Math.min(batchSize, remaining);

        const data = await wbFetch(
          `${WB_FEEDBACKS_HOST}/api/v1/feedbacks?isAnswered=${isAnswered}&take=${currentTake}&skip=${currentSkip}&nmId=${nmId}&order=dateDesc`
        ) as {
          data: {
            countUnanswered: number;
            feedbacks: Array<{
              id: string;
              text: string;
              pros: string;
              cons: string;
              productValuation: number;
              createdDate: string;
              userName: string;
              productDetails: { productName: string };
              bables: string[] | null;
            }>;
          };
        };

        const feedbacks = data.data.feedbacks;
        if (!feedbacks || feedbacks.length === 0) {
          hasMore = false;
          break;
        }

        for (const f of feedbacks) {
          allFeedbacks.push({
            id: f.id,
            text: f.text || '',
            pros: f.pros || '',
            cons: f.cons || '',
            productValuation: f.productValuation,
            createdDate: f.createdDate,
            userName: f.userName || '',
            productName: f.productDetails?.productName || '',
            bables: f.bables,
          });
        }

        currentSkip += feedbacks.length;
        if (feedbacks.length < currentTake) hasMore = false;
      }
    }

    // Get unanswered count
    const countData = await wbFetch(
      `${WB_FEEDBACKS_HOST}/api/v1/feedbacks/count-unanswered`
    ) as { data: { countUnanswered: number } };

    return {
      feedbacks: allFeedbacks.slice(0, take),
      countUnanswered: countData.data.countUnanswered,
      totalFetched: allFeedbacks.length,
    };
  },
});

// --- Questions tool ---

export const getQuestionsTool = createTool({
  id: 'get-questions',
  description: 'Fetches customer questions about a product from Wildberries by nmId.',
  inputSchema: z.object({
    nmId: z.number().describe('Wildberries product nmId (article number)'),
    take: z.number().default(100).describe('Number of questions to fetch'),
    skip: z.number().default(0).describe('Offset for pagination'),
  }),
  outputSchema: z.object({
    questions: z.array(z.object({
      id: z.string(),
      text: z.string(),
      createdDate: z.string(),
      answer: z.object({
        text: z.string(),
      }).nullable(),
      productName: z.string(),
    })),
    countUnanswered: z.number(),
    totalFetched: z.number(),
  }),
  execute: async ({ nmId, take, skip }) => {
    const allQuestions: Array<{
      id: string;
      text: string;
      createdDate: string;
      answer: { text: string } | null;
      productName: string;
    }> = [];

    for (const isAnswered of [true, false]) {
      let currentSkip = skip;
      let hasMore = true;

      while (hasMore && allQuestions.length < take) {
        const remaining = take - allQuestions.length;
        const currentTake = Math.min(remaining, 5000);

        const data = await wbFetch(
          `${WB_FEEDBACKS_HOST}/api/v1/questions?isAnswered=${isAnswered}&take=${currentTake}&skip=${currentSkip}&nmId=${nmId}`
        ) as {
          data: {
            countUnanswered: number;
            questions: Array<{
              id: string;
              text: string;
              createdDate: string;
              answer: { text: string } | null;
              productDetails: { productName: string };
            }>;
          };
        };

        const questions = data.data.questions;
        if (!questions || questions.length === 0) {
          hasMore = false;
          break;
        }

        for (const q of questions) {
          allQuestions.push({
            id: q.id,
            text: q.text || '',
            createdDate: q.createdDate,
            answer: q.answer ? { text: q.answer.text } : null,
            productName: q.productDetails?.productName || '',
          });
        }

        currentSkip += questions.length;
        if (questions.length < currentTake) hasMore = false;
      }
    }

    const countData = await wbFetch(
      `${WB_FEEDBACKS_HOST}/api/v1/questions/count-unanswered`
    ) as { data: { countUnanswered: number } };

    return {
      questions: allQuestions.slice(0, take),
      countUnanswered: countData.data.countUnanswered,
      totalFetched: allQuestions.length,
    };
  },
});

// --- Sales Funnel tool ---

export const getSalesFunnelTool = createTool({
  id: 'get-sales-funnel',
  description: 'Fetches sales funnel analytics for a product from Wildberries: rating, buyout percent, orders, conversions.',
  inputSchema: z.object({
    nmId: z.number().describe('Wildberries product nmId (article number)'),
  }),
  outputSchema: z.object({
    nmId: z.number(),
    title: z.string(),
    vendorCode: z.string(),
    brandName: z.string(),
    subjectName: z.string(),
    feedbackRating: z.number(),
    productRating: z.number(),
    openCount: z.number(),
    cartCount: z.number(),
    orderCount: z.number(),
    orderSum: z.number(),
    buyoutCount: z.number(),
    buyoutSum: z.number(),
    cancelCount: z.number(),
    buyoutPercent: z.number(),
    addToCartPercent: z.number(),
    cartToOrderPercent: z.number(),
    avgPrice: z.number(),
    avgOrdersCountPerDay: z.number(),
  }),
  execute: async ({ nmId }) => {
    const now = new Date();
    const monthAgo = new Date(now);
    monthAgo.setDate(monthAgo.getDate() - 30);

    const data = await wbFetch(
      `${WB_ANALYTICS_HOST}/api/analytics/v3/sales-funnel/products`,
      {
        method: 'POST',
        body: JSON.stringify({
          selectedPeriod: {
            start: monthAgo.toISOString().split('T')[0],
            end: now.toISOString().split('T')[0],
          },
          nmIDs: [nmId],
          cursor: { limit: 10 },
        }),
      }
    ) as {
      data: {
        products: Array<{
          product: {
            nmId: number;
            title: string;
            vendorCode: string;
            brandName: string;
            subjectName: string;
            feedbackRating: number;
            productRating: number;
          };
          statistic: {
            selected: {
              openCount: number;
              cartCount: number;
              orderCount: number;
              orderSum: number;
              buyoutCount: number;
              buyoutSum: number;
              cancelCount: number;
              avgPrice: number;
              avgOrdersCountPerDay: number;
              conversions: {
                addToCartPercent: number;
                cartToOrderPercent: number;
                buyoutPercent: number;
              };
            };
          };
        }>;
      };
    };

    const product = data.data.products.find(p => p.product.nmId === nmId);
    if (!product) {
      throw new Error(`Product with nmId ${nmId} not found in sales funnel data`);
    }

    const { product: prod, statistic } = product;
    const sel = statistic.selected;

    return {
      nmId: prod.nmId,
      title: prod.title,
      vendorCode: prod.vendorCode,
      brandName: prod.brandName,
      subjectName: prod.subjectName,
      feedbackRating: prod.feedbackRating,
      productRating: prod.productRating,
      openCount: sel.openCount,
      cartCount: sel.cartCount,
      orderCount: sel.orderCount,
      orderSum: sel.orderSum,
      buyoutCount: sel.buyoutCount,
      buyoutSum: sel.buyoutSum,
      cancelCount: sel.cancelCount,
      buyoutPercent: sel.conversions.buyoutPercent,
      addToCartPercent: sel.conversions.addToCartPercent,
      cartToOrderPercent: sel.conversions.cartToOrderPercent,
      avgPrice: sel.avgPrice,
      avgOrdersCountPerDay: sel.avgOrdersCountPerDay,
    };
  },
});

// --- Goods Return tool ---

export const getGoodsReturnTool = createTool({
  id: 'get-goods-return',
  description: 'Fetches product return data from Wildberries: return reasons, types, for a specific product nmId.',
  inputSchema: z.object({
    nmId: z.number().describe('Wildberries product nmId (article number)'),
  }),
  outputSchema: z.object({
    returns: z.array(z.object({
      nmId: z.number(),
      barcode: z.string(),
      reason: z.string(),
      returnType: z.string(),
      status: z.string(),
      orderDt: z.string(),
      subjectName: z.string(),
    })),
    totalReturns: z.number(),
    returnsByType: z.record(z.string(), z.number()),
    returnsByReason: z.record(z.string(), z.number()),
  }),
  execute: async ({ nmId }) => {
    const now = new Date();
    const monthAgo = new Date(now);
    monthAgo.setDate(monthAgo.getDate() - 30);

    const data = await wbFetch(
      `${WB_ANALYTICS_HOST}/api/v1/analytics/goods-return?dateFrom=${monthAgo.toISOString().split('T')[0]}&dateTo=${now.toISOString().split('T')[0]}`
    ) as {
      report: Array<{
        nmId: number;
        barcode: string;
        reason: string;
        returnType: string;
        status: string;
        orderDt: string;
        subjectName: string;
      }>;
    };

    const productReturns = data.report.filter(r => r.nmId === nmId);

    const returnsByType: Record<string, number> = {};
    const returnsByReason: Record<string, number> = {};

    for (const r of productReturns) {
      const type = r.returnType || 'Неизвестно';
      returnsByType[type] = (returnsByType[type] || 0) + 1;

      const reason = r.reason || 'Не указана';
      returnsByReason[reason] = (returnsByReason[reason] || 0) + 1;
    }

    return {
      returns: productReturns.map(r => ({
        nmId: r.nmId,
        barcode: r.barcode,
        reason: r.reason || '',
        returnType: r.returnType || '',
        status: r.status || '',
        orderDt: r.orderDt || '',
        subjectName: r.subjectName || '',
      })),
      totalReturns: productReturns.length,
      returnsByType,
      returnsByReason,
    };
  },
});
