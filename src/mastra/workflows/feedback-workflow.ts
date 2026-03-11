import { createWorkflow, createStep } from '@mastra/core/workflows';
import { z } from 'zod';

const analyzeStep = createStep({
  id: 'analyze-feedback',
  inputSchema: z.object({
    nmId: z.number(),
  }),
  outputSchema: z.object({
    result: z.any(),
  }),
  execute: async ({ inputData, mastra }) => {
    const agent = mastra.getAgent('feedbackAgent');
    const response = await agent.generate(
      `Проанализируй товар с nmId=${inputData.nmId}. Вызови все инструменты и дай полный отчёт.`,
      { maxSteps: 10 }
    );

    let result: unknown;
    try {
      const text = response.text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      result = JSON.parse(text);
    } catch {
      result = { rawText: response.text, error: 'Failed to parse agent response as JSON' };
    }

    return { result };
  },
});

export const feedbackWorkflow = createWorkflow({
  id: 'feedback-workflow',
  description: 'Analyzes product reviews, ratings, questions and returns for a Wildberries product by nmId',
  inputSchema: z.object({
    nmId: z.number(),
  }),
  outputSchema: z.object({
    result: z.any(),
  }),
})
  .then(analyzeStep)
  .commit();
