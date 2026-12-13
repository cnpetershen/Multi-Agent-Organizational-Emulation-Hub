import { describe, expect, it } from 'vitest';
import { handleApiRequest, type ApiRuntime } from '../../apps/api/src/api-adapter';

const get = (path: string) => new Request(`http://localhost${path}`);

describe('unified approval inbox', () => {
  it('combines open workflow gates and execution approvals in one read model', async () => {
    const runtime: ApiRuntime = {
      control: null as never,
      query: {
        getWorkflows: () => [{ instanceId: 'wf-1' }],
        getWorkflow: () => ({
          instanceId: 'wf-1',
          title: 'Launch',
          approval: { status: 'open' },
        }),
      } as never,
      planning: {
        listExecutionApprovals: async () => ({
          pending: [{ executionId: 'exec-1', status: 'awaiting_approval' }],
          history: [{ approvalId: 'approval-1', action: 'approve' }],
          approved: [],
        }),
      } as never,
    };
    const response = await handleApiRequest(get('/api/approval-inbox'), runtime);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      pending: [
        { kind: 'workflow', id: 'wf-1', item: { instanceId: 'wf-1', title: 'Launch', approval: { status: 'open' } } },
        { kind: 'execution', id: 'exec-1', item: { executionId: 'exec-1', status: 'awaiting_approval' } },
      ],
      pendingCount: 2,
      history: [{ approvalId: 'approval-1', action: 'approve' }],
    });
  });
});
