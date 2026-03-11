import { Mastra } from '@mastra/core/mastra';
import { PinoLogger } from '@mastra/loggers';
import { LibSQLStore } from '@mastra/libsql';
import { Memory } from '@mastra/memory';
import { registerApiRoute } from '@mastra/core/server';
import { feedbackAgent } from './agents/feedback-agent';
import { feedbackReportAgent } from './agents/feedback-report-agent';
import { feedbackWorkflow } from './workflows/feedback-workflow';
import { feedbackReportWorkflow } from './workflows/feedback-report-workflow';

// In-memory task store for async analysis
interface AnalysisTask {
  id: string;
  nmId: number;
  status: 'pending' | 'running' | 'completed' | 'failed';
  createdAt: string;
  completedAt?: string;
  result?: unknown;
  error?: string;
}

const tasks = new Map<string, AnalysisTask>();

function generateTaskId(): string {
  return `task_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export const mastra = new Mastra({
  agents: { feedbackAgent, feedbackReportAgent },
  workflows: { feedbackWorkflow, feedbackReportWorkflow },
  memory: {
    default: new Memory(),
  },
  storage: new LibSQLStore({
    id: 'mastra-storage',
    url: 'file:./mastra.db',
  }),
  logger: new PinoLogger({
    name: 'Mastra',
    level: 'info',
  }),
  server: {
    apiRoutes: [
      // POST /analyze - spawn an analysis task, returns taskId
      registerApiRoute('/analyze', {
        method: 'POST',
        handler: async (c) => {
          const body = await c.req.json();
          const nmId = Number(body.nmId);

          if (!nmId || isNaN(nmId)) {
            return c.json({ error: 'nmId is required and must be a number' }, 400);
          }

          const taskId = generateTaskId();
          const task: AnalysisTask = {
            id: taskId,
            nmId,
            status: 'pending',
            createdAt: new Date().toISOString(),
          };
          tasks.set(taskId, task);

          // Run analysis in background
          (async () => {
            task.status = 'running';
            try {
              const mastraInstance = c.get('mastra') as Mastra;
              const workflow = mastraInstance.getWorkflow('feedbackWorkflow');
              const run = await workflow.createRun();
              const result = await run.start({ inputData: { nmId } });

              if (result.status === 'success') {
                task.status = 'completed';
                task.result = result.result;
              } else {
                task.status = 'failed';
                task.error = result.status === 'failed' ? result.error?.message : `Workflow ended with status: ${result.status}`;
              }
            } catch (err) {
              task.status = 'failed';
              task.error = err instanceof Error ? err.message : String(err);
            }
            task.completedAt = new Date().toISOString();
          })();

          return c.json({ taskId, status: 'pending', nmId });
        },
      }),

      // GET /analyze/:taskId - poll task status
      registerApiRoute('/analyze/:taskId', {
        method: 'GET',
        handler: async (c) => {
          const taskId = c.req.param('taskId');
          const task = tasks.get(taskId);

          if (!task) {
            return c.json({ error: 'Task not found' }, 404);
          }

          return c.json({
            id: task.id,
            nmId: task.nmId,
            status: task.status,
            createdAt: task.createdAt,
            completedAt: task.completedAt || null,
            result: task.status === 'completed' ? task.result : null,
            error: task.status === 'failed' ? task.error : null,
          });
        },
      }),

      // POST /report - spawn a text report task
      registerApiRoute('/report', {
        method: 'POST',
        handler: async (c) => {
          const body = await c.req.json();
          const nmId = Number(body.nmId);

          if (!nmId || isNaN(nmId)) {
            return c.json({ error: 'nmId is required and must be a number' }, 400);
          }

          const taskId = generateTaskId();
          const task: AnalysisTask = {
            id: taskId,
            nmId,
            status: 'pending',
            createdAt: new Date().toISOString(),
          };
          tasks.set(taskId, task);

          (async () => {
            task.status = 'running';
            try {
              const mastraInstance = c.get('mastra') as Mastra;
              const workflow = mastraInstance.getWorkflow('feedbackReportWorkflow');
              const run = await workflow.createRun();
              const result = await run.start({ inputData: { nmId } });

              if (result.status === 'success') {
                task.status = 'completed';
                task.result = result.result;
              } else {
                task.status = 'failed';
                task.error = result.status === 'failed' ? result.error?.message : `Workflow ended with status: ${result.status}`;
              }
            } catch (err) {
              task.status = 'failed';
              task.error = err instanceof Error ? err.message : String(err);
            }
            task.completedAt = new Date().toISOString();
          })();

          return c.json({ taskId, status: 'pending', nmId });
        },
      }),

      // GET /report/:taskId - poll report task status
      registerApiRoute('/report/:taskId', {
        method: 'GET',
        handler: async (c) => {
          const taskId = c.req.param('taskId');
          const task = tasks.get(taskId);

          if (!task) {
            return c.json({ error: 'Task not found' }, 404);
          }

          return c.json({
            id: task.id,
            nmId: task.nmId,
            status: task.status,
            createdAt: task.createdAt,
            completedAt: task.completedAt || null,
            result: task.status === 'completed' ? task.result : null,
            error: task.status === 'failed' ? task.error : null,
          });
        },
      }),

      // GET /analyze - list all tasks
      registerApiRoute('/analyze', {
        method: 'GET',
        handler: async (c) => {
          const allTasks = Array.from(tasks.values()).map(t => ({
            id: t.id,
            nmId: t.nmId,
            status: t.status,
            createdAt: t.createdAt,
            completedAt: t.completedAt || null,
          }));

          return c.json({ tasks: allTasks });
        },
      }),
    ],
  },
});
