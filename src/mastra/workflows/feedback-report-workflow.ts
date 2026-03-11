import { createWorkflow, createStep } from '@mastra/core/workflows';
import { z } from 'zod';

const analyzeStep = createStep({
  id: 'analyze-feedback-report',
  inputSchema: z.object({
    nmId: z.number(),
  }),
  outputSchema: z.object({
    report: z.string(),
  }),
  execute: async ({ inputData, mastra }) => {
    const agent = mastra.getAgent('feedbackReportAgent');
    const response = await agent.generate(
      `Проанализируй товар с nmId=${inputData.nmId}. Вызови все инструменты и дай краткий текстовый отчёт.`,
      { maxSteps: 10 }
    );

    return { report: response.text };
  },
});

export const feedbackReportWorkflow = createWorkflow({
  id: 'feedback-report-workflow',
  description: 'Analyzes product and returns a human-readable text report',
  inputSchema: z.object({
    nmId: z.number(),
  }),
  outputSchema: z.object({
    report: z.string(),
  }),
})
  .then(analyzeStep)
  .commit();
